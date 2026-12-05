// Il "server" del tavolo: gira nel browser di chi crea la partita.
(function () {
'use strict';
const { Game, botChooseTrump, botPlay } = window.Maraffone;
const BOT_NAMES = ['Bot Gigi', 'Bot Tonino', 'Bot Rina', 'Bot Bepi'];
const SAVE_KEY = 'maraffone-host';

function rid(n) {
  const a = new Uint8Array(n); crypto.getRandomValues(a);
  return Array.from(a, b => b.toString(16).padStart(2, '0')).join('');
}

class HostRoom {
  constructor(code, saved) {
    this.code = code;
    this.players = [];   // {id, token, name, conn}
    this.seats = [null, null, null, null];
    this.chat = [];
    this.target = 41;
    this.maraffa = true;
    this.game = null;
    this.timers = new Set();
    this.busy = false;
    if (saved && saved.code === code) {
      this.players = saved.players.map(p => ({ ...p, conn: null }));
      this.seats = saved.seats;
      this.chat = saved.chat;
      this.target = saved.target;
      this.maraffa = saved.maraffa;
      this.game = saved.game ? Game.fromJSON(saved.game) : null;
    }
  }

  save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        code: this.code, seats: this.seats, chat: this.chat, target: this.target, maraffa: this.maraffa,
        players: this.players.map(({ id, token, name }) => ({ id, token, name })),
        game: this.game, savedAt: Date.now(),
      }));
    } catch (e) { /* spazio pieno: pazienza */ }
  }

  static loadSaved() {
    try { return JSON.parse(localStorage.getItem(SAVE_KEY)); } catch { return null; }
  }
  static clearSaved() { localStorage.removeItem(SAVE_KEY); }

  seatInfo(i) {
    const s = this.seats[i];
    if (!s) return null;
    if (s.bot) return { name: s.name, bot: true, online: true };
    const p = this.players.find(p => p.id === s.id);
    return { name: p ? p.name : '?', bot: false, online: !!(p && p.conn) };
  }
  seatOf(pid) { return this.seats.findIndex(s => s && !s.bot && s.id === pid); }
  botName() {
    const used = this.seats.filter(s => s && s.bot).map(s => s.name);
    return BOT_NAMES.find(n => !used.includes(n)) || 'Bot';
  }

  broadcast() {
    this.save();
    for (const p of this.players) {
      if (!p.conn) continue;
      const seat = this.seatOf(p.id);
      p.conn.send({
        type: 'state',
        room: {
          code: this.code,
          seats: [0, 1, 2, 3].map(i => this.seatInfo(i)),
          hostId: this.players[0] && this.players[0].id,
          you: { id: p.id, seat: seat >= 0 ? seat : null, name: p.name },
          target: this.target,
          maraffa: this.maraffa,
          chat: this.chat.slice(-50),
          spectators: this.players.filter(q => this.seatOf(q.id) < 0 && q.conn).map(q => q.name),
        },
        game: this.game ? this.game.view(seat >= 0 ? seat : null) : null,
      });
    }
  }

  later(ms, fn) {
    const t = setTimeout(() => { this.timers.delete(t); try { fn(); } catch (e) { console.error(e); } }, ms);
    this.timers.add(t);
  }

  // Fa avanzare il gioco: bot, chiusura delle prese, ecc.
  tick() {
    const g = this.game;
    if (!g || this.busy) return;
    const done = () => { this.busy = false; this.broadcast(); this.tick(); };
    if (g.pendingTrick) {
      this.busy = true;
      this.later(1600, () => { if (this.game === g) g.resolveTrick(); done(); });
      return;
    }
    if (g.phase === 'choosing') {
      const s = this.seats[g.chooser];
      if (s && s.bot) {
        this.busy = true;
        this.later(900, () => {
          if (this.game === g && g.phase === 'choosing' && (this.seats[g.chooser] || {}).bot)
            g.chooseTrump(g.chooser, botChooseTrump(g.hands[g.chooser]));
          done();
        });
      }
      return;
    }
    if (g.phase === 'playing') {
      const s = this.seats[g.turn];
      if (s && s.bot) {
        this.busy = true;
        this.later(700 + Math.random() * 500, () => {
          if (this.game === g && g.phase === 'playing' && !g.pendingTrick && (this.seats[g.turn] || {}).bot) {
            const m = botPlay(g, g.turn);
            g.play(g.turn, m.card.id, m.signal);
          }
          done();
        });
      }
    }
  }

  // conn: { send(msg) }. Ritorna lo stato della connessione da passare a handle()
  disconnect(state) {
    if (state.player && state.player.conn === state.conn) {
      state.player.conn = null;
      this.broadcast();
    }
  }

  handle(state, msg) {
    try { this._handle(state, msg); }
    catch (e) { state.conn.send({ type: 'error', message: e.message }); }
  }

  _handle(state, msg) {
    const conn = state.conn, t = msg.type;
    if (t === 'join') {
      const name = String(msg.name || '').trim().slice(0, 20) || 'Giocatore';
      let p = msg.token && this.players.find(p => p.token === msg.token);
      if (p) {
        if (p.conn && p.conn !== conn) p.conn.send({ type: 'kicked', message: 'Connesso da un\'altra finestra' });
        p.conn = conn; p.name = name;
      } else {
        p = { id: rid(8), token: rid(16), name, conn };
        this.players.push(p);
        if (!this.game) {
          const free = this.seats.findIndex(s => !s);
          if (free >= 0) this.seats[free] = { id: p.id };
        }
      }
      state.player = p;
      conn.send({ type: 'joined', code: this.code, token: p.token });
      this.broadcast(); this.tick();
      return;
    }

    const p = state.player;
    if (!p) return conn.send({ type: 'error', message: 'Non sei al tavolo' });
    const isHost = this.players[0] && this.players[0].id === p.id;
    const mySeat = this.seatOf(p.id);
    const g = this.game;
    const lobby = !g || g.phase === 'gameOver';

    switch (t) {
      case 'sit': {
        const i = msg.seat;
        if (!(i >= 0 && i < 4)) return;
        const occ = this.seats[i];
        if (occ && !(occ.bot && (lobby || mySeat < 0))) return conn.send({ type: 'error', message: 'Posto occupato' });
        if (!lobby && mySeat >= 0) return conn.send({ type: 'error', message: 'Partita in corso' });
        if (mySeat >= 0) this.seats[mySeat] = null;
        this.seats[i] = { id: p.id };
        break;
      }
      case 'stand':
        if (!lobby) return conn.send({ type: 'error', message: 'Partita in corso' });
        if (mySeat >= 0) this.seats[mySeat] = null;
        break;
      case 'addBot': {
        const i = msg.seat;
        if (!lobby || !(i >= 0 && i < 4) || this.seats[i]) return;
        this.seats[i] = { bot: true, name: this.botName() };
        break;
      }
      case 'botReplace': {
        const i = msg.seat, si = this.seatInfo(i);
        if (!si || si.bot || si.online || (mySeat < 0 && !isHost)) return;
        this.seats[i] = { bot: true, name: this.botName() };
        this.chat.push({ sys: true, text: si.name + ' sostituito da un bot' });
        break;
      }
      case 'removeSeat':
        if (!lobby || !isHost) return;
        if (this.seats[msg.seat]) this.seats[msg.seat] = null;
        break;
      case 'settings':
        if (!lobby || !isHost) return;
        if ([21, 31, 41, 51].includes(msg.target)) this.target = msg.target;
        if (typeof msg.maraffa === 'boolean') this.maraffa = msg.maraffa;
        break;
      case 'start':
        if (!lobby || !isHost) return;
        if (this.seats.some(s => !s)) return conn.send({ type: 'error', message: 'Servono 4 giocatori (aggiungi dei bot)' });
        for (const tm of this.timers) clearTimeout(tm);
        this.timers.clear(); this.busy = false;
        this.game = new Game({ target: this.target, maraffa: this.maraffa });
        this.chat.push({ sys: true, text: 'Partita iniziata! Ai ' + this.target + ' punti.' });
        break;
      case 'chooseTrump':
        if (!g) return;
        g.chooseTrump(mySeat, msg.suit);
        if (g.maraffa) this.chat.push({ sys: true, text: this.seatInfo(g.maraffa.seat).name + ' ha la Maraffa! +3 punti' });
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
        this.game = null;
        break;
      case 'chat': {
        const text = String(msg.text || '').trim().slice(0, 200);
        if (!text) return;
        this.chat.push({ name: p.name, text });
        if (this.chat.length > 100) this.chat.splice(0, this.chat.length - 100);
        break;
      }
      default: return;
    }
    this.broadcast();
    this.tick();
  }
}

window.HostRoom = HostRoom;
})();
