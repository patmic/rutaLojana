import type { ApiClient, LoyaltyCode, Reward } from "@localidad/api-sdk";
import { Button, LoadError, Sheet, Skeleton } from "@localidad/design-system";
import { useCallback, useEffect, useState } from "react";

/** Código corto que se dicta en la caja. Dura tres minutos y sirve una vez. */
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
    <div className="grid justify-items-center gap-4 pb-2 text-center">
      <p className="max-w-xs text-lg">
        {reward
          ? "Díselo a quien te atiende y te entrega tu premio."
          : "Díselo a quien te cobra y te suma tus estrellas."}
      </p>
      <p
        aria-label={expired ? "Código vencido" : code.code.split("").join(" ")}
        className={`font-heading text-[clamp(3.25rem,17vw,5rem)] font-bold leading-none tabular-nums tracking-[0.04em] ${expired ? "opacity-25" : ""}`}
      >
        {code.code.slice(0, 3)}
        <span className="inline-block w-[0.3em]" />
        {code.code.slice(3)}
      </p>
      {expired ? (
        <Button onClick={() => void ask()}>Pedir otro código</Button>
      ) : (
        <p className="tabular-nums text-muted">
          Sirve por {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")} minutos
        </p>
      )}
    </div>
  );
}
