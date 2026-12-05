'use strict';
const $ = s => document.querySelector(s);
const SUITS = ['denari', 'coppe', 'spade', 'bastoni'];
const SUIT_NAMES = { denari: 'Denari', coppe: 'Coppe', spade: 'Spade', bastoni: 'Bastoni' };
const RANK = { 1: 'A', 8: 'F', 9: 'C', 10: 'R' };
const FIG = { 8: 'Fante', 9: 'Cavallo', 10: 'Re' };
const CARD_NAME = { 1: 'Asso', 2: 'Due', 3: 'Tre', 4: 'Quattro', 5: 'Cinque', 6: 'Sei', 7: 'Sette', 8: 'Fante', 9: 'Cavallo', 10: 'Re' };
const POS = ['bottom', 'right', 'top', 'left'];

const ICONS = {
  denari: '<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="17" fill="#e0a92e" stroke="#8a5a0b" stroke-width="2"/><circle cx="20" cy="20" r="11" fill="none" stroke="#8a5a0b" stroke-width="1.6"/><path d="M20 12l2.3 5.2 5.7.5-4.3 3.8 1.3 5.5L20 24.2 15 27l1.3-5.5L12 17.7l5.7-.5z" fill="#8a5a0b"/></svg>',
  coppe: '<svg viewBox="0 0 40 40"><path d="M8 5h24c0 11-5 17-12 17S8 16 8 5z" fill="currentColor"/><path d="M11 8h18" stroke="#fff6" stroke-width="1.5"/><rect x="18" y="21" width="4" height="9" fill="currentColor"/><ellipse cx="20" cy="33" rx="9" ry="3.2" fill="currentColor"/></svg>',
  spade: '<svg viewBox="0 0 40 40"><path d="M20 2l3.2 6v20h-6.4V8z" fill="currentColor"/><path d="M20 6v21" stroke="#fff7" stroke-width="1"/><rect x="10" y="27" width="20" height="3.5" rx="1.5" fill="currentColor"/><rect x="18.2" y="30" width="3.6" height="6" fill="#7a4a1f"/><circle cx="20" cy="37.2" r="2.3" fill="currentColor"/></svg>',
  bastoni: '<svg viewBox="0 0 40 40"><path d="M15 37c-1.5 0-2.5-1-2.2-2.5L19 5c.6-2.5 2.2-3.6 4.2-3.3 2.4.4 3.4 2.4 2.8 4.8L18 35.3c-.4 1.1-1.6 1.7-3 1.7z" fill="currentColor"/><circle cx="22" cy="12" r="1.6" fill="#fff8"/><circle cx="19.4" cy="21" r="1.6" fill="#fff8"/><circle cx="17" cy="29" r="1.6" fill="#fff8"/></svg>',
};

let ws, state = null, game = null, room = null, signal = null;
let session = JSON.parse(localStorage.getItem('maraffone') || '{}');
const saveSession = () => localStorage.setItem('maraffone', JSON.stringify(session));

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2600);
}

// ---------- Connessione ----------
let pending = null, retry = 0;
function connect() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  ws = new WebSocket(proto + '://' + location.host);
  ws.onopen = () => {
    retry = 0;
    if (pending) { ws.send(JSON.stringify(pending)); }
    else if (session.code && session.token) rejoin();
  };
  ws.onmessage = e => onMessage(JSON.parse(e.data));
  ws.onclose = () => { setTimeout(connect, Math.min(5000, 500 * 2 ** retry++)); };
}
function sendMsg(m) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(m));
  else toast('Connessione in corso…');
}
function rejoin() {
  ws.send(JSON.stringify({ type: 'join', code: session.code, token: session.token, name: session.name }));
}

