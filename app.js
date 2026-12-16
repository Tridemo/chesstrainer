// Startup, homepage, practice game, Kasparov and the review screen.
// Sections: APP, KASPAR, GAMEVIEW
import { Chess } from 'https://cdn.jsdelivr.net/npm/chess.js@1.0.0/+esm';
import { LABELS, analyse, isSacrifice, loadMaia, maiaMove, review, winPct } from './engine.js';
import { KASPAROV_VOICELINES as LINES, VOICELINE_MS, MIN_PLIES, POINTS, RATING_GROUPS as GROUPS, REVIEW } from './config.js';
import { drawBoard, pieceUrl, reloadSettings } from './board.js';
import { addGame, addPoint, db, exportFile, initSync, isBook, markChanged, migrate, openingName, packageNames, repertoireReply } from './data.js';
import { initLibrary } from './library.js';
import { addMistakes, initDrills, initStudy, polish } from './train.js';

/* ==================== APP ==================== */
// App entry point. Sections: homepage, practice game, review, sync.
// Tunable numbers live in config.js. See README.md for the file map.
window.appReady=true; // tells the startup check in index.html that all files loaded
const $=id=>document.getElementById(id);
const load=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}};
const save=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{$('status').textContent='Could not save. Browser storage is full or blocked.'}};
const key=d=>d.toLocaleDateString('en-CA');

/* Homepage: activity is {date:{points,games}} */
let shown=new Date(new Date().getFullYear(),new Date().getMonth(),1); // month on screen
const changeMonth=step=>{$('detail').textContent='';shown=new Date(shown.getFullYear(),shown.getMonth()+step,1);home()};

async function home(){
  const log={};
  for(const r of await db.activity.toArray()){
    const e=log[r.date]??={points:0,games:0};
    e.points+=r.points;
    if(r.kind==='game') e.games++;
    if(r.kind==='line') e.lines=(e.lines??0)+1;
  }
  const now=new Date(), d=new Date(now);
  d.setHours(12,0,0,0);
  if(!log[key(d)]) d.setDate(d.getDate()-1);
  let n=0;
  while(log[key(d)]){n++;d.setDate(d.getDate()-1)}
  $('streak').textContent=n;
  // One month, Sunday first
  const year=shown.getFullYear(), month=shown.getMonth();
  $('month').textContent=shown.toLocaleDateString('en-US',{month:'long',year:'numeric'}).toUpperCase();
  const cells=[...'SMTWTFS'].map(t=>Object.assign(document.createElement('b'),{textContent:t}));
  for(let i=0;i<shown.getDay();i++) cells.push(document.createElement('span'));
  for(let day=1;day<=new Date(year,month+1,0).getDate();day++){
    const date=new Date(year,month,day,12), e=log[key(date)]||{points:0,games:0}, p=e.points;
    const el=document.createElement('i');
    el.textContent=day;
    el.dataset.l=p>=20?4:p>=10?3:p>=5?2:p?1:0;
    el.title=`${date.toDateString()}: ${p} points, ${e.games} games, ${e.lines??0} lines`;
    el.onclick=el.onmouseenter=()=>$('detail').textContent=el.title;
    cells.push(el);
  }
  $('heat').replaceChildren(...cells);
}
$('prevMonth').onclick=()=>changeMonth(-1);
$('nextMonth').onclick=()=>changeMonth(1);
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{
  study.stop();drills.stop();
  leaveReview();
  for(const v of ['home','play','study','library','settings']) $(v).hidden=v!==b.dataset.view;
  home();
  if(b.dataset.view==='library') library.open().catch(e=>$('edMsg').textContent=`Library failed: ${e.message}`);
  if(b.dataset.view==='study') study.start().catch(e=>$('studyMsg').textContent=`Study failed: ${e.message}`);
});

const study=initStudy({Chess,db,drawBoard,
  addPoint:kind=>addPoint(kind,key(new Date())),
  onChange:()=>{home()}});

