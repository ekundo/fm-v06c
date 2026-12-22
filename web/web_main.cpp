// Вектор-06Ц в браузере для File Manager: ядро v06x (как оболочка Godot, без SDL) + вызовы для JS.
// Машина: T-72 hx, два квазидиска, НГМД A: и B:, винчестер на портах 50h-58h, мышь KTSerg,
// плата ComboLite rev5 (канал настроек, двойной буфер VGA и блиттер, виртуальный дисковод).
// Кадр гонит JS (site/app.js): v_frame() -> картинка, v_audio() -> звук этого кадра.
#include <emscripten.h>
#include <cstdio>
#include <cstring>
#include <algorithm>
#include <vector>

#include "memory.h"
#include "vio.h"
#include "vga_dbuf.h"
#include "tv.h"
#include "board.h"
#include "emulator.h"
#include "options.h"
#include "keyboard.h"
#include "8253.h"
#include "sound.h"
#include "ay.h"
#include "wav.h"
#include "util.h"
#include "debug.h"
#include "i8080.h"

Memory memory;
FD1793 fdc;
Wav wav;
WavPlayer tape_player(wav);
Keyboard keyboard;
I8253 timer;
TimerWrapper tw(timer);
AY ay;
AYWrapper aw(ay);
Soundnik soundnik(tw, aw);
IO io(memory, keyboard, timer, fdc, ay, tape_player);
TV tv;
PixelFiller filler(memory, io, tv);
Debug debug(&memory);
Board board(memory, io, filler, soundnik, tv, tape_player, debug);
Emulator lator(board);

static std::vector<float> audio;
static std::vector<uint32_t> picture;
static bool ruslat = false;

// кадр VGA платы на место картинки TV (Emulator::export_pixel_bytes оболочки Godot зовёт эту же функцию)
void vga_compose_godot(uint8_t * dst)
{
    if (!g_vga.present) return;
    // поле вокруг кадра VGA - чёрное, как на выходе VGA платы: картинка TV под ним - видеоОЗУ, где
    // при блиттере лежит что попало (FM держит там кольцо блиттера)
    uint32_t * px = (uint32_t *)dst;
    std::fill(px, px + (size_t)Options.screen_width * Options.screen_height, 0xff000000u);
    uint32_t pal[16];
    for (int i = 0; i < 16; ++i) pal[i] = io.Palette(i);
    g_vga.compose((uint32_t *)dst, Options.screen_width, Options.screen_height, Options.border_width, pal,
                  io.combo.rawpal);
}

