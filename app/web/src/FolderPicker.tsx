import { useEffect, useState } from "react";

type Listing = { path: string | null; parent: string | null; folders: { name: string; path: string }[] };

/** Esploratore delle cartelle del computer server, dentro l'app (le finestre di sistema si aprirebbero dietro al browser). */
export function FolderPicker({ start, onPick, onClose }: { start: string; onPick: (folder: string) => void; onClose: () => void }) {
  const [listing, setListing] = useState<Listing | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function open(dir: string | null) {
    setError(null);
    const res = await fetch(`/api/folders${dir ? `?path=${encodeURIComponent(dir)}` : ""}`);
    const json = await res.json().catch(() => null);
    if (res.ok) setListing(json);
    else setError(json?.error ?? "Impossibile aprire la cartella.");
  }
  useEffect(() => { open(start || null); }, []);

  return (
    <fieldset className="folder-picker">
      <legend>Scegli la cartella dei backup</legend>
      {error && <p className="error">{error}</p>}
      {listing && (
        <>
          <p className="current">{listing.path ?? "Punti di partenza"}</p>
          <div className="row wrap">
            {listing.path && (
              <button type="button" className="secondary" onClick={() => open(listing.parent)}>↑ Cartella superiore</button>
            )}
            {listing.path && <button type="button" className="secondary" onClick={() => open(null)}>Punti di partenza</button>}
          </div>
          <ul className="folders">
            {listing.folders.map((f) => (
              <li key={f.path}><button type="button" onClick={() => open(f.path)}>▸ {f.name}</button></li>
            ))}
            {listing.folders.length === 0 && <li className="muted">Nessuna sottocartella.</li>}
          </ul>
        </>
      )}
      <div className="row wrap">
        <button type="button" disabled={!listing?.path} onClick={() => listing?.path && onPick(listing.path)}>Usa questa cartella</button>
        <button type="button" className="secondary" onClick={onClose}>Annulla</button>
      </div>
    </fieldset>
  );
}
