import type { ApiClient, LoyaltyCode, Reward } from "@localidad/api-sdk";
import { Button, LoadError, Sheet, Skeleton } from "@localidad/design-system";
import { qrValue } from "@localidad/site-kit";
import { useCallback, useEffect, useMemo, useState } from "react";
import { encode } from "uqr";

/** El código del cliente: un QR para la cámara de la caja y un número por si falla. */
export function CodeSheet({
  client,
  reward,
  onClose,
}: {
  client: ApiClient;
  /** undefined: cerrada. null: para sumar estrellas. */
  reward: Reward | null | undefined;
  onClose: () => void;
}) {
  return (
    <Sheet
      open={reward !== undefined}
      title={reward ? `Canjear ${reward.name}` : "Tu código"}
      onClose={onClose}
    >
      {reward !== undefined && <Code client={client} reward={reward} />}
    </Sheet>
  );
}

function Code({ client, reward }: { client: ApiClient; reward: Reward | null }) {
  const [code, setCode] = useState<LoyaltyCode>();
  const [error, setError] = useState<Error>();
  const [left, setLeft] = useState(0);
  const id = reward?.reward_id ?? null;

  const ask = useCallback(async () => {
    setError(undefined);
    setCode(undefined);
    try {
      setCode(await client.post("/api/loyalty/code", { reward_id: id }));
    } catch (e) {
      setError(e as Error);
    }
  }, [client, id]);
  useEffect(() => void ask(), [ask]);

  useEffect(() => {
    if (!code) return;
    const tick = () =>
      setLeft(Math.max(0, Math.ceil((new Date(code.expires_at).getTime() - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [code]);

  // La pantalla no se apaga mientras esperan en la fila.
  useEffect(() => {
    let lock: { release(): Promise<void> } | undefined;
    let closed = false;
    const { wakeLock } = navigator as {
      wakeLock?: { request(type: "screen"): Promise<{ release(): Promise<void> }> };
    };
    wakeLock?.request("screen").then(
      (l) => {
        if (closed) void l.release();
        else lock = l;
      },
      () => {},
    );
    return () => {
      closed = true;
      void lock?.release();
    };
  }, []);

  if (error) return <LoadError error={error} retry={() => void ask()} />;
  if (!code) return <Skeleton className="h-48" />;
  const expired = left === 0;
  return (
    <div className="grid justify-items-center gap-3 pb-1 text-center">
      <p className="max-w-xs text-[1.05rem] leading-snug">
        {reward
          ? "Muéstralo a quien te atiende y te entrega tu premio."
          : "Muéstralo al pagar y se suman tus estrellas."}
      </p>
      {/* Negro sobre blanco en todos los negocios: así lo lee cualquier cámara. */}
      <div className="relative w-[min(16rem,62vw,38dvh)] rounded-2xl bg-white p-3.5 text-black shadow-float">
        <Qr value={qrValue(code.code)} dim={expired} />
        {expired && (
          <span className="absolute inset-0 grid place-items-center text-lg font-bold">Venció</span>
        )}
      </div>
      {expired ? (
        <Button className="min-w-56" onClick={() => void ask()}>
          Pedir otro código
        </Button>
      ) : (
        <>
          <p
            aria-label={code.code.split("").join(" ")}
            className="text-[2.4rem] font-bold leading-none lining-nums tabular-nums tracking-[0.08em]"
          >
            {code.code.slice(0, 3)} {code.code.slice(3)}
          </p>
          <div className="w-[min(16rem,62vw)]">
            <span className="block h-1 overflow-hidden rounded-full bg-ink/15">
              <span
                className="block h-full origin-left bg-primary transition-transform duration-1000 ease-linear"
                style={{ transform: `scaleX(${Math.min(1, left / LIFE_SECONDS)})` }}
              />
            </span>
            <span className="mt-1.5 block text-sm tabular-nums text-muted">
              Si la cámara falla, dicta el número. Sirve por {Math.floor(left / 60)}:
              {String(left % 60).padStart(2, "0")}
            </span>
          </div>
        </>
      )}
    </div>
  );
}

const LIFE_SECONDS = 180;

/** Un solo trazo: liviano y nítido en cualquier pantalla. */
function Qr({ value, dim }: { value: string; dim: boolean }) {
  const { path, size } = useMemo(() => {
    const qr = encode(value, { ecc: "M", border: 0 });
    const dots = qr.data.flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : "")));
    return { size: qr.size, path: dots.join("") };
  }, [value]);
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label="Tu código QR"
      className={`qr block w-full ${dim ? "opacity-10" : ""}`}
    >
      <path d={path} fill="currentColor" />
    </svg>
  );
}
