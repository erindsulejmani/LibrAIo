# LibrAIo
Il tuo libraio di casa.

Catalogo per una biblioteca privata: si scansiona l'ISBN o si fotografa la copertina/il frontespizio
con il telefono, l'AI (Gemini) estrae i dati, l'app li completa da Google Books / Open Library e li
salva in un database consultabile da una dashboard (ricerca, ordinamento, esportazione Excel).

## Come funziona
- Un computer (Mac o Windows) fa da **server**: tiene il database (SQLite, file `data/libraio.db`)
  e le copertine (`data/copertine/`).
- Telefoni e PC aprono l'app dal browser. Per la fotocamera serve HTTPS: lo forniremo con **Tailscale**.

## Scaricare e avviare (senza installare niente)
1. Scarica lo zip per il tuo sistema: `LibrAIo-Windows.zip` o `LibrAIo-Mac.zip`
   (pagina **Releases** della repo, oppure **Actions** → ultima esecuzione → *Artifacts*).
2. Estrai lo zip **sul Desktop**: si crea la cartella `LibrAIo` con l'eseguibile.
3. Doppio clic su `LibrAIo.exe` (Windows) o `LibrAIo` (Mac). Si apre il browser su `http://localhost:3000`.
   - Windows, al primo avvio: "Windows ha protetto il PC" → *Ulteriori informazioni* → *Esegui comunque*.
   - Mac, al primo avvio: *Impostazioni di Sistema* → *Privacy e sicurezza* → *Apri comunque*.
4. Nell'app premi **⚙ Impostazioni** e inserisci la chiave API Gemini.

I dati (catalogo e copertine) stanno nella cartella `data` accanto all'eseguibile.

## Avvio dal codice (per sviluppo)
Serve [Node.js](https://nodejs.org) LTS (22.18 o successiva).
- **Mac:** doppio clic su `avvio-mac/Avvia LibrAIo.command`
- **Windows:** doppio clic su `avvio-windows/Avvia LibrAIo.bat`
- Per creare l'eseguibile del proprio sistema: `npm run build:app` (risultato in `release/LibrAIo`).

Le chiavi si inseriscono in **⚙ Impostazioni**; in alternativa nel file `.env` (vedi `.env.example`).

## Usarla dal telefono (Tailscale)
La scansione dal vivo con la fotocamera richiede HTTPS. Tailscale (piano gratuito Personal) lo fornisce:
1. Installa Tailscale sul computer server e su ogni telefono/PC, accedendo con lo stesso account
   (o invitando gli altri utenti).
2. Nella console di Tailscale (https://login.tailscale.com/admin/dns) attiva **MagicDNS** e **HTTPS Certificates**.
3. Con LibrAIo avviato, sul computer server esegui una volta:
   ```
   tailscale serve --bg 3000
   ```
   (su Mac, se il comando non è trovato, abilita la riga di comando dal menu di Tailscale).
4. Dal telefono apri l'indirizzo mostrato, del tipo `https://nome-computer.nome-rete.ts.net`,
   e installa l'app sulla schermata Home:
   - **iPhone (Safari):** tasto *Condividi* → *Aggiungi alla schermata Home*.
   - **Android (Chrome):** menu ⋮ → *Installa app* (o *Aggiungi a schermata Home*).

   Il lettore di codici a barre è già dentro l'app: *Aggiungi libro* → *Codice ISBN*. Non serve scaricare altro.

Senza Tailscale l'app funziona comunque in rete locale (`http://…:3000`): al posto della scansione
dal vivo si fotografa il codice a barre.

## Excel e backup
- **Esporta Excel** nel catalogo scarica tutto il catalogo in `.xlsx`.
- Ogni giorno (e a ogni avvio) database e copertine vengono copiati in `data/backup`, o nella cartella
  indicata in ⚙ Impostazioni (consigliata una cartella di Google Drive). Si tengono gli ultimi 14 giorni.
- Per ripristinare: chiudi LibrAIo, copia il file `libraio-AAAA-MM-GG.db` desiderato in `data/libraio.db`
  e la cartella `copertine` in `data/copertine`.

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
- [x] 2. Scansione ISBN + ricerca Google Books / Open Library
- [x] 3. Foto copertina/frontespizio con Gemini + ritaglio copertina
- [x] 4. Dashboard: griglia/tabella, ricerca, ordinamento, modifica
- [x] 5. Esportazione Excel e backup
- [ ] 6. Login e ruoli amministratore / lettore (tabella `users` già predisposta)
