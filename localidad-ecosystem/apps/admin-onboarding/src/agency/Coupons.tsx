import { LoadError, Skeleton, useAsync } from "@localidad/design-system";
import type { AdminContext } from "@localidad/site-kit/admin";
import { useMemo } from "react";
import { Batches } from "../Batches";
import { Title } from "../shared";

/** Lo que ofrecen los negocios, junto en papeles que reparte la agencia. */
export function AgencyCoupons({ ctx }: { ctx: AdminContext }) {
  const client = useMemo(() => ctx.client(), [ctx]);
  const tenants = useAsync(() => client.get("/api/tenants"), [client]);
  return (
    <div className="grid grid-cols-1 gap-5">
      <Title>Cupones</Title>
      <p className="max-w-prose text-muted">
        Junta lo que ofrece cada negocio, imprime los papeles y repártelos. Solo se canjean en Ruta
        Lojana: la persona los guarda en su cuenta y el negocio los descuenta al cobrar.
      </p>
      {tenants.error && !tenants.data ? (
        <LoadError error={tenants.error} retry={tenants.reload} />
      ) : !tenants.data ? (
        <Skeleton className="h-60" />
      ) : (
        <Batches
          client={client}
          clientOf={ctx.client}
          // Sin pedidos en la app no hay cuenta donde descontarlo.
          businesses={tenants.data.filter(
            (t) =>
              t.status === "active" && t.modules.includes("orders") && t.modules.includes("promos"),
          )}
        />
      )}
    </div>
  );
}
