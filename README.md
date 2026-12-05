# Maraffone online

Gioco del Maraffone (beccacino romagnolo) multigiocatore nel browser.
Sito statico: funziona su GitHub Pages, senza server.

**Gioca:** https://sroma31.github.io/maraffone/

## Come funziona

Chi crea il tavolo lo ospita nel proprio browser: la partita, il mazzo e i bot girano lì.
Gli altri giocatori si collegano direttamente a lui con WebRTC (libreria [PeerJS](https://peerjs.com),
che usa il servizio pubblico gratuito di PeerJS per mettere in contatto i browser).

- Crea un tavolo e manda il link (`…/maraffone/#CODICE`) agli amici, anche se sono su reti diverse.
- I posti vuoti si riempiono con dei bot.
- **Chi ospita deve tenere la pagina aperta.** Se la ricarica, il tavolo si riapre da solo con la partita salvata.
- Chi gioca e ricarica la pagina rientra automaticamente al suo posto.

## Regole implementate
- 4 giocatori in coppie, 40 carte, ordine 3-2-A-R-C-F-7-6-5-4
- Prima mano: sceglie la briscola chi ha il 4 di Denari, poi a rotazione
- Obbligo di rispondere al seme
- Asso 1 punto, 3/2/figure ⅓, ultima presa 1 punto (11 punti a mano)
- Maraffa (A-2-3 di briscola a chi sceglie): +3, disattivabile
- Segnali busso / striscio / volo per chi apre la presa
- Partita a 21/31/41/51 punti
- Chat, spettatori, sostituzione con bot di chi si disconnette

## Provarlo in locale

Basta un qualsiasi server di file statici nella cartella del progetto, per esempio:

```bash
python3 -m http.server 8080
```

## File
- `index.html`, `style.css` – interfaccia
- `js/game.js` – regole e bot
- `js/host.js` – gestione del tavolo nel browser di chi ospita
- `js/client.js` – interfaccia e collegamento peer-to-peer
- `js/peerjs.min.js` – PeerJS 1.5.5 (licenza MIT, `js/peerjs.LICENSE`)
