// Review screen: eval bar and graph, badges, best-move arrow, move list, Retry.
import { LABELS, winPct } from './review.js?v=10';
import { openingName } from './openings.js?v=10';

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const chip = label => { const s = el('b', { className: 'chip', textContent: LABELS[label][0], title: label }); s.style.background = LABELS[label][1]; return s; };

export function initGameView({ Chess, drawBoard, getNames }) {
  let data = null, me = 'w', ply = 0, mode = 'view', sel = null; // ply 0 = start position

  function arrow({ from, to }) {
    const at = sq => {
      const f = sq.charCodeAt(0) - 97, r = +sq[1] - 1;
      return me === 'w' ? [f + .5, 7.5 - r] : [7.5 - f, r + .5];
    };
    const [x1, y1] = at(from), [x2, y2] = at(to), a = Math.atan2(y2 - y1, x2 - x1);
    const tip = (d, w) => `${x2 - d * Math.cos(a) + w * Math.sin(a)},${y2 - d * Math.sin(a) - w * Math.cos(a)}`;
    $('board').insertAdjacentHTML('beforeend', `<svg class="arrow" viewBox="0 0 8 8"><line x1="${x1}" y1="${y1}" x2="${x2 - .3 * Math.cos(a)}" y2="${y2 - .3 * Math.sin(a)}"/><polygon points="${x2},${y2} ${tip(.4, .28)} ${tip(.4, -.28)}"/></svg>`);
  }

  function draw() {
    const m = data.moves[ply - 1], before = mode !== 'view';
    const chess = new Chess(!m ? data.moves[0].fen : before ? m.fen : m.after);
    drawBoard($('board'), chess, me, sel, {}, (sq, hints, promotion) => {
      if (mode !== 'retry') return;
      if (!hints.includes(sq)) { sel = chess.get(sq)?.color === m.color ? sq : null; return draw(); }
      const ok = sel === m.best.from && sq === m.best.to && (!m.best.promotion || promotion === m.best.promotion);
      sel = null;
      if (ok) mode = 'best';
      draw();
      $('coach').textContent = ok ? 'Correct! That is the best move.' : 'Not quite. Try again.';
    }, (before ? data.moves[ply - 2] : m) ?? null); // tint the last move shown
    const bad = m && ['Inaccuracy', 'Mistake', 'Blunder'].includes(m.label);
    if (m && !before) $('board').querySelector(`[aria-label^="${m.to}"]`)?.append(chip(m.label));
    if (m?.best && (mode === 'best' || (mode === 'view' && bad))) arrow(m.best);
    // Evaluation bar, coach card, list and graph marker
    const pct = m ? winPct(m.cp) : 53;
    $('evalbar').classList.toggle('flip', me === 'b');
    $('evalbar').firstElementChild.style.height = pct + '%';
    $('evalbar').title = !m ? 'Start' : m.mate != null ? `Mate` : `${(m.cp / 100).toFixed(1)}`;
    $('coach').textContent = mode === 'retry' ? `Find the best move for ${m.color === 'w' ? 'White' : 'Black'}.`
      : m ? `${m.number}${m.color === 'w' ? '.' : '...'} ${m.san} · ${m.label}. ${m.text}` : 'Step through the game, or tap the graph.';
    $('showBest').disabled = $('retry').disabled = !bad;
    $('playName').textContent = openingName(data.moves.slice(0, ply).map(x => ({ fen: x.after })), getNames());
    [...$('list').children].forEach((b, i) => b.classList.toggle('on', i === ply - 1));
    $('cursor')?.setAttribute('x1', ply); $('cursor')?.setAttribute('x2', ply);
  }

  function go(n) { ply = Math.max(0, Math.min(data.moves.length, n)); mode = 'view'; sel = null; draw(); }

  function summary() {
    const n = data.moves.length;
    const card = c => el('div', { className: 'acc' }, el('small', { textContent: c === 'w' ? 'White' : 'Black' }), el('b', { textContent: data.accuracy[c] + '%' }));
    const count = (l, c) => data.moves.filter(m => m.color === c && m.label === l).length;
    const table = el('table', {}, el('tr', {}, el('th', { textContent: 'Move' }), el('th', { textContent: 'White' }), el('th', { textContent: 'Black' })),
      ...Object.keys(LABELS).map(l => el('tr', {}, el('td', {}, chip(l), ' ' + l), el('td', { textContent: count(l, 'w') }), el('td', { textContent: count(l, 'b') }))));
    $('summary').replaceChildren(el('div', { className: 'row' }, card('w'), card('b')), table);
    const pts = [53, ...data.moves.map(m => winPct(m.cp))].map((p, i) => `${i},${100 - p}`).join(' ');
    $('graph').innerHTML = `<svg viewBox="0 0 ${n} 100" preserveAspectRatio="none"><polygon points="0,100 ${pts} ${n},100"/><line class="mid" x1="0" x2="${n}" y1="50" y2="50"/><line id="cursor" y1="0" y2="100"/></svg>`;
    $('graph').onclick = e => { const r = $('graph').getBoundingClientRect(); go(Math.round((e.clientX - r.left) / r.width * n)); };
    $('list').replaceChildren(...data.moves.map((m, i) => el('button', { onclick: () => go(i + 1) },
      `${m.number}${m.color === 'w' ? '.' : '...'} ${m.san} `, chip(m.label))));
  }

  $('first').onclick = () => go(0);
  $('prev').onclick = () => go(ply - 1);
  $('next').onclick = () => go(ply + 1);
  $('last').onclick = () => go(data.moves.length);
  $('showBest').onclick = () => { mode = 'best'; sel = null; draw(); };
  $('retry').onclick = () => { mode = 'retry'; sel = null; draw(); };
  const toggle = on => { for (const id of ['review', 'evalbar']) $(id).hidden = !on; $('moves').hidden = on; $('back').parentElement.hidden = on; };

  return {
    get active() { return !!data; },
    show(review, color) { data = review; me = color; toggle(true); summary(); go(0); },
    close() { data = null; toggle(false); $('list').replaceChildren(); },
  };
}
