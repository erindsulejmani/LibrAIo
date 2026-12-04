import { useEffect, useState } from "react";
import { FolderPicker } from "./FolderPicker.tsx";

type Secret = { set: boolean; hint: string };
type Current = {
  GEMINI_API_KEY: Secret; GOOGLE_BOOKS_API_KEY: Secret; GEMINI_MODEL: { value: string }; BACKUP_DIR: { value: string };
  APP_NAME: { value: string };
};

const SECRETS = [
  ["GEMINI_API_KEY", "Chiave API Gemini", "Necessaria per leggere le foto. Si crea gratis su aistudio.google.com → Get API key."],
  ["GOOGLE_BOOKS_API_KEY", "Chiave API Google Books (facoltativa)", "Evita i limiti della quota gratuita condivisa di Google Books."],
] as const;

/** Indirizzo e codice QR per aprire l'app da un telefono collegato alla stessa rete (Wi‑Fi o hotspot). */
function PhoneAccess() {
  const [net, setNet] = useState<{ urls: string[]; qr: string | null } | null>(null);
  useEffect(() => { fetch("/api/network").then((r) => r.json()).then(setNet); }, []);
  if (!net) return null;
  return (
    <section className="phone-access">
      <h3>Apri dal telefono</h3>
      {net.qr ? (
        <>
          {/* SVG generato dal server con la libreria qrcode a partire dall'indirizzo locale */}
          <div className="qr" dangerouslySetInnerHTML={{ __html: net.qr }} />
          <p>Inquadra il codice con la fotocamera del telefono, oppure apri nel browser:<strong>{net.urls[0]}</strong></p>
          {net.urls.length > 1 && <p className="muted">Altri indirizzi di questo computer: {net.urls.slice(1).join(", ")}</p>}
          <p className="muted">Il telefono deve essere collegato alla stessa rete di questo computer (Wi‑Fi o hotspot). Se il computer cambia rete l'indirizzo cambia: torna qui per il nuovo codice.</p>
        </>
      ) : (
        <p className="note">Questo computer non è collegato a nessuna rete: collegalo al Wi‑Fi o all'hotspot del telefono e riapri questa pagina.</p>
      )}
    </section>
  );
}

export function Settings({ onSaved }: { onSaved: () => void }) {
  const [current, setCurrent] = useState<Current | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  // La finestra di scelta della cartella si apre sul computer server: il pulsante serve solo lì.
  const onServer = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
  const [picking, setPicking] = useState(false);

  const load = () =>
    fetch("/api/settings").then((r) => r.json()).then((c: Current) => {
      setCurrent(c);
      setForm({ GEMINI_MODEL: c.GEMINI_MODEL.value, BACKUP_DIR: c.BACKUP_DIR.value, APP_NAME: c.APP_NAME.value });
    });
  useEffect(() => { load(); }, []);

  async function save(changes: Record<string, string>) {
    setMsg(null);
    const res = await fetch("/api/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(changes) });
    const json = res.status === 204 ? null : await res.json().catch(() => null);
    setMsg(!res.ok ? (json?.error ?? "Salvataggio non riuscito.")
      : json?.backup ? `Impostazioni salvate. Backup di prova creato: ${json.backup}`
      : "Impostazioni salvate.");
    await load();
    onSaved();
  }

  if (!current) return <p>Caricamento…</p>;

  return (
    <form className="stack" onSubmit={(e) => {
      e.preventDefault();
      // Le chiavi si inviano solo se è stato scritto qualcosa: un campo vuoto lascia quella già salvata.
      save(Object.fromEntries(Object.entries(form).filter(([k, v]) => v || !SECRETS.some(([s]) => s === k))));
    }}>
      <h2 className="astrolabe-title">
        <svg className="astrolabe" viewBox="0 0 40 40" aria-hidden="true">
          <circle cx="20" cy="20" r="17" /><circle cx="20" cy="20" r="11" />
          <path d="M20 1v38M1 20h38M7 7l26 26M33 7L7 33" />
        </svg>
        Impostazioni
      </h2>
      {msg && <p className="note">{msg}</p>}
      <PhoneAccess />
      <label className="field">
        Nome dell'app
        <input value={form.APP_NAME ?? ""} placeholder="LibrAIo" onChange={(e) => setForm({ ...form, APP_NAME: e.target.value })} />
        <span className="muted">Appare in alto e nella scheda del browser. Lascia vuoto per "LibrAIo".</span>
      </label>
      {SECRETS.map(([key, label, help]) => (
        <label key={key} className="field">
          {label}
          <input type="password" autoComplete="off" value={form[key] ?? ""}
            placeholder={current[key].set ? `Impostata (${current[key].hint}) — scrivi qui per sostituirla` : "Non impostata"}
            onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
          <span className="muted">{help}</span>
          {current[key].set && (
            <button type="button" className="secondary" onClick={() => confirm("Rimuovere la chiave?") && save({ [key]: "" })}>Rimuovi chiave</button>
          )}
        </label>
      ))}
      <label className="field">
        Modello Gemini (facoltativo)
        <input value={form.GEMINI_MODEL ?? ""} placeholder="gemini-flash-latest" onChange={(e) => setForm({ ...form, GEMINI_MODEL: e.target.value })} />
      </label>
      <div className="field">
        <label htmlFor="backup-dir">Cartella dei backup (facoltativa)</label>
        <div className="row">
          <input id="backup-dir" value={form.BACKUP_DIR ?? ""} placeholder="Predefinita: cartella data/backup accanto all'app"
            onChange={(e) => setForm({ ...form, BACKUP_DIR: e.target.value })} />
          {onServer && !picking && (
            <button type="button" className="secondary" onClick={() => setPicking(true)}>Scegli cartella…</button>
          )}
        </div>
        {picking && (
          <FolderPicker start={form.BACKUP_DIR ?? ""} onClose={() => setPicking(false)}
            onPick={(folder) => { setForm((f) => ({ ...f, BACKUP_DIR: folder })); setPicking(false); }} />
        )}
        <span className="muted">
          Ogni giorno vi si copiano database e copertine (ultimi 14 giorni). Consiglio: una cartella di Google Drive
          sincronizzata su questo computer. Dopo la scelta premi "Salva impostazioni": verrà fatto subito un backup di prova.
        </span>
      </div>
      <button type="submit">Salva impostazioni</button>
    </form>
  );
}
