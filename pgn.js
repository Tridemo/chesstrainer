// PGN <-> tree, keeping variations and {name: X | note} comments
export function parseTrees(Chess, pgn) {
  return pgn.replace(/\r/g, '').split(/\n\s*\n(?=\[)/).map(game => {
    const headers = game.match(/^\[.*\]$/gm) ?? [];
    const fen = game.match(/\[FEN "([^"]+)"\]/)?.[1] ?? new Chess().fen();
    const root = { fen, kids: [], headers };
    let node = root;
    const stack = [];
    for (let t of game.replace(/^\[.*\]$/gm, '').match(/\{[^}]*\}|[()]|[^\s(){}]+/g) ?? []) {
      if (t[0] === '{') {
        const c = t.slice(1, -1).trim(), m = c.match(/^name:\s*([^|]*)\|?(.*)$/s);
        if (m) { node.name = m[1].trim(); node.note = m[2].trim(); } else node.note = c;
      } else if (t === '(') { stack.push(node); node = node.parent; }
      else if (t === ')') node = stack.pop();
      else {
        t = t.replace(/^\d+\.+/, '').replace(/[!?]+$/, '').replace(/^0-0-0/, 'O-O-O').replace(/^0-0/, 'O-O');
        if (!t || /^(\$\d+|1-0|0-1|1\/2-1\/2|\*)$/.test(t)) continue;
        node = addMove(Chess, node, t);
      }
    }
    return root;
  });
}

export function addMove(Chess, node, move) {
  const c = new Chess(node.fen), m = c.move(move); // throws if illegal
  let kid = node.kids.find(k => k.san === m.san);
  if (!kid) node.kids.push(kid = { san: m.san, from: m.from, to: m.to, promotion: m.promotion,
    before: node.fen, fen: c.fen(), parent: node, kids: [] });
  return kid;
}

export function writePgn(roots) {
  const move = n => {
    const [, turn, , , , num] = n.before.split(' ');
    const c = n.name ? `name: ${n.name} | ${n.note ?? ''}` : n.note;
    return `${num}${turn === 'w' ? '.' : '...'} ${n.san}${c ? ` {${c.replace(/[{}]/g, '')}}` : ''}`;
  };
  const after = node => {
    if (!node.kids.length) return '';
    const [main, ...side] = node.kids;
    return [move(main), ...side.map(s => `(${[move(s), after(s)].join(' ').trim()})`), after(main)].join(' ').trim();
  };
  return roots.map(r => `${r.headers.join('\n')}\n\n${after(r)} *`.trim()).join('\n\n');
}
