import { useMemo, useState, type CSSProperties } from "react";
import { BookFields, fromDraft, toDraft, type Draft } from "./BookFields.tsx";

export type Book = {
  id: number; isbn: string | null; title: string; volume: string | null; authors: string | null; publisher: string | null;
  year: number | null; language: string | null; genres: string | null; description: string | null;
  description_source: string | null; cover_file: string | null; location: string | null; created_at: string;
};

type SortKey = "title" | "volume" | "authors" | "year" | "genres" | "location" | "created_at";
const SORTS: [SortKey, string][] = [
  ["title", "Titolo"], ["volume", "Volume"], ["authors", "Autore"], ["year", "Anno"], ["genres", "Genere"], ["location", "Posizione"],
  ["created_at", "Data di inserimento"],
];

const splitList = (s: string | null) => (s ?? "").split(";").map((x) => x.trim()).filter(Boolean);

// Filtri a scelta: per i campi con più valori (generi, autori) ogni valore è una voce a sé.
type ListFilter = "genres" | "authors" | "publisher" | "language" | "volume" | "location";
const LIST_FILTERS: [ListFilter, string][] = [
  ["genres", "Genere"], ["authors", "Autore"], ["publisher", "Editore"], ["language", "Lingua"], ["volume", "Volume"], ["location", "Posizione"],
];
const NO_FILTERS = { genres: "", authors: "", publisher: "", language: "", volume: "", location: "", yearFrom: "", yearTo: "" };

export function Catalog({ books, onChanged }: { books: Book[]; onChanged: () => void }) {
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState(NO_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  const [sort, setSort] = useState<SortKey>("title");
  const [desc, setDesc] = useState(false);
  const [layout, setLayout] = useState<"griglia" | "tabella">("griglia");
  const [selected, setSelected] = useState<Book | null>(null);

  const options = useMemo(() => Object.fromEntries(LIST_FILTERS.map(([k]) => [
    k, [...new Set(books.flatMap((b) => splitList(b[k])))].sort((a, b) => a.localeCompare(b, "it")),
  ])) as Record<ListFilter, string[]>, [books]);
  const active = Object.values(filters).filter(Boolean).length;

  const shown = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const list = books.filter((b) => {
      if (LIST_FILTERS.some(([k]) => filters[k] && !splitList(b[k]).includes(filters[k]))) return false;
      if (filters.yearFrom && (b.year == null || b.year < Number(filters.yearFrom))) return false;
      if (filters.yearTo && (b.year == null || b.year > Number(filters.yearTo))) return false;
      const text = [b.title, b.volume, b.authors, b.publisher, b.genres, b.isbn, b.year, b.description, b.location].join(" ").toLowerCase();
      return words.every((w) => text.includes(w));
    });
    list.sort((a, b) => {
      const x = a[sort], y = b[sort];
      if (x == null || x === "") return 1; // i valori mancanti vanno sempre in fondo
      if (y == null || y === "") return -1;
      const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "it", { numeric: true });
      return desc ? -c : c;
    });
    return list;
  }, [books, query, filters, sort, desc]);

  if (selected) {
    return <BookEditor book={selected} onClose={(changed) => { setSelected(null); if (changed) onChanged(); }} />;
  }

  return (
    <section className="stack">
      <input type="search" placeholder="Cerca per titolo, volume, autore, editore, genere, ISBN, posizione…" value={query} onChange={(e) => setQuery(e.target.value)} />
      <div className="toolbar">
        <button className={active ? "" : "secondary"} aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}>
          Filtri{active ? ` (${active})` : ""} {showFilters ? "▴" : "▾"}
        </button>
        <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label="Ordina per">
          {SORTS.map(([k, l]) => <option key={k} value={k}>Ordina per: {l}</option>)}
        </select>
        <button className="secondary" onClick={() => setDesc(!desc)} title="Inverti ordine">{desc ? "↓ Z–A" : "↑ A–Z"}</button>
        <button className="secondary" onClick={() => setLayout(layout === "griglia" ? "tabella" : "griglia")}>
          {layout === "griglia" ? "Vista tabella" : "Vista griglia"}
        </button>
        <a className="button secondary" href="/api/export.xlsx" download>Esporta Excel</a>
      </div>

      {showFilters && (
        <div className="filters">
          {LIST_FILTERS.map(([k, label]) => (
            <label key={k} className="field">
              {label}
              <select value={filters[k]} onChange={(e) => setFilters({ ...filters, [k]: e.target.value })}>
                <option value="">Tutti</option>
                {options[k].map((v) => <option key={v}>{v}</option>)}
              </select>
            </label>
          ))}
          <label className="field">
            Anno dal
            <input type="number" inputMode="numeric" value={filters.yearFrom} onChange={(e) => setFilters({ ...filters, yearFrom: e.target.value })} />
          </label>
          <label className="field">
            Anno al
            <input type="number" inputMode="numeric" value={filters.yearTo} onChange={(e) => setFilters({ ...filters, yearTo: e.target.value })} />
          </label>
          {!!active && <button className="secondary" onClick={() => setFilters(NO_FILTERS)}>Azzera filtri</button>}
        </div>
      )}
      <p className="muted">{shown.length} di {books.length} libri</p>

      {layout === "griglia" ? (
        <div className="grid">
          {shown.map((b, i) => (
            <button key={b.id} className="card" style={{ "--i": Math.min(i, 24) } as CSSProperties} onClick={() => setSelected(b)}>
              {b.cover_file ? <img src={`/copertine/${b.cover_file}`} alt="" /> : <div className="no-cover">{b.title}</div>}
              <strong>{b.title}{b.volume && <span className="volume"> · {b.volume}</span>}</strong>
              <span className="muted">{b.authors}</span>
              {b.location && <span className="location">{b.location}</span>}
            </button>
          ))}
        </div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Titolo</th><th>Volume</th><th>Autori</th><th>Anno</th><th>Editore</th><th>Generi</th><th>Posizione</th></tr></thead>
            <tbody>
              {shown.map((b) => (
                <tr key={b.id} onClick={() => setSelected(b)}>
                  <td>{b.title}</td><td>{b.volume}</td><td>{b.authors}</td><td>{b.year}</td><td>{b.publisher}</td><td>{b.genres}</td><td>{b.location}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function BookEditor({ book, onClose }: { book: Book; onClose: (changed: boolean) => void }) {
  const [draft, setDraft] = useState<Draft>(toDraft(book));
  const [error, setError] = useState<string | null>(null);

  async function send(method: "PUT" | "DELETE") {
    setError(null);
    const res = await fetch(`/api/books/${book.id}`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: method === "PUT" ? JSON.stringify(fromDraft(draft)) : undefined,
    });
    if (res.ok) onClose(true);
    else setError((await res.json().catch(() => null))?.error ?? "Operazione non riuscita.");
  }

  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); send("PUT"); }}>
      {book.cover_file && <img className="cover-large" src={`/copertine/${book.cover_file}`} alt="Copertina" />}
      {error && <p className="error">{error}</p>}
      <BookFields draft={draft} onChange={setDraft} />
      {!draft.authors.trim() && <p className="note">Manca l'autore: è obbligatorio. Se è sconosciuto scrivi "Anonimo".</p>}
      <div className="row wrap">
        <button type="submit" disabled={!draft.title.trim() || !draft.authors.trim()}>Salva modifiche</button>
        <button type="button" className="secondary" onClick={() => onClose(false)}>Indietro</button>
        <button type="button" className="danger" onClick={() => confirm(`Eliminare "${book.title}" dal catalogo?`) && send("DELETE")}>Elimina</button>
      </div>
    </form>
  );
}
