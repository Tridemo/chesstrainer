// Appearance settings and the chessboard.
// Sections: SETTINGS, BOARD

/* ==================== SETTINGS ==================== */
// Appearance, board and piece settings. Saved in localStorage (ct_settings) and synced.
// To add a preset, add one entry to the matching list.
const THEMES = { slate: ['Dark Slate', '#16212b'], gray: ['Dark Gray', '#222326'], blue: ['Dark Blue', '#0f1c38'],
  green: ['Dark Green', '#12261c'], light: ['Light', '#f4f6f8'], walnut: ['Walnut', '#33221a'],
  oak: ['Oak', '#d8b98a'], mahogany: ['Mahogany', '#3a1714'] };
const ACCENTS = { Gold: '#d9b566', Orange: '#f28c28', Blue: '#3b82f6', Green: '#35a85a', Purple: '#8b5cf6',
  Red: '#e5484d', Pink: '#ec4899', Cyan: '#14b8c4' };
const FONTS = ['Sora', 'Inter', 'Merriweather', 'JetBrains Mono', 'Atkinson Hyperlegible'];
const BOARDS = { wood: ['Classic Wood', '#e8d5b0', '#a97e5c'], green: ['Tournament Green', '#eeeed2', '#5f8244'],
  blue: ['Blue/Gray', '#dee3e6', '#6d8796'], walnut: ['Walnut', '#d9bc94', '#6e4a32'] };
const PIECES = { cburnett: 'Standard (Cburnett)', california: 'Modern (California)', merida: 'Classic (Merida)' };
const DEFAULTS = { theme: 'slate', bg: '#16212b', accent: '#d9b566', font: 'Sora', board: 'wood',
  light: '#e8d5b0', dark: '#a97e5c', pieces: 'cburnett' };
const settings = { ...DEFAULTS };

const pieceSetUrl = (set, code) => `https://raw.githubusercontent.com/lichess-org/lila/master/public/piece/${set}/${code}.svg`;
export const pieceUrl = code => pieceSetUrl(settings.pieces, code); // code is e.g. 'wN'

// Black or white text, whichever reads better on the color
const textOn = hex => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 140 ? '#17212b' : '#eef2f4';
};

function apply() {
  const root = document.documentElement.style;
  const bg = settings.theme === 'custom' ? settings.bg : (THEMES[settings.theme] ?? THEMES.slate)[1];
  const [light, dark] = settings.board === 'custom' ? [settings.light, settings.dark]
    : (BOARDS[settings.board] ?? BOARDS.wood).slice(1);
  const text = textOn(bg);
  // --panel, --line and --dim are mixed from these in styles.css. --brass is the accent
  for (const [k, v] of Object.entries({ bg, text, brass: settings.accent, 'on-accent': textOn(settings.accent),
    light, dark, font: `'${settings.font}'` })) root.setProperty('--' + k, v);
  root.colorScheme = text === '#17212b' ? 'light' : 'dark';
  for (const img of document.querySelectorAll('img[data-piece]')) img.src = pieceUrl(img.dataset.piece);
}

function change(patch) {
  Object.assign(settings, patch);
  try { localStorage.setItem('ct_settings', JSON.stringify(settings)); } catch {}
  apply(); render();
  dispatchEvent(new Event('ct-prefs')); // tells sync.js
}

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const choice = (active, label, patch, ...preview) => {
  const b = el('button', { className: 'choice' + (active ? ' on' : ''), onclick: () => change(patch) }, ...preview, el('span', { textContent: label }));
  b.setAttribute('aria-pressed', active);
  return b;
};
const box = (className, style) => { const e = el('i', { className }); e.style.cssText = style; return e; };
function picker(label, value, patch) {
  const input = el('input', { type: 'color', value });
  input.onchange = () => change(patch(input.value));
  return el('label', { className: 'choice' }, input, el('span', { textContent: label }));
}

// Draws the preview cards on the Settings screen
function render() {
  const $ = id => document.getElementById(id), s = settings;
  $('set-theme').replaceChildren(...Object.entries(THEMES).map(([id, [name, bg]]) => {
    const sw = box('swatch', `background:${bg};color:${textOn(bg)}`); sw.textContent = 'Aa';
    return choice(s.theme === id, name, { theme: id }, sw);
  }), picker('Custom', s.bg, v => ({ theme: 'custom', bg: v })));
  $('set-accent').replaceChildren(...Object.entries(ACCENTS).map(([name, c]) =>
    choice(s.accent === c, name, { accent: c }, box('dot', `background:${c}`))), picker('Custom', s.accent, v => ({ accent: v })));
  $('set-font').replaceChildren(...FONTS.map(f => {
    const b = choice(s.font === f, f, { font: f }, el('em', { textContent: 'The quick brown fox jumps' }));
    b.style.fontFamily = `'${f}'`;
    return b;
  }));
  $('set-board').replaceChildren(...Object.entries(BOARDS).map(([id, [name, l, d]]) =>
    choice(s.board === id, name, { board: id }, box('mini', `background:conic-gradient(${d} 25%,${l} 0 50%,${d} 0 75%,${l} 0)`))),
    picker('Custom light', s.light, v => ({ board: 'custom', light: v, dark: getComputedStyle(document.documentElement).getPropertyValue('--dark').trim() })),
    picker('Custom dark', s.dark, v => ({ board: 'custom', dark: v, light: getComputedStyle(document.documentElement).getPropertyValue('--light').trim() })));
  $('set-pieces').replaceChildren(...Object.entries(PIECES).map(([id, name]) =>
    choice(s.pieces === id, name, { pieces: id }, el('span', { className: 'samples' },
      ...['wK', 'bQ', 'wN'].map(code => el('img', { src: pieceSetUrl(id, code), alt: code }))))));
}

