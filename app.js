// App entry point. Sections: homepage, practice game, review, sync.
// Tunable numbers live in config.js. See README.md for the file map.
import {Chess} from 'https://cdn.jsdelivr.net/npm/chess.js@1.0.0/+esm';
import {review,analyse,winPct,isSacrifice} from './review.js?v=10';
import {say,gameStarted,gameEnded,openingSeen} from './kaspar.js?v=10';
import {REVIEW} from './config.js?v=10';
import {drawBoard} from './board.js?v=10';
import {initGameView} from './gameview.js?v=10';
import {openingName,isBook,packageNames} from './openings.js?v=10';
import {pieceUrl,reloadSettings} from './settings.js?v=10';
import {POINTS,MIN_PLIES,RATING_GROUPS as GROUPS} from './config.js?v=10';
import {repertoireReply} from './packages.js?v=10';
import {initLibrary} from './library.js?v=10';
import {initDrills,addMistakes,polish} from './drills.js?v=10';
import {initStudy} from './study.js?v=10';
import {initSync,markChanged} from './sync.js?v=10';
import {db,addPoint,addGame,migrate,exportFile} from './db.js?v=10';
import {maiaMove,loadMaia} from './maia.js?v=10';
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
const fillElo=()=>{const s=$('elo');s.style.setProperty('--p',(s.value-s.min)/(s.max-s.min)*100+'%');$('eloOut').textContent=s.value};
$('elo').value=load('ct_elo',1200);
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
  sel=chess.get(sq)?.color===me?sq:null;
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
    if(r?.v!==2){ // no review yet, or one from the older format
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
  $('elo').value=load('ct_elo',1200);fillElo();
  home();refreshNames();
  if(!$('library').hidden&&$('editor').hidden) library.open();
});
