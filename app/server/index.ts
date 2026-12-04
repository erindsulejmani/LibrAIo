import "./quiet.ts";
import express from "express";
import QRCode from "qrcode";
import { exec } from "node:child_process";
import { getAsset, isSea } from "node:sea";
import path from "node:path";
import { networkInterfaces } from "node:os";
import { rm, writeFile } from "node:fs/promises";
import { db, COVERS_DIR, SETTING_KEYS, saveSetting, setting, type SettingKey } from "./db.ts";
import { normalizeIsbn } from "./isbn.ts";
import { findEditions, lookupIsbn, searchByTitle, type BookData } from "./lookup.ts";
import { readBookPhoto } from "./gemini.ts";
import { catalogWorkbook } from "./excel.ts";
import { runBackup, scheduleBackups } from "./backup.ts";
import { listFolders } from "./folder.ts";

const PORT = Number(process.env.PORT ?? 3000);
const WEB_DIST = path.resolve(import.meta.dirname, "../web/dist");

const app = express();
app.use(express.json({ limit: "10mb" }));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

app.get("/api/books", (_req, res) => {
  res.json(db.prepare("SELECT * FROM books ORDER BY title COLLATE NOCASE").all());
});

const SECRET_KEYS: SettingKey[] = ["GEMINI_API_KEY", "GOOGLE_BOOKS_API_KEY"];

// Le chiavi segrete non vengono mai rimandate al browser: solo se sono impostate e le ultime 4 cifre.
app.get("/api/settings", (_req, res) => {
  res.json(Object.fromEntries(SETTING_KEYS.map((k) => {
    const v = setting(k);
    return [k, SECRET_KEYS.includes(k) ? { set: !!v, hint: v ? `…${v.slice(-4)}` : "" } : { value: v }];
  })));
});

app.put("/api/settings", async (req, res) => {
  const body = req.body ?? {};
  const oldBackupDir = setting("BACKUP_DIR");
  for (const k of SETTING_KEYS) {
    if (typeof body[k] === "string") saveSetting(k, body[k].trim());
  }
  // Nuova cartella di backup: si prova subito a scriverci, così un percorso sbagliato emerge ora e non di notte.
  if (setting("BACKUP_DIR") !== oldBackupDir) {
    try {
      const file = await runBackup();
      res.json({ backup: file });
    } catch (e) {
      saveSetting("BACKUP_DIR", oldBackupDir);
      res.status(400).json({ error: `Impossibile salvare il backup in quella cartella (${(e as Error).message}). È rimasta quella di prima.` });
    }
    return;
  }
  res.status(204).end();
});

// Elenco delle cartelle del computer server, per scegliere dove salvare i backup.
// Consentito solo dal computer stesso: telefoni e altri PC della rete non possono sfogliare le cartelle.
const isLocal = (ip: string | undefined) => ip === "127.0.0.1" || ip === "::1" || ip === "::ffff:127.0.0.1";
app.get("/api/folders", async (req, res) => {
  if (!isLocal(req.socket.remoteAddress)) {
    res.status(403).json({ error: "La cartella si sceglie dal computer su cui gira l'app." });
    return;
  }
  try {
    res.json(await listFolders(typeof req.query.path === "string" && req.query.path ? req.query.path : null));
  } catch (e) {
    res.status(400).json({ error: `Impossibile aprire la cartella (${(e as Error).message}).` });
  }
});

// Indirizzi con cui telefoni e altri PC della stessa rete (Wi‑Fi o hotspot) raggiungono l'app.
// Letti a ogni richiesta: se il computer cambia rete, l'indirizzo si aggiorna senza riavviare.
const VIRTUAL = /vEthernet|WSL|Hyper-V|VirtualBox|VMware|Docker|Loopback|Tailscale|ZeroTier|utun|bridge|awdl|llw/i;
function lanAddresses() {
  return Object.entries(networkInterfaces())
    .filter(([name]) => !VIRTUAL.test(name))
    .flatMap(([, addrs]) => addrs ?? [])
    .filter((a) => a.family === "IPv4" && !a.internal && !a.address.startsWith("169.254.") && !/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(a.address))
    .map((a) => `http://${a.address}:${PORT}`);
}

