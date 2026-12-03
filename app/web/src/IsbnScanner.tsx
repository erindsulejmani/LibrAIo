import { useEffect, useRef, useState } from "react";
import { BrowserMultiFormatOneDReader, type IScannerControls } from "@zxing/browser";
import { BarcodeFormat, DecodeHintType } from "@zxing/library";
import { cameraError } from "./photo.ts";

const hints = new Map([[DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13]]]);

/** Legge il codice a barre ISBN dalla fotocamera (o da una foto) e lo passa a onCode. */
export function IsbnScanner({ onCode }: { onCode: (code: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [mirror, setMirror] = useState(false);
  const [slow, setSlow] = useState(false);
  const liveAvailable = !!navigator.mediaDevices?.getUserMedia;

  useEffect(() => {
    if (!liveAvailable || !videoRef.current) return;
    let controls: IScannerControls | undefined;
    let stopped = false;
    new BrowserMultiFormatOneDReader(hints)
      .decodeFromConstraints({ video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } } }, videoRef.current, (result, _err, c) => {
        if (result && !stopped) {
          stopped = true;
          c.stop();
          onCode(result.getText());
        }
      })
      .then((c) => {
        controls = c;
        if (stopped) return c.stop();
        // Webcam frontale (PC): anteprima a specchio, così il libro si muove nella direzione attesa.
        const track = (videoRef.current?.srcObject as MediaStream | null)?.getVideoTracks()[0];
        setMirror(track?.getSettings().facingMode !== "environment");
      })
      .catch((e: Error) => setError(cameraError(e)));
    const hint = setTimeout(() => setSlow(true), 8000);
    return () => {
      stopped = true;
      clearTimeout(hint);
      controls?.stop();
    };
  }, [liveAvailable, onCode]);

  async function fromPhoto(file: File) {
    const url = URL.createObjectURL(file);
    try {
      const result = await new BrowserMultiFormatOneDReader(hints).decodeFromImageUrl(url);
      onCode(result.getText());
    } catch {
      setError("Codice a barre non riconosciuto nella foto. Riprova più vicino e con più luce.");
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  return (
    <div className="stack">
      {liveAvailable ? (
        <>
          <div className="scanner-frame">
            <video ref={videoRef} className={mirror ? "scanner mirror" : "scanner"} muted playsInline />
            <div className="aim" aria-hidden="true"><span>Codice qui · barre verticali</span></div>
          </div>
          <ul className="aim-tips">
            <li><strong>Direzione:</strong> codice orizzontale, con le barre verticali, dritto dentro il riquadro dorato.</li>
            <li><strong>Distanza:</strong> circa 15–25 cm. Il codice deve riempire più o meno metà della larghezza del riquadro.</li>
            <li><strong>Luce:</strong> tieni il libro fermo, ben illuminato e senza riflessi sulla plastica.</li>
          </ul>
          {slow && !error && (
            <p className="note">
              Non lo leggo ancora. Se il codice appare <strong>sfocato</strong>, allontanalo un po'; se appare <strong>piccolo</strong>, avvicinalo;
              se c'è un <strong>riflesso</strong>, inclina leggermente il libro. Altrimenti usa "Fotografa il codice a barre" o scrivi l'ISBN.
            </p>
          )}
        </>
      ) : (
        <p className="note">Scansione dal vivo non disponibile su questa connessione (serve HTTPS). Usa la foto.</p>
      )}
      <label className="button">
        Fotografa il codice a barre
        <input type="file" accept="image/*" capture="environment" hidden
          onChange={(e) => e.target.files?.[0] && fromPhoto(e.target.files[0])} />
      </label>
      <form className="row" onSubmit={(e) => { e.preventDefault(); if (typed.trim()) onCode(typed); }}>
        <input placeholder="oppure scrivi l'ISBN" value={typed} onChange={(e) => setTyped(e.target.value)} inputMode="numeric" />
        <button type="submit">Cerca</button>
      </form>
      {error && <p className="error">{error}</p>}
    </div>
  );
}
