import { DatabaseSync } from "node:sqlite";
import { accessSync, constants, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { isSea } from "node:sea";

// Nell'app scaricabile i dati stanno nella cartella "data" accanto all'eseguibile.
// Sul Mac, nell'app installata in Applicazioni (LibrAIo.app), stanno invece in ~/Library/Application Support/LibrAIo,
// fuori dall'app: aggiornandola non si toccano.
const IN_MAC_APP = process.platform === "darwin" && /\.app\/Contents\/MacOS\/[^/]+$/.test(process.execPath);
export const DATA_DIR = isSea()
  ? IN_MAC_APP
    ? path.join(homedir(), "Library", "Application Support", "LibrAIo")
    : path.join(path.dirname(process.execPath), "data")
  : path.resolve(import.meta.dirname, "../../data");
export const COVERS_DIR = path.join(DATA_DIR, "copertine");

/** Vero se la cartella è su un disco di sola lettura (macOS su un'immagine disco risponde ENOENT invece di EROFS a mkdir). */
function isReadOnly(dir: string) {
  try {
    accessSync(dir, constants.W_OK);
    return false;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EROFS";
  }
}

function openDatabase() {
  try {
    mkdirSync(COVERS_DIR, { recursive: true });
    return new DatabaseSync(path.join(DATA_DIR, "libraio.db"));
  } catch (e) {
    if (process.platform !== "darwin") throw e;
    // Mac: succede se l'app è su un disco di sola lettura, se la cartella non è dell'utente
    // o se si è negato l'accesso alla cartella (Scrivania, Documenti, Download).
    console.error(`\nImpossibile usare la cartella dei dati: ${DATA_DIR}\n(${(e as Error).message})\n`);
    if (isReadOnly(path.dirname(DATA_DIR))) {
      console.error("LibrAIo è su un disco di sola lettura (ad esempio un'immagine disco).");
      console.error("Installa LibrAIo con il suo programma di installazione (file .pkg) e avvialo da Applicazioni.\n");
    } else if ((e as NodeJS.ErrnoException).code === "EACCES") {
      // Permessi del disco (il divieto di accesso del Terminale a Scrivania & co. risponde invece EPERM).
      console.error("La cartella di LibrAIo non è modificabile da questo utente.");
      console.error("Riapri il programma di installazione di LibrAIo (file .pkg) e reinstalla: catalogo e copertine restano.\n");
    } else {
      console.error("Sul Mac: Impostazioni di Sistema → Privacy e sicurezza → File e cartelle → Terminale:");
      console.error("consenti l'accesso alla cartella in cui si trova LibrAIo (es. Scrivania), poi riavvia LibrAIo.\n");
    }
    process.exit(1);
  }
}

export const db = openDatabase();

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id         INTEGER PRIMARY KEY,
    name       TEXT NOT NULL UNIQUE,
    role       TEXT NOT NULL CHECK (role IN ('admin', 'reader')),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS books (
    id                 INTEGER PRIMARY KEY,
    isbn               TEXT,
    title              TEXT NOT NULL,
    authors            TEXT,
    publisher          TEXT,
    year               INTEGER,
    language           TEXT,
    genres             TEXT,
    description        TEXT,
    description_source TEXT,
    cover_file         TEXT,
    input_method       TEXT CHECK (input_method IN ('isbn', 'copertina', 'frontespizio', 'manuale')),
    created_by         INTEGER REFERENCES users(id),
    created_at         TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at         TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS books_isbn ON books(isbn);

  CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`);

// Colonne aggiunte dopo la prima versione: si creano nei database già esistenti.
const bookColumns = (db.prepare("PRAGMA table_info(books)").all() as { name: string }[]).map((c) => c.name);
if (!bookColumns.includes("location")) db.exec("ALTER TABLE books ADD COLUMN location TEXT"); // dove sta il libro (scaffale, stanza…)
if (!bookColumns.includes("volume")) db.exec("ALTER TABLE books ADD COLUMN volume TEXT"); // per le opere in più volumi (es. "Vol. 2")

export const SETTING_KEYS = ["GEMINI_API_KEY", "GOOGLE_BOOKS_API_KEY", "GEMINI_MODEL", "BACKUP_DIR", "APP_NAME"] as const;
export type SettingKey = (typeof SETTING_KEYS)[number];

/** Valore di un'impostazione: prima quella salvata nell'app, poi l'eventuale variabile del file .env. */
export function setting(key: SettingKey): string {
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(key) as { value: string } | undefined;
  return row?.value || process.env[key] || "";
}

export function saveSetting(key: SettingKey, value: string) {
  if (value) db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);
  else db.prepare("DELETE FROM settings WHERE key = ?").run(key);
}
