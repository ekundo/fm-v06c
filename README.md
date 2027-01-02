# File Manager 1.2.1 в браузере

Файловый менеджер File Manager (FM) для «Вектора-06Ц» в эмуляторе прямо на странице. FM написан
Е. Кундо в 2026 году, работает под МикроДОС T-72 и RDS 3.10 и повторяет поведение CO v2.0.

В браузере каждый заход начинается с чистых образов.

Ошибки: [issues](https://github.com/ekundo/fm-v06c/issues).

## Что в машине

- МикроДОС T-72, сборка hx (все оборудование), или RDS 3.10. Переключает кнопка ОС, прямая ссылка на RDS - `?os=rds`;
- квазидиск C: с FM из выпуска 1.2.1, FM стартует сам: под T-72 из `INITIALC.SUB`, под RDS из `AUTOEXEC.BAT`;
- второй квазидиск D:, пустой размеченный;
- дисковод A: с дискетой выпуска, B: с пустой дискетой 800 КБ;
- винчестер ComboLite с библиотекой программ: 164 дискеты, меню по «2». T-72 hx при старте ставит на A: дискету
  винчестера 0001, на B: 0005 с программами, которыми FM открывает файлы. RDS ставит на A: 0001, B: остается дисководом;
  настоящие дискеты - строка 0000 «Дисковод» в списке дискет (строка `..` на A: или B:). Страница сразу берет каталоги
  и метки (0,9 МБ), саму дискету - при первом обращении к ней (`site/lib.js`);
- плата ComboLite rev5: двойной буфер VGA и блиттер, канал настроек, виртуальный дисковод с картой
  `fdd/NNNN_Метка.fdd` (в ней системные дорожки образов, файлы - с винчестера), мышь KTSerg.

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
| `lib/` | `tools/mklib.py` из папки `fdd/` библиотеки (`--lib`); он же кладет на C: `FM.MNU` и `FM.EXT` с дискеты 0001 |

## Происхождение и лицензии

- **File Manager** - Е. Кундо, 2026, MIT. Повторяет поведение CO v2.0 (С. М. Шишатский, Харьков, 1993),
  кода CO в нем нет.
- **МикроДОС T-72** - [ImproverX](https://github.com/ImproverX/MDOS_T-72), GPLv3.
- **RDS 3.10** - В. А. Вьюнов, 1994-1997, модификация [ImproverX](https://github.com/ImproverX/RDS)
  от 27.02.2026, GPLv3.
- **Программы на винчестере** собраны из открытых архивов и чата «Вектора», права у авторов. Откуда взята каждая и кто
  автор, сказано в текстах рядом с программами.
- **v06x** - [svofski](https://github.com/svofski/vector06sdl).