for (const tab of document.querySelectorAll('[data-tab]'))
  tab.onclick = () => {
    for (const t of document.querySelectorAll('[data-tab]')) t.setAttribute('aria-selected', t === tab);
    for (const pane of document.querySelectorAll('[data-pane]')) pane.hidden = pane.dataset.pane !== tab.dataset.tab;
  };

// Read saved settings (at startup and after a sync)
export function reloadSettings() {
  try { Object.assign(settings, DEFAULTS, JSON.parse(localStorage.getItem('ct_settings'))); } catch {}
  settings.theme = { parchment: 'oak', contrast: 'gray' }[settings.theme] ?? settings.theme; // old names
  apply(); render();
}
reloadSettings();

/* ==================== BOARD ==================== */
// The chessboard used on every screen: squares, coordinates, last-move tint,
// promotion picker and right-click arrows/highlights.

const piece = code => { const i = new Image(); i.alt = ''; i.draggable = false; i.dataset.piece = code; i.src = pieceUrl(code); return i; };

// Board position (0-8) of a square's center, for the side at the bottom
const center = (sq, me) => {
  const f = sq.charCodeAt(0) - 97, r = +sq[1] - 1;
  return me === 'w' ? [f + .5, 7.5 - r] : [7.5 - f, r + .5];
};

/* ---------- Right-click annotations ---------- */
function annotate(el) {
  el.querySelector('.notes')?.remove();
  for (const b of el.querySelectorAll('[data-sq]')) b.classList.toggle('noted', el.marks.has(b.dataset.sq));
  const shapes = [...el.arrows].map(key => {
    const [from, to] = key.split('-'), a = center(from, el.me), b = center(to, el.me);
    const dx = Math.abs(b[0] - a[0]), dy = Math.abs(b[1] - a[1]);
    // Knight moves bend: long leg first, then the short one
    const corner = dx * dy === 2 ? (dx === 2 ? [b[0], a[1]] : [a[0], b[1]]) : a;
    const ang = Math.atan2(b[1] - corner[1], b[0] - corner[0]), cos = Math.cos(ang), sin = Math.sin(ang);
    const tip = w => `${b[0] - .4 * cos + w * sin},${b[1] - .4 * sin - w * cos}`;
    return `<polyline points="${a} ${corner} ${b[0] - .35 * cos},${b[1] - .35 * sin}"/><polygon points="${b} ${tip(.28)} ${tip(-.28)}"/>`;
  });
  if (shapes.length) el.insertAdjacentHTML('beforeend', `<svg class="notes" viewBox="0 0 8 8">${shapes.join('')}</svg>`);
}

function listen(el) {
  el.arrows = new Set(); el.marks = new Set();
  let start = null;
  const square = e => e.target.closest?.('[data-sq]')?.dataset.sq;
  const toggle = (set, v) => { set.has(v) ? set.delete(v) : set.add(v); };
  el.addEventListener('contextmenu', e => e.preventDefault());
  el.addEventListener('pointerdown', e => {
    if (e.button === 2) start = square(e);
    else { el.arrows.clear(); el.marks.clear(); annotate(el); }
  });
  el.addEventListener('pointerup', e => {
    const end = square(e);
    if (e.button !== 2 || !start || !end) return;
    start === end ? toggle(el.marks, end) : toggle(el.arrows, `${start}-${end}`);
    start = null;
    annotate(el);
  });
}

/* ---------- Drag and drop ----------
   Dragging selects the piece (like a click), shows it under the pointer, and a drop on a
   legal square clicks that square, so promotion and move checking stay in one place. */