function show_(view){
  for(const v of ['home','play','study','library','settings']) $(v).hidden=v!==view;
}
const library=initLibrary({Chess,db,drawBoard,onChange:()=>{home()},
  openReview:g=>openReview(g)});
const drills=initDrills({Chess,db,drawBoard,stopStudy:()=>study.stop(),
  addPoint:kind=>addPoint(kind,key(new Date())),onChange:()=>{home()}});
$('dOpen').onclick=()=>{drills.stop();study.start()};
$('dMist').onclick=drills.mistakes;
$('dEnd').onclick=drills.endgame;
const llm=load('ct_llm',{preset:'',model:'',key:''});
$('preset').value=llm.preset;$('llmModel').value=llm.model;$('llmKey').value=llm.key;
$('preset').onchange=()=>{$('llmModel').value=$('preset').value.split('|')[1]??'';saveLlm()};
const saveLlm=()=>save('ct_llm',{preset:$('preset').value,model:$('llmModel').value.trim(),key:$('llmKey').value.trim()});
$('llmModel').onchange=$('llmKey').onchange=saveLlm;

/* Practice */
var view; // review screen, created below
let chess=new Chess(), me='w', sel=null, over=true, inBook=true, gameId=0;
// Keep the rating inside the slider's range and on its steps (bad saved values fall back to 1200)
const clampElo=v=>{const s=$('elo'),min=+s.min,max=+s.max,step=+s.step;
  if(!Number.isFinite(+v)||v===null||v==='') v=1200;
  return Math.min(max,Math.max(min,min+Math.round((v-min)/step)*step))};
// --r (0 to 1) places the colored fill under the thumb, see #elo in styles.css
const fillElo=()=>{const s=$('elo');s.value=clampElo(s.value);s.style.setProperty('--r',(s.value-s.min)/(s.max-s.min));$('eloOut').textContent=s.value};
$('elo').value=clampElo(load('ct_elo',1200));
fillElo();
$('elo').oninput=()=>{fillElo();save('ct_elo',+$('elo').value);markChanged()};
$('token').value=load('ct_token','');
$('token').onchange=()=>save('ct_token',$('token').value.trim());

let customNames=new Map();
const refreshNames=()=>packageNames(Chess,db).then(n=>{customNames=n;draw()}).catch(()=>{});

function draw(marks={}){
  if(view?.active) return; // the review screen owns the board
  $('playName').textContent=openingName(chess.history({verbose:true}).map(m=>({fen:m.after})),customNames);
  const history=chess.history({verbose:true});
  if(viewPly===null) drawBoard($('board'),chess,me,sel,marks,click);
  else{ // looking back at an earlier position
    const past=new Chess();
    for(const m of history.slice(0,viewPly)) past.move(m.san);
    drawBoard($('board'),past,me,null,marks,()=>{});
  }
  moveList(history);
  if(!over) openingSeen($('playName').textContent);
}

/* Move list: one row per turn. Tap a move to look back at it */
let viewPly=null; // null = the live position
function look(ply){
  viewPly=ply>=chess.history().length?null:Math.max(0,ply);sel=null;draw();
}
function moveList(history){
  const items=[];
  history.forEach((m,i)=>{
    if(i%2===0) items.push(Object.assign(document.createElement('span'),{textContent:`${i/2+1}.`}));
    const b=Object.assign(document.createElement('button'),{textContent:m.san,onclick:()=>look(i+1)});
    if(i+1===(viewPly??history.length)) b.className='on';
    items.push(b);
  });
  $('moves').replaceChildren(...items);
  if(viewPly===null) $('moves').scrollTop=$('moves').scrollHeight;
}
$('back').onclick=()=>look((viewPly??chess.history().length)-1);
$('fwd').onclick=()=>look((viewPly??chess.history().length)+1);

/* Opponent bar: rating slider */

