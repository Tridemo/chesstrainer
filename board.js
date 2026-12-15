// The chessboard used on every screen: squares, coordinates, last-move tint,
// promotion picker and right-click arrows/highlights.
import { pieceUrl } from './settings.js?v=10';

const piece = code => { const i = new Image(); i.alt = ''; i.dataset.piece = code; i.src = pieceUrl(code); return i; };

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
