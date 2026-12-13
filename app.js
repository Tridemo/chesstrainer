// App entry point. Sections: homepage, practice game, review, sync.
// Tunable numbers live in config.js. See README.md for the file map.
import {Chess} from 'https://cdn.jsdelivr.net/npm/chess.js@1.0.0/+esm';
import {review,analyse} from './review.js?v=4';
import {openingName,packageNames} from './openings.js?v=4';
import {pieceUrl} from './settings.js?v=4';
import {POINTS,MIN_PLIES,RATING_GROUPS as GROUPS} from './config.js?v=4';
import {repertoireReply} from './packages.js?v=4';
import {initLibrary} from './library.js?v=4';
import {initDrills,addMistakes,dueMistakes,polish} from './drills.js?v=4';
import {initStudy} from './study.js?v=4';
import {db,addPoint,addGame,migrate,sync,exportFile} from './db.js?v=4';
import {maiaMove,loadMaia} from './maia.js?v=4';
window.appReady=true; // tells the startup check in index.html that all files loaded
const $=id=>document.getElementById(id);
const load=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}};
const save=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{$('status').textContent='Could not save. Browser storage is full or blocked.'}};
const key=d=>d.toLocaleDateString('en-CA');

/* Homepage: activity is {date:{points,games}} */
async function home(){
  const log={};
  for(const r of await db.activity.toArray()){
    const e=log[r.date]??={points:0,games:0};
    e.points+=r.points;
    if(r.kind==='game') e.games++;
    if(r.kind==='line') e.lines=(e.lines??0)+1;
  }
  const now=new Date(), d=new Date(now);
  Promise.all([study.dueCount(),dueMistakes(db)]).then(([n,m])=>$('due').textContent=`${n} opening positions and ${m.length} mistake drills due.`);
  const have=new Set([...$('year').options].map(o=>+o.value));
  for(const y of [now.getFullYear(),...Object.keys(log).map(k=>+k.slice(0,4))])
    if(!have.has(y)){have.add(y);$('year').add(new Option(y,y))}
  d.setHours(12,0,0,0);
  if(!log[key(d)]) d.setDate(d.getDate()-1);
  let n=0;
  while(log[key(d)]){n++;d.setDate(d.getDate()-1)}
  $('streak').textContent=n;
  const t=log[key(now)];
  $('today').textContent=t?`${t.points} points today.`:'No points yet today. One finished game earns 5.';
  const year=+$('year').value, c=new Date(year,0,1,12);
  $('heat').replaceChildren();
  for(let i=0;i<c.getDay();i++) $('heat').append(document.createElement('span'));
  while(c.getFullYear()===year){
    const e=log[key(c)]||{points:0,games:0}, p=e.points, el=document.createElement('i');
    el.dataset.l=p>=20?4:p>=10?3:p>=5?2:p?1:0;
    el.title=`${c.toDateString()}: ${p} points, ${e.games} games, ${e.lines??0} lines`;
    el.onclick=el.onmouseenter=()=>$('detail').textContent=el.title;
    $('heat').append(el);
    c.setDate(c.getDate()+1);
  }
}
$('year').onchange=home;
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{
  study.stop();drills.stop();
  for(const v of ['home','play','study','library','settings']) $(v).hidden=v!==b.dataset.view;
  home();
  if(b.dataset.view==='library') library.open().catch(e=>$('edMsg').textContent=`Library failed: ${e.message}`);
  if(b.dataset.view==='study') study.start().catch(e=>$('studyMsg').textContent=`Study failed: ${e.message}`);
});

const study=initStudy({Chess,db,drawBoard,
  addPoint:kind=>addPoint(kind,key(new Date())),
  onChange:()=>{home();runSync()}});

function show_(view){
  for(const v of ['home','play','study','library','settings']) $(v).hidden=v!==view;
}
const library=initLibrary({Chess,db,drawBoard,onChange:()=>{home();runSync()},
  openReview:g=>{show_('play');openReview(g)}});
