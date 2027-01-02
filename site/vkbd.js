// Экранная клавиатура Вектора: ряды, надписи и цвета - как OnScreenKeyboard.gd оболочки v06x Godot.
// Клавиша - имя KeyboardEvent.code из keys.js. УС и СС залипают до следующей клавиши.
const TOP = [
  '; 1 2 3 4 5 6 7 8 9 0 - /',
  'Й Ц У К Е Н Г Ш Щ З Х :',
  'УС Ф Ы В А П Р О Л Д Ж Э .',
  'СС Я Ч С М И Т Ь Б Ю , ВК',
  'РУС ТАБ ___ ПС ЗБ'];
const BOT = [
  '+ ! " # ¤ % & \' ( ) ___ = ?',
  'J C U K E N G [ ] Z H *',
  '___ F Y W A P R O L D V \\ >',
  '___ Q ^ S M I T X B @ < ___',
  'LAT ___ ___ ___ _'];
const NUM = ['ВВОД БЛК СБР', 'Ф1 Ф2 Ф3', 'Ф4 Ф5 АР2', '↖ ↑ СТР', '← ↓ →'];
const L = (s) => 'Key' + s;
const CODES = [
  ['Semicolon', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Equal', 'Slash'],
  [L('J'), L('C'), L('U'), L('K'), L('E'), L('N'), L('G'), 'BracketLeft', 'BracketRight', L('Z'), L('H'), 'Quote'],
  ['ControlLeft', L('F'), L('Y'), L('W'), L('A'), L('P'), L('R'), L('O'), L('L'), L('D'), L('V'), 'Backslash', 'Period'],
  ['ShiftLeft', L('Q'), 'Backquote', L('S'), L('M'), L('I'), L('T'), L('X'), L('B'), 'Minus', 'Comma', 'Enter'],
  ['F6', 'Tab', 'Space', 'AltLeft', 'Backspace']];
// ВВОД, БЛК и СБР здесь не нажимаются: сброс машины - F11 и F12, заново с чистых образов - кнопка СБР над экраном
const NUMCODES = [[null, null, null], ['F1', 'F2', 'F3'], ['F4', 'F5', 'Escape'], ['Home', 'ArrowUp', 'End'],
  ['ArrowLeft', 'ArrowDown', 'ArrowRight']];
const LONG = [300, 311, 400, 401, 403, 404];
const GREEN = [402, 50, 51, 52, 252, 200];
const MUSTARD = [150, 151, 152, 250, 251, 352];
const STICKY = ['ControlLeft', 'ShiftLeft'];

export function buildKeyboard(root, press, onUse) {
  const stuck = new Set();
  const els = {};
  const up = (code) => { press(code, false); els[code]?.classList.remove('down'); };
  function key(top, bot, code, id) {
    const b = document.createElement('button');
    b.type = 'button';
    b.tabIndex = -1;
    b.className = 'vk' + (LONG.includes(id) ? ' long brown' : '') + (GREEN.includes(id) ? ' green' : '')
      + (MUSTARD.includes(id) ? ' mustard' : '') + (id === 402 ? ' space' : '');
    b.innerHTML = '<span>' + (top === '___' ? '' : top) + '</span><span>' + (bot === '___' ? '' : bot) + '</span>';
    if (!code) { b.disabled = true; b.title = 'F11 - ВВОД+БЛК, F12 - БЛК+СБР'; return b; }
    els[code] = b;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      b.setPointerCapture(e.pointerId);
      onUse();
      if (STICKY.includes(code)) {
        if (stuck.has(code)) { stuck.delete(code); up(code); } else { stuck.add(code); press(code, true); b.classList.add('down'); }
        return;
      }
      press(code, true); b.classList.add('down');
    });
    const release = () => {
      if (STICKY.includes(code) || !b.classList.contains('down')) return;
      up(code);
      for (const s of stuck) up(s);
      stuck.clear();
    };
    b.addEventListener('pointerup', release);
    b.addEventListener('pointercancel', release);
    return b;
  }
  const main = document.createElement('div'); main.className = 'vk-main';
  const num = document.createElement('div'); num.className = 'vk-num';
  TOP.forEach((t, r) => {
    const tops = t.split(' '), bots = BOT[r].split(' ');
    const row = document.createElement('div'); row.className = 'vk-row' + (r === 1 ? ' shift' : '');
    tops.forEach((s, c) => row.appendChild(key(s, bots[c], CODES[r][c], r * 100 + c)));
    main.appendChild(row);
    const nrow = document.createElement('div'); nrow.className = 'vk-row';
    NUM[r].split(' ').forEach((s, c) => nrow.appendChild(key(s, '', NUMCODES[r][c], r * 100 + 50 + c)));
    num.appendChild(nrow);
  });
  root.append(main, num);
  return () => { for (const c of Object.keys(els)) if (els[c].classList.contains('down')) up(c); stuck.clear(); };
}
