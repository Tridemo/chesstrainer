// Library: game archive and repertoire editor
import { parseTrees, addMove, writePgn } from './pgn.js';
const $ = id => document.getElementById(id);
const el = (tag, text, onclick) => Object.assign(document.createElement(tag), { textContent: text, onclick });

export function initLibrary({ Chess, db, drawBoard, openReview, onChange }) {
  let roots, rep, node, sel = null;

  async function archive() {
    const want = $('fColor').value, res = $('fResult').value, q = $('fText').value.toLowerCase();
    const games = (await db.games.orderBy('date').reverse().toArray()).map(g => {
      const c = new Chess(); c.loadPgn(g.pgn);
      const result = c.isCheckmate() ? (c.turn() === g.color ? 'Loss' : 'Win') : c.isDraw() ? 'Draw' : 'Unfinished';
      return { ...g, result, start: c.history().slice(0, 8).join(' ') };
    }).filter(g => (!want || g.color === want) && (!res || g.result === res) &&
      `${g.date.slice(0, 10)} ${g.elo} ${g.pgn}`.toLowerCase().includes(q));
    const reviews = await db.reviews.bulkGet(games.map(g => g.id));
    $('games').replaceChildren(...games.map((g, i) => el('button',
      `${new Date(g.date).toLocaleDateString()} · ${g.color === 'w' ? 'White' : 'Black'} vs ${g.elo} · ${g.result}` +
      `${reviews[i] ? ` · ${reviews[i].accuracy}%` : ''} · ${g.start}`, () => openReview(g))));
    if (!games.length) $('games').textContent = 'No games match.';
  }

  async function open() {
    const reps = (await db.repertoires.toArray()).filter(r => !r.deleted);
    $('edRep').replaceChildren(new Option('New White repertoire', 'w'), new Option('New Black repertoire', 'b'),
      ...reps.map(r => new Option(r.name, r.id)));
    if (rep?.id) $('edRep').value = rep.id;
    load(reps);
    await archive();
  }

  function load(reps) {
    const v = $('edRep').value;
    rep = reps.find(r => r.id === v) ?? { color: v, name: '', pgn: '' };
    roots = parseTrees(Chess, rep.pgn);
    $('edName').value = rep.name;
    $('edChapter').replaceChildren(...roots.map((r, i) => new Option(
      r.headers.join(' ').match(/Event "([^"]+)/)?.[1] ?? `Chapter ${i + 1}`, i)));
    node = roots[0]; sel = null; show();
  }

  function show() {
    drawBoard($('edBoard'), new Chess(node.fen), rep.color, sel, {}, (sq, hints) => {
      if (hints.includes(sq)) { node = addMove(Chess, node, { from: sel, to: sq, promotion: 'q' }); sel = null; }
      else sel = sq;
      show();
    });
    const path = [];
    for (let n = node; n.parent; n = n.parent) path.unshift(n.san);
    $('edPath').textContent = path.join(' ') || 'Start position. Make moves on the board to add them.';
    $('edKids').replaceChildren(...node.kids.map((k, i) =>
      el('button', `${k.san} (${i ? 'side' : 'main'})${k.name ? ' ' + k.name : ''}`, () => { node = k; sel = null; show(); })));
    $('opName').value = node.name ?? '';
    $('opNote').value = node.note ?? '';
  }

  $('edRep').onchange = async () => load(await db.repertoires.toArray());
  $('edChapter').onchange = () => { node = roots[$('edChapter').value]; sel = null; show(); };
  $('edBack').onclick = () => { node = node.parent ?? node; sel = null; show(); };
  $('opName').onchange = () => { node.name = $('opName').value.trim(); };
  $('opNote').onchange = () => { node.note = $('opNote').value.trim(); };
  $('edMain').onclick = () => {
    const k = node.parent?.kids;
    if (k) { k.splice(k.indexOf(node), 1); k.unshift(node); $('edMsg').textContent = 'Now the main line. Save to keep it.'; }
  };
  $('edDelete').onclick = () => {
    if (!node.parent) return;
    const dead = node; node = dead.parent;
    node.kids.splice(node.kids.indexOf(dead), 1); show();
    $('edMsg').textContent = 'Deleted. Save to keep the change.';
  };
  $('edSave').onclick = async () => {
    rep = { id: rep.id ?? crypto.randomUUID(), color: rep.color, name: $('edName').value.trim() || 'My repertoire',
      pgn: writePgn(roots), updated: new Date().toISOString() };
    await db.repertoires.put(rep);
    $('edMsg').textContent = 'Saved.';
    onChange(); open();
  };
  for (const id of ['fColor', 'fResult', 'fText']) $(id).oninput = archive;
  return { open };
}
