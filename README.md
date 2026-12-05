# Maraffone online

Gioco del Maraffone (beccacino romagnolo) multigiocatore nel browser.

## Avvio

```bash
npm install
npm start
```

Apri http://localhost:3000, crea un tavolo e manda il link (`/r/CODICE`) agli amici.
I posti vuoti si riempiono con dei bot.

## Pubblicarlo su Internet

È una normale app Node.js con WebSocket (porta dalla variabile `PORT`): funziona così com'è
su Render, Railway, Fly.io o qualsiasi VPS. Su Render: "New Web Service" → build `npm install`,
start `npm start`.

## Regole implementate
- 4 giocatori in coppie, 40 carte, ordine 3-2-A-R-C-F-7-6-5-4
- Prima mano: sceglie la briscola chi ha il 4 di Denari, poi a rotazione
- Obbligo di rispondere al seme
- Asso 1 punto, 3/2/figure ⅓, ultima presa 1 punto (11 punti a mano)
- Maraffa (A-2-3 di briscola a chi sceglie): +3, disattivabile
- Segnali busso / striscio / volo per chi apre la presa
- Partita a 21/31/41/51 punti
- Riconnessione automatica, sostituzione con bot di chi si disconnette, chat, spettatori

## File
- `game.js` – regole e bot
- `server.js` – server HTTP + WebSocket, stanze
- `public/` – interfaccia
