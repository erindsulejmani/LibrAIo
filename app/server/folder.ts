import { execFile } from "node:child_process";

/**
 * Esegue un comando e restituisce il suo output (stringa vuota se l'utente annulla o il comando fallisce).
 * Niente windowsHide: su Windows nasconderebbe anche la finestra di scelta della cartella.
 * Dopo 5 minuti senza risposta il comando viene chiuso, così una finestra dimenticata non resta appesa.
 */
const run = (cmd: string, args: string[]) =>
  new Promise<string>((resolve) => execFile(cmd, args, { encoding: "utf8", timeout: 5 * 60 * 1000 }, (err, out) => resolve(err ? "" : out.trim())));

// Windows: finestra "Sfoglia cartelle" davanti al browser. Serve una finestra "proprietaria" visibile e attiva
// (minuscola e fuori schermo), altrimenti la finestra di scelta può aprirsi dietro le altre.
// L'output è in UTF-8 per i percorsi con lettere accentate.
const WINDOWS_SCRIPT = [
  "[Console]::OutputEncoding = [Text.Encoding]::UTF8",
  "Add-Type -AssemblyName System.Windows.Forms, System.Drawing",
  "$owner = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true; ShowInTaskbar = $false; StartPosition = 'Manual'; Location = New-Object System.Drawing.Point(-2000, -2000); Size = New-Object System.Drawing.Size(1, 1) }",
  "$owner.Show()",
  "$owner.Activate()",
  "$d = New-Object System.Windows.Forms.FolderBrowserDialog",
  "$d.Description = 'Cartella dei backup di LibrAIo'",
  "$ok = $d.ShowDialog($owner) -eq 'OK'",
  "$owner.Close()",
  "if ($ok) { [Console]::Out.Write($d.SelectedPath) }",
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
