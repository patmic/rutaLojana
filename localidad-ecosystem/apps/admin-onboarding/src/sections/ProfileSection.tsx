import { Button, Card, Notice, useAction } from "@localidad/design-system";
import { useState, type FormEvent } from "react";
import { ProfileFields, profileInput, profileOf } from "../ProfileFields";
import type { SectionProps } from "../shared";

export function ProfileSection({ client, tenant, onTenant }: SectionProps) {
  const [profile, setProfile] = useState(() => profileOf(tenant));
  const [saved, setSaved] = useState(false);
  const { busy, error, run } = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      onTenant(
        await client.put("/api/tenants/{tenant}/profile", profileInput(profile), {
          params: { tenant: tenant.tenant_id },
        }),
      );
      setSaved(true);
    });
  };
  return (
    <Card>
      <form onSubmit={submit} className="grid gap-4">
        <ProfileFields
          value={profile}
          onChange={(p) => {
            setProfile(p);
            setSaved(false);
          }}
        />
        {error && <Notice tone="bad">{error}</Notice>}
        {saved && <Notice tone="good">Datos guardados.</Notice>}
        <Button type="submit" busy={busy} className="justify-self-start">
          Guardar datos
        </Button>
      </form>
    </Card>
  );
}
