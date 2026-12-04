import { execFile } from "node:child_process";

/** Esegue un comando e restituisce il suo output (stringa vuota se l'utente annulla o il comando fallisce). */
const run = (cmd: string, args: string[]) =>
  new Promise<string>((resolve) => execFile(cmd, args, { encoding: "utf8", windowsHide: true }, (err, out) => resolve(err ? "" : out.trim())));

// Windows: finestra "Sfoglia cartelle" in primo piano; l'output in UTF-8 per i percorsi con lettere accentate.
const WINDOWS_SCRIPT = [
  "[Console]::OutputEncoding = [Text.Encoding]::UTF8",
  "Add-Type -AssemblyName System.Windows.Forms",
  "$owner = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true }",
  "$d = New-Object System.Windows.Forms.FolderBrowserDialog",
  "$d.Description = 'Cartella dei backup di LibrAIo'",
  "if ($d.ShowDialog($owner) -eq 'OK') { [Console]::Out.Write($d.SelectedPath) }",
].join("; ");

/**
 * Apre sul computer che fa da server la finestra di sistema per scegliere una cartella.
 * Restituisce il percorso scelto, null se l'utente annulla, undefined se il sistema non è supportato.
 */
export async function pickFolder(): Promise<string | null | undefined> {
  if (process.platform === "win32") {
    return (await run("powershell.exe", ["-NoProfile", "-STA", "-Command", WINDOWS_SCRIPT])) || null;
  }
  if (process.platform === "darwin") {
    const out = await run("osascript", ["-e", 'POSIX path of (choose folder with prompt "Cartella dei backup di LibrAIo")']);
    return out ? out.replace(/\/$/, "") : null;
  }
  return undefined;
}