function click(sq,hints,promotion){
  if(over||chess.turn()!==me) return;
  if(hints.includes(sq)){
    chess.move({from:sel,to:sq,promotion});
    sel=null;draw();
    if(chess.isGameOver()) finish();
    else{comment(chess.history({verbose:true}).at(-1));bot()}
    return;
  }
  sel=chess.get(sq)?.color===me&&sq!==sel?sq:null; // the same piece again deselects
  draw();
}

/* Returns a SAN move from Explorer, or null when out of book */
async function bookMove(fen,elo,token){
  const i=GROUPS.findLastIndex(g=>g<=elo);
  const tiers=[[GROUPS[i]],GROUPS.slice(Math.max(0,i-1),i+2),GROUPS];
  const count=m=>m.white+m.draws+m.black;
  for(const ratings of tiers){
    const q=new URLSearchParams({fen,ratings:ratings.join(','),speeds:'blitz,rapid,classical'});
    const res=await fetch(`https://explorer.lichess.ovh/lichess?${q}`,{headers:{Authorization:`Bearer ${token}`}});
    if(!res.ok) throw new Error(res.status);
    const {moves}=await res.json();
    const total=moves.reduce((s,m)=>s+count(m),0);
    if(total<5) continue;
    let r=Math.random()*total;
    return moves.find(m=>(r-=count(m))<0).san;
  }
  return null;
}

async function bot(){
  const id=gameId, token=load('ct_token',''), elo=+$('elo').value;
  let san=null, note='';
  $('status').textContent='Bot is thinking…';
  // Order: your active packages, then Lichess Explorer, then Maia
  const own=await repertoireReply(Chess,db,chess.fen(),me);
  if(own){san=own.san;note=`from ${own.title}`}
  if(!san&&token&&inBook){
    try{san=await bookMove(chess.fen(),elo,token);if(san) note='book move'}
    catch(e){note=`Explorer error ${e.message}. `}
  }
  if(id!==gameId||over) return;
  if(!san){
    inBook=false;
    $('status').textContent='Maia is thinking… (the first load downloads 46 MB)';
    try{
      const m=await maiaMove(chess.fen(),chess.moves({verbose:true}),elo);
      san=m.san;note+=`Maia, ${Math.round(m.chance*100)}% choice`;
    }catch(e){
      const legal=chess.moves();
      san=legal[Math.floor(Math.random()*legal.length)];
      note+=`random move, Maia failed: ${e.message}`;
    }
  }
  await new Promise(r=>setTimeout(r,600));
  if(id!==gameId||over) return;
  const done=chess.move(san);viewPly=null;sel=null;
  $('status').textContent=`Your move. Bot played ${done.san} (${note}).`;
  draw();
  if(chess.isGameOver()) finish();
}

/* ---------- Game lifecycle ---------- */
let savedGame=null; // the game that just ended, for the Review button

// Start control, rating slider and flag follow whether a game is running
function setPlaying(playing){
  $('play-btn').hidden=playing;$('play-btn').setAttribute('aria-expanded','false');
  $('colors').classList.remove('open');$('elo').disabled=playing;
  $('board').classList.toggle('locked',!playing);
  $('flag').hidden=!playing;$('confirm').hidden=true;$('rev').disabled=playing;
  $('reviewGame').hidden=true;
}

function startGame(color){
  me=color==='r'?(Math.random()<.5?'w':'b'):color;
  chess=new Chess();viewPly=null;view.close();sel=null;over=false;inBook=true;gameId++;savedGame=null;
  setPlaying(true);gameStarted();
  $('status').textContent=me==='w'?'Your move.':'Kasparov moves first.';
  draw();
  loadMaia().catch(()=>{});
  refreshNames();
  if(me==='b') bot();
}

// Live reaction to your move: check, blunder or brilliant
async function comment(m){
  const id=gameId;
  if(chess.inCheck()) say('playerCheck');
  try{
    const [best]=await analyse(m.before,10);
    if(id!==gameId||over) return;
    const after=new Chess(m.after);
    if(after.isGameOver()) return;
    const [reply]=await analyse(m.after,10);
    if(id!==gameId||over) return;
    const mine=100-winPct(reply.cp), drop=winPct(best.cp)-mine;
    if(drop>=REVIEW.blunder) say('playerBlunder');
    else if(drop<2&&mine>=50&&winPct(best.cp)<97&&isSacrifice(Chess,m)&&!isBook(m.after,customNames)) say('playerBrilliant');
  }catch{} // commentary is optional
}

