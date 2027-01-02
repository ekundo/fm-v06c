#!/usr/bin/env python3
"""Винчестер сайта из библиотеки дискет: site/data/lib.

    python3 tools/mklib.py [--lib ~/work/v06lib/out/fdd]

Берёт папку fdd/ карты ComboLite (NNNN_ИМЯ.fdd с номерами подряд и метки .lbl/), ничего в ней не меняет.
  meta.bin   заголовок, каталоги, метки, системные дорожки: страница берёт его сразу (формат - site/lib.js)
  NNNN.bin   файловая область дискеты, deflate: страница берёт её при первом обращении
  c.edd      квазидиск C: выпуска с FM.MNU и FM.EXT дискеты 0001 (c-rds.edd - то же для RDS)
"""
import argparse, glob, os, shutil, struct, subprocess, sys, tempfile, zlib

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(HERE, 'site', 'data')
OUT = os.path.join(DATA, 'lib')
SEC, SYS, FILES, CAT = 512, 40960, 1568, 10


def pack(b):
    c = zlib.compressobj(9, zlib.DEFLATED, -15)
    return c.compress(b) + c.flush()


def put(path, b):
    if not os.path.exists(path) or open(path, 'rb').read() != b:
        open(path, 'wb').write(b)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--lib', default=os.path.expanduser('~/work/v06lib/out/fdd'))
    ap.add_argument('--fm', default=os.path.expanduser('~/src/fm'))
    a = ap.parse_args()
    disks = sorted(glob.glob(os.path.join(a.lib, '*.fdd')))
    assert disks and [int(os.path.basename(p)[:4], 16) for p in disks] == list(range(1, len(disks) + 1)), 'номера не подряд'
    os.makedirs(OUT, exist_ok=True)
    sets, which, tail, total = [], [], b'', 0
    want = {'meta.bin'}
    for i, p in enumerate(disks, 1):
        b = open(p, 'rb').read()
        s = b[:SYS]
        if s not in sets:
            sets.append(s)
        which.append(sets.index(s))
        f = b[SYS:SYS + FILES * SEC].ljust(FILES * SEC, b'\xe5')
        lab = os.path.join(a.lib, '.lbl', os.path.basename(p))
        lab = open(lab, 'rb').read(SEC) if os.path.exists(lab) else b''
        tail += f[:CAT * SEC] + lab.ljust(2 * SEC, b'\xe5')
        z = pack(f)
        total += len(z)
        put(os.path.join(OUT, '%04X.bin' % i), z)
        want.add('%04X.bin' % i)
    assert len(sets) < 256
    head = bytearray(b'\xe5' * (2 * SEC))
    head[0x84:0x86] = struct.pack('<H', len(disks))
    meta = struct.pack('<HH', len(disks), len(sets)) + bytes(which) + bytes(head) + b''.join(sets) + tail
    z = struct.pack('<I', len(meta)) + pack(meta)
    put(os.path.join(OUT, 'meta.bin'), z)
    for n in os.listdir(OUT):
        if n not in want:
            os.remove(os.path.join(OUT, n))
    # меню и ассоциации библиотеки - на C:, откуда стартует FM
    with tempfile.TemporaryDirectory() as tmp:
        raw = os.path.join(tmp, 'raw')
        open(raw, 'wb').write(open(disks[0], 'rb').read())
        cp = os.path.join(a.fm, 'tools', 'cpmimg.py')
        kd = os.path.join(a.fm, 'tools', 'kdimg.py')
        for n in ('FM.MNU', 'FM.EXT'):
            t = os.path.join(tmp, n)
            subprocess.run([sys.executable, cp, '--geom', 'fdd', 'get', raw, n, t], check=True, stdout=subprocess.DEVNULL)
            for e in ('c.edd', 'c-rds.edd'):
                subprocess.run([sys.executable, kd, 'put', os.path.join(DATA, e), t], check=True, stdout=subprocess.DEVNULL)
    print('дискет %d, наборов системных дорожек %d, meta.bin %d, дискеты %d' % (len(disks), len(sets), len(z), total))


if __name__ == '__main__':
    main()
