// Library screen.
// Sections: LIBRARY
import { addMove, getPackages, openingName, parseTrees, savePackage, writePgn } from './data.js';
import { pieceUrl } from './board.js';

/* ==================== LIBRARY ==================== */
// Library screen: package grid, create/edit dialog, move-tree editor, game archive.

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};
const knight = color => pieceUrl(color[0] + 'N');

// Shrink uploads so the synced Gist stays small
async function toDataUrl(file) {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, 320 / Math.max(img.width, img.height));
  const canvas = el('canvas', { width: img.width * scale, height: img.height * scale });
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.8);
}

export function initLibrary({ Chess, db, drawBoard, openReview, onChange }) {
  let pkg = null, roots = [], node = null, sel = null, editing = null;

  /* ---------- Package grid ---------- */
  async function grid() {
    const want = $('pkgFilter').value;
    const list = (await getPackages(db)).filter(p => !want || p.color === want);
    $('grid').replaceChildren(...list.map(p => {
      const img = el('img', { src: p.imageUrl || knight(p.color), alt: '' });
      if (!p.imageUrl) img.dataset.piece = p.color[0] + 'N'; // follows the piece set
      img.onerror = () => { img.onerror = null; img.src = knight(p.color); };
      const body = el('button', { onclick: () => openEditor(p) }, img,
        el('b', { textContent: p.title }),
        el('small', { textContent: `${p.color === 'white' ? 'White' : 'Black'} · ${p.description}` }));
      const box = el('input', { type: 'checkbox', checked: p.isActive, title: 'Use in Study and Practice' });
      box.setAttribute('aria-label', `Use ${p.title} in Study and Practice`);
      box.onchange = async () => {
        await savePackage(db, { ...p, isActive: box.checked });
        onChange(); grid();
      };
      return el('div', { className: p.isActive ? 'card' : 'card off' }, body, box);
    }));
  }

  /* ---------- Create / edit dialog ---------- */
  function openForm(p) {
    editing = p;
    $('pkgForm').reset();
    $('pTitle').value = p?.title ?? '';
    $('pColor').value = p?.color ?? 'white';
    $('pDesc').value = p?.description ?? '';
    $('pUrl').value = p?.imageUrl.startsWith('http') ? p.imageUrl : '';
    $('pDelete').hidden = !p;
    $('pkgDialog').showModal();
  }
  $('newPkg').onclick = () => openForm(null);
  $('pCancel').onclick = () => $('pkgDialog').close();
  $('pkgForm').onsubmit = async e => {
    e.preventDefault();
    const file = $('pFile').files[0];
    let imageUrl = $('pUrl').value.trim() || editing?.imageUrl || '';
    try { if (file) imageUrl = await toDataUrl(file); }
    catch { $('pError').textContent = 'That image could not be read.'; return; }
    const saved = { id: crypto.randomUUID(), isActive: true, lines: [], ...editing,
      title: $('pTitle').value.trim(), color: $('pColor').value,
      description: $('pDesc').value.trim(), imageUrl };
    await savePackage(db, saved);
    $('pkgDialog').close();
    onChange(); await grid();
    if (!editing) openEditor(saved);
    else if (pkg?.id === saved.id) { pkg = saved; $('edTitle').textContent = saved.title; show(); }
  };
  $('pDelete').onclick = async () => {
    if ($('pDelete').dataset.sure !== editing.id) { // two taps to delete
      $('pDelete').dataset.sure = editing.id;
      $('pError').textContent = 'Tap Delete again to confirm.';
      return;
    }
    await savePackage(db, { ...editing, deleted: true });
    $('pkgDialog').close(); $('editor').hidden = true;
    onChange(); grid();
  };

  /* ---------- Move-tree editor ---------- */
  function openEditor(p) {
    pkg = p;
    roots = (p.lines.length ? p.lines : ['']).map(pgn => parseTrees(Chess, pgn)[0]);
    $('editor').hidden = false;
    $('edTitle').textContent = p.title;
    $('edMsg').textContent = '';
    listChapters(0);
    $('editor').scrollIntoView({ behavior: 'smooth' });
  }
  function listChapters(i) {
    $('edChapter').replaceChildren(...roots.map((r, n) =>
      new Option(r.headers.join(' ').match(/Event "([^"]+)/)?.[1] ?? `Line set ${n + 1}`, n)));
    $('edChapter').value = i;
    node = roots[i]; sel = null; show();
  }
  function show() {
    drawBoard($('edBoard'), new Chess(node.fen), pkg.color[0], sel, {}, (sq, hints, promotion) => {
      if (hints.includes(sq)) { node = addMove(Chess, node, { from: sel, to: sq, promotion }); sel = null; }
      else sel = sel !== sq && new Chess(node.fen).get(sq) ? sq : null; // same piece or empty square deselects
      show();
    }, node.parent ? node : null);
    const path = [];
    for (let n = node; n.parent; n = n.parent) path.unshift(n.san);
    const steps = [];
    for (let n = node; n.parent; n = n.parent) steps.unshift(n);
    $('edOpening').textContent = openingName(steps);
    $('edPath').textContent = path.join(' ') || 'Start position. Make moves on the board to add them.';
    $('edKids').replaceChildren(...node.kids.map((k, i) => el('button', {
      textContent: `${k.san} (${i ? 'side' : 'main'}) ${k.name ?? ''}`,
      onclick: () => { node = k; sel = null; show(); } })));
    $('opName').value = node.name ?? '';
    $('opNote').value = node.note ?? '';
  }
  const note = t => { $('edMsg').textContent = t; };
  $('edDetails').onclick = () => openForm(pkg);
  $('edChapter').onchange = () => { node = roots[$('edChapter').value]; sel = null; show(); };
  $('edBack').onclick = () => { node = node.parent ?? node; sel = null; show(); };
  $('opName').onchange = () => { node.name = $('opName').value.trim(); show(); };
  $('opNote').onchange = () => { node.note = $('opNote').value.trim(); };
  $('edMain').onclick = () => {
    const kids = node.parent?.kids;
    if (!kids) return;
    kids.splice(kids.indexOf(node), 1); kids.unshift(node);
    note('Now the main line. Save to keep it.');
  };
  $('edDelete').onclick = () => {
    if (!node.parent) return;
    const dead = node; node = dead.parent;
    node.kids.splice(node.kids.indexOf(dead), 1); show();
    note('Deleted. Save to keep the change.');
  };
  $('import').onclick = () => {
    try {
      const added = parseTrees(Chess, $('pgn').value.trim()).filter(r => r.kids.length);
      if (!added.length) throw new Error('no moves found');
      roots = [...roots.filter(r => r.kids.length), ...added];
      $('pgn').value = '';
      listChapters(roots.length - added.length);
      note('Imported. Save to keep it.');
    } catch (e) { note(`Could not import: ${e.message}`); }
  };
  $('edSave').onclick = async () => {
    pkg = { ...pkg, lines: roots.filter(r => r.kids.length).map(r => writePgn([r])) };
    await savePackage(db, pkg);
    note('Saved.');
    onChange(); grid();
  };

  /* ---------- Game archive ---------- */
  let selected = null; // game open in the review above

  async function archive() {
    const want = $('fColor').value, res = $('fResult').value, q = $('fText').value.toLowerCase();
    const games = (await db.games.orderBy('date').reverse().toArray()).map(g => {
      const c = new Chess(); c.loadPgn(g.pgn);
      const result = g.result ? (g.result === '1/2-1/2' ? 'Draw' : (g.result === '1-0') === (g.color === 'w') ? 'Win' : 'Loss')
        : c.isCheckmate() ? (c.turn() === g.color ? 'Loss' : 'Win') : c.isDraw() ? 'Draw' : 'Unfinished';
      return { ...g, result, start: c.history().slice(0, 8).join(' ') };
    }).filter(g => (!want || g.color === want) && (!res || g.result === res) &&
      `${g.date.slice(0, 10)} ${g.elo} ${g.pgn}`.toLowerCase().includes(q));
    const reviews = await db.reviews.bulkGet(games.map(g => g.id));
    $('games').replaceChildren(...games.map((g, i) => el('button', {
      textContent: `${new Date(g.date).toLocaleDateString()} · ${g.color === 'w' ? 'White' : 'Black'} vs ${g.bot ?? 'Bot'} (${g.elo}) · ${g.result}${g.reason ? ` by ${g.reason.toLowerCase()}` : ''}` +
        `${reviews[i] ? ` · ${reviews[i].accuracy[g.color] ?? reviews[i].accuracy}%` : ''} · ${g.start}`,
      className: g.id === selected ? 'selected' : '', onclick: () => openReview(g) })));
    if (!games.length) $('games').textContent = 'No games match.';
  }
  for (const id of ['fColor', 'fResult', 'fText']) $(id).oninput = archive;
  $('pkgFilter').onchange = grid;

  return { select: id => { selected = id; }, open: async () => { $('editor').hidden = true; await grid(); await archive(); } };
}
