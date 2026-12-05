// Logica del Maraffone (Beccacino) - regole romagnole
(function () {
'use strict';

const SUITS = ['denari', 'coppe', 'spade', 'bastoni'];
const SUIT_NAMES = { denari: 'Denari', coppe: 'Coppe', spade: 'Spade', bastoni: 'Bastoni' };
// Valori 1..10: 1=Asso, 8=Fante, 9=Cavallo, 10=Re
// Forza di presa: 3 > 2 > Asso > Re > Cavallo > Fante > 7 > 6 > 5 > 4
const STRENGTH = { 3: 10, 2: 9, 1: 8, 10: 7, 9: 6, 8: 5, 7: 4, 6: 3, 5: 2, 4: 1 };
// Punti in terzi: Asso = 1 punto, 3/2/figure = 1/3, altre 0
const THIRDS = { 1: 3, 2: 1, 3: 1, 8: 1, 9: 1, 10: 1, 4: 0, 5: 0, 6: 0, 7: 0 };
const SIGNALS = ['busso', 'striscio', 'volo'];

function makeDeck() {
  const deck = [];
  for (const s of SUITS) for (let v = 1; v <= 10; v++) deck.push({ id: s[0] + v, suit: s, value: v });
  return deck;
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function sortHand(hand) {
  return hand.sort((a, b) =>
    SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit) || STRENGTH[b.value] - STRENGTH[a.value]);
}

function hasMaraffa(hand, suit) {
  return [1, 2, 3].every(v => hand.some(c => c.suit === suit && c.value === v));
}

function legalCards(hand, trick) {
  if (!trick.length) return hand.slice();
  const led = trick[0].card.suit;
  const follow = hand.filter(c => c.suit === led);
  return follow.length ? follow : hand.slice();
}

// Restituisce l'indice (nella presa) della giocata vincente
function trickWinnerIndex(trick, trump) {
  const led = trick[0].card.suit;
  let best = 0;
  for (let i = 1; i < trick.length; i++) {
    const c = trick[i].card, b = trick[best].card;
    if (c.suit === b.suit) {
      if (STRENGTH[c.value] > STRENGTH[b.value]) best = i;
    } else if (c.suit === trump && b.suit !== trump) {
      best = i;
    } else if (b.suit !== trump && c.suit === led && b.suit !== led) {
      best = i;
    }
  }
  return best;
}

class Game {
  constructor(opts = {}) {
    this.target = opts.target || 41;
    this.maraffaRule = opts.maraffa !== false;
    this.scores = [0, 0];
    this.handNo = 0;
    this.chooser = null; // chi sceglie la briscola
    this.phase = 'choosing';
    this.history = [];
    this.startHand();
  }

  startHand() {
    const deck = shuffle(makeDeck());
    this.hands = [0, 1, 2, 3].map(i => sortHand(deck.slice(i * 10, i * 10 + 10)));
    if (this.chooser === null) {
      // Prima mano: sceglie chi ha il 4 di denari
      this.chooser = this.hands.findIndex(h => h.some(c => c.id === 'd4'));
    } else {
      this.chooser = (this.chooser + 1) % 4;
    }
    this.handNo++;
    this.trump = null;
    this.maraffa = null;
    this.trick = [];
    this.lastTrick = null;
    this.trickCount = 0;
    this.thirds = [0, 0];
    this.tricksWon = [0, 0];
    this.turn = this.chooser;
    this.phase = 'choosing';
    this.handResult = null;
    this.pendingTrick = null;
    this.playedIds = [];
  }

  chooseTrump(seat, suit) {
    if (this.phase !== 'choosing') throw new Error('Non è il momento di scegliere la briscola');
    if (seat !== this.chooser) throw new Error('Non tocca a te scegliere');
    if (!SUITS.includes(suit)) throw new Error('Seme non valido');
    this.trump = suit;
    if (this.maraffaRule && hasMaraffa(this.hands[seat], suit)) {
      this.maraffa = { seat, team: seat % 2 };
    }
    this.phase = 'playing';
    this.turn = this.chooser;
  }

  legalFor(seat) {
    if (this.phase !== 'playing' || this.turn !== seat || this.pendingTrick) return [];
    return legalCards(this.hands[seat], this.trick);
  }

  // Ritorna true se la presa è completa (serve chiamare resolveTrick dopo una pausa)
  play(seat, cardId, signal) {
    if (this.phase !== 'playing') throw new Error('Non si sta giocando');
    if (this.pendingTrick) throw new Error('Attendi la fine della presa');
    if (seat !== this.turn) throw new Error('Non è il tuo turno');
    const hand = this.hands[seat];
    const card = hand.find(c => c.id === cardId);
    if (!card) throw new Error('Carta non in mano');
    if (!legalCards(hand, this.trick).includes(card)) throw new Error('Devi rispondere al seme');
    const sig = this.trick.length === 0 && SIGNALS.includes(signal) ? signal : null;
    hand.splice(hand.indexOf(card), 1);
    this.trick.push({ seat, card, signal: sig });
    if (this.trick.length === 4) {
      const w = this.trick[trickWinnerIndex(this.trick, this.trump)].seat;
      this.pendingTrick = { winner: w };
      this.turn = null;
      return true;
    }
    this.turn = (seat + 1) % 4;
    return false;
  }

  resolveTrick() {
    if (!this.pendingTrick) return;
    const w = this.pendingTrick.winner, team = w % 2;
    let t = 0;
    for (const p of this.trick) t += THIRDS[p.card.value];
    this.trickCount++;
    if (this.trickCount === 10) t += 3; // ultima presa vale 1 punto
    this.thirds[team] += t;
    this.tricksWon[team]++;
    for (const p of this.trick) this.playedIds.push(p.card.id);
    this.lastTrick = { cards: this.trick, winner: w };
    this.trick = [];
    this.pendingTrick = null;
    this.turn = w;
    if (this.trickCount === 10) this.endHand();
  }

  endHand() {
    const pts = this.thirds.map(t => Math.floor(t / 3));
    const bonus = [0, 0];
    if (this.maraffa) bonus[this.maraffa.team] += 3;
    const total = [pts[0] + bonus[0], pts[1] + bonus[1]];
    this.scores[0] += total[0];
    this.scores[1] += total[1];
    this.handResult = { points: pts, bonus, total, tricks: this.tricksWon.slice(), thirds: this.thirds.slice() };
    this.history.push({ hand: this.handNo, trump: this.trump, chooser: this.chooser, ...this.handResult });
    const reached = this.scores.map(s => s >= this.target);
    if ((reached[0] || reached[1]) && this.scores[0] !== this.scores[1]) {
      this.phase = 'gameOver';
      this.winnerTeam = this.scores[0] > this.scores[1] ? 0 : 1;
    } else {
      this.phase = 'handEnd';
    }
  }

  nextHand() {
    if (this.phase !== 'handEnd') return;
    this.startHand();
  }

  toJSON() { return Object.assign({}, this); }
  static fromJSON(d) { return Object.assign(Object.create(Game.prototype), d); }

  // Vista personalizzata per un posto (null = spettatore)
  view(seat) {
    return {
      phase: this.phase,
      target: this.target,
      scores: this.scores,
      handNo: this.handNo,
      chooser: this.chooser,
      trump: this.trump,
      maraffa: this.maraffa,
      turn: this.turn,
      trick: this.trick,
      pendingTrick: this.pendingTrick,
      lastTrick: this.lastTrick,
      trickCount: this.trickCount,
      thirds: this.thirds,
      tricksWon: this.tricksWon,
      handCounts: this.hands.map(h => h.length),
      hand: seat != null ? this.hands[seat] : [],
      legal: seat != null ? this.legalFor(seat).map(c => c.id) : [],
      handResult: this.handResult,
      winnerTeam: this.winnerTeam ?? null,
      history: this.history,
    };
  }
}

// ---------------- Bot ----------------
function botChooseTrump(hand) {
  let best = null, bestScore = -1;
  for (const s of SUITS) {
    const cs = hand.filter(c => c.suit === s);
    let sc = cs.length * 2;
    for (const c of cs) sc += STRENGTH[c.value] >= 8 ? 3 : STRENGTH[c.value] / 5;
    if (hasMaraffa(hand, s)) sc += 12;
    if (sc > bestScore) { bestScore = sc; best = s; }
  }
  return best;
}

function botPlay(game, seat) {
  const hand = game.hands[seat];
  const legal = legalCards(hand, game.trick);
  const trump = game.trump;
  const byStrAsc = (a, b) => STRENGTH[a.value] - STRENGTH[b.value];
  const cheap = cs => cs.slice().sort((a, b) => THIRDS[a.value] - THIRDS[b.value] || byStrAsc(a, b))[0];
  // Carte già uscite, per sapere se una carta è "padrona"
  const played = new Set();
  for (const id of game.playedIds) played.add(id);
  for (const p of game.trick) played.add(p.card.id);
  const isMaster = c => {
    for (let v = 1; v <= 10; v++) {
      if (STRENGTH[v] > STRENGTH[c.value]) {
        const id = c.suit[0] + v;
        if (!played.has(id) && !hand.some(h => h.id === id)) return false;
      }
    }
    return true;
  };

  if (!game.trick.length) {
    // Apertura: gioca una carta padrona non di briscola se c'è
    const masters = legal.filter(c => c.suit !== trump && isMaster(c));
    if (masters.length) return { card: masters.sort(byStrAsc).reverse()[0], signal: null };
    const nonTrump = legal.filter(c => c.suit !== trump);
    const pool = nonTrump.length ? nonTrump : legal;
    // Carta senza punti dal seme più lungo
    const counts = {};
    for (const c of pool) counts[c.suit] = (counts[c.suit] || 0) + 1;
    const sorted = pool.slice().sort((a, b) => counts[b.suit] - counts[a.suit] || THIRDS[a.value] - THIRDS[b.value] || byStrAsc(a, b));
    return { card: sorted[0], signal: null };
  }

  const wIdx = trickWinnerIndex(game.trick, trump);
  const winSeat = game.trick[wIdx].seat;
  const partnerWinning = winSeat % 2 === seat % 2;
  const lastToPlay = game.trick.length === 3;
  const trickPts = game.trick.reduce((s, p) => s + THIRDS[p.card.value], 0);
  const wins = legal.filter(c => trickWinnerIndex([...game.trick, { seat, card: c }], trump) === game.trick.length);

  if (partnerWinning) {
    const winningCard = game.trick[wIdx].card;
    const safe = lastToPlay || isMaster(winningCard) && winningCard.suit === game.trick[0].card.suit || winningCard.suit === trump && STRENGTH[winningCard.value] >= 9;
    if (safe) {
      // Carica punti (non sprecare briscole)
      const loaded = legal.filter(c => c.suit !== trump || legal.every(x => x.suit === trump))
        .sort((a, b) => THIRDS[b.value] - THIRDS[a.value] || byStrAsc(a, b));
      if (loaded.length && THIRDS[loaded[0].value] > 0) return { card: loaded[0] };
    }
    return { card: cheap(legal) };
  }
  if (wins.length) {
    const worth = trickPts >= 2 || lastToPlay || game.trickCount >= 8;
    if (worth || wins.some(c => c.suit !== trump)) {
      const cand = wins.slice().sort((a, b) => (a.suit === trump) - (b.suit === trump) || byStrAsc(a, b));
      // Da ultimo, vinci con la carta più economica
      return { card: cand[0] };
    }
  }
  return { card: cheap(legal) };
}

const API = { Game, SUITS, SUIT_NAMES, SIGNALS, STRENGTH, THIRDS, botChooseTrump, botPlay, legalCards, trickWinnerIndex, hasMaraffa };
if (typeof module !== 'undefined' && module.exports) module.exports = API;
else window.Maraffone = API;
})();