let drag = null;
function startDrag(e) {
  const b = e.target.closest?.('[data-sq]'), img = b?.querySelector('img');
  const board = b?.parentElement;
  if (e.button !== 0 || !img || board.querySelector('.promo') || img.dataset.piece[0] !== board.turn) return;
  drag = { board, from: b.dataset.sq, x: e.clientX, y: e.clientY, ghost: null };
}
function moveDrag(e) {
  if (!drag) return;
  if (!drag.ghost) {
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return; // still a click
    const at = () => drag.board.querySelector(`[data-sq="${drag.from}"]`);
    if (!at().classList.contains('sel')) at().click(); // select it (the board redraws)
    if (!at().classList.contains('sel')) { drag = null; return; } // not allowed to move now
    const img = at().querySelector('img');
    drag.ghost = img.cloneNode();
    drag.ghost.className = 'ghost';
    drag.ghost.style.width = at().offsetWidth + 'px';
    img.style.opacity = '.3';
    document.body.append(drag.ghost);
  }
  const g = drag.ghost;
  g.style.left = e.clientX - g.offsetWidth / 2 + 'px';
  g.style.top = e.clientY - g.offsetWidth / 2 + 'px';
}
function endDrag(e) {
  if (!drag) return;
  const { board, from, ghost } = drag;
  drag = null;
  if (!ghost) return;
  ghost.remove();
  const target = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-sq]');
  if (target && board.contains(target) && target.classList.contains('hint')) target.click(); // legal drop
  else board.querySelector(`[data-sq="${from}"] img`)?.style.removeProperty('opacity'); // back to its square
}
addEventListener('pointerdown', startDrag);
addEventListener('pointermove', moveDrag);
addEventListener('pointerup', endDrag);
addEventListener('pointercancel', endDrag);
// Escape closes the promotion picker, or deselects by clicking the selected piece again
addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  const promo = document.querySelector('.board .promo');
  if (promo) promo.remove(); else document.querySelector('.board [data-sq].sel')?.click();
});

/* ---------- Promotion picker ---------- */
function choosePromotion(el, sq, color, pick) {
  const [x, y] = center(sq, el.me);
  const cover = document.createElement('div'), menu = document.createElement('div');
  cover.className = 'promo';
  menu.style.left = (x - .5) * 12.5 + '%';
  menu.style[y < 4 ? 'top' : 'bottom'] = '0';
  for (const [p, name] of [['q', 'Queen'], ['r', 'Rook'], ['b', 'Bishop'], ['n', 'Knight'], ['', 'Cancel']]) {
    const b = document.createElement('button');
    b.setAttribute('aria-label', name);
    b.append(p ? piece(color + p.toUpperCase()) : '✕');
    b.onclick = () => { cover.remove(); if (p) pick(p); };
    menu.append(b);
  }
  cover.onclick = e => { if (e.target === cover) cover.remove(); };
  cover.append(menu);
  el.append(cover);
}

/* ---------- Drawing ----------
   onClick(square, legalTargets, promotionPiece). `last` is {from,to} of the latest move. */
export function drawBoard(el, chess, me, sel, marks, onClick, last = chess.history({ verbose: true }).at(-1)) {
  if (!el.arrows) listen(el);
  if (el.fen !== chess.fen()) { el.arrows.clear(); el.marks.clear(); el.fen = chess.fen(); } // a move clears drawings
  el.me = me;
  el.turn = chess.turn(); // drag and drop only starts on the side to move
  const files = [...'abcdefgh'], ranks = [8, 7, 6, 5, 4, 3, 2, 1];
  if (me === 'b') { files.reverse(); ranks.reverse(); }
  const hints = sel ? chess.moves({ square: sel, verbose: true }).map(m => m.to) : [];
  el.replaceChildren(...ranks.flatMap(r => files.map(f => {
    const sq = f + r, p = chess.get(sq), b = document.createElement('button');
    b.dataset.sq = sq;
    b.className = [('abcdefgh'.indexOf(f) + r) % 2 ? 'd' : '', last?.from === sq || last?.to === sq ? 'last' : '',
      sq === sel ? 'sel' : '', hints.includes(sq) ? 'hint' : '', marks[sq] ?? ''].join(' ');
    b.setAttribute('aria-label', sq + (p ? ` ${p.color === 'w' ? 'white' : 'black'} ${p.type}` : ''));
    if (p) b.append(piece(p.color + p.type.toUpperCase()));
    // Coordinates follow the view: files and ranks are already reversed for Black
    const label = (cls, text) => {
      const s = Object.assign(document.createElement('span'), { className: 'coord ' + cls, textContent: text });
      s.setAttribute('aria-hidden', 'true');
      b.append(s);
    };
    if (f === files[0]) label('rank', r);
    if (r === ranks[7]) label('file', f);
    b.onclick = () => {
      const moving = sel && chess.get(sel);
      if (moving?.type === 'p' && hints.includes(sq) && /[18]$/.test(sq))
        choosePromotion(el, sq, moving.color, p => onClick(sq, hints, p));
      else onClick(sq, hints, 'q');
    };
    return b;
  })));
  annotate(el);
}