app.get("/api/network", async (_req, res) => {
  const urls = lanAddresses();
  res.json({ urls, qr: urls[0] ? await QRCode.toString(urls[0], { type: "svg", margin: 1 }) : null });
});

app.get("/api/export.xlsx", async (_req, res) => {
  const name = `LibrAIo-catalogo-${new Date().toISOString().slice(0, 10)}.xlsx`;
  res.attachment(name).type("xlsx").send(await catalogWorkbook());
});

app.get("/api/lookup/isbn/:code", async (req, res) => {
  const isbn = normalizeIsbn(req.params.code);
  if (!isbn) {
    res.status(400).json({ error: "Codice ISBN non valido." });
    return;
  }
  const existing = db.prepare("SELECT id, title FROM books WHERE isbn = ?").all(isbn);
  res.json({ ...(await lookupIsbn(isbn)), existing });
});

app.get("/api/editions", async (req, res) => {
  const { title, author, lang } = req.query;
  if (typeof title !== "string" || !title.trim()) {
    res.status(400).json({ error: "Serve il titolo per cercare le edizioni." });
    return;
  }
  res.json(await findEditions(title.trim(), typeof author === "string" && author.trim() ? author.trim() : null, typeof lang === "string" && lang ? lang : null));
});

app.post("/api/analyze-photo", express.raw({ type: "image/*", limit: "20mb" }), async (req, res) => {
  if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
    res.status(400).json({ error: "Nessuna immagine ricevuta." });
    return;
  }
  let read;
  try {
    read = await readBookPhoto(req.body, req.headers["content-type"] ?? "image/jpeg");
  } catch (e) {
    res.status(502).json({ error: (e as Error).message });
    return;
  }

  const isbn = read.isbn ? normalizeIsbn(read.isbn) : null;
  const online = isbn
    ? await lookupIsbn(isbn)
    : read.title
      ? await searchByTitle(read.title, read.authors[0] ?? null, read.language)
      : { data: {} as Partial<BookData>, sources: [] };

  // I dati letti dalla foto hanno la precedenza: descrivono l'edizione che si ha in mano.
  const data = {
    isbn,
    title: read.title ?? online.data.title ?? null,
    volume: read.volume ?? null,
    authors: read.authors.length ? read.authors.join("; ") : (online.data.authors ?? null),
    publisher: read.publisher ?? online.data.publisher ?? null,
    year: read.year ?? online.data.year ?? null,
    language: read.language ?? online.data.language ?? null,
    genres: online.data.genres ?? null,
    description: online.data.description ?? null,
    description_source: online.data.description_source ?? null,
    cover_url: online.data.cover_url ?? null,
  };
  const existing = isbn ? db.prepare("SELECT id, title FROM books WHERE isbn = ?").all(isbn) : [];
  res.json({ tipo: read.tipo, cover_box: read.cover_box, data, sources: ["Gemini (foto)", ...online.sources], existing });
});

const FIELDS = ["isbn", "title", "volume", "authors", "publisher", "year", "language", "genres", "description", "description_source", "location", "input_method"] as const;

