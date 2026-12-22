importScripts('engine.js');

const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
const INF = 1e9;
let style, deadline, depthNow, useQ;

// Skor dari sudut pandang bot (gelap)
function evaluate(s) {
  let score = 0, material = 0, bishops = 0, pieces = 0;
  const wk = s.b.indexOf('K'), bk = s.b.indexOf('k');
  for (const p of s.b) if (p && !'pPkK'.includes(p)) material += VAL[p.toLowerCase()];
  const end = material < 2600;
  const dist = (a, b) => Math.max(Math.abs((a >> 3) - (b >> 3)), Math.abs((a & 7) - (b & 7)));
  const files = Array(8).fill(0);

  for (let i = 0; i < 64; i++) {
    const p = s.b[i];
    if (!p) continue;
    const t = p.toLowerCase(), white = isW(p), r = i >> 3, c = i & 7;
    const center = 6 - Math.abs(r - 3.5) - Math.abs(c - 3.5);
    const adv = white ? 6 - r : r - 1;
    let v = VAL[t];
    if (t === 'p') v += adv * (end ? 12 : 4) + (c > 1 && c < 6 ? adv * 4 : 0);
    else if (t === 'k') v += center * (end ? 10 : -10);
    else v += center * (t === 'n' ? 8 : t === 'b' ? 5 : 2);
    score += white ? -v : v;
    if (white) continue;

    // Bonus gaya (hanya warna bot, nilainya kecil)
    pieces++;
    if (t === 'b') bishops++;
    if (t === 'p') files[c]++;
    score += (style.center || 0) * center * 2;
    if ('nbrq'.includes(t)) {
      score += (style.attack || 0) * (7 - dist(i, wk)) * 3;
      score += (style.guard || 0) * (7 - dist(i, bk)) * 2;
      let free = 0;
      for (const [y, x] of DIRS[t])
        if (inside(r + y, c + x) && !s.b[(r + y) * 8 + c + x]) free++;
      score += (style.mob || 0) * free * 2;
    }
  }
  files.forEach((n, i) => {
    if (n > 1) score -= (style.pawns || 0) * 12 * (n - 1);
    if (n && !files[i - 1] && !files[i + 1]) score -= (style.pawns || 0) * 10;
  });
  if (bishops > 1) score += (style.pair || 1) * 20;
  score += (style.trade || 0) * (16 - pieces) * 4;
  return score;
}

function search(s, depth, alpha, beta, ply) {
  if (depthNow > 1 && Date.now() > deadline) throw 'waktu';
  const quiet = depth <= 0;
  const check = !quiet && inCheck(s, s.w);
  if (quiet) {
    const v = s.w ? -evaluate(s) : evaluate(s);
    if (!useQ || depth <= -5 || v >= beta) return v;
    alpha = Math.max(alpha, v);
  }
  let moves = pseudo(s);
  if (quiet) moves = moves.filter(m => s.b[m.t] || m.p);
  const order = m => (s.b[m.t] ? 10 * VAL[s.b[m.t].toLowerCase()] - VAL[s.b[m.f].toLowerCase()] / 10 : 0) + (m.p ? VAL[m.p] : 0);
  moves.sort((a, b) => order(b) - order(a));
  let any = false;
  for (const m of moves) {
    const n = make(s, m);
    if (inCheck(n, s.w)) continue;
    any = true;
    const v = -search(n, depth - 1, -beta, -alpha, ply + 1);
    if (v >= beta) return v;
    alpha = Math.max(alpha, v);
  }
  if (!any && !quiet) return check ? -100000 + ply : 0;
  if (s.half >= 100) return 0;
  return alpha;
}

onmessage = ({ data }) => {
  const [maxDepth, ms, noise, blunder] = data.level;
  const s = data.state, seen = new Set(data.seen), moves = legal(s);
  style = data.style;
  useQ = maxDepth >= 2;
  let choice = moves[Math.random() * moves.length | 0];

  if (Math.random() >= blunder) {
    deadline = Date.now() + ms;
    try {
      for (depthNow = 1; depthNow <= maxDepth; depthNow++) {
        let top = -INF, best = -INF, pick;
        for (const m of moves) {
          const n = make(s, m);
          const alpha = top === -INF ? -INF : top - noise - 1;
          const v = seen.has(posKey(n)) ? 0 : -search(n, depthNow - 1, -INF, -alpha, 1);
          if (v <= alpha) continue;
          top = Math.max(top, v);
          const j = v + Math.random() * noise;
          if (j > best) { best = j; pick = m; }
        }
        choice = pick;
        moves.sort((a, b) => (b === pick) - (a === pick));
      }
    } catch (e) { if (e !== 'waktu') throw e; }
  }
  setTimeout(() => postMessage(choice), 300);
};