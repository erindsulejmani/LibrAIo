import { setting } from "./db.ts";

export type PhotoReading = {
  tipo: "copertina" | "frontespizio" | "altro";
  title: string | null;
  volume: string | null;
  authors: string[];
  publisher: string | null;
  year: number | null;
  isbn: string | null;
  language: string | null;
  /** Riquadro della copertina nella foto: [ymin, xmin, ymax, xmax] normalizzati 0–1000. */
  cover_box: number[] | null;
};

const PROMPT = `Questa è la foto di un libro: la copertina oppure il frontespizio (la pagina interna con titolo, autore, editore, anno).
Trascrivi SOLO informazioni leggibili nell'immagine. Non indovinare e non usare conoscenze esterne: se un dato non è visibile, usa null (o lista vuota per gli autori).
- tipo: "copertina", "frontespizio" oppure "altro" se non è nessuno dei due.
- volume: per le opere in più volumi o tomi, il volume di questo libro come stampato (es. "Vol. 2", "Tomo primo"); altrimenti null.
- year: anno di pubblicazione solo se stampato nell'immagine.
- isbn: solo se stampato nell'immagine.
- language: codice ISO 639-1 della lingua del titolo (es. "it").
- cover_box: se tipo è "copertina", il riquadro che contiene esattamente la copertina come [ymin, xmin, ymax, xmax] normalizzati da 0 a 1000; altrimenti null.`;

const SCHEMA = {
  type: "OBJECT",
  properties: {
    tipo: { type: "STRING", enum: ["copertina", "frontespizio", "altro"] },
    title: { type: "STRING", nullable: true },
    volume: { type: "STRING", nullable: true },
    authors: { type: "ARRAY", items: { type: "STRING" } },
    publisher: { type: "STRING", nullable: true },
    year: { type: "INTEGER", nullable: true },
    isbn: { type: "STRING", nullable: true },
    language: { type: "STRING", nullable: true },
    cover_box: { type: "ARRAY", items: { type: "INTEGER" }, nullable: true },
  },
  required: ["tipo", "title", "volume", "authors", "publisher", "year", "isbn", "language", "cover_box"],
};

/** Errori temporanei di Gemini (server sovraccarico, "high demand", troppe richieste): conviene riprovare. */
const TEMPORANEI = new Set([429, 500, 502, 503, 504]);
/** Modello più leggero, usato se quello scelto resta sovraccarico. */
const MODELLO_RISERVA = "gemini-flash-lite-latest";

function geminiError(status: number, json: any) {
  const msg = json?.error?.message ?? "risposta non valida";
  if (status === 429) {
    return new Error(`Gemini: troppe richieste (errore 429). Riprova tra un minuto. (${msg})`);
  }
  if (TEMPORANEI.has(status)) {
    return new Error(
      `Gemini è sovraccarico in questo momento (errore ${status}, non dipende da LibrAIo). ` +
        "Riprova tra qualche minuto, oppure aggiungi il libro con il codice ISBN.",
    );
  }
  return new Error(`Errore Gemini (${status}): ${msg}`);
}

export async function readBookPhoto(image: Buffer, mimeType: string): Promise<PhotoReading> {
  const key = setting("GEMINI_API_KEY");
  if (!key) throw new Error("Chiave API Gemini mancante: inseriscila in Impostazioni.");
  const model = setting("GEMINI_MODEL") || "gemini-flash-latest";
  const body = JSON.stringify({
    contents: [{ parts: [{ inlineData: { mimeType, data: image.toString("base64") } }, { text: PROMPT }] }],
    generationConfig: { responseMimeType: "application/json", responseSchema: SCHEMA, temperature: 0 },
  });

  // Se Gemini è sovraccarico: si riprova dopo 2 secondi, poi con il modello di riserva.
  const tentativi: [string, number][] = [[model, 0], [model, 2_000]];
  if (model !== MODELLO_RISERVA) tentativi.push([MODELLO_RISERVA, 1_000]);
  let errore: Error | undefined;
  for (const [m, attesa] of tentativi) {
    if (errore) await new Promise((r) => setTimeout(r, attesa));
    let res: Response;
    try {
      res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        signal: AbortSignal.timeout(60_000),
        body,
      });
    } catch (e) {
      // Dopo un minuto senza risposta non si insiste; un problema di rete momentaneo invece si riprova.
      if ((e as Error).name === "TimeoutError") throw new Error("Gemini non ha risposto entro un minuto: riprova.");
      errore ??= new Error(`Gemini non raggiungibile: ${(e as Error).message}`);
      continue;
    }
    const json: any = await res.json().catch(() => null);
    if (res.ok) return parseReading(json);
    // Il modello di riserva potrebbe non esistere più: in quel caso vale l'errore del modello scelto.
    if (errore && m === MODELLO_RISERVA && res.status === 404) break;
    if (!TEMPORANEI.has(res.status)) throw geminiError(res.status, json);
    errore = geminiError(res.status, json);
    console.warn(`Gemini (${m}): errore ${res.status}.`);
  }
  throw errore!;
}

function parseReading(json: any): PhotoReading {
  const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (typeof text !== "string") throw new Error("Gemini non ha restituito una risposta leggibile.");
  const r = JSON.parse(text) as PhotoReading;
  const box = r.cover_box;
  r.cover_box = Array.isArray(box) && box.length === 4 && box[2] > box[0] && box[3] > box[1] ? box : null;
  return r;
}
