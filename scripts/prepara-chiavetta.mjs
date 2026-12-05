// Prepara la cartella "Chiavetta LibrAIo", da copiare sulla chiavetta USB per installare LibrAIo dal cliente:
//   Mac/LibrAIo-Mac.dmg, Windows/LibrAIo/ (già estratta) e ISTRUZIONI.txt.
// Prende l'app dall'ultima build riuscita di main su GitHub Actions, così corrisponde al codice pubblicato.
// Serve GitHub CLI (gh) collegata a un account con accesso alla repo. Uso: npm run chiavetta
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const OUT = "Chiavetta LibrAIo";
const TMP = path.join("build", "chiavetta");
const gh = (...args) => execFileSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });

const [last] = JSON.parse(gh(
  "run", "list", "--workflow", "app.yml", "--branch", "main", "--status", "success", "--limit", "1",
  "--json", "databaseId,headSha,createdAt,url",
));
if (!last) throw new Error("Nessuna build riuscita di main su GitHub Actions.");
console.log(`Build ${last.headSha.slice(0, 7)} del ${last.createdAt.slice(0, 10)}: ${last.url}`);

rmSync(TMP, { recursive: true, force: true });
gh("run", "download", String(last.databaseId), "-n", "LibrAIo-Mac.dmg", "-n", "LibrAIo-Windows.zip", "-D", TMP);

rmSync(OUT, { recursive: true, force: true });
mkdirSync(path.join(OUT, "Mac"), { recursive: true });
mkdirSync(path.join(OUT, "Windows"), { recursive: true });
copyFileSync(path.join(TMP, "LibrAIo-Mac.dmg", "LibrAIo-Mac.dmg"), path.join(OUT, "Mac", "LibrAIo-Mac.dmg"));
// tar estrae gli zip sia sul Mac sia su Windows 10/11.
execFileSync("tar", ["-xf", path.join(TMP, "LibrAIo-Windows.zip", "LibrAIo-Windows.zip"), "-C", path.join(OUT, "Windows")], { stdio: "inherit" });
if (!readdirSync(path.join(OUT, "Windows", "LibrAIo")).includes("LibrAIo.exe")) throw new Error("LibrAIo.exe mancante nello zip Windows.");
copyFileSync(path.join("scripts", "ISTRUZIONI-CHIAVETTA.txt"), path.join(OUT, "ISTRUZIONI.txt"));
writeFileSync(path.join(OUT, "versione.txt"), `LibrAIo, versione ${last.headSha.slice(0, 7)} del ${last.createdAt.slice(0, 10)}\n${last.url}\n`);

// Sul Mac: niente attributi di "quarantena" sui file, così dal cliente macOS non li tratta come scaricati da internet.
if (process.platform === "darwin") execFileSync("xattr", ["-cr", OUT]);
rmSync(TMP, { recursive: true, force: true });
console.log(`\nPronta: "${OUT}". Copiane il contenuto sulla chiavetta.`);
