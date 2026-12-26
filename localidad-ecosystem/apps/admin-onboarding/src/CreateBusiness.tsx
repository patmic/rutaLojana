import {
  Button,
  buttonClass,
  Card,
  cx,
  LoadError,
  Notice,
  TextField,
  useAction,
  useAsync,
} from "@localidad/design-system";
import type { AdminContext } from "@localidad/site-kit/admin";
import { useState, type FormEvent } from "react";
import { emptyProfile, ProfileFields, profileInput } from "./ProfileFields";
import { businessHref } from "./route";

const slug = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);

export function CreateBusiness({ ctx }: { ctx: AdminContext }) {
  const templates = useAsync(() => ctx.client().get("/api/templates"), [ctx]);
  const [profile, setProfile] = useState(emptyProfile);
  const [id, setId] = useState<string>();
  const [template, setTemplate] = useState<string>();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { busy, error, run } = useAction();
  const tenantId = id ?? slug(profile.display_name);
  const templateId = template ?? templates.data?.[0]?.template_id;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!templateId) return;
    void run(async () => {
      const t = await ctx.client().post("/api/tenants", {
        ...profileInput(profile),
        tenant_id: tenantId,
        template_id: templateId,
        admin_email: email.trim(),
        admin_password: password,
      });
      location.hash = businessHref(t.tenant_id);
    });
  };

  return (
    <form onSubmit={submit} className="grid gap-5">
      <h1 className="text-3xl font-bold">Crear negocio</h1>
      <Card className="grid gap-4">
        <h2 className="text-xl font-bold">Datos</h2>
        <ProfileFields value={profile} onChange={setProfile} />
        <TextField
          label="Identificador"
          hint="Aparece en la dirección del sitio y no se puede cambiar después."
          required
          pattern="[a-z0-9][a-z0-9\-]{1,61}[a-z0-9]"
          title="Letras minúsculas, números y guiones"
          value={tenantId}
          onChange={(e) => setId(e.target.value)}
        />
      </Card>
      <Card>
        <fieldset className="grid gap-3">
          <legend className="mb-3 font-heading text-xl font-bold">Plantilla</legend>
          {templates.error && <LoadError error={templates.error} retry={templates.reload} />}
          <div className="grid gap-3 sm:grid-cols-3">
            {templates.data?.map((t) => {
              const c = t.config.theme.colors;
              return (
                <label
                  key={t.template_id}
                  className={cx(
                    "cursor-pointer overflow-hidden rounded-control border-2 has-focus-visible:outline-3",
                    templateId === t.template_id ? "border-primary" : "border-line",
                  )}
                >
                  <input
                    type="radio"
                    name="template"
                    className="sr-only"
                    checked={templateId === t.template_id}
                    onChange={() => setTemplate(t.template_id)}
                  />
                  <span
                    aria-hidden="true"
                    className="flex h-14 items-center gap-2 px-3"
                    style={{ background: c.background }}
                  >
                    {[c.primary, c.accent, c.text].map((x) => (
                      <span key={x} className="size-6 rounded-full" style={{ background: x }} />
                    ))}
                  </span>
                  <span className="block p-3">
                    <strong className="block">{t.name}</strong>
                    <span className="text-muted">{t.description}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      </Card>
      <Card className="grid gap-4 sm:grid-cols-2">
        <h2 className="text-xl font-bold sm:col-span-2">Cuenta del administrador</h2>
        <TextField
          label="Correo"
          type="email"
          required
          autoComplete="off"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <TextField
          label="Contraseña"
          type="password"
          required
          minLength={10}
          hint="Mínimo 10 caracteres."
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </Card>
      {error && <Notice tone="bad">{error}</Notice>}
      <div className="flex gap-3">
        <Button type="submit" busy={busy}>
          Crear negocio
        </Button>
        <a href="#/" className={buttonClass("ghost")}>
          Volver
        </a>
      </div>
    </form>
  );
}
