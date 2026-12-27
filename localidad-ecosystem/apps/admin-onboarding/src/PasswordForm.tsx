import { Button, Notice, TextField, toast, useAction } from "@localidad/design-system";
import type { AdminContext } from "@localidad/site-kit/admin";
import { useState, type FormEvent } from "react";
import { Panel } from "./shared";

export function PasswordForm({ ctx }: { ctx: AdminContext }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const { busy, error, run } = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await ctx
        .client()
        .put("/api/auth/password", { current_password: current, new_password: next });
      setCurrent("");
      setNext("");
      toast("Contraseña cambiada");
    });
  };
  return (
    <Panel title="Contraseña" hint={`Entras con ${ctx.user.email}`}>
      <form onSubmit={submit} className="grid gap-4">
        <TextField
          label="Contraseña actual"
          type="password"
          required
          autoComplete="current-password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
        />
        <TextField
          label="Contraseña nueva"
          type="password"
          required
          minLength={10}
          hint="Mínimo 10 caracteres."
          autoComplete="new-password"
          value={next}
          onChange={(e) => setNext(e.target.value)}
        />
        {error && <Notice tone="bad">{error}</Notice>}
        <Button type="submit" busy={busy} className="justify-self-start">
          Cambiar contraseña
        </Button>
      </form>
    </Panel>
  );
}