const drills=initDrills({Chess,db,drawBoard,stopStudy:()=>study.stop(),
  addPoint:kind=>addPoint(kind,key(new Date())),onChange:()=>{home();runSync()}});
$('dOpen').onclick=()=>{drills.stop();study.start()};
$('dMist').onclick=drills.mistakes;
$('dEnd').onclick=drills.endgame;
const llm=load('ct_llm',{preset:'',model:'',key:''});
$('preset').value=llm.preset;$('llmModel').value=llm.model;$('llmKey').value=llm.key;
$('preset').onchange=()=>{$('llmModel').value=$('preset').value.split('|')[1]??'';saveLlm()};
const saveLlm=()=>save('ct_llm',{preset:$('preset').value,model:$('llmModel').value.trim(),key:$('llmKey').value.trim()});
$('llmModel').onchange=$('llmKey').onchange=saveLlm;

/* Practice */
let chess=new Chess(), me='w', sel=null, over=true, inBook=true, gameId=0;
$('elo').value=load('ct_elo',1200);
$('eloOut').textContent=$('elo').value;
$('elo').oninput=()=>{$('eloOut').textContent=$('elo').value;save('ct_elo',+$('elo').value)};
$('token').value=load('ct_token','');
$('token').onchange=()=>save('ct_token',$('token').value.trim());

function drawBoard(el,chess,me,sel,marks,onClick){
  const files=[...'abcdefgh'], ranks=[8,7,6,5,4,3,2,1];
  if(me==='b'){files.reverse();ranks.reverse()}
  const hints=sel?chess.moves({square:sel,verbose:true}).map(m=>m.to):[];
  el.replaceChildren(...ranks.flatMap(r=>files.map(f=>{
    const sq=f+r, p=chess.get(sq), b=document.createElement('button');
    b.className=[('abcdefgh'.indexOf(f)+r)%2?'d':'',sq===sel?'sel':'',hints.includes(sq)?'hint':'',marks[sq]??''].join(' ');
    b.setAttribute('aria-label',sq+(p?` ${p.color==='w'?'white':'black'} ${p.type}`:''));
    if(p){const img=new Image();img.alt='';img.dataset.piece=p.color+p.type.toUpperCase();img.src=pieceUrl(img.dataset.piece);b.append(img)}
    // Coordinates follow the view: files/ranks are already reversed for Black
    const label=(cls,text)=>{const s=document.createElement('span');s.className='coord '+cls;s.textContent=text;s.setAttribute('aria-hidden','true');b.append(s)};
    if(f===files[0]) label('rank',r);
    if(r===ranks[7]) label('file',f);
    b.onclick=()=>onClick(sq,hints);
    return b;
  })));
}

let customNames=new Map();
const refreshNames=()=>packageNames(Chess,db).then(n=>{customNames=n;draw()}).catch(()=>{});

function draw(marks={}){
  $('playName').textContent=openingName(chess.history({verbose:true}).map(m=>({fen:m.after})),customNames);
  drawBoard($('board'),chess,me,sel,marks,click);
  $('moves').textContent=chess.pgn();
}

