// Винчестер сайта из кусков data/lib: дискета скачивается, когда к ней обратились в первый раз.
// meta.bin (сразу): заголовок винчестера, каталоги и метки всех дискет, системные дорожки их образов;
// NNNN.bin: файловая область дискеты (1568 секторов), сжатая deflate. Собирает tools/mklib.py.
const SEC = 512, FIRST = 82, SPD = 1570, FILES = 1568, CAT = 10;

// deflate без заголовка (RFC 1951): чтение диска ядром синхронное, а DecompressionStream - нет
const LB = [3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258];
const LX = [0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0];
const DB = [1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577];
const DX = [0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13];
const ORD = [16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15];
function huff(lens) {
  const count = new Uint16Array(16), offs = new Uint16Array(16), sym = new Uint16Array(lens.length);
  for (const l of lens) count[l]++;
  count[0] = 0;
  for (let i = 1; i < 16; i++) offs[i] = offs[i - 1] + count[i - 1];
  lens.forEach((l, i) => { if (l) sym[offs[l]++] = i; });
  return { count, sym };
}
const FIXL = huff([...Array(288).keys()].map((i) => (i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8)));
const FIXD = huff(Array(30).fill(5));
export function inflate(src, size) {
  const out = new Uint8Array(size);
  let ip = 0, op = 0, bb = 0, bn = 0;
  const bits = (n) => {
    while (bn < n) { if (ip >= src.length) throw new Error('дискета: данные оборваны'); bb |= src[ip++] << bn; bn += 8; }
    const v = bb & ((1 << n) - 1); bb >>>= n; bn -= n; return v;
  };
  const code = (h) => {
    let c = 0, first = 0, index = 0;
    for (let l = 1; l < 16; l++) {
      c |= bits(1);
      const n = h.count[l];
      if (c - n < first) return h.sym[index + c - first];
      index += n; first = (first + n) << 1; c <<= 1;
    }
    throw new Error('дискета: данные испорчены');
  };
  for (let end = 0; !end;) {
    end = bits(1);
    const type = bits(2);
    if (type === 0) {
      bb = bn = 0;
      const n = src[ip] | src[ip + 1] << 8; ip += 4;
      out.set(src.subarray(ip, ip + n), op); ip += n; op += n;
      continue;
    }
    if (type === 3) throw new Error('дискета: данные испорчены');
    let hl = FIXL, hd = FIXD;
    if (type === 2) {
      const nl = bits(5) + 257, nd = bits(5) + 1, nc = bits(4) + 4, cl = Array(19).fill(0), lens = [];
      for (let i = 0; i < nc; i++) cl[ORD[i]] = bits(3);
      const hc = huff(cl);
      while (lens.length < nl + nd) {
        const s = code(hc);
        if (s < 16) { lens.push(s); continue; }
        const v = s === 16 ? lens[lens.length - 1] : 0;
        for (let n = s === 16 ? 3 + bits(2) : s === 17 ? 3 + bits(3) : 11 + bits(7); n; n--) lens.push(v);
      }
      hl = huff(lens.slice(0, nl)); hd = huff(lens.slice(nl));
    }
    for (;;) {
      let s = code(hl);
      if (s < 256) { out[op++] = s; continue; }
      if (s === 256) break;
      s -= 257;
      const len = LB[s] + bits(LX[s]), d = code(hd), dist = DB[d] + bits(DX[d]);
      if (dist > op || op + len > size) throw new Error('дискета: данные испорчены');
      for (let i = 0; i < len; i++, op++) out[op] = out[op - dist];
    }
  }
  if (op !== size) throw new Error('дискета: не тот размер');
  return out;
}

const hex4 = (n) => n.toString(16).toUpperCase().padStart(4, '0');

