import { setting } from "./db.ts";

export type BookData = {
  isbn: string;
  title: string | null;
  authors: string | null;
  publisher: string | null;
  year: number | null;
  language: string | null;
  genres: string | null;
  description: string | null;
  description_source: string | null;
  cover_url: string | null;
};

const yearOf = (date: unknown) => {
  const m = typeof date === "string" ? date.match(/\d{4}/) : null;
  return m ? Number(m[0]) : null;
};

async function getJson(url: string): Promise<any> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

/** La scheda completa di Google Books ha il riassunto in HTML: lo riduce a testo semplice. */
const plainText = (html: string) =>
  html.replace(/<br\s*\/?>|<\/p>/gi, "\n").replace(/<[^>]+>/g, "")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n").trim();

function fromGoogleVolume(v: any): Partial<BookData> {
  return {
    title: [v.title, v.subtitle].filter(Boolean).join(". ") || null,
    authors: v.authors?.join("; ") ?? null,
    publisher: v.publisher ?? null,
    year: yearOf(v.publishedDate),
    language: v.language ?? null,
    genres: v.categories?.join("; ") ?? null,
    description: v.description ? plainText(v.description) : null,
    description_source: v.description ? "Google Books" : null,
    cover_url: (v.imageLinks?.thumbnail ?? v.imageLinks?.smallThumbnail)?.replace(/^http:/, "https:") ?? null,
  };
}

async function googleBooks(query: string, lang?: string | null): Promise<Partial<BookData> | null> {
  const key = setting("GOOGLE_BOOKS_API_KEY");
  const json = await getJson(
    `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(query)}${lang ? `&langRestrict=${encodeURIComponent(lang)}` : ""}${key ? `&key=${key}` : ""}`,
  );
  const items: any[] = json?.items?.slice(0, 5) ?? [];
  if (!items.length) return null;
  // I risultati della ricerca sono ridotti (spesso senza riassunto ed editore): si legge la scheda completa.
  // Si usa il primo risultato con un riassunto vero; testi brevissimi (es. "Lorem ipsum") non valgono come riassunto.
  const books = await Promise.all(items.map(async (item) => {
    const full = await getJson(`https://www.googleapis.com/books/v1/volumes/${item.id}${key ? `?key=${key}` : ""}`);
    return fromGoogleVolume(full?.volumeInfo ?? item.volumeInfo);
  }));
  return books.find((b) => (b.description?.length ?? 0) >= 100)
    ?? { ...books[0], description: null, description_source: null };
}

export const fromGoogleBooks = (isbn: string) => googleBooks(`isbn:${isbn}`);

export async function fromOpenLibrary(isbn: string): Promise<Partial<BookData> | null> {
  const json = await getJson(`https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`);
  const b = json?.[`ISBN:${isbn}`];
  if (!b) return null;
  // Il riassunto è la descrizione dell'opera (work), non le note bibliografiche dell'edizione.
  const workKey = (await getJson(`https://openlibrary.org/isbn/${isbn}.json`))?.works?.[0]?.key;
  const work = workKey ? await getJson(`https://openlibrary.org${workKey}.json`) : null;
  const raw = typeof work?.description === "string" ? work.description : work?.description?.value;
  const notes = typeof raw === "string" ? raw.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").trim() || null : null;
  return {
    title: [b.title, b.subtitle].filter(Boolean).join(". ") || null,
    authors: b.authors?.map((a: { name: string }) => a.name).join("; ") || null,
    publisher: b.publishers?.map((p: { name: string }) => p.name).join("; ") || null,
    year: yearOf(b.publish_date),
    language: null,
    genres: null,
    description: notes ?? null,
    description_source: notes ? "Open Library" : null,
    cover_url: b.cover?.large ?? b.cover?.medium ?? null,
  };
}

/** Cerca l'ISBN su Google Books e Open Library; per ogni campo usa il primo valore trovato. */
export async function lookupIsbn(isbn: string): Promise<{ data: BookData; sources: string[] }> {
  const [g, o] = await Promise.all([fromGoogleBooks(isbn), fromOpenLibrary(isbn)]);
  const sources = [g && "Google Books", o && "Open Library"].filter((s): s is string => !!s);
  const pick = <K extends keyof BookData>(k: K) => (g?.[k] ?? o?.[k] ?? null) as BookData[K];
  const description = g?.description ? g : o?.description ? o : null;
  return {
    sources,
    data: {
      isbn,
      title: pick("title"),
      authors: pick("authors"),
      publisher: pick("publisher"),
      year: pick("year"),
      language: pick("language"),
      genres: pick("genres"),
      description: description?.description ?? null,
      description_source: description?.description_source ?? null,
      cover_url: pick("cover_url"),
    },
  };
}

/**
 * Cerca per titolo (e autore) quando non c'è ISBN. Il risultato può essere un'altra edizione:
 * se ne usano solo riassunto, generi e copertina, che l'utente conferma nella scheda.
 */
export async function searchByTitle(
  title: string,
  author: string | null,
  lang: string | null = null,
): Promise<{ data: Partial<BookData>; sources: string[] }> {
  // Prima l'edizione nella lingua del libro (es. un riassunto in italiano), poi qualsiasi lingua.
  const q = `intitle:${title}${author ? ` inauthor:${author}` : ""}`;
  const g = (lang ? await googleBooks(q, lang) : null) ?? await googleBooks(q);
  let coverUrl = g?.cover_url ?? null;
  const sources = g ? ["Google Books (ricerca per titolo)"] : [];
  if (!coverUrl) {
    const q = new URLSearchParams({ title, limit: "1", fields: "cover_i" });
    if (author) q.set("author", author);
    const coverId = (await getJson(`https://openlibrary.org/search.json?${q}`))?.docs?.[0]?.cover_i;
    if (coverId) {
      coverUrl = `https://covers.openlibrary.org/b/id/${coverId}-L.jpg`;
      sources.push("Open Library (copertina)");
    }
  }
  return {
    sources,
    data: {
      genres: g?.genres ?? null,
      description: g?.description ?? null,
      description_source: g?.description_source ?? null,
      cover_url: coverUrl,
    },
  };
}
