import { useEffect, useRef, useState } from "react";
import { cameraError } from "./photo.ts";

/** Anteprima della fotocamera con un pulsante per scattare: serve sui PC, dove il caricamento file non apre la fotocamera. */
export function WebcamCapture({ onShot, onClose }: { onShot: (photo: File) => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stream: MediaStream | undefined;
    let stopped = false;
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } } })
      .then((s) => {
        if (stopped) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        videoRef.current!.srcObject = s;
        return videoRef.current!.play().then(() => setReady(true));
      })
      .catch((e: Error) => setError(cameraError(e)));
    return () => {
      stopped = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  function shoot() {
    const video = videoRef.current!;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")!.drawImage(video, 0, 0);
    canvas.toBlob((b) => b && onShot(new File([b], "webcam.jpg", { type: "image/jpeg" })), "image/jpeg", 0.92);
  }

  return (
    <div className="stack">
      <div className="scanner-frame"><video ref={videoRef} className="scanner" muted playsInline /></div>
      {error && <p className="error">{error}</p>}
      <div className="row">
        <button type="button" disabled={!ready} onClick={shoot}>Scatta</button>
        <button type="button" className="secondary" onClick={onClose}>Chiudi webcam</button>
      </div>
    </div>
  );
}
