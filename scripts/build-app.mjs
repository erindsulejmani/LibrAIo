// Crea l'app scaricabile per il sistema su cui viene eseguito (Windows, Mac o Linux):
// una cartella release/LibrAIo con l'eseguibile, che contiene Node.js, server e interfaccia.
// Sul Mac la creazione dell'eseguibile è in scripts/build-mac.mjs (eseguibile universale e programma di installazione .pkg).
// Uso: npm run build:app
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { build } from "esbuild";

const run = (cmd, args) => execFileSync(cmd, args, { stdio: "inherit", shell: process.platform === "win32" });
const win = process.platform === "win32";
const mac = process.platform === "darwin";

rmSync("build", { recursive: true, force: true });
rmSync("release", { recursive: true, force: true });
mkdirSync("build");

run("npm", ["run", "build"]);

await build({
  entryPoints: ["app/server/index.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  outfile: "build/server.cjs",
  define: { "import.meta.dirname": "__dirname" },
  logLevel: "warning",
});

const assets = {};
const addDir = (dir) => {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) addDir(full);
    else assets[`web/${path.relative("app/web/dist", full).split(path.sep).join("/")}`] = full;
  }
};
addDir("app/web/dist");

writeFileSync("build/sea-config.json", JSON.stringify({
  main: "build/server.cjs",
  output: "build/sea-prep.blob",
  disableExperimentalSEAWarning: true,
  assets,
}, null, 2));
// Mac: eseguibile universale (Intel + Apple Silicon) e programma di installazione, in scripts/build-mac.mjs.
if (mac) {
  await import("./build-mac.mjs");
  process.exit(0);
}

execFileSync(process.execPath, ["--experimental-sea-config", "build/sea-config.json"], { stdio: "inherit" });

const outDir = path.join("release", "LibrAIo");
mkdirSync(outDir, { recursive: true });
const exe = path.join(outDir, win ? "LibrAIo.exe" : "LibrAIo");
copyFileSync(process.execPath, exe);

// Windows: icona (libro aperto) e nome dell'app al posto di quelli di Node.js. Va fatto prima di inserire l'app.
if (win) {
  const { rcedit } = await import("rcedit");
  await rcedit(exe, {
    icon: "scripts/LibrAIo.ico",
    "version-string": { FileDescription: "LibrAIo", ProductName: "LibrAIo", OriginalFilename: "LibrAIo.exe" },
  });
}

const postject = path.join("node_modules", ".bin", win ? "postject.cmd" : "postject");
run(postject, [
  exe, "NODE_SEA_BLOB", "build/sea-prep.blob",
  "--sentinel-fuse", "NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2",
]);

copyFileSync("scripts/LEGGIMI.txt", path.join(outDir, "LEGGIMI.txt"));
console.log(`\nApp creata: ${exe}`);
