const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const $ = id => document.getElementById(id);
const GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
const BISHOP = `<svg class="bishop" viewBox="0 0 45 45" aria-label="Gajah">
  <circle cx="22.5" cy="7" r="3.5"/>
  <path d="M22.5 10C16 15 13 20 13 25c0 4 2.5 7 5 8h9c2.5-1 5-4 5-8 0-5-3-10-9.500-15z"/>
  <path d="M15 33h15v4H15z"/>
  <path d="M10 37h25v5H10z"/>
</svg>`;

// Ikon gajah pada pilihan promosi
document.querySelector('#promo button[value="b"]').innerHTML = BISHOP + ' Gajah';

let cfg, user, worker, state, sel, last, moves, used, turnStart, over, keys, gameLevel;

async function rpc(fn, args) {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data;
}

const fmt = ms => {
  const s = Math.floor(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

async function loadTop() {
  const rows = await rpc('leaderboard');
  $('top').replaceChildren(...rows.map(x => {
    const li = document.createElement('li');
    li.textContent = `${x.name}: Lv ${x.level}, ${x.moves} langkah, ${fmt(x.ms)}`;
    return li;
  }));
}

function fillLevels(selected) {
  $('level').replaceChildren(...cfg.levels.map((_, i) => {
    const n = i + 1, locked = n > user.unlocked;
    const o = new Option(locked ? `${n} 🔒` : n, n);
    o.disabled = locked;
    return o;
  }));
  $('level').value = selected;
}

$('auth').onsubmit = async e => {
  e.preventDefault();
  const act = e.submitter.value;
  const args = { p_name: $('name').value, p_pass: $('pass').value };
  try {
    if (act === 'register') await rpc('register', args);
    user = await rpc('login', args);
    $('authMsg').textContent = '';
    $('auth').reset();
    $('auth').hidden = true;
    $('game').hidden = false;
    $('who').textContent = user.name;
    fillLevels(user.unlocked);
    start();
  } catch (err) {
    $('authMsg').textContent = err.message;
  }
};

$('logout').onclick = () => location.reload();
$('new').onclick = $('level').onchange = $('style').onchange = () => start();
function start() {
  if (worker) worker.terminate();
  worker = new Worker('bot.js');
  worker.onmessage = e => play(e.data);
  state = newState();
  gameLevel = Number($('level').value);
  sel = last = null;
  moves = used = 0;
  over = false;
  keys = { [posKey(state)]: 1 };
  turnStart = performance.now();
  $('status').textContent = 'Giliran Anda';
    notes = [];
  taken = { w: [], b: [] };
  showInfo();
  render();
}

function render() {
  const targets = sel === null ? [] : legal(state).filter(m => m.f === sel).map(m => m.t);
  $('board').replaceChildren(...state.b.map((p, i) => {
    const el = document.createElement('button');
    el.className = 'sq';
    if (((i >> 3) + i) % 2) el.classList.add('dark');
    if (p) {
      el.classList.add(isW(p) ? 'w' : 'b');
      if (p.toLowerCase() === 'b') el.innerHTML = BISHOP;
      else el.textContent = GLYPH[p.toLowerCase()] + '\uFE0E';
    }
    if (last && (i === last.f || i === last.t)) el.classList.add('last');
    if (i === sel) el.classList.add('sel');
    if (targets.includes(i)) el.classList.add('hint');
        if (i % 8 === 0) el.dataset.rank = 8 - (i >> 3);
    if (i >= 56) el.dataset.file = 'abcdefgh'[i & 7];
    el.onclick = () => click(i);
    return el;
  }));
}

async function click(i) {
  if (over || !state.w) return;
  const options = legal(state).filter(m => m.f === sel && m.t === i);
  if (!options.length) {
    sel = isW(state.b[i]) ? i : null;
    return render();
  }
  let move = options[0];
  if (move.p) {
    const game = state;
    const piece = await askPromotion();
    if (!piece || game !== state) return;
    move = options.find(m => m.p === piece);
  }
  used += performance.now() - turnStart;
  moves++;
  play(move);
}

function askPromotion() {
  return new Promise(resolve => {
    const d = $('promo');
    d.returnValue = '';
    d.onclose = () => resolve(d.returnValue);
    d.showModal();
  });
}

function play(m) {
    const before = state;
  state = make(state, m);
  record(before, m);
  last = m;
  sel = null;
  const key = posKey(state);
  keys[key] = (keys[key] || 0) + 1;
  render();

  const check = inCheck(state, state.w);
  if (!legal(state).length) {
    if (!check) return finish('Remis (stalemate)');
    if (state.w) return finish('Skakmat! Bot menang');
    finish('Skakmat! Anda menang 🎉');
    return saveWin();
  }
  const rest = state.b.filter(p => p && p.toLowerCase() !== 'k');
  if (!rest.length || (rest.length === 1 && 'nb'.includes(rest[0].toLowerCase())))
    return finish('Remis (bidak tidak cukup)');
  if (state.half >= 100) return finish('Remis (aturan 50 langkah)');
  if (keys[key] >= 3) return finish('Remis (posisi terulang 3 kali)');

  if (state.w) {
    turnStart = performance.now();
    $('status').textContent = check ? 'Skak! Giliran Anda' : 'Giliran Anda';
  } else {
    $('status').textContent = 'Bot berpikir...';
    worker.postMessage({
      state, level: cfg.levels[gameLevel - 1],
      style: cfg.styles[$('style').value], seen: Object.keys(keys)
    });
  }
}

function finish(text) {
  over = true;
  $('status').textContent = text;
}

async function saveWin() {
  const data = { p_token: user.token, p_level: gameLevel, p_moves: moves, p_ms: Math.round(used) };
  try {
    user.unlocked = await rpc('submit_win', data);
    fillLevels(gameLevel);
    await loadTop();
    if (gameLevel < 20) $('status').textContent += ` Level ${gameLevel + 1} terbuka.`;
  } catch (err) {
    $('status').textContent = 'Gagal menyimpan: ' + err.message;
  }
}

setInterval(() => {
  if (!state) return;
  const now = !over && state.w ? performance.now() - turnStart : 0;
  $('timer').textContent = `⏱ ${fmt(used + now)} | Langkah: ${moves}`;
}, 250);

(async () => {
  try {
    cfg = await (await fetch('levels.json')).json();
    $('style').replaceChildren(...Object.keys(cfg.styles).map(n => new Option(n, n)));
    $('visits').textContent = 'Kunjungan: ' + await rpc('visit');
    await loadTop();
  } catch (err) {
    $('authMsg').textContent = 'Gagal memuat: ' + err.message;
  }
})();
const NAMES = { k: 'Raja', q: 'Menteri', r: 'Benteng', b: 'Gajah', n: 'Kuda', p: 'Pion' };
let notes = [], taken = { w: [], b: [] };
const square = i => 'abcdefgh'[i & 7] + (8 - (i >> 3));

function record(before, m) {
  const LETTER = { k: 'R', q: 'M', r: 'B', b: 'G', n: 'K', p: '' };
  const letter = p => LETTER[p.toLowerCase()];
  const victim = m.flag === 'ep' ? (before.w ? 'p' : 'P') : before.b[m.t];
  let text;

  if (m.flag === 'castle') {
    text = m.t > m.f ? '0-0' : '0-0-0';
  } else {
    text = letter(before.b[m.f]) + square(m.f)
         + (victim ? 'x' + letter(victim) : '-') + square(m.t);
    if (m.p) text += '=' + LETTER[m.p];
  }

  if (inCheck(state, state.w)) {
    const king = state.b.indexOf(state.w ? 'K' : 'k');
    const checkers = new Set(pseudo({ ...state, w: !state.w })
      .filter(x => x.t === king).map(x => x.f));
    if (!legal(state).length) text += '#';
    else text += checkers.size > 1 ? '++' : '+';
  }

  if (victim) taken[before.w ? 'w' : 'b'].push(victim);
  notes.push(text);
  showInfo();
}

function showInfo() {
  const n = notes.length;
  $('lastMove').textContent = n ? `${n % 2 ? 'Anda' : 'Bot'}: ${notes[n - 1]}` : '';

  const rows = [];
  for (let i = 0; i < n; i += 2) {
    const li = document.createElement('li');
    li.textContent = `${notes[i]}  |  ${notes[i + 1] || '...'}`;
    rows.push(li);
  }
  $('moves').replaceChildren(...rows);
  $('moves').scrollTop = $('moves').scrollHeight;

  for (const [side, id] of [['w', 'takenW'], ['b', 'takenB']]) {
    $(id).replaceChildren(...taken[side].map(p => {
      const el = document.createElement('span');
      el.className = 'pc ' + (isW(p) ? 'w' : 'b');
      if (p.toLowerCase() === 'b') el.innerHTML = BISHOP;
      else el.textContent = GLYPH[p.toLowerCase()] + '\uFE0E';
      return el;
    }));
  }
}
