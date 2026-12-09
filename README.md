# LibrAIo
Il tuo libraio di casa.

Catalogo per una biblioteca privata: si fotografa il codice a barre (ISBN) o la copertina/il frontespizio
con il telefono, l'AI (Gemini) estrae i dati, l'app li completa da Google Books / Open Library e li
salva in un database consultabile da una dashboard (ricerca, ordinamento, esportazione Excel).

## Come funziona
- Un computer (Mac o Windows) fa da **server**: tiene il database (SQLite, file `data/libraio.db`)
  e le copertine (`data/copertine/`).
- Telefoni e PC collegati alla stessa rete (Wi‑Fi di casa o hotspot del telefono) aprono l'app dal browser.

## Scaricare e avviare (senza installare niente)
1. Scarica lo zip per il tuo sistema: `LibrAIo-Windows.zip` o `LibrAIo-Mac.zip`
   (pagina **Releases** della repo, oppure **Actions** → ultima esecuzione → *Artifacts*).
   Per il Mac c'è anche il programma di installazione `LibrAIo-Mac.pkg`: doppio clic, *Continua*, *Installa*;
   l'app LibrAIo (con la sua icona) va in *Applicazioni* e si avvia da lì o da Launchpad (note per il Mac al punto 3).
2. Estrai lo zip **sul Desktop**: si crea la cartella `LibrAIo` con l'eseguibile.
3. Doppio clic su `LibrAIo.exe` (Windows) o `LibrAIo` (Mac). Si apre il browser su `http://localhost:3000`.
   - Windows, al primo avvio: "Windows ha protetto il PC" → *Ulteriori informazioni* → *Esegui comunque*.
   - Mac, al primo avvio: macOS lo blocca ("Apple non può verificare…") → *Fine*, poi
     *Impostazioni di Sistema* → *Privacy e sicurezza* → *Apri comunque* (su macOS 11 e 12:
     *Preferenze di Sistema* → *Sicurezza e Privacy* → *Generale* → *Apri comunque*). Se chiede l'accesso del Terminale
     alla Scrivania, *Consenti*.

L'app per Mac è un unico eseguibile **universale**: funziona sui Mac Intel e Apple Silicon (M1, M2…)
con **macOS 11 Big Sur o successivo**. Contiene Node.js 22 LTS (Node 24 richiederebbe macOS 13.5).
4. Nell'app premi **⚙ Impostazioni** e inserisci la chiave API Gemini e la chiave Google Books
   (senza quest'ultima Google Books non risponde e mancano riassunti e generi).

I dati (catalogo e copertine) stanno nella cartella `data` accanto all'eseguibile; con l'app per Mac installata
dal `.pkg` stanno invece in `~/Library/Application Support/LibrAIo`.

## Chiavetta per installare su un Mac del cliente
`npm run chiavetta` crea la cartella `Chiavetta LibrAIo` (non versionata) da copiare su una chiavetta USB:
- `Installa LibrAIo.pkg` – programma di installazione per Mac Intel e Apple Silicon, macOS 11 o successivo
  (installa `LibrAIo.app` in *Applicazioni*; reinstallando sopra si aggiorna e i dati restano);
- `ISTRUZIONI.txt` – installazione passo passo e prima configurazione (testo in `scripts/ISTRUZIONI-CHIAVETTA.txt`);
- `versione.txt` – da quale build viene.

L'app viene presa dall'ultima build riuscita di `main` su GitHub Actions: serve [GitHub CLI](https://cli.github.com)
(`gh`) collegata. Dopo ogni modifica pubblicata su `main`, aspetta la fine della build e rilancia il comando.

## Avvio dal codice (per sviluppo)
Serve [Node.js](https://nodejs.org) LTS (22.18 o successiva).
- **Mac:** doppio clic su `avvio-mac/Avvia LibrAIo.command`
- **Windows:** doppio clic su `avvio-windows/Avvia LibrAIo.bat`
- Per creare l'eseguibile del proprio sistema: `npm run build:app` (risultato in `release/LibrAIo`).
  Sul Mac lo script scarica da nodejs.org il Node.js 22 per Intel e per Apple Silicon (versione e impronte
  SHA-256 fisse in `scripts/build-mac.mjs`) e li unisce in un eseguibile universale; crea anche
  `release/LibrAIo-Mac.pkg` con `LibrAIo.app` (avvio, testi e script del programma di installazione in
  `scripts/mac-installer`).

Le chiavi si inseriscono in **⚙ Impostazioni**; in alternativa nel file `.env` (vedi `.env.example`).

## Usarla dal telefono
1. Collega il computer server e il telefono alla **stessa rete**: il Wi‑Fi di casa, oppure l'hotspot del
   telefono (il computer si collega all'hotspot).
2. Avvia LibrAIo: nella finestra nera (sul Mac: la finestra del Terminale) compare l'indirizzo, del tipo `In rete locale: http://172.20.10.3:3000`.
   Con l'hotspot l'indirizzo può cambiare a ogni collegamento: ricontrollalo lì.
3. Dal telefono apri quell'indirizzo nel browser e aggiungi l'app alla schermata Home:
   - **iPhone (Safari):** tasto *Condividi* → *Aggiungi alla schermata Home*.
   - **Android (Chrome):** menu ⋮ → *Aggiungi a schermata Home*.
4. Se il telefono non riesce ad aprire la pagina, il firewall del computer blocca la connessione:
   - **Windows:** alla richiesta di Windows Defender Firewall consenti LibrAIo anche sulle reti *pubbliche*
     (l'hotspot di solito è considerato pubblico).
   - **Mac:** se il firewall è attivo, alla richiesta "Accettare connessioni in entrata?" scegli *Consenti*.

Il codice a barre (*Aggiungi libro* → *Codice ISBN*) si legge:
- **dal vivo con la webcam** sul computer server (aperto su `http://localhost:3000`);
- **fotografandolo** dal telefono (*Fotografa il codice a barre*): i browser dei telefoni attivano la
  scansione dal vivo solo su HTTPS, che in rete locale non c'è.

Per la scansione dal vivo anche dal telefono, o per usare l'app **fuori casa**, si può aggiungere in seguito
Tailscale (rete privata con HTTPS, piano gratuito Personal), dopo aver attivato login e ruoli (punto 6).

## Excel e backup
- **Esporta Excel** nel catalogo scarica tutto il catalogo in `.xlsx`.
- Ogni giorno (e a ogni avvio) database e copertine vengono copiati in `data/backup`, o nella cartella
  indicata in ⚙ Impostazioni (consigliata una cartella di Google Drive). Si tengono gli ultimi 14 giorni.
- Per ripristinare: chiudi LibrAIo, copia il file `libraio-AAAA-MM-GG.db` desiderato in `data/libraio.db`
  e la cartella `copertine` in `data/copertine` (app per Mac installata dal `.pkg`: al posto di `data`
  la cartella `~/Library/Application Support/LibrAIo`).

## Struttura
```
app/server/   server (Express) e database (SQLite)
app/web/      interfaccia web (React)
avvio-mac/    script di avvio per Mac
avvio-windows/ script di avvio per Windows
data/         database e copertine (creata all'avvio, non versionata)
```

## Stato
- [x] 1. Struttura, database, avvio Mac/Windows
- [x] 2. ISBN da foto del codice a barre + ricerca Google Books / Open Library
- [x] 3. Foto copertina/frontespizio con Gemini + ritaglio copertina
- [x] 4. Dashboard: griglia/tabella, ricerca, ordinamento, modifica
- [x] 5. Esportazione Excel e backup
- [ ] 6. Login e ruoli amministratore / lettore (tabella `users` già predisposta)
