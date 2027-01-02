import type { ApiClient, Reward } from "@localidad/api-sdk";
import { Sheet } from "@localidad/design-system";
import { LiveCode } from "@localidad/site-kit";
import { useCallback } from "react";

/** El código de este negocio: suma estrellas o entrega un premio. */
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
  const id = reward?.reward_id ?? null;
  const request = useCallback(
    () => client.post("/api/loyalty/code", { reward_id: id }),
    [client, id],
  );
  return (
    <Sheet
      open={reward !== undefined}
      title={reward ? `Canjear ${reward.name}` : "Tu código"}
      onClose={onClose}
    >
      {reward !== undefined && (
        <LiveCode
          request={request}
          hint={
            reward
              ? "Muéstralo a quien te atiende y te entrega tu premio."
              : "Muéstralo al llegar o al pagar. Con este QR ven tu reserva, tu pedido y tus cupones, y suman tus estrellas."
          }
        />
      )}
    </Sheet>
  );
}