async function finish(resigned){
  if(over) return;
  over=true;sel=null;viewPly=null;gameId++;
  // Who won, and why
  const loser=resigned?me:chess.isCheckmate()?chess.turn():null;
  const result=loser?(loser==='w'?'0-1':'1-0'):'1/2-1/2';
  const reason=resigned?'Resignation':chess.isCheckmate()?'Checkmate':chess.isStalemate()?'Stalemate'
    :chess.isInsufficientMaterial()?'Insufficient material':chess.isThreefoldRepetition()?'Threefold repetition':'Fifty-move rule';
  const elo=+$('elo').value, now=new Date(), plies=chess.history().length;
  chess.header('White',me==='w'?'You':'Kasparov','Black',me==='b'?'You':'Kasparov',
    'Date',key(now).replaceAll('-','.'),'Result',result,'Termination',reason);
  setPlaying(false);draw();
  gameEnded();
  if(loser) say(loser===me?'gameLoss':'gameWin');
  const counts=plies>=MIN_PLIES||reason==='Checkmate';
  $('status').textContent=`${reason}: ${result}.`;
  if(!plies) return; // nothing to save
  try{
    savedGame={date:now.toISOString(),color:me,elo,bot:'Kasparov',result,reason,pgn:chess.pgn()};
    savedGame.id=await addGame(savedGame,key(now),counts);
    $('status').textContent+=counts?' Saved, +5 points.':' Saved. Under 10 moves each, so no points.';
    $('reviewGame').hidden=!over;
    home();
  }catch{$('status').textContent='Could not save this game. Browser storage is full or blocked.'}
}

$('play-btn').onclick=()=>{
  const open=$('colors').classList.toggle('open');
  $('play-btn').setAttribute('aria-expanded',open);
};
for(const b of document.querySelectorAll('[data-color]')) b.onclick=()=>startGame(b.dataset.color);
$('flag').onclick=()=>{$('confirm').hidden=false};
$('no').onclick=()=>{$('confirm').hidden=true};
$('yes').onclick=()=>finish(true);
$('reviewGame').onclick=()=>openReview(savedGame);

/* The review screen is shown inside the Library; these move it there and back */
function reviewInLibrary(game){
  show_('library');$('reviewHost').append($('playgrid'));$('playgrid').classList.add('reviewing');
  $('reviewGame').hidden=true;
  library.select(game.id);library.open();
}
function leaveReview(){
  if($('playgrid').parentElement===$('play')) return;
  $('play').append($('playgrid'));$('playgrid').classList.remove('reviewing');
  gameId++;view.close();chess=new Chess();sel=null;viewPly=null;draw();
  $('status').textContent='Press play to start a game.';
}

/* Review (the screen itself is in gameview.js) */
view=initGameView({Chess,drawBoard,getNames:()=>customNames});
$('rev').onclick=async()=>openReview(await db.games.orderBy('date').last());
async function openReview(game){
  if(!over){$('status').textContent='Finish the current game first.';return}
  if(!game){$('status').textContent='No saved games yet.';return}
  reviewInLibrary(game);
  const id=++gameId;
  view.close();me=game.color;sel=null;viewPly=null;chess=new Chess();chess.loadPgn(game.pgn);draw();
  if(!chess.history().length){$('status').textContent='This game has no moves.';return}
  try{
    customNames=await packageNames(Chess,db);
    let r=await db.reviews.get(game.id);
    if(r?.v!==3){ // no review yet, or one from the older format
      r=await review(Chess,game.pgn,(fen,depth)=>{
        if(id!==gameId) throw new Error('cancelled');
        return analyse(fen,depth);
      },(i,n)=>$('status').textContent=`Analyzing move ${i} of ${n}…`,fen=>isBook(fen,customNames));
      r.id=game.id;
      const url=$('preset').value.split('|')[0];
      if(url) await polish(r,{url,model:$('llmModel').value,key:$('llmKey').value}).catch(()=>{});
      await db.reviews.put(r);
    }
    await addMistakes(db,r,game.color);
    if(id!==gameId) return;
    $('status').textContent='Game review';
    view.show(r,game.color);
  }catch(e){if(id===gameId) $('status').textContent=`Review failed: ${e.message}`}
}
/* Sync */
$('export').onclick=exportFile;
setPlaying(false);
draw();
await migrate(key);
await home();
initSync(()=>{ // newer data arrived from another device
  reloadSettings();
  $('elo').value=clampElo(load('ct_elo',1200));fillElo();
  home();refreshNames();
  if(!$('library').hidden&&$('editor').hidden) library.open();
});

