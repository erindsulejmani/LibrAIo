// Crea l'app scaricabile per il sistema su cui viene eseguito (Windows, Mac o Linux):
// una cartella release/LibrAIo con l'eseguibile, che contiene Node.js, server e interfaccia.
// Sul Mac l'eseguibile è "universale": funziona sia sui Mac Intel sia su quelli Apple Silicon (M1, M2…).
// Uso: npm run build:app
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { build } from "esbuild";

const run = (cmd, args) => execFileSync(cmd, args, { stdio: "inherit", shell: process.platform === "win32" });
const win = process.platform === "win32";
const mac = process.platform === "darwin";

// Mac: si usa Node.js 22 LTS, che funziona da macOS 11 (Big Sur) in poi; Node 24 richiederebbe macOS 13.5.
// Versione e impronte (SHA-256, da https://nodejs.org/dist/<versione>/SHASUMS256.txt) sono fisse:
// per aggiornare Node cambiarle insieme.
const MAC_NODE = {
  version: "v22.23.5",
  sha256: {
    arm64: "e7131995759b61a0170b646010d2ad35a5d37b4cb0d471f3e8317eac6f742f3d",
    x64: "c53383238206b9ae4db23c5d8a63645e2e753bec8ab51a49cc81939aa64e9422",
  },
};

/** Scarica (una volta sola, poi resta in cache) il Node.js ufficiale per Mac di un processore, controllandone l'impronta. */
async function macNode(arch) {
  const name = `node-${MAC_NODE.version}-darwin-${arch}`;
  const cache = path.join("node_modules", ".cache", "libraio-node");
  const archive = path.join(cache, `${name}.tar.gz`);
  const sha256 = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");
  if (!existsSync(archive) || sha256(archive) !== MAC_NODE.sha256[arch]) {
    console.log(`Scarico ${name}…`);
    const res = await fetch(`https://nodejs.org/dist/${MAC_NODE.version}/${name}.tar.gz`);
    if (!res.ok) throw new Error(`Download di ${name} non riuscito (HTTP ${res.status})`);
    mkdirSync(cache, { recursive: true });
    writeFileSync(archive, Buffer.from(await res.arrayBuffer()));
    if (sha256(archive) !== MAC_NODE.sha256[arch]) {
      rmSync(archive);
      throw new Error(`Impronta SHA-256 di ${name} diversa da quella attesa: file scartato.`);
    }
  }
  run("tar", ["-xzf", archive, "-C", "build", `${name}/bin/node`]);
  return path.join("build", name, "bin", "node");
}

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
// Il pacchetto (server + interfaccia) va preparato con la stessa versione di Node in cui verrà inserito.
// Senza code cache né snapshot (le impostazioni predefinite) lo stesso pacchetto vale per Intel e Apple Silicon.
const macNodes = mac ? { arm64: await macNode("arm64"), x64: await macNode("x64") } : null;
const nodeForBlob = mac ? macNodes[process.arch] : process.execPath;
execFileSync(nodeForBlob, ["--experimental-sea-config", "build/sea-config.json"], { stdio: "inherit" });

const outDir = path.join("release", "LibrAIo");
mkdirSync(outDir, { recursive: true });
const exe = path.join(outDir, win ? "LibrAIo.exe" : "LibrAIo");
const postject = path.join("node_modules", ".bin", win ? "postject.cmd" : "postject");
const inject = (file) => run(postject, [
  file, "NODE_SEA_BLOB", "build/sea-prep.blob",
  "--sentinel-fuse", "NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2",
  ...(mac ? ["--macho-segment-name", "NODE_SEA"] : []),
]);

if (mac) {
  // Un eseguibile per processore, poi uniti con lipo in uno solo e firmati (firma "ad hoc", obbligatoria su Apple Silicon).
  const slices = Object.entries(macNodes).map(([arch, node]) => {
    const slice = path.join("build", `LibrAIo-${arch}`);
    copyFileSync(node, slice);
    run("codesign", ["--remove-signature", slice]);
    inject(slice);
    return slice;
  });
  run("lipo", ["-create", ...slices, "-output", exe]);
  run("codesign", ["--sign", "-", "--force", exe]);
} else {
  copyFileSync(process.execPath, exe);
  // Windows: icona (libro aperto) e nome dell'app al posto di quelli di Node.js. Va fatto prima di inserire l'app.
  if (win) {
    const { rcedit } = await import("rcedit");
    await rcedit(exe, {
      icon: "scripts/LibrAIo.ico",
      "version-string": { FileDescription: "LibrAIo", ProductName: "LibrAIo", OriginalFilename: "LibrAIo.exe" },
    });
  }
  inject(exe);
}

copyFileSync("scripts/LEGGIMI.txt", path.join(outDir, "LEGGIMI.txt"));
console.log(`\nApp creata: ${exe}`);

// Mac: anche un'immagine disco (.dmg) con la cartella LibrAIo e il collegamento ad Applicazioni,
// per installarla trascinando la cartella. Dal .dmg l'app non parte: è di sola lettura e i dati vanno accanto all'eseguibile.
if (mac) {
  const stage = path.join("build", "dmg");
  mkdirSync(stage);
  run("ditto", [outDir, path.join(stage, "LibrAIo")]);
  symlinkSync("/Applications", path.join(stage, "Applicazioni"));
  const dmg = path.join("release", "LibrAIo-Mac.dmg");
  run("hdiutil", ["create", "-volname", "LibrAIo", "-srcfolder", stage, "-format", "UDZO", "-ov", dmg]);
  console.log(`Immagine disco creata: ${dmg}`);
}
