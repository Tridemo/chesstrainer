/* ============================================================
   PAGES: what each screen looks like, the calendar, start-up
   ============================================================ */

function go(newView) {
  view = newView;
  P = null;
  ST = null;
  G = new Chess();
  BS = {};
  render();
}

/* ---------- home ---------- */
function homeHTML() {
  const streak = dayStreaks();
  const plural = n => n === 1 ? '' : 's';
  return `<div class="home">
    <div class="menu">
      <button class="big" onclick="go('practice')"><span class="t fit">Practice</span><span class="em">🎯</span></button>
      <button class="big" onclick="go('study')"><span class="t fit">Study</span><span class="em">📖</span></button>
      <button class="big" onclick="go('settings')"><span class="t fit">Settings</span><span class="em">⚙️</span></button>
      <div class="streak">
        <div class="streak-count">🔥 ${streak.cur} day${plural(streak.cur)}</div>
        <small>Best streak: ${streak.best} day${plural(streak.best)}</small>
      </div>
    </div>
    <div id="calendar"></div>
  </div>`;
}

/* ---------- practice screen ---------- */
function practicePanelHTML() {
  let html = `<h1>${esc((P && P.name) || 'Practice')}</h1>
    <p class="line">${esc(P ? historyText(G) : '') || '&nbsp;'}</p>
    <div class="stat">🔥<span>Current streak</span><b>${S.cs || 0}</b></div>
    <div class="stat">🔥<span>High score</span><b>${S.bs || 0}</b></div>
    <div class="sec">`;

  if (!P) {
    html += `<h3>Practice as</h3><div class="pick">
      <button onclick="startPractice('w')"><img alt="" src="${PIECE('w', 'p')}"><span class="t fit">White</span></button>
      <button onclick="startPractice('b')"><img alt="" src="${PIECE('b', 'p')}"><span class="t fit">Black</span></button>
    </div>`;
  } else if (P.done) {
    html += `<p class="res ${P.missed ? 'bad' : 'ok'}">${P.missed ? 'Line marked incorrect.' : 'Line complete. Clean run!'}</p>
      <div class="row">
        <button onclick="startPractice('${P.side}')">Another line</button>
        <button onclick="go('practice')">Switch side</button>
        <button onclick="go('home')">Quit</button>
      </div>`;
  } else {
    html += `<p>${P.missed ? 'You missed a move, so this line will count as incorrect.' : 'Clean so far.'}</p>
      <button onclick="go('home')">Quit</button>`;
  }
  return html + '</div>';
}

/* ---------- study screen (chapter open) ---------- */
function studyPanelHTML() {
  const chapter = ST.ch, node = studyNode(), lines = leaves(chapter.root);

  let html = `<h1>${esc(lineName(ST.path) || chapter.name)}</h1>
    <p class="line">${esc(pathText(ST.path)) || 'Start position'}</p>
    <div class="row">
      <button onclick="go('study')">Chapters</button>
      <button class="${ST.edit ? 'on' : ''}" onclick="toggleEdit()">${ST.edit ? 'Editing' : 'Edit'}</button>
      <button onclick="studyPrev()" aria-label="Previous move">◀</button>
      <button onclick="studyNext()" aria-label="Next move">▶</button>
      <button onclick="setStudyPath([])">Restart</button>
    </div>`;

  if (ST.edit) {
    html += `<input type="text" value="${esc(chapter.name)}" oninput="renameChapter(this.value)">
      <small>Play a move on the board to add a branch. Pick a move in the tree to name it.</small>`;
  }

  html += `<div id="tree">${treeSVG(chapter.root, ST.path)}</div>`;

  if (ST.path.length && ST.edit) {
    html += `<input type="text" placeholder="Opening or line name (shown above the line)" value="${esc(node.n)}" oninput="setNodeName(this.value)">
      <textarea placeholder="Comment" oninput="setNodeComment(this.value)">${esc(node.c)}</textarea>
      <button onclick="deleteNode()">Delete this move and what follows</button>`;
  } else if (ST.path.length && node.c) {
    html += `<p class="comment">${esc(node.c)}</p>`;
  }

  html += `<div class="sec"><h3>Lines</h3>`
    + (lines.length
      ? lines.map((p, i) => `<div class="line-item" onclick="openLine(${i})"><b>${esc(lineName(p))}</b> ${esc(pathText(p))}</div>`).join('')
      : '<small>No lines yet. Turn on Edit and play moves on the board.</small>')
    + '</div>';
  return html;
}

