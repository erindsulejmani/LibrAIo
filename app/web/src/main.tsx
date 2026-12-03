import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { AddBook } from "./AddBook.tsx";
import { Catalog, type Book } from "./Catalog.tsx";
import { Settings } from "./Settings.tsx";
import "./style.css";

function App() {
  const [view, setView] = useState<"catalogo" | "aggiungi" | "impostazioni">("catalogo");
  const [books, setBooks] = useState<Book[] | null>(null);

  const [name, setName] = useState("LibrAIo");

  const load = () => fetch("/api/books").then((r) => r.json()).then(setBooks);
  const loadName = () => fetch("/api/settings").then((r) => r.json()).then((s) => setName(s.APP_NAME?.value || "LibrAIo"));
  useEffect(() => { load(); loadName(); }, []);
  useEffect(() => { document.title = name; }, [name]);

  return (
    <main>
      <header className="shelf">
        <h1><span className="initial">{name[0]}</span>{name.slice(1)}</h1>
        <nav className="ribbons">
          <button className={view === "catalogo" ? "active" : ""} onClick={() => setView("catalogo")}>Catalogo</button>
          <button className={view === "aggiungi" ? "active" : ""} onClick={() => setView("aggiungi")}>Aggiungi libro</button>
          <button className={view === "impostazioni" ? "active" : ""} onClick={() => setView("impostazioni")} title="Impostazioni">⚙</button>
        </nav>
      </header>

      <div key={view} className={`page view-${view}`}>
        {view === "aggiungi" && <AddBook onSaved={load} />}
        {view === "impostazioni" && <Settings onSaved={loadName} />}

        {view === "catalogo" && (
          <>
            {books === null && <p>Caricamento…</p>}
            {books?.length === 0 && <p>Nessun libro in catalogo.</p>}
            {!!books?.length && <Catalog books={books} onChanged={load} />}
          </>
        )}
      </div>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
