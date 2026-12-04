import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

export type FolderListing = {
  path: string | null; // null = elenco dei punti di partenza
  parent: string | null;
  folders: { name: string; path: string }[];
};

/** Punti di partenza: cartelle dell'utente, eventuale Google Drive e dischi (Windows) o volumi (Mac). */
function roots(): { name: string; path: string }[] {
  const home = homedir();
  const list = [
    { name: "Cartella utente", path: home },
    { name: "Desktop", path: path.join(home, "Desktop") },
    { name: "Documenti", path: path.join(home, "Documents") },
    { name: "Google Drive", path: path.join(home, "Library", "CloudStorage") }, // Google Drive per Mac
  ];
  if (process.platform === "win32") {
    for (const letter of "CDEFGHIJKLMNOPQRSTUVWXYZ") list.push({ name: `Disco ${letter}:`, path: `${letter}:\\` });
  } else {
    list.push({ name: "Volumi e dischi esterni", path: "/Volumes" });
  }
  return list.filter((r) => existsSync(r.path));
}

/** Sottocartelle di una cartella (senza quelle nascoste o di sistema), per scegliere dove salvare i backup. */
export async function listFolders(dir: string | null): Promise<FolderListing> {
  if (!dir) return { path: null, parent: null, folders: roots() };
  const full = path.resolve(dir);
  const entries = await readdir(full, { withFileTypes: true });
  const folders = entries
    .filter((e) => e.isDirectory() && !e.name.startsWith(".") && !e.name.startsWith("$") && e.name !== "System Volume Information")
    .map((e) => ({ name: e.name, path: path.join(full, e.name) }))
    .sort((a, b) => a.name.localeCompare(b.name, "it", { numeric: true }));
  const parent = path.dirname(full);
  return { path: full, parent: parent === full ? null : parent, folders };
}