export class Library {
  // meta: uint16 число дискет, uint16 число наборов системных дорожек, номер набора каждой дискеты (байт),
  // заголовок (2 сектора), наборы по 40960 байт, по каждой дискете каталог (CAT секторов) и метка (2 сектора)
  constructor(FS, base, q, packed, onload) {
    Object.assign(this, { FS, base, q, onload });
    const size = new DataView(packed.buffer, packed.byteOffset).getUint32(0, true);
    const m = inflate(packed.subarray(4), size), n = this.n = m[0] | m[1] << 8, sets = m[2] | m[3] << 8;
    let p = 4;
    const set = m.subarray(p, p += n), head = m.subarray(p, p += 2 * SEC), sys = m.subarray(p, p += sets * 40960);
    const img = this.img = new Uint8Array((2 + n * SPD + 80) * SEC).fill(0xe5);
    img.set(head, 0); img.set(sys.subarray(set[0] * 40960, (set[0] + 1) * 40960), 2 * SEC);
    this.ready = new Uint8Array(n + 1);
    this.names = [];
    const koi = new TextDecoder('koi8-r'), utf8 = new TextEncoder();
    for (let i = 1; i <= n; i++) {
      const o = this.at(i);
      img.set(m.subarray(p, p += CAT * SEC), o);
      img.set(m.subarray(p, p += 2 * SEC), o + FILES * SEC);
      const l = o + FILES * SEC;
      const label = img[l] === 0x48 && img[l + 1] === 0x44 ? koi.decode(img.subarray(l + 4, l + 36)).trim() : '';
      // .fdd карты - только системные дорожки: файлы ядро берёт с винчестера, когда ставит дискету в дисковод
      // Ядро ищет дискету по месту в списке имён, а имена от 28 байт в него не берёт: длинную метку обрезать.
      let stem = hex4(i) + (label ? '_' + label.replace(/[\/\\:*?"<>|]/g, '_') : '');
      while (utf8.encode(stem).length > 23) stem = stem.slice(0, -1);
      const name = stem + '.fdd';
      FS.writeFile('/sd/fdd/' + name, sys.subarray(set[i - 1] * 40960, (set[i - 1] + 1) * 40960));
      this.names.push(name);
    }
  }
  at(i) { return (FIRST + (i - 1) * SPD) * SEC; }
  url(i) { return this.base + hex4(i) + '.bin' + this.q; }
  fill(i, packed) {
    if (this.ready[i]) return;
    const d = inflate(packed, FILES * SEC), o = this.at(i);
    // каталог уже на месте, и его могли изменить: не трогать
    this.view().set(d.subarray(CAT * SEC), o + CAT * SEC);
    this.ready[i] = 1;
    if (this.onload) this.onload(i);
  }
  view() { return this.node.contents; }
  // место и длина обращения -> дискеты, без которых не обойтись
  need(pos, len) {
    const r = [];
    for (let i = Math.max(1, Math.floor((pos / SEC - FIRST) / SPD) + 1); i <= this.n && this.at(i) < pos + len; i++) {
      const o = this.at(i);
      if (!this.ready[i] && pos < o + FILES * SEC && pos + len > o + CAT * SEC) r.push(i);
    }
    return r;
  }
  ensure(pos, len) { for (const i of this.need(pos, len)) this.fetchSync(i); }
  fetchSync(i) {
    const x = new XMLHttpRequest();
    x.open('GET', this.url(i), false);
    x.overrideMimeType('text/plain; charset=x-user-defined');
    x.send();
    if (x.status !== 200) throw new Error('дискета ' + hex4(i) + ': ' + x.status);
    const t = x.responseText, b = new Uint8Array(t.length);
    for (let k = 0; k < t.length; k++) b[k] = t.charCodeAt(k);
    this.fill(i, b);
  }
  async fetch(i) {
    if (this.ready[i]) return;
    const r = await fetch(this.url(i));
    if (!r.ok) throw new Error('дискета ' + hex4(i) + ': ' + r.status);
    this.fill(i, new Uint8Array(await r.arrayBuffer()));
  }
  // весь винчестер: для «скачать образ»
  async all(progress) {
    const todo = [];
    for (let i = 1; i <= this.n; i++) if (!this.ready[i]) todo.push(i);
    let done = 0;
    const worker = async () => { while (todo.length) { await this.fetch(todo.shift()); progress(++done); } };
    await Promise.all([1, 2, 3, 4, 5, 6].map(worker));
  }
  // образ в файловую систему ядра; чтение и запись сначала подгружают дискету
  mount(path) {
    const { FS } = this;
    FS.writeFile(path, this.img, { canOwn: true });
    this.img = null;
    const node = this.node = FS.lookupPath(path).node, ops = node.stream_ops, lib = this;
    const guard = (pos, len) => {
      try { lib.ensure(pos, len); return true; } catch (e) { console.error(e); if (lib.onerror) lib.onerror(e); return false; }
    };
    node.stream_ops = { ...ops,
      read(stream, buffer, offset, length, position) {
        if (!guard(position, length)) throw new FS.ErrnoError(29);      // EIO
        return ops.read(stream, buffer, offset, length, position);
      },
      write(stream, buffer, offset, length, position, canOwn) {
        if (!guard(position, length)) throw new FS.ErrnoError(29);
        return ops.write(stream, buffer, offset, length, position, canOwn);
      },
    };
  }
}
