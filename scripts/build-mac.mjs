// Parte Mac di npm run build:app (la chiama build-app.mjs dopo aver preparato build/server.cjs e build/sea-config.json).
// Crea un eseguibile "universale", che funziona sia sui Mac Intel sia su quelli Apple Silicon (M1, M2…),
// e il programma di installazione release/LibrAIo-Mac.pkg.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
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

// App per Applicazioni (LibrAIo.app), con icona: il server è Contents/MacOS/LibrAIo, e "avvia" (scripts/mac-installer/avvia.c)
// lo apre in una finestra del Terminale. Nell'app i dati non stanno accanto all'eseguibile ma in
// ~/Library/Application Support/LibrAIo (vedi app/server/db.ts), così aggiornare l'app non li tocca.
const version = JSON.parse(readFileSync("package.json", "utf8")).version;
// Preparata in una cartella temporanea: se il progetto è su Scrivania/Documenti sincronizzati con iCloud,
// macOS aggiunge alla cartella attributi (FinderInfo) con cui la firma dell'app non riesce.
const pkgRoot = mkdtempSync(path.join(tmpdir(), "libraio-app-"));
const appDir = path.join(pkgRoot, "LibrAIo.app");
const contents = path.join(appDir, "Contents");
mkdirSync(path.join(contents, "MacOS"), { recursive: true });
mkdirSync(path.join(contents, "Resources"));
copyFileSync(exe, path.join(contents, "MacOS", "LibrAIo"));
chmodSync(path.join(contents, "MacOS", "LibrAIo"), 0o755);
run("clang", [
  "-arch", "arm64", "-arch", "x86_64", "-mmacosx-version-min=11.0", "-O2",
  "-o", path.join(contents, "MacOS", "avvia"), path.join("scripts", "mac-installer", "avvia.c"),
]);

// Icona: dall'icona dell'app web (app/web/public/icon-512.png).
const iconset = path.join("build", "LibrAIo.iconset");
mkdirSync(iconset);
for (const size of [16, 32, 128, 256, 512]) {
  run("sips", ["-z", String(size), String(size), "app/web/public/icon-512.png", "--out", path.join(iconset, `icon_${size}x${size}.png`)]);
  if (size < 512) {
    run("sips", ["-z", String(size * 2), String(size * 2), "app/web/public/icon-512.png", "--out", path.join(iconset, `icon_${size}x${size}@2x.png`)]);
  }
}
run("iconutil", ["-c", "icns", iconset, "-o", path.join(contents, "Resources", "LibrAIo.icns")]);

writeFileSync(path.join(contents, "Info.plist"), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>LibrAIo</string>
  <key>CFBundleDisplayName</key><string>LibrAIo</string>
  <key>CFBundleIdentifier</key><string>it.libraio.app</string>
  <key>CFBundleExecutable</key><string>avvia</string>
  <key>CFBundleIconFile</key><string>LibrAIo</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>${version}</string>
  <key>CFBundleVersion</key><string>${version}</string>
  <key>CFBundleDevelopmentRegion</key><string>it</string>
  <key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
  <key>LSMinimumSystemVersion</key><string>11.0</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.productivity</string>
  <key>NSHighResolutionCapable</key><true/>
</dict>
</plist>
`);
// Firma "ad hoc" dell'app intera (il server dentro è già firmato).
run("codesign", ["--sign", "-", "--force", appDir]);
run("codesign", ["--verify", "--deep", "--strict", appDir]);

// Programma di installazione (release/LibrAIo-Mac.pkg): doppio clic, "Continua", "Installa", e LibrAIo.app è in Applicazioni.
// Lo script postinstall sposta i dati della versione 0.1.0 (cartella /Applications/LibrAIo) nella nuova posizione.
const pkgScripts = path.join("build", "pkg-scripts");
const pkgRes = path.join("build", "pkg-res");
const pkgDir = path.join("build", "pkg");
for (const dir of [pkgScripts, pkgRes, pkgDir]) mkdirSync(dir);
copyFileSync(path.join("scripts", "mac-installer", "postinstall"), path.join(pkgScripts, "postinstall"));
chmodSync(path.join(pkgScripts, "postinstall"), 0o755);
for (const file of ["benvenuto.txt", "fine.txt"]) copyFileSync(path.join("scripts", "mac-installer", file), path.join(pkgRes, file));
// L'app va sempre in /Applications: senza questo, se sul Mac c'è un'altra copia di LibrAIo.app
// l'installazione aggiornerebbe quella, ovunque si trovi.
const components = path.join("build", "components.plist");
run("pkgbuild", ["--analyze", "--root", pkgRoot, components]);
run("plutil", ["-replace", "0.BundleIsRelocatable", "-bool", "NO", components]);
run("pkgbuild", [
  "--root", pkgRoot, "--component-plist", components, "--install-location", "/Applications", "--scripts", pkgScripts,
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
run("productbuild", ["--distribution", path.join("build", "distribution.xml"), "--package-path", pkgDir, "--resources", pkgRes, pkg]);
rmSync(pkgRoot, { recursive: true, force: true });
console.log(`Programma di installazione creato: ${pkg}`);