/* ==================== KASPAR ==================== */
// Decides when Kasparov speaks. The text itself lives in voicelines.js.

const WEEK = 7 * 24 * 60 * 60 * 1000;
let said = new Set(); // opening lines already used this game

let voiceTimer = null;
function hideVoice() { clearTimeout(voiceTimer); document.getElementById('voice').textContent = ''; }
function speak(lines) {
  if (!lines?.length) return;
  hideVoice(); // a new line replaces the old one and restarts the timer
  document.getElementById('voice').textContent = lines[Math.floor(Math.random() * lines.length)];
  voiceTimer = setTimeout(hideVoice, VOICELINE_MS);
}
export const say = trigger => speak(LINES[trigger]);

export function gameStarted() {
  said = new Set();
  hideVoice();
  const last = +localStorage.getItem('lastPlayedTimestamp');
  if (last && Date.now() - last >= WEEK) say('returningPlayer');
}
export const gameEnded = () => localStorage.setItem('lastPlayedTimestamp', Date.now());

// Speaks once per opening; the most specific matching key wins
export function openingSeen(name) {
  const key = Object.keys(LINES.openings).filter(k => name.includes(k)).sort((a, b) => b.length - a.length)[0];
  if (key && !said.has(key)) { said.add(key); speak(LINES.openings[key]); }
}

/* ==================== GAMEVIEW ==================== */
// Review screen: eval bar and graph, badges, best-move arrow, move list, Retry.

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
      if (!hints.includes(sq)) { sel = chess.get(sq)?.color === m.color && sq !== sel ? sq : null; return draw(); }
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
    const text = evalText(m), whiteAhead = !m || m.cp >= 0;
    $('evalnum').textContent = $('evalbar').title = text;
    // The number sits at the end of the side that is ahead, on that side's color
    $('evalnum').className = whiteAhead === (me === 'w') ? 'bottom' : 'top';
    $('evalnum').style.color = whiteAhead ? '#222' : '#fff';
    $('coach').textContent = mode === 'retry' ? `Find the best move for ${m.color === 'w' ? 'White' : 'Black'}.`
      : m ? `${m.number}${m.color === 'w' ? '.' : '...'} ${m.san} · ${m.label}. ${m.text}` : 'Step through the game, or tap the graph.';
    $('showBest').disabled = $('retry').disabled = !bad;
    $('playName').textContent = openingName(data.moves.slice(0, ply).map(x => ({ fen: x.after })), getNames());
    [...$('list').children].forEach((b, i) => b.classList.toggle('on', i === ply - 1));
    $('cursor')?.setAttribute('x1', ply); $('cursor')?.setAttribute('x2', ply);
  }

  // From White's side: +1.4, -0.7, M3 (mate in 3) or # (checkmate on the board)
  const evalText = m => {
    if (!m) return '0.0';
    if (m.mate != null) return m.mate === 0 ? '#' : 'M' + Math.abs(m.mate);
    const v = Math.round(m.cp / 10) / 10;
    return v === 0 ? '0.0' : (v > 0 ? '+' : '') + v.toFixed(1);
  };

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