function onMessage(m) {
  if (m.type === 'joined') {
    pending = null;
    session.code = m.code; session.token = m.token; saveSession();
    if (location.pathname !== '/r/' + m.code) history.replaceState(null, '', '/r/' + m.code);
  } else if (m.type === 'state') {
    room = m.room; game = m.game; render();
  } else if (m.type === 'error') {
    toast(m.message);
    if (m.message === 'Stanza non trovata') {
      pending = null; delete session.code; delete session.token; saveSession();
      history.replaceState(null, '', '/'); show('home');
    }
  } else if (m.type === 'kicked') {
    toast(m.message);
  }
}

// ---------- Home ----------
$('#nameInput').value = session.name || '';
const urlCode = (location.pathname.match(/^\/r\/([A-Za-z]{4})/) || [])[1];
if (urlCode) $('#codeInput').value = urlCode.toUpperCase();
if (urlCode && session.code !== urlCode.toUpperCase()) { delete session.token; session.code = null; }

function getName() {
  const n = $('#nameInput').value.trim();
  if (!n) { toast('Scrivi il tuo nome'); $('#nameInput').focus(); return null; }
  session.name = n; saveSession(); return n;
}
$('#createBtn').onclick = () => {
  const name = getName(); if (!name) return;
  pending = { type: 'create', name };
  if (ws.readyState === 1) ws.send(JSON.stringify(pending));
};
$('#joinBtn').onclick = () => {
  const name = getName(); if (!name) return;
  const code = $('#codeInput').value.trim().toUpperCase();
  if (code.length !== 4) return toast('Il codice ha 4 lettere');
  pending = { type: 'join', code, name, token: session.code === code ? session.token : undefined };
  if (ws.readyState === 1) ws.send(JSON.stringify(pending));
};
$('#codeInput').addEventListener('keydown', e => { if (e.key === 'Enter') $('#joinBtn').click(); });

// ---------- Lobby ----------
$('#copyLink').onclick = () => {
  const url = location.origin + '/r/' + room.code;
  navigator.clipboard?.writeText(url).then(() => toast('Link copiato!'), () => toast(url));
};
$('#targetSel').onchange = e => sendMsg({ type: 'settings', target: +e.target.value });
$('#maraffaChk').onchange = e => sendMsg({ type: 'settings', maraffa: e.target.checked });
$('#startBtn').onclick = () => sendMsg({ type: 'start' });

function show(id) {
  for (const s of ['home', 'lobby', 'game']) $('#' + s).classList.toggle('hidden', s !== id);
}

function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

function renderLobby() {
  const isHost = room.hostId === room.you.id;
  $('#lobbyCode').textContent = room.code;
  const seats = $('#seats'); seats.innerHTML = '';
  // Disposizione: 0 e 2 compagni, 1 e 3 compagni
  for (const i of [0, 1, 2, 3]) {
    const s = room.seats[i];
    const el = document.createElement('div');
    el.className = 'seat team' + (i % 2) + (room.you.seat === i ? ' mine' : '');
    const who = s ? `<div class="who">${s.bot ? '🤖' : `<span class="dot ${s.online ? '' : 'off'}"></span>`} ${esc(s.name)}${room.you.seat === i ? ' <span class="badge">tu</span>' : ''}</div>`
      : '<div class="who empty">Posto libero</div>';
    el.innerHTML = `<div class="teamlbl">Posto ${i + 1} · Coppia ${i % 2 ? 'B' : 'A'}</div>${who}<div class="actions"></div>`;
    const act = el.querySelector('.actions');
    const btn = (label, fn) => { const b = document.createElement('button'); b.className = 'btn small'; b.textContent = label; b.onclick = fn; act.append(b); };
    if (!s || s.bot) { if (room.you.seat !== i) btn('Siediti qui', () => sendMsg({ type: 'sit', seat: i })); }
    if (!s) btn('+ Bot', () => sendMsg({ type: 'addBot', seat: i }));
    if (s && isHost && room.you.seat !== i) btn('Libera', () => sendMsg({ type: 'removeSeat', seat: i }));
    if (room.you.seat === i) btn('Alzati', () => sendMsg({ type: 'stand' }));
    seats.append(el);
  }
  $('#targetSel').value = room.target;
  $('#maraffaChk').checked = room.maraffa;
  $('#targetSel').disabled = $('#maraffaChk').disabled = !isHost;
  $('#startBtn').classList.toggle('hidden', !isHost);
  $('#waitHost').classList.toggle('hidden', isHost);
  $('#spectators').textContent = room.spectators.length ? 'Spettatori: ' + room.spectators.join(', ') : '';
}

