// Appearance, board and piece settings. Saved in localStorage (ct_settings) and synced.
// To add a preset, add one entry to the matching list.
const THEMES = { slate: ['Dark Slate', '#16212b'], gray: ['Dark Gray', '#222326'], blue: ['Dark Blue', '#0f1c38'],
  green: ['Dark Green', '#12261c'], light: ['Light', '#f4f6f8'], walnut: ['Walnut', '#33221a'],
  oak: ['Oak', '#d8b98a'], mahogany: ['Mahogany', '#3a1714'] };
const ACCENTS = { Gold: '#d9b566', Orange: '#f28c28', Blue: '#3b82f6', Green: '#35a85a', Purple: '#8b5cf6',
  Red: '#e5484d', Pink: '#ec4899', Cyan: '#14b8c4' };
const FONTS = ['Sora', 'Inter', 'Merriweather', 'JetBrains Mono', 'Atkinson Hyperlegible'];
const BOARDS = { wood: ['Classic Wood', '#e8d5b0', '#a97e5c'], green: ['Tournament Green', '#eeeed2', '#5f8244'],
  blue: ['Blue/Gray', '#dee3e6', '#6d8796'], walnut: ['Walnut', '#d9bc94', '#6e4a32'] };
const PIECES = { cburnett: 'Standard (Cburnett)', california: 'Modern (California)', merida: 'Classic (Merida)' };
const DEFAULTS = { theme: 'slate', bg: '#16212b', accent: '#d9b566', font: 'Sora', board: 'wood',
  light: '#e8d5b0', dark: '#a97e5c', pieces: 'cburnett' };
const settings = { ...DEFAULTS };

const url = (set, code) => `https://raw.githubusercontent.com/lichess-org/lila/master/public/piece/${set}/${code}.svg`;
export const pieceUrl = code => url(settings.pieces, code); // code is e.g. 'wN'

// Black or white text, whichever reads better on the color
const textOn = hex => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 140 ? '#17212b' : '#eef2f4';
};

function apply() {
  const root = document.documentElement.style;
  const bg = settings.theme === 'custom' ? settings.bg : (THEMES[settings.theme] ?? THEMES.slate)[1];
  const [light, dark] = settings.board === 'custom' ? [settings.light, settings.dark]
    : (BOARDS[settings.board] ?? BOARDS.wood).slice(1);
  const text = textOn(bg);
  // --panel, --line and --dim are mixed from these in styles.css. --brass is the accent
  for (const [k, v] of Object.entries({ bg, text, brass: settings.accent, 'on-accent': textOn(settings.accent),
    light, dark, font: `'${settings.font}'` })) root.setProperty('--' + k, v);
  root.colorScheme = text === '#17212b' ? 'light' : 'dark';
  for (const img of document.querySelectorAll('img[data-piece]')) img.src = pieceUrl(img.dataset.piece);
}

function change(patch) {
  Object.assign(settings, patch);
  try { localStorage.setItem('ct_settings', JSON.stringify(settings)); } catch {}
  apply(); render();
  dispatchEvent(new Event('ct-prefs')); // tells sync.js
}

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const choice = (active, label, patch, ...preview) => {
  const b = el('button', { className: 'choice' + (active ? ' on' : ''), onclick: () => change(patch) }, ...preview, el('span', { textContent: label }));
  b.setAttribute('aria-pressed', active);
  return b;
};
const box = (className, style) => { const e = el('i', { className }); e.style.cssText = style; return e; };
function picker(label, value, patch) {
  const input = el('input', { type: 'color', value });
  input.onchange = () => change(patch(input.value));
  return el('label', { className: 'choice' }, input, el('span', { textContent: label }));
}

// Draws the preview cards on the Settings screen
function render() {
  const $ = id => document.getElementById(id), s = settings;
  $('set-theme').replaceChildren(...Object.entries(THEMES).map(([id, [name, bg]]) => {
    const sw = box('swatch', `background:${bg};color:${textOn(bg)}`); sw.textContent = 'Aa';
    return choice(s.theme === id, name, { theme: id }, sw);
  }), picker('Custom', s.bg, v => ({ theme: 'custom', bg: v })));
  $('set-accent').replaceChildren(...Object.entries(ACCENTS).map(([name, c]) =>
    choice(s.accent === c, name, { accent: c }, box('dot', `background:${c}`))), picker('Custom', s.accent, v => ({ accent: v })));
  $('set-font').replaceChildren(...FONTS.map(f => {
    const b = choice(s.font === f, f, { font: f }, el('em', { textContent: 'The quick brown fox jumps' }));
    b.style.fontFamily = `'${f}'`;
    return b;
  }));
  $('set-board').replaceChildren(...Object.entries(BOARDS).map(([id, [name, l, d]]) =>
    choice(s.board === id, name, { board: id }, box('mini', `background:conic-gradient(${d} 25%,${l} 0 50%,${d} 0 75%,${l} 0)`))),
    picker('Custom light', s.light, v => ({ board: 'custom', light: v, dark: getComputedStyle(document.documentElement).getPropertyValue('--dark').trim() })),
    picker('Custom dark', s.dark, v => ({ board: 'custom', dark: v, light: getComputedStyle(document.documentElement).getPropertyValue('--light').trim() })));
  $('set-pieces').replaceChildren(...Object.entries(PIECES).map(([id, name]) =>
    choice(s.pieces === id, name, { pieces: id }, el('span', { className: 'samples' },
      ...['wK', 'bQ', 'wN'].map(code => el('img', { src: url(id, code), alt: code }))))));
}

for (const tab of document.querySelectorAll('[data-tab]'))
  tab.onclick = () => {
    for (const t of document.querySelectorAll('[data-tab]')) t.setAttribute('aria-selected', t === tab);
    for (const pane of document.querySelectorAll('[data-pane]')) pane.hidden = pane.dataset.pane !== tab.dataset.tab;
  };

// Read saved settings (at startup and after a sync)
export function reloadSettings() {
  try { Object.assign(settings, DEFAULTS, JSON.parse(localStorage.getItem('ct_settings'))); } catch {}
  settings.theme = { parchment: 'oak', contrast: 'gray' }[settings.theme] ?? settings.theme; // old names
  apply(); render();
}
reloadSettings();
