// Decides when Kasparov speaks. The text itself lives in voicelines.js.
import { KASPAROV_VOICELINES as LINES } from './voicelines.js?v=10';

const WEEK = 7 * 24 * 60 * 60 * 1000;
let said = new Set(); // opening lines already used this game

function speak(lines) {
  if (lines?.length) document.getElementById('voice').textContent = lines[Math.floor(Math.random() * lines.length)];
}
export const say = trigger => speak(LINES[trigger]);

export function gameStarted() {
  said = new Set();
  document.getElementById('voice').textContent = '…';
  const last = +localStorage.getItem('lastPlayedTimestamp');
  if (last && Date.now() - last >= WEEK){say('returningPlayer')}else if(Math.random() < 0.1) {say('gameStart');}
}
export const gameEnded = () => localStorage.setItem('lastPlayedTimestamp', Date.now());

// Speaks once per opening; the most specific matching key wins
export function openingSeen(name) {
  const key = Object.keys(LINES.openings).filter(k => name.includes(k)).sort((a, b) => b.length - a.length)[0];
  if (key && !said.has(key)) { said.add(key); speak(LINES.openings[key]); }
}
