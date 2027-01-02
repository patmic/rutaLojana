import type { Site } from "@localidad/api-sdk";
import {
  Button,
  Card,
  LoadError,
  Notice,
  Skeleton,
  TextField,
  toast,
  useAction,
  useAsync,
} from "@localidad/design-system";
import { MIN_PASSWORD, normalizePhone, ProfileFields, type Account } from "@localidad/site-kit";
import { useState, type FormEvent } from "react";
import { openHref } from "./open";
import { Page } from "./Page";
import { pendingPaper } from "./PaperCoupon";

/** Se abre desde el correo: acepta la cuenta nueva o elige otra contraseña, y entra. */
export function Accept({
  account,
  token,
  sites,
}: {
  account: Account;
  token: string;
  sites: Pick<Site, "tenant_id" | "display_name">[];
}) {
  const link = useAsync(() => account.readLink(token), [account, token]);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const { busy, error, run } = useAction();
  const info = link.data;
  const from = sites.find((s) => s.tenant_id === info?.tenant_id);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await account.acceptLink({
        token,
        ...(info!.needs_password && { password }),
        ...(info!.needs_profile && { name: name.trim(), phone: normalizePhone(phone) }),
      });
      // replace: con "atrás" no se vuelve a un enlace que ya se usó.
      const paper = pendingPaper();
      if (paper) location.replace(`#/cupon/${paper}`);
      else if (from) location.replace(openHref(from));
      else {
        toast(`Hola, ${account.customer!.name.split(" ")[0]}`);
        location.replace("#/pedidos");
      }
    });
  };

  return (
    <Page title={info && !info.needs_profile ? "Elige tu contraseña" : "Acepta tu cuenta"}>
      {link.error ? (
        <>
          <LoadError error={link.error} retry={link.reload} />
          <Button onClick={() => void account.requireCustomer("Entra o crea tu cuenta.")}>
            Entrar
          </Button>
        </>
      ) : !info ? (
        <Skeleton className="h-72" />
      ) : (
        <Card>
          <form onSubmit={submit} className="grid gap-4">
            <p>
              Tu correo es <strong className="[overflow-wrap:anywhere]">{info.email}</strong>.
              {info.needs_profile && " El negocio usará tu nombre y celular para contactarte."}
            </p>
            {info.needs_profile && (
              <ProfileFields name={name} phone={phone} setName={setName} setPhone={setPhone} />
            )}
            {info.needs_password && (
              <TextField
                label="Contraseña nueva"
                hint={`Mínimo ${MIN_PASSWORD} caracteres.`}
                type="password"
                autoComplete="new-password"
                required
                minLength={MIN_PASSWORD}
                maxLength={72}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            )}
            {error && <Notice tone="bad">{error}</Notice>}
            <Button type="submit" busy={busy}>
              {info.needs_profile ? "Aceptar y entrar" : "Guardar y entrar"}
            </Button>
            {from && <p className="text-sm text-muted">Después vuelves a {from.display_name}.</p>}
          </form>
        </Card>
      )}
    </Page>
  );
}
