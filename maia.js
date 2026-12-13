// Maia-3 23M in the browser. Encoding follows CSSLab/maia3 (dataset.py, utils.py).
const URL23 = 'https://huggingface.co/bqrio/maia3-onnx/resolve/main/maia3-23m.fp16.onnx';
const ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/';
const sqIndex = s => (s.charCodeAt(1) - 49) * 8 + (s.charCodeAt(0) - 97); // a1 = 0
const mirror = s => s[0] + (9 - +s[1]);

// 64 squares x 12 piece planes, always seen from the side to move
export function tokenize(fen) {
  const [placement, turn] = fen.split(' ');
  const tokens = new Float32Array(64 * 12);
  placement.split('/').forEach((row, r) => {
    let file = 0;
    for (const c of row) {
      if (c >= '1' && c <= '8') { file += +c; continue; }
      const white = c === c.toUpperCase();
      const rank = turn === 'b' ? r : 7 - r;       // flip the board for Black
      const own = white === (turn === 'w');
      tokens[(rank * 8 + file) * 12 + 'pnbrqk'.indexOf(c.toLowerCase()) + (own ? 0 : 6)] = 1;
      file++;
    }
  });
  return tokens;
}

export function moveIndex({ from, to, promotion }, turn) {
  if (turn === 'b') { from = mirror(from); to = mirror(to); }
  if (!promotion) return sqIndex(from) * 64 + sqIndex(to);
  return 4096 + ((from.charCodeAt(0) - 97) * 8 + to.charCodeAt(0) - 97) * 4 + 'qrbn'.indexOf(promotion);
}

let loading;
export function loadMaia() {
  loading ??= (async () => {
    const ort = await import(ORT + 'ort.webgpu.min.mjs');
    ort.env.wasm.wasmPaths = ORT;
    ort.env.wasm.numThreads = 1;
    let res, cache;
    try { cache = await caches.open('maia'); res = await cache.match(URL23); } catch {}
    if (!res) {
      res = await fetch(URL23);
      if (!res.ok) throw new Error(`model download ${res.status}`);
      cache?.put(URL23, res.clone()).catch(() => {});
    }
    const session = await ort.InferenceSession.create(await res.arrayBuffer(),
      { executionProviders: ['wasm'], graphOptimizationLevel: 'basic' });
    return { ort, session };
  })().catch(e => { loading = null; throw e; });
  return loading;
}

// legal: chess.js verbose moves. Samples a move the way people of this rating choose.
export async function maiaMove(fen, legal, elo, topP = 0.95) {
  const { ort, session } = await loadMaia();
  const rating = () => new ort.Tensor('float32', new Float32Array([elo]), [1]);
  const out = await session.run({
    tokens: new ort.Tensor('float32', tokenize(fen), [1, 64, 12]),
    elo_self: rating(), elo_oppo: rating(),
  });
  const turn = fen.split(' ')[1];
  const scored = legal.map(m => ({ m, l: out.logits_move.data[moveIndex(m, turn)] }));
  const max = Math.max(...scored.map(x => x.l));
  const sum = scored.reduce((s, x) => s + (x.p = Math.exp(x.l - max)), 0);
  scored.sort((a, b) => b.p - a.p);
  const pool = [];
  let mass = 0;
  for (const x of scored) { pool.push(x); mass += x.p / sum; if (mass >= topP) break; }
  let r = Math.random() * mass * sum;
  const pick = pool.find(x => (r -= x.p) <= 0) ?? pool[0];
  return { san: pick.m.san, chance: pick.p / sum };
}
