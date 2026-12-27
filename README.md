# File Manager 1.0.8 в браузере

Файловый менеджер File Manager (FM) для «Вектора-06Ц» в эмуляторе прямо на странице. FM написан
Е. Кундо в 2026 году, работает под МикроДОС T-72 и RDS 3.10 и повторяет поведение CO v2.0.

В браузере каждый заход начинается с чистых образов.

Ошибки: [issues](https://github.com/ekundo/fm-v06c/issues).

## Что в машине

- МикроДОС T-72, сборка hx (все оборудование), или RDS 3.10. Переключает кнопка ОС, прямая ссылка на RDS - `?os=rds`;
- квазидиск C: с FM из выпуска 1.0.8, FM стартует сам: под T-72 из `INITIALC.SUB`, под RDS из `AUTOEXEC.BAT`;
- второй квазидиск D:, пустой размеченный;
- дисковод A: с дискетой выпуска, B: с пустой дискетой 800 КБ;
- винчестер ComboLite на 5 дискет с метками. T-72 hx при старте ставит на A: дискету винчестера 0001,
  на B: 0005 «СОФТ» с программами. RDS ставит на A: 0001, B: остается дисководом; настоящие дискеты - строка 0000 «Дисковод» в списке дискет (строка `..` на A: или B:);
- примеры меню пользователя из `FM.MNU` поставки («2», затем «N») работают все: на дискетах 0001 и 0003 «GAMES»
  лежат `FM.MNU` и `ARCADE.MNU`, на 0003 еще и `GAME.COM`, «Угадай число» (`tools/game.asm`);
- плата ComboLite rev5: двойной буфер VGA и блиттер, канал настроек, виртуальный дисковод с картой
  `fdd/NNNN_Метка.fdd` (страница собирает ее из дискет винчестера), мышь KTSerg.

Образы дисков в нынешнем виде можно скачать ссылками на странице.

## Что внутри

- `v06x/` - сабмодуль, эмулятор [v06x](https://github.com/svofski/vector06sdl) в форке
  [ekundo/vector06sdl, ветка blit](https://github.com/ekundo/vector06sdl/tree/blit): винчестер на портах
  50h-58h, второй квазидиск на 11h, мышь KTSerg на D4h, плата ComboLite rev5.
- `web/web_main.cpp` - ядро для браузера (оболочка Godot без Godot), `web/build.sh` - сборка в WebAssembly.
- `site/` - страница: `index.html`, `app.js` (картинка, звук через AudioWorklet, клавиатура, мышь, образы),
  `keys.js` (клавиши ПК в коды ядра), `v06x.js` и `v06x.wasm` (собранное ядро), `data/` - образы.
- `tools/mkdata.py` - собирает `site/data` из клона FM.

## Сборка

Нужен Emscripten (`brew install emscripten` или emsdk).

```sh
git submodule update --init
./web/build.sh                     # site/v06x.js, site/v06x.wasm
python3 tools/mkdata.py --fm ~/src/fm
python3 -m http.server 8790 -d site
```

## Откуда образы

`tools/mkdata.py` ничего не собирает в клоне FM, только читает его:

| файл в `site/data` | откуда |
|---|---|
| `os-t72hx.rom` | `base/t72/os-t72hx.rom` (МикроДОС T-72, ImproverX) |
| `c.edd` | `release/fm-t72hx.edd` выпуска FM |
| `os-rds.rom`, `c-rds.edd`, `a-rds.fdd` | `base/rds310.rom`, `release/fm-rds.edd`, `release/fm-rds.fdd` |
| `a.fdd` | `release/fm-t72hx.fdd` выпуска FM |
| `d.edd` | пустой квазидиск, `tools/kdimg.py format` |
| `b.fdd` | пустая дискета, `tools/cpmimg.py create` |
| `hdd.hdd` | `tools/mkhdd.py`: 5 дискет с метками, на них файлы из `release/fm-t72hx.zip`, два текста, меню с игрой для примеров и софт из `soft/` |

## Происхождение и лицензии

- **File Manager** - Е. Кундо, 2026, MIT. Повторяет поведение CO v2.0 (С. М. Шишатский, Харьков, 1993),
  кода CO в нем нет.
- **МикроДОС T-72** - [ImproverX](https://github.com/ImproverX/MDOS_T-72), GPLv3.
- **RDS 3.10** - В. А. Вьюнов, 1994-1997, модификация [ImproverX](https://github.com/ImproverX/RDS)
  от 27.02.2026, GPLv3.
- **Софт на дискете винчестера 0005** (файлы в `soft/`: `MEDIT`, `SID`, `RUND`, `KOD`, `SYSGEN`, `GO`, `SAVE*.COM`, `HDIR`, заставки
  `LOGO.SCR` и `STARS.SCR`) - из выпуска [CO под T-72](https://github.com/ekundo/co-t72)
  как есть, права у авторов.
- **v06x** - [svofski](https://github.com/svofski/vector06sdl).