const gamePanelHTML = () => view === 'practice' ? practicePanelHTML() : studyPanelHTML();

/* ---------- study screen (chapter list) ---------- */
function chaptersHTML() {
  const catOptions = selected => S.cats.map(c => `<option ${c === selected ? 'selected' : ''}>${esc(c)}</option>`).join('');
  const sideOptions = selected => `<option value="w" ${selected === 'w' ? 'selected' : ''}>White</option><option value="b" ${selected === 'b' ? 'selected' : ''}>Black</option>`;

  const folders = S.cats.map(cat => {
    const chapters = S.chs.filter(c => c.cat === cat);
    return `<h3>${esc(cat)} <small>${chapters.length}</small></h3>` + chapters.map(c => `
      <div class="row">
        <input type="checkbox" title="Include in practice" ${c.active ? 'checked' : ''} onchange="setChapterField('${c.id}','active',this.checked)">
        <a onclick="openChapter('${c.id}')">${esc(c.name)}</a>
        <select onchange="setChapterField('${c.id}','side',this.value)">${sideOptions(c.side)}</select>
        <select onchange="setChapterField('${c.id}','cat',this.value)">${catOptions(c.cat)}</select>
        <button onclick="deleteChapter('${c.id}')" aria-label="Delete chapter">✕</button>
      </div>`).join('');
  }).join('');

  return `<h3>Study</h3>${folders}
    <h3>Add chapters</h3>
    <textarea id="pgn" placeholder="Paste a PGN (one chapter or a whole study)"></textarea>
    <div class="row">
      Side <select id="isd">${sideOptions('w')}</select>
      Category <select id="icat">${catOptions()}</select>
      <button onclick="importPGN()">Import</button>
      <button onclick="newChapter()">New empty chapter</button>
    </div>
    <div class="row">
      <input type="text" id="newcat" placeholder="New category" style="width:auto;flex:1">
      <button onclick="addCategory()">Add category</button>
    </div>`;
}

/* ---------- settings ---------- */
function settingsHTML() {
  return `<h3>Sync with GitHub</h3>
    <input type="password" id="ghtoken" placeholder="GitHub token (classic, gist permission only)" value="${esc(cfg.gh)}">
    <div class="row">
      <button onclick="setGithubToken($('#ghtoken').value)">Connect</button>
      <button onclick="pullFromGist()">Sync now</button>
      <button onclick="useGithubCopy()">Use GitHub's copy</button>
    </div>
    <small id="sync">${esc(syncStatus)}</small>
    <h3>Lichess explorer token</h3>
    <input type="password" placeholder="Lichess personal token" value="${esc(cfg.lichess)}" onchange="setLichessToken(this.value)">
    <small>Weights the opponent's replies by how often they're played on Lichess. Without it, replies are chosen evenly.</small>
    <h3>Backup</h3>
    <div class="row"><button onclick="exportLibrary()">Export library</button><input type="file" accept=".json" onchange="importLibrary(this.files[0])"></div>`;
}

/* ---------- calendar (one month at a time) ---------- */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
let calYear = new Date().getFullYear(), calMonth = new Date().getMonth();

const heatLevel = count => count === 0 ? 0 : 1 + CONFIG.heatThresholds.filter(t => count >= t).length;

function shiftMonth(step) {
  calMonth += step;
  if (calMonth < 0) { calMonth = 11; calYear--; }
  if (calMonth > 11) { calMonth = 0; calYear++; }
  drawCalendar();
}

