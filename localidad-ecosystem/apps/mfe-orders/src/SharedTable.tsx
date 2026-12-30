import { money, type ApiClient, type Order, type SharedTable as Table } from "@localidad/api-sdk";
import { Button, Sheet, toast, useAsync } from "@localidad/design-system";
import { Qr, type SiteSession } from "@localidad/site-kit";
import { Share2, UserPlus } from "lucide-react";
import { useEffect, useState } from "react";

const EVERY = 10_000;

/** Lo que va en la mesa del pedido. Se pone al día solo mientras se mira. */
export function useSharedTable(client: ApiClient, order: Order | undefined) {
  const id = order?.order_id;
  const table = useAsync<Table | null>(
    () =>
      id ? client.get("/api/orders/mine/{id}/table", { params: { id } }) : Promise.resolve(null),
    [client, id, order?.status, order?.total],
    true,
  );
  const { reload } = table;
  useEffect(() => {
    if (!id) return;
    const look = () => document.visibilityState === "visible" && void reload();
    const timer = setInterval(look, EVERY);
    document.addEventListener("visibilitychange", look);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [id, reload]);
  return (id && table.data) || undefined;
}

/** Quién pidió qué en la mesa. Cada persona pide desde su celular y paga como quiera. */
export function SharedTable({ session, table }: { session: SiteSession; table: Table }) {
  const [inviting, setInviting] = useState(false);
  const alone = table.people.length < 2;
  const total = table.people.reduce((n, p) => n + p.total, 0);
  const url = session.tableUrl(table.table);
  const share = async () => {
    try {
      if (navigator.share)
        await navigator.share({ title: `${session.site.display_name}, ${table.table}`, url });
      else {
        await navigator.clipboard.writeText(url);
        toast("Enlace copiado");
      }
    } catch {
      // La persona cerró el menú de compartir.
    }
  };
  return (
    <section
      aria-label={`Lo que va en ${table.table}`}
      className="grid gap-4 rounded-card border border-line bg-surface p-5"
    >
      <div>
        <h3 className="text-2xl font-bold leading-tight">
          {alone ? "¿Vienen en grupo?" : `Lo que va en ${table.table}`}
        </h3>
        {alone && (
          <p className="mt-1">
            Cada quien pide desde su celular, y aquí se ve quién pidió qué. Al final pagan juntos o
            por separado.
          </p>
        )}
      </div>
      {!alone && (
        <>
          <ul className="grid divide-y divide-line border-y border-line">
            {table.people.map((p, i) => (
              <li key={i} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 py-3">
                <p className="truncate text-lg font-bold">{p.mine ? "Tú" : p.name}</p>
                <p className="text-lg font-bold tabular-nums">{money(p.total)}</p>
                <p className="col-span-2 text-muted">
                  {p.items.map((it) => `${it.quantity} ${it.name}`).join(", ")}
                </p>
                {p.due === 0 && p.total > 0 && (
                  <p className="col-span-2 font-semibold text-primary">Ya pagó</p>
                )}
              </li>
            ))}
          </ul>
          <p className="flex justify-between text-lg font-bold">
            <span>Toda la mesa</span>
            <span className="tabular-nums">{money(total)}</span>
          </p>
        </>
      )}
      <Button variant="secondary" onClick={() => setInviting(true)}>
        <UserPlus aria-hidden="true" className="size-5" /> Invitar a mi mesa
      </Button>
      <Sheet
        open={inviting}
        title={`Pidan juntos en ${table.table}`}
        onClose={() => setInviting(false)}
      >
        <div className="grid justify-items-center gap-4 text-center">
          <p className="max-w-xs text-[1.05rem]">
            Que lo escaneen con la cámara, o el código que está pegado en la mesa. Es el mismo.
          </p>
          <div className="w-[min(16rem,62vw,38dvh)] rounded-2xl bg-white p-3.5 text-black shadow-float">
            <Qr value={url} />
          </div>
          <Button variant="secondary" className="w-full" onClick={() => void share()}>
            <Share2 aria-hidden="true" className="size-5" /> Enviar el enlace
          </Button>
        </div>
      </Sheet>
    </section>
  );
}
