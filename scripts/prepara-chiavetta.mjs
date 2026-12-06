// Prepara la cartella "Chiavetta LibrAIo", da copiare sulla chiavetta USB per installare LibrAIo su un Mac del cliente:
//   LibrAIo-Mac.pkg (programma di installazione), ISTRUZIONI.txt e versione.txt.
// Prende l'app dall'ultima build riuscita di main su GitHub Actions, così corrisponde al codice pubblicato.
// Serve GitHub CLI (gh) collegata a un account con accesso alla repo. Uso: npm run chiavetta
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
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
gh("run", "download", String(last.databaseId), "-n", "LibrAIo-Mac.pkg", "-D", TMP);

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT);
copyFileSync(path.join(TMP, "LibrAIo-Mac.pkg"), path.join(OUT, "Installa LibrAIo.pkg"));
copyFileSync(path.join("scripts", "ISTRUZIONI-CHIAVETTA.txt"), path.join(OUT, "ISTRUZIONI.txt"));
writeFileSync(path.join(OUT, "versione.txt"), `LibrAIo, versione ${last.headSha.slice(0, 7)} del ${last.createdAt.slice(0, 10)}\n${last.url}\n`);

// Niente attributi di "quarantena" sui file, così sul Mac del cliente macOS non li tratta come scaricati da internet.
if (process.platform === "darwin") execFileSync("xattr", ["-cr", OUT]);
rmSync(TMP, { recursive: true, force: true });
console.log(`\nPronta: "${OUT}". Copiane il contenuto sulla chiavetta.`);