function drawCalendar() {
  const box = $('#calendar');
  if (!box) return;

  const thisYear = new Date().getFullYear();
  const years = new Set([calYear, thisYear, thisYear - 1, ...Object.keys(S.log).map(k => +k.slice(0, 4))]);
  const first = new Date(calYear, calMonth, 1), last = new Date(calYear, calMonth + 1, 0);
  const blanks = first.getDay(), weeks = Math.ceil((blanks + last.getDate()) / 7);

  let cells = '<i class="cell blank"></i>'.repeat(blanks);
  for (const d = new Date(first); d <= last; d.setDate(d.getDate() + 1)) {
    const key = d.toLocaleDateString('en-CA'), entry = S.log[key];
    const count = entry ? entry.p + Object.values(entry.s).reduce((t, x) => t + x.n, 0) : 0;   // practices + lines studied
    cells += `<i class="cell heat-${heatLevel(count)}" data-d="${key}"><span>${d.getDate()}</span></i>`;
  }

  box.innerHTML = `
    <div class="cal-head">
      <h3>Calendar</h3>
      <button onclick="shiftMonth(-1)" aria-label="Previous month">◀</button>
      <select aria-label="Month" onchange="calMonth=+this.value;drawCalendar()">
        ${MONTHS.map((m, i) => `<option value="${i}" ${i === calMonth ? 'selected' : ''}>${m}</option>`).join('')}
      </select>
      <select aria-label="Year" onchange="calYear=+this.value;drawCalendar()">
        ${[...years].sort().map(y => `<option ${y === calYear ? 'selected' : ''}>${y}</option>`).join('')}
      </select>
      <button onclick="shiftMonth(1)" aria-label="Next month">▶</button>
    </div>
    <div class="cal-weekdays">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => `<span>${d}</span>`).join('')}</div>
    <div id="cells" style="grid-template-rows:repeat(${weeks},minmax(0,1fr))">${cells}</div>`;
}

// Hover a day: practices (and how many were correct) plus each line studied
document.addEventListener('mouseover', e => {
  const cell = e.target.closest && e.target.closest('.cell[data-d]');
  const tip = $('#tip');
  if (!cell) { tip.style.display = 'none'; return; }

  const key = cell.dataset.d, entry = S.log[key];
  let html = `<b>${key}</b><br>` + (entry ? `${entry.p} practice${entry.p === 1 ? '' : 's'} (${entry.ok} correct)` : 'No activity');
  if (entry && Object.keys(entry.s).length) {
    html += '<br>Studied:' + Object.values(entry.s).map(x => `<br>• ${esc(x.l)} ×${x.n}`).join('');
  }
  tip.innerHTML = html;
  const rect = cell.getBoundingClientRect();
  tip.style.display = 'block';
  tip.style.left = Math.max(4, Math.min(rect.left, innerWidth - 280)) + 'px';
  tip.style.top = (rect.bottom + 6) + 'px';
});

/* ---------- auto-sizing button text ----------
   Elements with class "fit" grow to fill their button, then shrink until they fit. */
function fitButtonText() {
  document.querySelectorAll('.fit').forEach(el => {
    const button = el.closest('button');
    let size = button.classList.contains('big') ? Math.floor(button.clientHeight * .42) : 28;
    el.style.fontSize = size + 'px';
    while (el.scrollWidth > el.clientWidth + 1 && size > 9) {
      size--;
      el.style.fontSize = size + 'px';
    }
  });
}

/* ---------- draw the current screen ---------- */
function render() {
  const page = $('#page');
  $('#homebtn').style.display = view === 'home' ? 'none' : '';

  if (view === 'home') {
    page.innerHTML = homeHTML();
  } else if (view === 'settings') {
    page.innerHTML = `<div class="card">${settingsHTML()}</div>`;
  } else if (view === 'study' && !ST) {
    page.innerHTML = `<div class="card">${chaptersHTML()}</div>`;
  } else {
    page.innerHTML = `<div class="game">
      <div id="board" class="board"></div>
      <aside class="${view === 'study' ? 'wide' : ''}">${gamePanelHTML()}</aside>
    </div>`;
    drawBoard();
    if (ST) centerTree();
  }
  drawCalendar();
  fitButtonText();
}

/* ---------- start-up ---------- */
render();
pullFromGist();
addEventListener('resize', fitButtonText);
if (document.fonts) document.fonts.ready.then(fitButtonText);
document.addEventListener('visibilitychange', () => { if (document.hidden && dirty) pushToGist(); });   // save before the tab/app is hidden
