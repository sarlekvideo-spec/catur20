// Papan: indeks 0 = a8, 63 = h1. Huruf besar = terang, kecil = gelap.
const isW = p => !!p && p === p.toUpperCase();
const DIRS = {
  n: [[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]],
  b: [[1,1],[1,-1],[-1,1],[-1,-1]],
  r: [[1,0],[-1,0],[0,1],[0,-1]]
};
DIRS.q = DIRS.k = [...DIRS.b, ...DIRS.r];
const inside = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;

function newState() {
  const b = [...'rnbqkbnr', ...'pppppppp', ...Array(32).fill(''),
             ...'PPPPPPPP', ...'RNBQKBNR'];
  return { b, w: true, c: 'KQkq', ep: -1, half: 0 };
}

function attacked(b, sq, byW) {
  const r = sq >> 3, c = sq & 7;
  const get = (y, x) => inside(y, x) ? b[y * 8 + x] : null;
  const as = t => byW ? t.toUpperCase() : t;
  const pr = byW ? r + 1 : r - 1;
  if (get(pr, c - 1) === as('p') || get(pr, c + 1) === as('p')) return true;
  if (DIRS.n.some(([y, x]) => get(r + y, c + x) === as('n'))) return true;
  if (DIRS.k.some(([y, x]) => get(r + y, c + x) === as('k'))) return true;
  for (const [type, dirs] of [['b', DIRS.b], ['r', DIRS.r]]) {
    for (const [y, x] of dirs) {
      let i = r + y, j = c + x;
      while (get(i, j) === '') { i += y; j += x; }
      const p = get(i, j);
      if (p === as(type) || p === as('q')) return true;
    }
  }
  return false;
}

const inCheck = (s, w) => attacked(s.b, s.b.indexOf(w ? 'K' : 'k'), !w);

function pseudo(s) {
  const out = [], b = s.b, w = s.w;
  const add = (f, t, flag) => out.push({ f, t, flag });
  for (let f = 0; f < 64; f++) {
    const p = b[f];
    if (!p || isW(p) !== w) continue;
    const r = f >> 3, c = f & 7, type = p.toLowerCase();
    if (type === 'p') {
      const d = w ? -1 : 1, y = r + d;
      const push = (t, flag) => {
        if (y === 0 || y === 7) for (const pr of 'qrbn') out.push({ f, t, p: pr });
        else add(f, t, flag);
      };
      if (!b[y * 8 + c]) {
        push(y * 8 + c);
        if (r === (w ? 6 : 1) && !b[(y + d) * 8 + c]) add(f, (y + d) * 8 + c, 'double');
      }
      for (const x of [c - 1, c + 1]) {
        if (!inside(y, x)) continue;
        const t = y * 8 + x;
        if (b[t] && isW(b[t]) !== w) push(t);
        else if (t === s.ep) add(f, t, 'ep'); // en passant
      }
      continue;
    }
    const slide = 'brq'.includes(type);
    for (const [dy, dx] of DIRS[type]) {
      let y = r + dy, x = c + dx;
      while (inside(y, x)) {
        const t = y * 8 + x;
        if (b[t] && isW(b[t]) === w) break;
        add(f, t);
        if (b[t] || !slide) break;
        y += dy; x += dx;
      }
    }
    // Rokade
    const home = w ? 60 : 4;
    if (type === 'k' && f === home && !attacked(b, home, !w)) {
      const rook = w ? 'R' : 'r';
      if (s.c.includes(w ? 'K' : 'k') && b[home + 3] === rook && !b[home + 1] && !b[home + 2]
          && !attacked(b, home + 1, !w) && !attacked(b, home + 2, !w))
        add(f, home + 2, 'castle');
      if (s.c.includes(w ? 'Q' : 'q') && b[home - 4] === rook && !b[home - 1] && !b[home - 2]
          && !b[home - 3] && !attacked(b, home - 1, !w) && !attacked(b, home - 2, !w))
        add(f, home - 2, 'castle');
    }
  }
  return out;
}

function make(s, m) {
  const b = s.b.slice(), p = b[m.f], cap = b[m.t];
  b[m.t] = m.p ? (s.w ? m.p.toUpperCase() : m.p) : p;
  b[m.f] = '';
  if (m.flag === 'ep') b[(m.f >> 3) * 8 + (m.t & 7)] = '';
  if (m.flag === 'castle') {
    const from = m.t > m.f ? m.f + 3 : m.f - 4;
    b[(m.f + m.t) / 2] = b[from];
    b[from] = '';
  }
  let c = s.c;
  for (const [sq, rights] of [[60,'KQ'],[63,'K'],[56,'Q'],[4,'kq'],[7,'k'],[0,'q']])
    if (m.f === sq || m.t === sq) for (const x of rights) c = c.replace(x, '');
  return { b, w: !s.w, c,
    ep: m.flag === 'double' ? (m.f + m.t) / 2 : -1,
    half: cap || p.toLowerCase() === 'p' ? 0 : s.half + 1 };
}

const legal = s => pseudo(s).filter(m => !inCheck(make(s, m), s.w));
const posKey = s => s.b.map(p => p || '.').join('') + s.w + s.c + s.ep;