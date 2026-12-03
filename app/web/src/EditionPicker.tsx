import { useEffect, useState } from "react";

export type Edition = {
  isbn: string | null; title: string | null; authors: string | null; publisher: string | null;
  year: number | null; language: string | null; cover_url: string | null; source: string;
};

/** Mostra tutte le edizioni trovate dell'opera (con copertina) perché si scelga quella posseduta. */
export function EditionPicker({ title, author, lang, autoOpen, onPick }: {
  title: string; author: string; lang: string; autoOpen: boolean; onPick: (e: Edition) => void;
}) {
  const [open, setOpen] = useState(autoOpen);
  const [editions, setEditions] = useState<Edition[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [allLanguages, setAllLanguages] = useState(false);

  useEffect(() => {
    if (!open || !title.trim()) return;
    let cancelled = false;
    setEditions(null);
    setError(null);
    const q = new URLSearchParams({ title, author: author.split(";")[0].trim(), lang: allLanguages ? "" : lang });
    fetch(`/api/editions?${q}`)
      .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error); return j as Edition[]; })
      .then((list) => !cancelled && setEditions(list))
      .catch((e: Error) => !cancelled && setError(e.message || "Ricerca delle edizioni non riuscita."));
    return () => { cancelled = true; };
    // Si cerca all'apertura e quando si cambia il filtro lingua, non a ogni lettera digitata nel titolo.
  }, [open, allLanguages]);

  if (!open) {
    return (
      <button type="button" className="secondary" disabled={!title.trim()} onClick={() => setOpen(true)}>
        Scegli la tua edizione (copertina, editore, anno)
      </button>
    );
  }

  return (
    <fieldset className="editions">
      <legend>Scegli la tua edizione</legend>
      <p className="muted">Clicca l'edizione che hai in mano: autori, editore, anno, ISBN e copertina verranno compilati. Il titolo resta quello del libro.</p>
      {lang && (
        <label className="row muted">
          <input type="checkbox" checked={allLanguages} onChange={(e) => setAllLanguages(e.target.checked)} />
          Mostra anche le edizioni in altre lingue
        </label>
      )}
      {error && <p className="error">{error}</p>}
      {!editions && !error && <p className="quill" role="status">Cerco le edizioni…</p>}
      {editions?.length === 0 && <p className="note">Nessuna edizione trovata online: compila i campi a mano.</p>}
      {!!editions?.length && (
        <div className="grid">
          {editions.map((e, i) => (
            <button type="button" key={`${e.isbn ?? "x"}-${i}`} className="card" onClick={() => { onPick(e); setOpen(false); }}>
              {e.cover_url ? <img src={e.cover_url} alt="" loading="lazy" /> : <div className="no-cover">{e.publisher ?? e.title}</div>}
              <strong>{e.publisher ?? "Editore sconosciuto"}</strong>
              <span className="muted">{[e.year, e.isbn].filter(Boolean).join(" · ") || "senza anno né ISBN"}</span>
            </button>
          ))}
        </div>
      )}
      <button type="button" className="secondary" onClick={() => setOpen(false)}>Chiudi elenco</button>
    </fieldset>
  );
}