// ---------- Carte ----------
function cardEl(c, opts = {}) {
  const el = document.createElement('div');
  el.className = 'card ' + c.suit + (opts.small ? ' small' : '') + (game && c.suit === game.trump ? ' trumpcard' : '');
  el.title = CARD_NAME[c.value] + ' di ' + SUIT_NAMES[c.suit];
  const r = RANK[c.value] || c.value;
  const icon = ICONS[c.suit];
  let art;
  if (c.value >= 8) art = `<div class="art figure">${icon}<span class="fig">${FIG[c.value]}</span></div>`;
  else if (c.value === 1) art = `<div class="art one">${icon}</div>`;
  else art = `<div class="art many n${c.value}">${icon.repeat(c.value)}</div>`;
  el.innerHTML = `<div class="corner tl">${r}${icon}</div>${art}<div class="corner br">${r}${icon}</div>`;
  return el;
}
function backs(n) {
  const d = document.createElement('div'); d.className = 'backs';
  for (let i = 0; i < n; i++) { const b = document.createElement('div'); b.className = 'back'; d.append(b); }
  return d;
}

// ---------- Gioco ----------
const mySeat = () => room.you.seat ?? 0;
const relPos = seat => POS[(seat - mySeat() + 4) % 4];
const nameOf = seat => room.seats[seat] ? room.seats[seat].name : '—';
const teamName = t => nameOf(t) + ' & ' + nameOf(t + 2);

document.querySelectorAll('#signals button').forEach(b => b.onclick = () => {
  signal = signal === b.dataset.sig ? null : b.dataset.sig;
  document.querySelectorAll('#signals button').forEach(x => x.classList.toggle('on', x.dataset.sig === signal));
});

$('#chatForm').onsubmit = e => {
  e.preventDefault();
  const v = $('#chatInput').value.trim();
  if (v) sendMsg({ type: 'chat', text: v });
  $('#chatInput').value = '';
};

