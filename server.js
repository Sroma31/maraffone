'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const { Game, botChooseTrump, botPlay } = require('./game');

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'application/javascript', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/' || p.startsWith('/r/')) p = '/index.html';
  const file = path.normalize(path.join(PUBLIC, p));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server });
const rooms = new Map();
const BOT_NAMES = ['Bot Gigi', 'Bot Tonino', 'Bot Rina', 'Bot Bepi'];

function newCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let c;
  do { c = Array.from({ length: 4 }, () => A[Math.floor(Math.random() * A.length)]).join(''); } while (rooms.has(c));
  return c;
}

function createRoom() {
  const code = newCode();
  const room = { code, players: [], seats: [null, null, null, null], game: null, chat: [], target: 41, maraffa: true, timers: new Set(), lastActive: Date.now() };
  rooms.set(code, room);
  return room;
}

function seatInfo(room, i) {
  const s = room.seats[i];
  if (!s) return null;
  if (s.bot) return { name: s.name, bot: true, online: true };
  const p = room.players.find(p => p.id === s.id);
  return { name: p ? p.name : '?', bot: false, online: !!(p && p.ws) };
}

function seatOf(room, pid) {
  return room.seats.findIndex(s => s && !s.bot && s.id === pid);
}

function send(ws, msg) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); }

function broadcast(room) {
  room.lastActive = Date.now();
  for (const p of room.players) {
    if (!p.ws) continue;
    const seat = seatOf(room, p.id);
    send(p.ws, {
      type: 'state',
      room: {
        code: room.code,
        seats: [0, 1, 2, 3].map(i => seatInfo(room, i)),
        hostId: room.players[0] && room.players[0].id,
        you: { id: p.id, seat: seat >= 0 ? seat : null, name: p.name },
        target: room.target,
        maraffa: room.maraffa,
        chat: room.chat.slice(-50),
        spectators: room.players.filter(q => seatOf(room, q.id) < 0).map(q => q.name),
      },
      game: room.game ? room.game.view(seat >= 0 ? seat : null) : null,
    });
  }
}

function later(room, ms, fn) {
  const t = setTimeout(() => { room.timers.delete(t); try { fn(); } catch (e) { console.error(e); } }, ms);
  room.timers.add(t);
}

// Fa avanzare il gioco: bot, chiusura prese, ecc.
function tick(room) {
  const g = room.game;
  if (!g || room.busy) return;
  if (g.pendingTrick) {
    room.busy = true;
    later(room, 1600, () => { room.busy = false; g.resolveTrick(); broadcast(room); tick(room); });
    return;
  }
  if (g.phase === 'choosing') {
    const s = room.seats[g.chooser];
    if (s && s.bot) {
      room.busy = true;
      later(room, 900, () => { room.busy = false; if (!(room.seats[g.chooser] || {}).bot || g.phase !== 'choosing') return tick(room); g.chooseTrump(g.chooser, botChooseTrump(g.hands[g.chooser])); broadcast(room); tick(room); });
    }
    return;
  }
  if (g.phase === 'playing') {
    const s = room.seats[g.turn];
    if (s && s.bot) {
      room.busy = true;
      later(room, 700 + Math.random() * 500, () => {
        room.busy = false;
        if (g.phase !== 'playing' || g.pendingTrick || !(room.seats[g.turn] || {}).bot) return tick(room);
        const m = botPlay(g, g.turn);
        g.play(g.turn, m.card.id, m.signal);
        broadcast(room); tick(room);
      });
    }
    return;
  }
  if (g.phase === 'handEnd') {
    // Se al tavolo ci sono solo bot si prosegue da soli
    if (room.seats.every(s => s && s.bot)) {
      room.busy = true;
      later(room, 3000, () => { room.busy = false; g.nextHand(); broadcast(room); tick(room); });
    }
  }
}

