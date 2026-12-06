// Parte Mac di npm run build:app (la chiama build-app.mjs dopo aver preparato build/server.cjs e build/sea-config.json).
// Crea un eseguibile "universale", che funziona sia sui Mac Intel sia su quelli Apple Silicon (M1, M2…),
// e il programma di installazione release/LibrAIo-Mac.pkg.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const run = (cmd, args) => execFileSync(cmd, args, { stdio: "inherit" });

// Si usa Node.js 22 LTS, che funziona da macOS 11 (Big Sur) in poi; Node 24 richiederebbe macOS 13.5.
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

const nodes = { arm64: await macNode("arm64"), x64: await macNode("x64") };

// Il pacchetto (server + interfaccia) va preparato con la stessa versione di Node in cui verrà inserito.
// Senza code cache né snapshot (le impostazioni predefinite) lo stesso pacchetto vale per Intel e Apple Silicon.
run(nodes[process.arch], ["--experimental-sea-config", "build/sea-config.json"]);

const outDir = path.join("release", "LibrAIo");
mkdirSync(outDir, { recursive: true });
const exe = path.join(outDir, "LibrAIo");

// Un eseguibile per processore, poi uniti con lipo in uno solo e firmati (firma "ad hoc", obbligatoria su Apple Silicon).
const slices = Object.entries(nodes).map(([arch, node]) => {
  const slice = path.join("build", `LibrAIo-${arch}`);
  copyFileSync(node, slice);
  run("codesign", ["--remove-signature", slice]);
  run(path.join("node_modules", ".bin", "postject"), [
    slice, "NODE_SEA_BLOB", "build/sea-prep.blob",
    "--sentinel-fuse", "NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2",
    "--macho-segment-name", "NODE_SEA",
  ]);
  return slice;
});
run("lipo", ["-create", ...slices, "-output", exe]);
run("codesign", ["--sign", "-", "--force", exe]);

copyFileSync("scripts/LEGGIMI.txt", path.join(outDir, "LEGGIMI.txt"));
console.log(`\nApp creata: ${exe}`);

// Programma di installazione (release/LibrAIo-Mac.pkg): doppio clic, "Continua", "Installa", e LibrAIo è in
// Applicazioni/LibrAIo. Lo script postinstall (scripts/mac-installer) rende la cartella dell'utente, così l'app può
// creare "data". Aggiornando, "data" non viene toccata: il pacchetto contiene solo l'eseguibile e LEGGIMI.txt.
const version = JSON.parse(readFileSync("package.json", "utf8")).version;
const pkgRoot = path.join("build", "pkg-root");
const pkgScripts = path.join("build", "pkg-scripts");
const pkgDir = path.join("build", "pkg");
mkdirSync(pkgScripts, { recursive: true });
mkdirSync(pkgDir);
run("ditto", [outDir, pkgRoot]);
rmSync(path.join(pkgRoot, "data"), { recursive: true, force: true });
copyFileSync(path.join("scripts", "mac-installer", "postinstall"), path.join(pkgScripts, "postinstall"));
chmodSync(path.join(pkgScripts, "postinstall"), 0o755);
run("pkgbuild", [
  "--root", pkgRoot, "--install-location", "/Applications/LibrAIo", "--scripts", pkgScripts,
  "--identifier", "it.libraio.app", "--version", version, "--ownership", "recommended",
  path.join(pkgDir, "LibrAIo.pkg"),
]);
// hostArchitectures con arm64: senza, sui Mac Apple Silicon l'installazione chiederebbe di installare Rosetta.
writeFileSync(path.join("build", "distribution.xml"), `<?xml version="1.0" encoding="utf-8"?>
<installer-gui-script minSpecVersion="2">
  <title>LibrAIo</title>
  <welcome file="benvenuto.txt"/>
  <conclusion file="fine.txt"/>
  <options customize="never" require-scripts="false" hostArchitectures="x86_64,arm64"/>
  <domains enable_localSystem="true"/>
  <volume-check><allowed-os-versions><os-version min="11.0"/></allowed-os-versions></volume-check>
  <choices-outline><line choice="it.libraio.app"/></choices-outline>
  <choice id="it.libraio.app" visible="false"><pkg-ref id="it.libraio.app"/></choice>
  <pkg-ref id="it.libraio.app" version="${version}" onConclusion="none">LibrAIo.pkg</pkg-ref>
</installer-gui-script>
`);
const pkg = path.join("release", "LibrAIo-Mac.pkg");
run("productbuild", [
  "--distribution", path.join("build", "distribution.xml"), "--package-path", pkgDir,
  "--resources", path.join("scripts", "mac-installer"), pkg,
]);
console.log(`Programma di installazione creato: ${pkg}`);
