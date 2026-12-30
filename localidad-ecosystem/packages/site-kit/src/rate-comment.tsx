import type { ApiClient, OwnRating } from "@localidad/api-sdk";
import { Button, Notice, TextArea, toast, useAction } from "@localidad/design-system";
import { useState } from "react";

/** Después de las estrellas, unas palabras para el negocio. No se publican ni llevan nombre. */
export function RateComment({
  client,
  mine,
  onSaved,
}: {
  client: ApiClient;
  /** Su calificación del negocio. */
  mine: OwnRating;
  onSaved: () => Promise<void>;
}) {
  const saved = mine.comment ?? "";
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(saved);
  const { busy, error, run } = useAction();
  if (!open)
    return (
      <div className="grid w-full justify-items-start gap-1">
        {saved && <p className="text-muted [overflow-wrap:anywhere]">“{saved}”</p>}
        <Button variant="ghost" size="sm" className="-mx-2 px-2" onClick={() => setOpen(true)}>
          {saved ? "Cambiar mi comentario" : "Decirle algo al negocio"}
        </Button>
      </div>
    );
  return (
    <form
      className="grid w-full gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          await client.put("/api/orders/mine/ratings", {
            product_id: null,
            stars: mine.stars,
            comment: text.trim(),
          });
          await onSaved();
          setOpen(false);
          toast("Se lo hicimos llegar");
        });
      }}
    >
      <TextArea
        label={mine.stars >= 4 ? "¿Qué te gustó?" : "¿Qué debería mejorar?"}
        hint="Solo lo lee el negocio, sin tu nombre."
        rows={3}
        maxLength={500}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      {error && <Notice tone="bad">{error}</Notice>}
      <Button type="submit" busy={busy} disabled={text.trim() === saved}>
        Enviar
      </Button>
    </form>
  );
}
