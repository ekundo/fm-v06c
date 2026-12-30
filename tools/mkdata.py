#!/usr/bin/env python3
"""Образы для сайта: site/data из выпуска FM.

    python3 tools/mkdata.py [--fm ~/src/fm] [--release каталог]

Берёт готовое из клона FM (ничего там не собирает и не меняет):
  base/t72/os-t72hx.rom      -> os-t72hx.rom  МикроДОС T-72 hx
  release/fm-t72hx.edd       -> c.edd         квазидиск C:, FM стартует из INITIALC.SUB
  release/fm-t72hx.fdd       -> a.fdd         дискета A: выпуска
  base/rds310.rom, release/fm-rds.edd, .fdd  -> os-rds.rom, c-rds.edd, a-rds.fdd: то же для RDS
Остальные образы у T-72 и RDS общие.
Собирает инструментами FM (tools/kdimg.py, cpmimg.py, mkhdd.py):
  d.edd   второй квазидиск D:, пустой размеченный
  b.fdd   пустая дискета 800 КБ
  hdd.hdd винчестер на 5 дискет с метками; файлы - из выпуска FM, тексты и софт
          (soft/ этого репозитория). Софт на 0005: её
          T-72 hx при старте ставит на B:, и FM находит его сам.
          Примеры из FM.MNU поставки («N» в меню по «2») работают все: меню FM.MNU
          и ARCADE.MNU на 0001 и 0003, на 0003 с меткой GAMES - GAME.COM (tools/game.asm)
Карту платы ComboLite (fdd/NNNN_Метка.fdd для виртуального дисковода)
страница собирает сама из hdd.hdd, как stand/check.py mksd.
"""

import argparse
import os
import shutil
import subprocess
import sys
import tempfile
import zipfile

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(HERE, 'site', 'data')


def cpm_text(s):
    """Текст для CP/M: КОИ-8, ВК ПС, хвост записи - ^Z."""
    b = s.replace('\n', '\r\n').encode('koi8-r')
    return b + b'\x1a' * (128 - len(b) % 128 if len(b) % 128 else 0)


TEXTS = {
    'HELLO.TXT': '''Это дискета винчестера на сайте File Manager.

Здесь можно пробовать все, что умеет FM: копировать, удалять,
переименовывать, смотреть и править файлы. Каждый заход на страницу
начинается с чистых образов, так что испортить ничего нельзя.
''',
    'LINES.TXT': ''.join('%3d. строка для просмотра и поиска, FM 1.1.1\n' % i for i in range(1, 121)),
}

# меню дискет, на которые ссылаются примеры из FM.MNU поставки
GAME = '''@HDD A:0003 GAMES
A:GAME
'''
MENUS = {
    1: {'FM.MNU': '1) Меню дискеты 0001: каталог\n@HDD A:0001\nDIR A:\nG) К играм, на дискету GAMES\n>GAMES:\n0) Назад\n',
        'ARCADE.MNU': '1) ARCADE.MNU с дискеты 0001: угадай число\n' + GAME + '0) Назад\n'},
    3: {'FM.MNU': '1) Меню дискеты GAMES: угадай число\n' + GAME + 'A) Аркады\n>ARCADE\n0) Назад\n',
        'ARCADE.MNU': '1) ARCADE.MNU с GAMES: угадай число\n' + GAME + '0) Назад\n'},
}


def run(*args):
    subprocess.run([sys.executable] + [str(a) for a in args], check=True, stdout=subprocess.DEVNULL)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--fm', default=os.path.expanduser('~/src/fm'))
    ap.add_argument('--release', help='каталог выпуска (по умолчанию release/ в клоне FM)')
    a = ap.parse_args()
    fm = a.fm
    rel = a.release or os.path.join(fm, 'release')
    tools = os.path.join(fm, 'tools')
    os.makedirs(OUT, exist_ok=True)
    shutil.copy(os.path.join(fm, 'base', 't72', 'os-t72hx.rom'), os.path.join(OUT, 'os-t72hx.rom'))
    shutil.copy(os.path.join(rel, 'fm-t72hx.edd'), os.path.join(OUT, 'c.edd'))
    shutil.copy(os.path.join(rel, 'fm-t72hx.fdd'), os.path.join(OUT, 'a.fdd'))

    shutil.copy(os.path.join(fm, 'base', 'rds310.rom'), os.path.join(OUT, 'os-rds.rom'))
    shutil.copy(os.path.join(rel, 'fm-rds.edd'), os.path.join(OUT, 'c-rds.edd'))
    shutil.copy(os.path.join(rel, 'fm-rds.fdd'), os.path.join(OUT, 'a-rds.fdd'))

    d = os.path.join(OUT, 'd.edd')
    if os.path.exists(d):
        os.remove(d)
    run(os.path.join(tools, 'kdimg.py'), 'format', d)
    b = os.path.join(OUT, 'b.fdd')
    if os.path.exists(b):
        os.remove(b)
    run(os.path.join(tools, 'cpmimg.py'), '--geom', 'fdd', 'create', b)

    with tempfile.TemporaryDirectory() as tmp:
        zipfile.ZipFile(os.path.join(rel, 'fm-t72hx.zip')).extractall(tmp)
        kit = os.path.join(tmp, 'fm-t72hx')
        files = {}
        for n, t in TEXTS.items():
            p = os.path.join(tmp, n)
            open(p, 'wb').write(cpm_text(t))
            files[n] = p
        # README выпуска - в КОИ-8 и с латинским именем
        readme = open(os.path.join(kit, 'README.txt'), encoding='utf-8').read().replace('\r\n', '\n').replace('ё', 'е').replace('Ё', 'Е')
        p = os.path.join(tmp, 'README.TXT')
        open(p, 'wb').write(cpm_text(readme))
        files['README.TXT'] = p
        mk = os.path.join(tools, 'mkhdd.py')
        h = os.path.join(OUT, 'hdd.hdd')
        if os.path.exists(h):
            os.remove(h)
        run(mk, 'create', h, '--disks', 5)
        soft = [os.path.join(HERE, 'soft', n) for n in sorted(os.listdir(os.path.join(HERE, 'soft')))]
        game = os.path.join(tmp, 'GAME.COM')
        run(os.path.join(tools, 'asm8080.py'), os.path.join(HERE, 'tools', 'game.asm'), '-o', game)
        disks = [
            ('ДОКУМЕНТЫ', [files['README.TXT'], os.path.join(kit, 'FM.HLP'), files['HELLO.TXT'], files['LINES.TXT']]),
            ('FM 1.1.1', [os.path.join(kit, n) for n in
                             ('FM.COM', 'FM.OVL', 'FM.HLP', 'FM.MNU', 'FM.EXT', 'FM.ZGR')]),
            ('GAMES', [game]),
            ('ПУСТАЯ', []),
            ('СОФТ', soft),
        ]
        for i, (label, ps) in enumerate(disks, 1):
            for p in ps:
                run(mk, 'put', h, i, p)
            run(mk, 'label', h, i, label)
        for i, m in MENUS.items():
            for n, s in m.items():
                p = os.path.join(tmp, '%d-%s' % (i, n))
                open(p, 'wb').write(cpm_text(s))
                run(mk, 'put', h, i, p, n)
    for n in sorted(os.listdir(OUT)):
        print('%-14s %9d' % (n, os.path.getsize(os.path.join(OUT, n))))


if __name__ == '__main__':
    main()