function click(sq,hints){
  if(over||chess.turn()!==me) return;
  if(hints.includes(sq)){
    chess.move({from:sel,to:sq,promotion:'q'});
    sel=null;draw();
    chess.isGameOver()?finish():bot();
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
  const done=chess.move(san);
  $('status').textContent=`Your move. Bot played ${done.san} (${note}).`;
  draw();
  if(chess.isGameOver()) finish();
}

function finish(){
  if(over) return;
  over=true;sel=null;gameId++;
  const counts=chess.history().length>=MIN_PLIES||chess.isCheckmate();
  if(counts){
    addGame({date:new Date().toISOString(),color:me,elo:+$('elo').value,pgn:chess.pgn()},key(new Date()))
      .then(()=>{home();runSync()})
      .catch(()=>$('status').textContent='Could not save this game. Browser storage is full or blocked.');
  }
  $('status').textContent=(chess.isCheckmate()?'Checkmate. ':'Game finished. ')+(counts?'Saved, +5 points.':'Under 10 moves each, so no points.');
  draw();
}

$('new').onclick=()=>{
  const s=$('side').value;
  me=s==='r'?(Math.random()<.5?'w':'b'):s;
  chess=new Chess();$('list').replaceChildren();sel=null;over=false;inBook=true;gameId++;
  $('status').textContent='Your move.';
  draw();
  loadMaia().catch(()=>{});
  refreshNames();
  if(me==='b') bot();
};
$('end').onclick=finish;

/* Review */
function show(r){
  const pgn=chess.pgn(); // the reviewed game
  $('status').textContent=`Accuracy ${r.accuracy}%. Tap a move: red is what you played, green is better.`;
  const flagged=r.moves.filter(m=>m.drop>=5||m.label==='Great');
  const count=l=>r.moves.filter(m=>m.label===l).length;
  const sum=document.createElement('p');
  sum.textContent=['Great','Best','Good','Inaccuracy','Mistake','Blunder'].map(l=>`${l}: ${count(l)}`).join(' · ');
  $('list').replaceChildren(sum,...flagged.map(m=>{
    const b=document.createElement('button');
    b.textContent=`${m.number}. ${m.san}: ${m.label}. ${m.text}`;
    b.onclick=()=>{
      // Step back from the end of the game, so the opening name matches this move
      chess=new Chess();chess.loadPgn(pgn);sel=null;
      while(chess.history().length&&chess.fen()!==m.fen) chess.undo();
      draw(m.drop?{[m.from]:'bad',[m.to]:'bad',[m.best.from]:'best',[m.best.to]:'best'}:{[m.from]:'best',[m.to]:'best'});
      $('board').scrollIntoView({behavior:'smooth'});
    };
    return b;
  }));
}
$('rev').onclick=async()=>openReview(await db.games.orderBy('date').last());
async function openReview(game){
  if(!over){$('status').textContent='Finish the current game first.';return}
  if(!game){$('status').textContent='No saved games yet.';return}
  const id=++gameId;
  me=game.color;$('list').replaceChildren();
  try{
    let r=await db.reviews.get(game.id);
    if(!r){
      r=await review(Chess,game.pgn,game.color,(fen,depth)=>{
        if(id!==gameId) throw new Error('cancelled');
        return analyse(fen,depth);
      },(i,n)=>$('status').textContent=`Analyzing your move ${i} of ${n}…`);
      r.id=game.id;
      const url=$('preset').value.split('|')[0];
      if(url) await polish(r,{url,model:$('llmModel').value,key:$('llmKey').value}).catch(()=>{});
      await db.reviews.put(r);
      runSync();
    }
    await addMistakes(db,r,game.color);
    if(id===gameId){chess=new Chess();chess.loadPgn(game.pgn);await refreshNames();show(r)}
  }catch(e){if(id===gameId) $('status').textContent=`Review failed: ${e.message}`}
};
/* Sync */
let syncing=false;
async function runSync(){
  const token=load('ct_gh','');
  if(!token||syncing) return;
  syncing=true;$('syncMsg').textContent='Syncing…';
  try{
    const id=await sync(token,load('ct_gist',''));
    save('ct_gist',id);$('gist').value=id;
    $('syncMsg').textContent=`Synced at ${new Date().toLocaleTimeString()}.`;
    await home();
  }catch(e){$('syncMsg').textContent=`Sync failed: ${e.message}. Your data is still on this device.`}
  syncing=false;
}
$('gh').value=load('ct_gh','');
$('gist').value=load('ct_gist','');
$('gh').onchange=()=>save('ct_gh',$('gh').value.trim());
$('gist').onchange=()=>save('ct_gist',$('gist').value.trim());
$('sync').onclick=runSync;
$('export').onclick=exportFile;
draw();
await migrate(key);
await home();
runSync();
