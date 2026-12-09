/* ============================================================
   STUDY: browse and edit chapters, the opening tree, library tools
   ============================================================
   ST = { ch: chapter, path: nodes from the start to where you are,
          line: the full line you opened (for the next-move button), edit: editing on? } */

const studyNode = () => ST.path.length ? ST.path[ST.path.length - 1] : ST.ch.root;   // where you are now

function setStudyPath(path) {
  ST.path = path;
  G = new Chess(studyNode().f);
  BS = { flip: ST.ch.side === 'b' };
  render();
}

function openChapter(id) {
  const chapter = S.chs.find(c => c.id === id);
  view = 'study';
  ST = { ch: chapter, path: [], line: null, edit: false };
  G = new Chess(chapter.root.f);
  BS = { flip: chapter.side === 'b' };
  render();
}

const toggleEdit = () => { ST.edit = !ST.edit; render(); };
const studyPrev = () => { if (ST.path.length) setStudyPath(ST.path.slice(0, -1)); };

function studyNext() {
  const line = ST.line;
  const onLine = line && ST.path.every((n, i) => line[i] === n) && line[ST.path.length];
  const next = onLine || studyNode().ch[0];
  if (next) setStudyPath([...ST.path, next]);
}

// Play a move on the board while studying: follow an existing branch, or (in edit mode) add one
function studyMove(from, to) {
  const move = new Chess(studyNode().f).move({ from, to, promotion: 'q' });
  if (!move) return render();

  let node = studyNode().ch.find(c => c.san === move.san);
  if (!node) {
    if (!ST.edit) {                                         // not in the study: flash a red X
      BS = { flip: ST.ch.side === 'b', wrongX: to };
      render();
      setTimeout(() => { BS.wrongX = null; render(); }, 600);
      return;
    }
    node = addMove(studyNode(), move.san);
    save();
  }
  setStudyPath([...ST.path, node]);
}

/* ---------- studying a line counts on the calendar ---------- */
function logStudiedLine(line) {
  const key = ST.ch.id + '|' + pathText(line);
  const label = ST.ch.name + ' – ' + (lineName(line) || pathText(line).slice(0, 40));
  const today = todayLog();
  today.s[key] = today.s[key] || { n: 0, l: label };
  today.s[key].n++;
  save();
}

function openLine(index) {
  const line = leaves(ST.ch.root)[index];
  ST.line = line;
  logStudiedLine(line);
  setStudyPath([]);
}

function clickTreeNode(index) {
  const item = TREE[index];
  if (!item.node.ch.length && item.path.length) {           // clicked the end of a line
    ST.line = item.path;
    logStudiedLine(item.path);
  }
  setStudyPath(item.path);
}

/* ---------- editing ---------- */
const renameChapter = value => { ST.ch.name = value; save(); };
const setNodeName = value => { studyNode().n = value; save(); };
const setNodeComment = value => { studyNode().c = value; save(); };

function deleteNode() {
  if (!ST.path.length || !confirm('Delete this move and everything after it?')) return;
  const parent = ST.path.length > 1 ? ST.path[ST.path.length - 2] : ST.ch.root;
  const node = studyNode();
  parent.ch = parent.ch.filter(c => c !== node);
  save();
  setStudyPath(ST.path.slice(0, -1));
}

/* ---------- chapter + library management ---------- */
function setChapterField(id, field, value) {
  S.chs.find(c => c.id === id)[field] = value;
  save();
  render();
}

function deleteChapter(id) {
  if (!confirm('Delete this chapter?')) return;
  S.chs = S.chs.filter(c => c.id !== id);
  save();
  render();
}

function addCategory() {
  const name = $('#newcat').value.trim();
  if (name && !S.cats.includes(name)) { S.cats.push(name); save(); render(); }
}

function newChapter() {
  const name = prompt('Chapter name?');
  if (!name) return;
  const chapter = { id: uid(), name, cat: $('#icat').value, side: $('#isd').value, active: true, root: { f: CONFIG.startFEN, ch: [] } };
  S.chs.push(chapter);
  save();
  openChapter(chapter.id);
}