function renderGame() {
  const g = game, me = room.you.seat;
  $('#gameCode').textContent = room.code;
  $('#t0name').textContent = teamName(0);
  $('#t1name').textContent = teamName(1);
  $('#s0').textContent = g.scores[0];
  $('#s1').textContent = g.scores[1];
  $('#targetLbl').textContent = g.target;
  $('#trumpIcon').innerHTML = g.trump ? ICONS[g.trump] : '—';
  $('#trumpIcon').style.color = g.trump ? { denari: '#8a5a0b', coppe: '#b3322b', spade: '#2c5aa0', bastoni: '#2f7a3e' }[g.trump] : '';
  $('#trumpBox').title = g.trump ? SUIT_NAMES[g.trump] : '';

  // Giocatori
  for (let s = 0; s < 4; s++) {
    const pos = relPos(s);
    const el = $('#p-' + pos);
    const info = room.seats[s] || { name: '—' };
    const isTurn = (g.phase === 'playing' && g.turn === s) || (g.phase === 'choosing' && g.chooser === s);
    el.innerHTML = '';
    const tag = document.createElement('div');
    tag.className = 'tag team' + (s % 2) + (isTurn ? ' turn' : '');
    tag.innerHTML = `${info.bot ? '🤖' : `<span class="dot ${info.online ? '' : 'off'}"></span>`} ${esc(info.name)}`
      + (s === g.chooser && g.trump ? ' <span class="badge" title="Ha scelto la briscola">B</span>' : '')
      + (s === me ? ' <span class="badge">tu</span>' : '');
    if (pos !== 'bottom') el.append(backs(g.handCounts[s]));
    el.append(tag);
    if (!info.bot && !info.online && room.seats[s]) {
      const b = document.createElement('button');
      b.className = 'btn small replace'; b.textContent = 'Sostituisci con bot';
      b.onclick = () => sendMsg({ type: 'botReplace', seat: s });
      el.append(b);
    } else if (info.bot && me == null) {
      const b = document.createElement('button');
      b.className = 'btn small replace'; b.textContent = 'Prendi il posto';
      b.onclick = () => sendMsg({ type: 'sit', seat: s });
      el.append(b);
    }
  }

  // Presa sul tavolo
  const trick = $('#trick'); trick.innerHTML = '';
  for (const p of g.trick) {
    const slot = document.createElement('div');
    slot.className = 'slot s-' + relPos(p.seat) + (g.pendingTrick && g.pendingTrick.winner === p.seat ? ' winner' : '');
    slot.append(cardEl(p.card));
    if (p.signal) { const sg = document.createElement('div'); sg.className = 'sig'; sg.textContent = p.signal; slot.append(sg); }
    trick.append(slot);
  }

  // Stato
  let status = '';
  if (g.phase === 'choosing') status = g.chooser === me ? 'Scegli la briscola' : nameOf(g.chooser) + ' sceglie la briscola…';
  else if (g.pendingTrick) status = 'Prende ' + nameOf(g.pendingTrick.winner);
  else if (g.phase === 'playing') status = g.turn === me ? 'Tocca a te!' : 'Tocca a ' + nameOf(g.turn);
  else if (g.phase === 'handEnd') status = 'Mano finita';
  else if (g.phase === 'gameOver') status = 'Partita finita';
  $('#status').textContent = status;

  // Mano
  const hand = $('#hand'); hand.innerHTML = '';
  const legal = new Set(g.legal);
  const myTurn = g.phase === 'playing' && g.turn === me && !g.pendingTrick;
  for (const c of g.hand) {
    const el = cardEl(c);
    if (myTurn) {
      el.classList.add(legal.has(c.id) ? 'legal' : 'illegal');
      if (legal.has(c.id)) el.onclick = () => {
        sendMsg({ type: 'play', card: c.id, signal: g.trick.length ? undefined : signal });
        signal = null; document.querySelectorAll('#signals button').forEach(x => x.classList.remove('on'));
      };
    }
    hand.append(el);
  }
  $('#signals').classList.toggle('hidden', !(myTurn && g.trick.length === 0));
  if (me == null) { $('#p-bottom').innerHTML += ' <span class="hint">(stai guardando)</span>'; }

  // Pannello mano
  $('#handNo').textContent = '#' + g.handNo;
  $('#handInfo').innerHTML = `
    <div class="row"><span>Briscola</span><b>${g.trump ? SUIT_NAMES[g.trump] : '—'}</b></div>
    <div class="row"><span>Sceglie</span><b>${esc(nameOf(g.chooser))}</b></div>
    <div class="row"><span>Prese ${esc(teamName(0))}</span><b>${g.tricksWon[0]}</b></div>
    <div class="row"><span>Prese ${esc(teamName(1))}</span><b>${g.tricksWon[1]}</b></div>
    ${g.maraffa ? `<div class="row"><span>Maraffa</span><b>${esc(nameOf(g.maraffa.seat))} +3</b></div>` : ''}`;

  // Ultima presa
  const lt = $('#lastTrick'); lt.innerHTML = '';
  if (g.lastTrick) for (const p of g.lastTrick.cards) {
    const w = document.createElement('div');
    if (p.seat === g.lastTrick.winner) w.className = 'w';
    w.append(cardEl(p.card, { small: true }));
    const n = document.createElement('div'); n.className = 'who'; n.textContent = nameOf(p.seat); w.append(n);
    lt.append(w);
  }

  // Scelta briscola
  const choosing = g.phase === 'choosing' && g.chooser === me;
  $('#trumpModal').classList.toggle('hidden', !choosing);
  if (choosing) {
    const box = $('#suitChoices'); box.innerHTML = '';
    for (const s of SUITS) {
      const mine = g.hand.filter(c => c.suit === s);
      const mar = [1, 2, 3].every(v => mine.some(c => c.value === v));
      const b = document.createElement('button');
      b.style.color = { denari: '#8a5a0b', coppe: '#b3322b', spade: '#2c5aa0', bastoni: '#2f7a3e' }[s];
      b.innerHTML = `${ICONS[s]}<span style="color:var(--ink)">${SUIT_NAMES[s]}</span><span class="cnt">${mine.length} carte</span>${mar && room.maraffa ? '<span class="mar">Maraffa!</span>' : ''}`;
      b.onclick = () => sendMsg({ type: 'chooseTrump', suit: s });
      box.append(b);
    }
  }

  // Risultati
  const res = $('#resultModal');
  if (g.phase === 'handEnd' || g.phase === 'gameOver') {
    const r = g.handResult;
    const over = g.phase === 'gameOver';
    const myTeam = me == null ? null : me % 2;
    let title = 'Fine mano ' + g.handNo;
    if (over) title = myTeam == null ? 'Vince ' + teamName(g.winnerTeam) : (g.winnerTeam === myTeam ? 'Avete vinto! 🎉' : 'Avete perso');
    const isHost = room.hostId === room.you.id;
    $('#resultCard').innerHTML = `
      <h2>${esc(title)}</h2>
      ${over ? `<p class="hint">${esc(teamName(g.winnerTeam))} vince ${g.scores[g.winnerTeam]} a ${g.scores[1 - g.winnerTeam]}</p>` : ''}
      <table class="result-table">
        <tr><th></th><th>${esc(teamName(0))}</th><th>${esc(teamName(1))}</th></tr>
        <tr><td>Prese</td><td>${r.tricks[0]}</td><td>${r.tricks[1]}</td></tr>
        <tr><td>Punti carte</td><td>${r.points[0]}</td><td>${r.points[1]}</td></tr>
        ${r.bonus[0] || r.bonus[1] ? `<tr><td>Maraffa</td><td>${r.bonus[0] || ''}</td><td>${r.bonus[1] || ''}</td></tr>` : ''}
        <tr><td>Mano</td><td>+${r.total[0]}</td><td>+${r.total[1]}</td></tr>
        <tr class="tot"><td>Totale</td><td>${g.scores[0]}</td><td>${g.scores[1]}</td></tr>
      </table>
      ${over ? (isHost ? '<button class="btn primary big" id="againBtn">Torna al tavolo</button>' : '<p class="hint">In attesa dell\'organizzatore…</p>')
        : (me != null ? '<button class="btn primary big" id="nextBtn">Prossima mano</button>' : '<p class="hint">In attesa dei giocatori…</p>')}`;
    res.classList.remove('hidden');
    const nb = $('#nextBtn'); if (nb) nb.onclick = () => sendMsg({ type: 'nextHand' });
    const ab = $('#againBtn'); if (ab) ab.onclick = () => sendMsg({ type: 'backToLobby' });
  } else res.classList.add('hidden');
}

let lastChatLen = 0;
function renderChat() {
  const log = $('#chatLog');
  log.innerHTML = room.chat.map(m => m.sys ? `<div class="sys">${esc(m.text)}</div>` : `<div><b>${esc(m.name)}:</b> ${esc(m.text)}</div>`).join('');
  if (room.chat.length !== lastChatLen) { log.scrollTop = log.scrollHeight; lastChatLen = room.chat.length; }
}

function render() {
  if (!room) return show('home');
  if (!game) { show('lobby'); renderLobby(); return; }
  show('game'); renderGame(); renderChat();
}

connect();
