import { Button, Notice } from "@localidad/design-system";
import { readQr } from "@localidad/site-kit";
import { useEffect, useRef, useState } from "react";

interface Detector {
  detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]>;
}
declare global {
  interface Window {
    BarcodeDetector?: new (o: { formats: string[] }) => Detector;
  }
}

/** Con el lector del equipo si lo trae (Android) y, si no, con uno propio (iPhone, PC). */
async function reader(): Promise<(video: HTMLVideoElement) => Promise<string | undefined>> {
  if (window.BarcodeDetector) {
    const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
    return async (video) => (await detector.detect(video))[0]?.rawValue;
  }
  const { default: jsQR } = await import("jsqr");
  const canvas = document.createElement("canvas");
  const c = canvas.getContext("2d", { willReadFrequently: true })!;
  return async (video) => {
    // Un cuadrado del centro, chico: alcanza para leerlo y no traba el teléfono.
    const side = Math.min(video.videoWidth, video.videoHeight);
    canvas.width = canvas.height = Math.min(480, side);
    c.drawImage(
      video,
      (video.videoWidth - side) / 2,
      (video.videoHeight - side) / 2,
      side,
      side,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    const image = c.getImageData(0, 0, canvas.width, canvas.height);
    return jsQR(image.data, image.width, image.height, { inversionAttempts: "dontInvert" })?.data;
  };
}

/** Cámara que lee el QR del cliente o el de un cupón impreso. Avisa una sola vez y se apaga. */
export function Scanner({
  read: understand = readQr,
  aim = "Apunta al QR del cliente",
  wrong = "Ese QR no es de un cliente de Ruta Lojana",
  type = "Escribir el número",
  onCode,
  onClose,
}: {
  /** Entiende lo que dice el QR; null si no es de los que se buscan. */
  read?: (value: string) => string | null;
  aim?: string;
  wrong?: string;
  /** La salida, si la cámara no sirve. */
  type?: string;
  onCode: (code: string) => void;
  onClose: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState<string>();
  const [other, setOther] = useState(false);
  const done = useRef(onCode);
  done.current = onCode;
  const meaning = useRef(understand);
  meaning.current = understand;

  useEffect(() => {
    let live = true;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout>;
    void (async () => {
      try {
        const [read, camera] = await Promise.all([
          reader(),
          navigator.mediaDevices.getUserMedia({
            video: { facingMode: "environment", width: { ideal: 1280 } },
          }),
        ]);
        stream = camera;
        const el = video.current;
        if (!live || !el) return camera.getTracks().forEach((t) => t.stop());
        el.srcObject = camera;
        await el.play();
        const look = async () => {
          if (!live) return;
          const value = el.readyState >= 2 ? await read(el).catch(() => undefined) : undefined;
          const code = value && meaning.current(value);
          if (!live) return;
          if (code) {
            navigator.vibrate?.(60);
            return done.current(code);
          }
          setOther(!!value);
          timer = setTimeout(() => void look(), 140);
        };
        void look();
      } catch (e) {
        if (!live) return;
        setProblem(
          (e as Error).name === "NotAllowedError"
            ? "El navegador no tiene permiso para usar la cámara. Actívalo o escribe el código."
            : "No encontramos una cámara en este equipo. Escribe el código.",
        );
      }
    })();
    return () => {
      live = false;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <div className="grid gap-3">
      {problem ? (
        <Notice tone="warn">{problem}</Notice>
      ) : (
        <div className="relative aspect-square w-full max-w-sm overflow-hidden rounded-card bg-black">
          <video ref={video} muted playsInline className="size-full object-cover" />
          <span
            aria-hidden="true"
            className="absolute inset-[14%] rounded-2xl border-4 border-white/90 shadow-[0_0_0_100vmax_rgb(0_0_0/0.45)]"
          />
          <p
            role="status"
            className="absolute inset-x-0 bottom-2.5 px-3 text-center text-sm font-semibold text-white"
          >
            {other ? wrong : aim}
          </p>
        </div>
      )}
      <Button variant="secondary" className="justify-self-start" onClick={onClose}>
        {type}
      </Button>
    </div>
  );
}