extern "C" {

// sd: папка карты платы (в ней fdd/*.fdd для виртуального дисковода), settings: файл настроек платы
// blit: 1 - rev5 с VGA и блиттером, 0 - без них (FM рисует сам, экран Вектора)
EMSCRIPTEN_KEEPALIVE int v_init(const char * sd, const char * settings, int blit)
{
    memory.enable_kvaz2(true);                  // D: -- второй квазидиск на порту 11h
    Options.combolite_boot = 0;                 // плата грузит машину из ПЗУ, своего загрузчика не подставляет
    Options.combolite_sd = sd ? sd : "";
    Options.combolite_settings = settings ? settings : "";
    // без окна SDL: картинку TV - в свой буфер (иначе bmp пуст, и кадр пишется с адреса 0 памяти wasm)
    Options.novideo = true;
    filler.init();
    soundnik.init(nullptr);
    tv.init();
    filler.init();                              // заново: буфер картинки TV появился только сейчас
    board.init();
    fdc.init();
    keyboard.onreset = [](bool blkvvod) {
        board.reset(blkvvod ? Board::ResetMode::BLKVVOD : Board::ResetMode::BLKSBR);
    };
    io.onruslat = [](bool r) { ruslat = r; };
    // ComboLite: канал ESP на 28h-2Dh, опрос раз в 0,5 мс, как у прошивки; дорожек PCM нет
    setenv("COMBOLITE_MUSIC", "/nonexistent", 1);
    io.combo.poll_us = 500;
    io.combo.clock = []() -> size_t { return board.get_cycles(); };
    io.enable_combolite();
    board.hooks.device_frame = []() { io.combo.frame(board.get_frame_no()); };
    // rev5: двойной буфер VGA и блиттер ESP (порт 3Fh); окно показывает кадр VGA платы
    g_vga.present = blit != 0;
    g_vga.ram = memory.buffer();
    g_vga.blitter = blit != 0;
    g_vga.blit.esp_alive = blit != 0;
    board.reset(Board::ResetMode::BLKVVOD);
    picture.resize((size_t)Options.screen_width * Options.screen_height);
    return 0;
}

EMSCRIPTEN_KEEPALIVE int v_width() { return Options.screen_width; }
EMSCRIPTEN_KEEPALIVE int v_height() { return Options.screen_height; }
EMSCRIPTEN_KEEPALIVE int v_border() { return Options.border_width; }

// узлы платы с чистого состояния, как оболочка Godot при загрузке ПЗУ и квазидиска
static void combolite_clean()
{
    g_vga.reset();
    io.combolite_reset();
}

// ПЗУ (загрузчик) с адреса org
EMSCRIPTEN_KEEPALIVE void v_load_rom(const uint8_t * p, int n, int org)
{
    combolite_clean();
    std::vector<uint8_t> bin(p, p + n);
    memory.init_from_vector(bin, org);
}

// квазидиск: slot 0 -- C: (порт 10h), 1 -- D: (порт 11h)
EMSCRIPTEN_KEEPALIVE void v_load_edd(const uint8_t * p, int n, int slot)
{
    combolite_clean();
    std::vector<uint8_t> edd(p, p + n);
    memory.init_from_vector(edd, 0x10000 + slot * 0x40000);
}

// содержимое квазидиска в dst (256 КБ)
EMSCRIPTEN_KEEPALIVE void v_get_edd(uint8_t * dst, int slot)
{
    memory.export_bytes(dst, 0x10000 + slot * 0x40000, 0x40000);
}

// дискета из файла файловой системы Emscripten: записи идут в файл (v_flush), его и скачиваем
EMSCRIPTEN_KEEPALIVE void v_attach_fdd(const char * path, int drive)
{
    fdc.disk(drive).attach(std::string(path));
}

// винчестер на портах 50h-58h: образ в файловой системе Emscripten, пишется на место
EMSCRIPTEN_KEEPALIVE int v_attach_hdd(const char * path)
{
    if (!io.hdd.attach(path)) return 0;
    // NEWDISK канала платы («7» в списке дискет FM): дискета - в конец этого образа
    bh_hdd_newdisk = [](const uint8_t * l, int n) -> int { return io.hdd.add_disk(l, n); };
    return 1;
}

// дописать изменённые дискеты в их файлы (и образ в виртуальном дисководе платы)
EMSCRIPTEN_KEEPALIVE void v_flush()
{
    fdc.vfd_flush();
    for (int i = 0; i < 4; ++i) if (fdc.disk(i).dsk) fdc.disk(i).dsk->flush();
}

EMSCRIPTEN_KEEPALIVE void v_reset(int blkvvod)
{
    board.reset(blkvvod ? Board::ResetMode::BLKVVOD : Board::ResetMode::BLKSBR);
}

// один кадр (1/50 с); указатель на картинку RGBA width x height: телевизор, поверх -- кадр VGA платы
EMSCRIPTEN_KEEPALIVE const uint8_t * v_frame()
{
    lator.execute_frame();
    memcpy(picture.data(), board.get_tv().pixels(), picture.size() * 4);
    vga_compose_godot((uint8_t *)picture.data());
    return (const uint8_t *)picture.data();
}

// звук: n стереоотсчётов (48 кГц), float, чередуются L R
EMSCRIPTEN_KEEPALIVE const float * v_audio(int n)
{
    if ((int)audio.size() < n * 2) audio.resize(n * 2);
    lator.export_audio_frame(audio.data(), (size_t)n * 2);
    return audio.data();
}

// клавиша: код клавиши Godot (platform/godot/src/godot_scancodes.h)
EMSCRIPTEN_KEEPALIVE void v_key(int scancode, int down)
{
    if (down) lator.keydown(scancode); else lator.keyup(scancode);
}

// мышь KTSerg (D4h): x 0..511, y 0..255 снизу вверх (как SetMouse оболочки), кнопки 1 лев 2 прав 4 сред
EMSCRIPTEN_KEEPALIVE void v_mouse(int x, int y, int buttons, int wheel, int inside)
{
    io.mouse.host_buttons(buttons);
    if (wheel) io.mouse.host_wheel(wheel);
    if (inside) io.mouse.host_move(x, y);
}
EMSCRIPTEN_KEEPALIVE int v_mouse_enabled() { return io.mouse.is_enabled() ? 1 : 0; }
EMSCRIPTEN_KEEPALIVE int v_ruslat() { return ruslat ? 1 : 0; }
EMSCRIPTEN_KEEPALIVE int v_frame_no() { return board.get_frame_no(); }
EMSCRIPTEN_KEEPALIVE int v_pc() { return i8080cpu::i8080_pc(); }
EMSCRIPTEN_KEEPALIVE int v_peek(int addr) { return memory.read(addr & 0xffff, false); }
// кадр VGA платы включён (FM рисует блиттером): 1
EMSCRIPTEN_KEEPALIVE int v_vga_mode() { return g_vga.mode; }

EMSCRIPTEN_KEEPALIVE void v_volumes(float timer, float beeper, float ayv, float pcm, float master)
{
    lator.set_volumes(timer, beeper, ayv, pcm, master);
}

}