function handle(ws, state, msg) {
  const t = msg.type;
  if (t === 'create' || t === 'join') {
    const name = String(msg.name || '').trim().slice(0, 20) || 'Giocatore';
    let room;
    if (t === 'create') room = createRoom();
    else {
      room = rooms.get(String(msg.code || '').toUpperCase().trim());
      if (!room) return send(ws, { type: 'error', message: 'Stanza non trovata' });
    }
    let p = msg.token && room.players.find(p => p.token === msg.token);
    if (p) {
      if (p.ws && p.ws !== ws) send(p.ws, { type: 'kicked', message: 'Connesso da un\'altra finestra' });
      p.ws = ws; p.name = name || p.name;
    } else {
      p = { id: crypto.randomUUID(), token: crypto.randomBytes(16).toString('hex'), name, ws };
      room.players.push(p);
      // Siediti al primo posto libero se la partita non è iniziata
      if (!room.game) {
        const free = room.seats.findIndex(s => !s);
        if (free >= 0) room.seats[free] = { id: p.id };
      }
    }
    state.room = room; state.player = p;
    send(ws, { type: 'joined', code: room.code, token: p.token });
    broadcast(room);
    return;
  }

  const room = state.room, p = state.player;
  if (!room || !p) return send(ws, { type: 'error', message: 'Non sei in una stanza' });
  const isHost = room.players[0] && room.players[0].id === p.id;
  const mySeat = seatOf(room, p.id);
  const g = room.game;
  const lobby = !g || g.phase === 'gameOver';

  switch (t) {
    case 'sit': {
      const i = msg.seat;
      if (!(i >= 0 && i < 4)) return;
      const occ = room.seats[i];
      if (occ && !(occ.bot && (lobby || mySeat < 0))) return send(ws, { type: 'error', message: 'Posto occupato' });
      if (!lobby && mySeat >= 0) return send(ws, { type: 'error', message: 'Partita in corso' });
      if (mySeat >= 0) room.seats[mySeat] = null;
      room.seats[i] = { id: p.id }; // anche durante la partita si può prendere il posto di un bot
      break;
    }
    case 'stand':
      if (!lobby) return send(ws, { type: 'error', message: 'Partita in corso' });
      if (mySeat >= 0) room.seats[mySeat] = null;
      break;
    case 'addBot': {
      if (!lobby) return;
      const i = msg.seat;
      if (!(i >= 0 && i < 4) || room.seats[i]) return;
      const used = room.seats.filter(s => s && s.bot).map(s => s.name);
      room.seats[i] = { bot: true, name: BOT_NAMES.find(n => !used.includes(n)) || 'Bot' };
      break;
    }
    case 'botReplace': {
      // Sostituisce con un bot un giocatore disconnesso
      const i = msg.seat;
      const si = seatInfo(room, i);
      if (!si || si.bot || si.online || (mySeat < 0 && !isHost)) return;
      const used = room.seats.filter(s => s && s.bot).map(s => s.name);
      room.seats[i] = { bot: true, name: BOT_NAMES.find(n => !used.includes(n)) || 'Bot' };
      room.chat.push({ sys: true, text: si.name + ' sostituito da un bot' });
      break;
    }
    case 'removeSeat': {
      if (!lobby || !isHost) return;
      const i = msg.seat;
      if (room.seats[i]) room.seats[i] = null;
      break;
    }
    case 'settings':
      if (!lobby || !isHost) return;
      if ([21, 31, 41, 51].includes(msg.target)) room.target = msg.target;
      if (typeof msg.maraffa === 'boolean') room.maraffa = msg.maraffa;
      break;
    case 'start':
      if (!lobby || !isHost) return;
      if (room.seats.some(s => !s)) return send(ws, { type: 'error', message: 'Servono 4 giocatori (aggiungi dei bot)' });
      for (const tm of room.timers) clearTimeout(tm);
      room.timers.clear(); room.busy = false;
      room.game = new Game({ target: room.target, maraffa: room.maraffa });
      room.chat.push({ sys: true, text: 'Partita iniziata! Ai ' + room.target + ' punti.' });
      break;
    case 'chooseTrump':
      if (!g) return;
      g.chooseTrump(mySeat, msg.suit);
      if (g.maraffa) room.chat.push({ sys: true, text: (seatInfo(room, g.maraffa.seat).name) + ' ha la Maraffa! +3 punti' });
      break;
    case 'play':
      if (!g) return;
      g.play(mySeat, msg.card, msg.signal);
      break;
    case 'nextHand':
      if (!g || g.phase !== 'handEnd' || mySeat < 0) return;
      g.nextHand();
      break;
    case 'backToLobby':
      if (!isHost || !g || g.phase !== 'gameOver') return;
      room.game = null;
      break;
    case 'chat': {
      const text = String(msg.text || '').trim().slice(0, 200);
      if (!text) return;
      room.chat.push({ name: p.name, text });
      if (room.chat.length > 100) room.chat.splice(0, room.chat.length - 100);
      break;
    }
    default: return;
  }
  broadcast(room);
  tick(room);
}

wss.on('connection', ws => {
  const state = {};
  ws.on('message', data => {
    let msg;
    try { msg = JSON.parse(data); } catch { return; }
    try { handle(ws, state, msg); }
    catch (e) { send(ws, { type: 'error', message: e.message }); }
  });
  ws.on('close', () => {
    if (state.player && state.player.ws === ws) {
      state.player.ws = null;
      broadcast(state.room);
    }
  });
});

// Pulizia stanze inattive (6 ore)
setInterval(() => {
  const now = Date.now();
  for (const [code, r] of rooms) {
    if (r.players.every(p => !p.ws) && now - r.lastActive > 6 * 3600e3) {
      for (const t of r.timers) clearTimeout(t);
      rooms.delete(code);
    }
  }
}, 600e3).unref();

server.listen(PORT, () => console.log('Maraffone in ascolto su http://localhost:' + PORT));
