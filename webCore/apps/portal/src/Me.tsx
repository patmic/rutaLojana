import { Button, Card, Notice, TextField, toast, useAction } from "@localidad/design-system";
import { localPhone, normalizePhone, type Account } from "@localidad/site-kit";
import { ChevronRight, LogOut, QrCode, ShieldCheck, Smartphone } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Install, useInstall } from "./install";
import { Page } from "./Page";
import { replayGuide } from "./Pass";

export function Me({ account }: { account: Account }) {
  const { customer } = account;
  const install = useInstall();
  return (
    <Page title={customer ? `Hola, ${customer.name.split(" ")[0]}` : "Tu cuenta"}>
      {customer ? (
        <Profile account={account} key={customer.access_token} />
      ) : (
        <Card className="grid gap-4">
          <p>
            Con una sola cuenta pides, reservas y juntas premios en todos los negocios. Entra con
            Google o con tu correo y contraseña.
          </p>
          <Button onClick={() => void account.requireCustomer("Entra o crea tu cuenta.")}>
            Entrar
          </Button>
        </Card>
      )}
      {install.available && (
        <Card className="grid gap-3">
          <h2 className="flex items-center gap-3 text-xl font-bold">
            <Smartphone aria-hidden="true" className="size-6" /> Ten la app en tu celular
          </h2>
          <Install state={install} />
        </Card>
      )}
      <ul className="grid divide-y divide-line rounded-card border border-line bg-surface">
        <li>
          <a href="#/privacidad" className="flex min-h-16 items-center gap-3 px-4 font-semibold">
            <ShieldCheck aria-hidden="true" className="size-6" />
            <span className="flex-1">Cómo cuidamos tus datos</span>
            <ChevronRight aria-hidden="true" className="size-6 text-muted" />
          </a>
        </li>
        <li>
          <button
            type="button"
            onClick={replayGuide}
            className="flex min-h-16 w-full items-center gap-3 px-4 text-left font-semibold"
          >
            <QrCode aria-hidden="true" className="size-6" />
            <span className="flex-1">Cómo mostrar mi QR</span>
            <ChevronRight aria-hidden="true" className="size-6 text-muted" />
          </button>
        </li>
        {customer && (
          <li>
            <button
              type="button"
              onClick={() => account.signOut()}
              className="flex min-h-16 w-full items-center gap-3 px-4 text-left font-semibold"
            >
              <LogOut aria-hidden="true" className="size-6" /> Cerrar sesión
            </button>
          </li>
        )}
      </ul>
      {customer && <DeleteAccount account={account} />}
    </Page>
  );
}

function Profile({ account }: { account: Account }) {
  const customer = account.customer!;
  const [name, setName] = useState(customer.name);
  const [phone, setPhone] = useState(() => localPhone(customer.phone));
  const { busy, error, run } = useAction();
  const changed = name.trim() !== customer.name || normalizePhone(phone) !== customer.phone;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await account.updateProfile(name.trim(), normalizePhone(phone));
      toast("Datos guardados");
    });
  };
  return (
    <Card>
      <form onSubmit={submit} className="grid gap-4">
        <TextField
          label="Nombre"
          autoComplete="name"
          required
          maxLength={120}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <TextField
          label="Celular con WhatsApp"
          type="tel"
          autoComplete="tel"
          required
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
        />
        <p className="text-muted">Entras con {customer.email}</p>
        {error && <Notice tone="bad">{error}</Notice>}
        {changed && (
          <Button type="submit" busy={busy}>
            Guardar cambios
          </Button>
        )}
      </form>
    </Card>
  );
}

function DeleteAccount({ account }: { account: Account }) {
  const [asking, setAsking] = useState(false);
  const { busy, error, run } = useAction();
  if (!asking)
    return (
      <Button variant="ghost" className="justify-self-start" onClick={() => setAsking(true)}>
        Borrar mi cuenta
      </Button>
    );
  return (
    <Card className="grid gap-4">
      <h2 className="text-xl font-bold">¿Borrar tu cuenta?</h2>
      <p>
        Pierdes tus estrellas y premios en todos los negocios. Tu nombre, correo y celular se quitan
        de tus pedidos y reservas. No se puede deshacer.
      </p>
      {error && <Notice tone="bad">{error}</Notice>}
      <div className="flex flex-wrap gap-3">
        <Button
          variant="danger"
          busy={busy}
          onClick={() =>
            void run(async () => {
              await account.deleteAccount();
              toast("Tu cuenta se borró");
            })
          }
        >
          Sí, borrar mi cuenta
        </Button>
        <Button variant="secondary" disabled={busy} onClick={() => setAsking(false)}>
          Conservarla
        </Button>
      </div>
    </Card>
  );
}