function importPGN() {
  const chapters = parsePGN($('#pgn').value);
  if (!chapters.length) return toast('No valid chapters found in that PGN.');
  chapters.forEach(c => { c.side = $('#isd').value; c.cat = $('#icat').value; S.chs.push(c); });
  save();
  toast('Imported ' + chapters.length + ' chapter(s)');
  render();
}

function exportLibrary() {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(S)], { type: 'application/json' }));
  link.download = 'chess-library.json';
  link.click();
}

function importLibrary(file) {
  if (!file) return;
  file.text().then(text => { S = JSON.parse(text); save(); render(); toast('Library restored'); });
}

function setGithubToken(value) {
  cfg.gh = value.trim();
  cfg.gist = '';
  saveCfg();
  setSync('Connecting…');
  pullFromGist();
}

function useGithubCopy() {
  if (confirm("Replace this device's library with the copy on GitHub?")) pullFromGist(true);
}

function setLichessToken(value) {
  cfg.lichess = value.trim();
  saveCfg();
}

/* ---------- the opening tree drawing ----------
   Left to right: depth = how many moves in, rows stack the branches.
   Returns SVG markup; TREE keeps each bubble's data so clicks can find it. */
function treeSVG(root, path) {
  const W = 84, H = 30, GAP_X = 106, GAP_Y = 46, PAD_X = 40, PAD_Y = 30;

  TREE = [];
  let nextRow = 0;
  const layout = (node, nodePath, depth, parent) => {
    const item = { node, path: nodePath, depth, parent, kids: [] };
    TREE.push(item);
    node.ch.forEach(c => item.kids.push(layout(c, [...nodePath, c], depth + 1, item)));
    item.row = item.kids.length ? (item.kids[0].row + item.kids[item.kids.length - 1].row) / 2 : nextRow++;
    return item;
  };
  layout(root, [], 0, null);

  const onPath = new Set([root, ...path]);
  const current = path.length ? path[path.length - 1] : root;
  const x = item => PAD_X + item.depth * GAP_X;
  const y = item => PAD_Y + item.row * GAP_Y;
  const maxDepth = Math.max(...TREE.map(i => i.depth));

  let edges = '', bubbles = '';
  TREE.forEach((item, i) => {
    if (item.parent) {
      const p = item.parent;
      const x1 = x(p) + W / 2, y1 = y(p), x2 = x(item) - W / 2, y2 = y(item), mid = (x1 + x2) / 2;
      const on = onPath.has(item.node) && onPath.has(p.node);
      edges += `<path class="tree-edge${on ? ' on' : ''}" d="M${x1} ${y1}C${mid} ${y1} ${mid} ${y2} ${x2} ${y2}"/>`;
    }
    const label = item.parent ? moveNumber(item.depth - 1) + item.node.san : 'start';
    const isCurrent = item.node === current;
    bubbles += `<g class="tree-node${onPath.has(item.node) ? ' on' : ''}${isCurrent ? ' cur tree-current' : ''}"
        data-x="${x(item)}" data-y="${y(item)}" onclick="clickTreeNode(${i})">
      <rect x="${x(item) - W / 2}" y="${y(item) - H / 2}" width="${W}" height="${H}"/>
      <text x="${x(item)}" y="${y(item) + 5.5}" text-anchor="middle">${esc(label)}</text>
      ${item.node.n ? `<text class="tree-name" x="${x(item) - W / 2}" y="${y(item) - 21}">${esc(item.node.n.slice(0, CONFIG.treeNameMaxChars))}</text>` : ''}
    </g>`;
  });

  const width = PAD_X + maxDepth * GAP_X + W;
  const height = PAD_Y + Math.max(nextRow - 1, 0) * GAP_Y + 30;
  return `<svg width="${width}" height="${height}">${edges}${bubbles}</svg>`;
}

// Scroll the tree so the selected bubble is in view
function centerTree() {
  const box = $('#tree'), node = $('.tree-current');
  if (box && node) {
    box.scrollLeft = +node.dataset.x - box.clientWidth / 2;
    box.scrollTop = +node.dataset.y - box.clientHeight / 2;
  }
}