app.post("/api/books", async (req, res) => {
  const body = req.body ?? {};
  if (typeof body.title !== "string" || !body.title.trim()) {
    res.status(400).json({ error: "Il titolo è obbligatorio." });
    return;
  }
  if (typeof body.authors !== "string" || !body.authors.trim()) {
    res.status(400).json({ error: "L'autore è obbligatorio (se è sconosciuto scrivi \"Anonimo\")." });
    return;
  }
  const values = FIELDS.map((f) => (body[f] === "" || body[f] === undefined ? null : body[f]));
  const { lastInsertRowid } = db
    .prepare(`INSERT INTO books (${FIELDS.join(", ")}) VALUES (${FIELDS.map(() => "?").join(", ")})`)
    .run(...values);
  const id = Number(lastInsertRowid);

  const coverData = typeof body.cover_data === "string" ? body.cover_data.match(/^data:image\/jpeg;base64,(.+)$/) : null;
  if (coverData) {
    const file = `${id}.jpg`;
    await writeFile(path.join(COVERS_DIR, file), Buffer.from(coverData[1], "base64"));
    db.prepare("UPDATE books SET cover_file = ? WHERE id = ?").run(file, id);
  } else if (typeof body.cover_url === "string" && /^https:\/\//.test(body.cover_url)) {
    try {
      const img = await fetch(body.cover_url, { signal: AbortSignal.timeout(15_000) });
      if (img.ok && img.headers.get("content-type")?.startsWith("image/")) {
        const file = `${id}.jpg`;
        await writeFile(path.join(COVERS_DIR, file), Buffer.from(await img.arrayBuffer()));
        db.prepare("UPDATE books SET cover_file = ? WHERE id = ?").run(file, id);
      }
    } catch {
      // Copertina non scaricabile: il libro resta salvato senza.
    }
  }

  res.status(201).json(db.prepare("SELECT * FROM books WHERE id = ?").get(id));
});

const EDITABLE = FIELDS.filter((f) => f !== "input_method");

app.put("/api/books/:id", (req, res) => {
  const body = req.body ?? {};
  if (typeof body.title !== "string" || !body.title.trim()) {
    res.status(400).json({ error: "Il titolo è obbligatorio." });
    return;
  }
  if (typeof body.authors !== "string" || !body.authors.trim()) {
    res.status(400).json({ error: "L'autore è obbligatorio (se è sconosciuto scrivi \"Anonimo\")." });
    return;
  }
  const values = EDITABLE.map((f) => (body[f] === "" || body[f] === undefined ? null : body[f]));
  const { changes } = db
    .prepare(`UPDATE books SET ${EDITABLE.map((f) => `${f} = ?`).join(", ")}, updated_at = datetime('now') WHERE id = ?`)
    .run(...values, Number(req.params.id));
  if (!changes) {
    res.status(404).json({ error: "Libro non trovato." });
    return;
  }
  res.json(db.prepare("SELECT * FROM books WHERE id = ?").get(Number(req.params.id)));
});

app.delete("/api/books/:id", async (req, res) => {
  const book = db.prepare("SELECT cover_file FROM books WHERE id = ?").get(Number(req.params.id)) as { cover_file: string | null } | undefined;
  if (!book) {
    res.status(404).json({ error: "Libro non trovato." });
    return;
  }
  db.prepare("DELETE FROM books WHERE id = ?").run(Number(req.params.id));
  if (book.cover_file) await rm(path.join(COVERS_DIR, book.cover_file), { force: true });
  res.status(204).end();
});

app.use("/copertine", express.static(COVERS_DIR));
if (isSea()) {
  // App scaricabile: l'interfaccia web è incorporata nell'eseguibile.
  const sendAsset = (res: express.Response, file: string) =>
    res.type(path.extname(file)).send(Buffer.from(getAsset(`web/${file}`)));
  app.use((req, res, next) => {
    try {
      sendAsset(res, req.path.slice(1));
    } catch {
      next();
    }
  });
  app.get("/{*path}", (_req, res) => {
    sendAsset(res, "index.html");
  });
} else {
  app.use(express.static(WEB_DIST));
  app.get("/{*path}", (_req, res) => {
    res.sendFile(path.join(WEB_DIST, "index.html"));
  });
}

app.listen(PORT, "0.0.0.0", () => {
  console.log(`\nLibrAIo avviato.`);
  console.log(`  Su questo computer: http://localhost:${PORT}`);
  for (const url of lanAddresses()) console.log(`  In rete locale:     ${url}`);
  console.log(`\nPer chiudere: Ctrl+C oppure chiudi questa finestra.\n`);
  scheduleBackups();
  if (isSea()) {
    const url = `http://localhost:${PORT}`;
    exec(process.platform === "win32" ? `start "" "${url}"` : process.platform === "darwin" ? `open "${url}"` : `xdg-open "${url}"`);
  }
});
