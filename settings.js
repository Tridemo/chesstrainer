// Settings: app theme, board colors and piece set. Saved in localStorage.
// To add a preset, add one line to the matching list below.
const THEMES = { // background, cards, lines, text, muted, accent, text on accent, scheme, font
  slate: ['Dark Slate', '#16212b', '#1f2e3a', '#334755', '#e8eef0', '#9db0ba', '#d9b566', '#16212b', 'dark', 'Sora'],
  light: ['Classic Light', '#f4f6f8', '#ffffff', '#c9d1d8', '#17212b', '#56646f', '#1f5fa8', '#ffffff', 'light', 'Inter'],
  parchment: ['Warm Parchment', '#f1e6cf', '#faf3e3', '#cdb994', '#3b2d1f', '#6f5c45', '#8a4b22', '#ffffff', 'light', 'Lora'],
  contrast: ['High Contrast', '#000000', '#000000', '#ffffff', '#ffffff', '#e0e0e0', '#ffd400', '#000000', 'dark', 'Atkinson Hyperlegible'],
};
const BOARDS = { // light square, dark square
  wood: ['Classic Wood', '#e8d5b0', '#a97e5c'],
  green: ['Tournament Green', '#eeeed2', '#5f8244'],
  blue: ['Blue/Gray', '#dee3e6', '#6d8796'],
  walnut: ['Walnut', '#d9bc94', '#6e4a32'],
};
// Lichess piece sets
const PIECES = { cburnett: ['Standard (Cburnett)'], california: ['Modern (California)'], merida: ['Classic (Merida)'] };
const LISTS = { theme: THEMES, board: BOARDS, pieces: PIECES };

const settings = { theme: 'slate', board: 'wood', pieces: 'cburnett' };
try { Object.assign(settings, JSON.parse(localStorage.getItem('ct_settings'))); } catch {}
for (const k in LISTS) if (!LISTS[k][settings[k]]) settings[k] = Object.keys(LISTS[k])[0];

// code is color + piece letter, e.g. 'wN'
export const pieceUrl = code =>
  `https://raw.githubusercontent.com/lichess-org/lila/master/public/piece/${settings.pieces}/${code}.svg`;

function apply() {
  const root = document.documentElement.style;
  const [, bg, panel, line, text, dim, brass, onAccent, scheme, font] = THEMES[settings.theme];
  const [, light, dark] = BOARDS[settings.board];
  Object.entries({ bg, panel, line, text, dim, brass, 'on-accent': onAccent, light, dark,
    font: `'${font}'` }).forEach(([k, v]) => root.setProperty('--' + k, v));
  root.colorScheme = scheme;
  for (const img of document.querySelectorAll('img[data-piece]')) img.src = pieceUrl(img.dataset.piece);
}

// Builds the radio buttons on the Settings screen
for (const [key, list] of Object.entries(LISTS))
  for (const [id, [label]] of Object.entries(list)) {
    const input = Object.assign(document.createElement('input'),
      { type: 'radio', name: key, value: id, checked: settings[key] === id });
    input.onchange = () => {
      settings[key] = id;
      try { localStorage.setItem('ct_settings', JSON.stringify(settings)); } catch {}
      apply();
      dispatchEvent(new Event('ct-prefs')); // tells sync.js
    };
    const wrap = document.createElement('label');
    wrap.append(input, ' ' + label);
    document.getElementById('set-' + key).append(wrap);
  }
apply();

// Re-read saved settings (used after a sync)
export function reloadSettings() {
  try { Object.assign(settings, JSON.parse(localStorage.getItem('ct_settings'))); } catch {}
  for (const k in LISTS) {
    if (!LISTS[k][settings[k]]) settings[k] = Object.keys(LISTS[k])[0];
    const box = document.querySelector(`input[name="${k}"][value="${settings[k]}"]`);
    if (box) box.checked = true;
  }
  apply();
}
