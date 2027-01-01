import { smallUrl, type Theme } from "@localidad/api-sdk";
import {
  Button,
  cx,
  Notice,
  SelectField,
  TextField,
  toast,
  useAction,
  useReadOnly,
} from "@localidad/design-system";
import { fontOptions, loadFonts, templates } from "@localidad/theme-templates";
import { useEffect, useState, type FormEvent } from "react";
import { MediaField } from "../media";
import { orNull, Panel, Title, type SectionProps } from "../shared";

const colorLabels = {
  primary: "Principal",
  accent: "Acento",
  background: "Fondo",
  surface: "Tarjetas",
  text: "Texto",
  muted: "Texto secundario",
  border: "Bordes",
} as const;

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x! + 0.05) / (y! + 0.05);
}

export function Appearance({ client, tenant, onTenant }: SectionProps) {
  const [theme, setTheme] = useState<Theme>(tenant.theme);
  const [hero, setHero] = useState(tenant.content.hero);
  const { busy, error, run } = useAction();
  const readOnly = useReadOnly();
  useEffect(() => loadFonts(theme), [theme]);

  const change = (next: Partial<Theme>) => setTheme((t) => ({ ...t, ...next }));
  const setColor = (key: keyof typeof colorLabels, value: string) => {
    const colors = { ...theme.colors, [key]: value };
    // El texto sobre el color principal se elige solo, el que mejor se lea.
    if (key === "primary")
      colors.onPrimary =
        contrast(value, "#FFFFFF") >= contrast(value, "#111111") ? "#FFFFFF" : "#111111";
    change({ colors });
  };
  const c = theme.colors;
  const hardToRead =
    contrast(c.text, c.background) < 4.5 ||
    contrast(c.text, c.surface) < 4.5 ||
    contrast(c.muted, c.surface) < 4.5;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      onTenant(
        await client.put(
          "/api/tenants/{tenant}/config",
          { theme, content: { ...tenant.content, hero } },
          { params: { tenant: tenant.tenant_id } },
        ),
      );
      toast("Apariencia guardada");
    });
  };

  return (
    <form onSubmit={submit} className="grid grid-cols-1 gap-5">
      <Title
        actions={
          <Button type="submit" busy={busy}>
            Guardar apariencia
          </Button>
        }
      >
        Apariencia
      </Title>
      {error && <Notice tone="bad">{error}</Notice>}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="grid gap-5">
          <Panel title="Portada" hint="Lo primero que ven tus clientes.">
            <MediaField
              client={client}
              kind="photo"
              label="Foto"
              value={hero.image_url ?? null}
              onChange={(image_url) => setHero({ ...hero, image_url, image_credit: "" })}
            />
            <TextField
              label="Frase corta"
              hint="Una línea que dé ganas de ir."
              maxLength={240}
              value={hero.subtitle}
              onChange={(e) => setHero({ ...hero, subtitle: e.target.value })}
            />
          </Panel>
          <Panel title="Estilo" hint="Elige uno y ajústalo si quieres.">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {templates.map((t) => {
                const s = t.config.theme as Theme;
                const on = s.dataTheme === theme.dataTheme;
                return (
                  <button
                    key={t.template_id}
                    type="button"
                    aria-pressed={on}
                    disabled={readOnly}
                    onClick={() => change(s)}
                    className={cx(
                      "overflow-hidden rounded-control border-2 text-left transition-transform duration-150 ease-ui active:scale-[0.97]",
                      on ? "border-primary" : "border-line",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className="flex h-16 items-end gap-1.5 p-2.5"
                      style={{ background: s.colors.background }}
                    >
                      {[s.colors.primary, s.colors.accent, s.colors.text].map((x) => (
                        <span key={x} className="size-6 rounded-full" style={{ background: x }} />
                      ))}
                    </span>
                    <span className="block px-3 py-2 font-semibold">{t.name}</span>
                  </button>
                );
              })}
            </div>
          </Panel>
          <Panel title="Colores">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {(Object.keys(colorLabels) as (keyof typeof colorLabels)[]).map((key) => (
                <label key={key} className="grid gap-1 text-sm font-semibold">
                  {colorLabels[key]}
                  <input
                    type="color"
                    disabled={readOnly}
                    value={c[key]}
                    onChange={(e) => setColor(key, e.target.value.toUpperCase())}
                    className="h-11 w-full cursor-pointer rounded-control border border-line bg-surface p-1"
                  />
                </label>
              ))}
            </div>
            {hardToRead && (
              <Notice tone="warn">
                El texto se leería con dificultad sobre estos fondos. Prueba con más contraste.
              </Notice>
            )}
          </Panel>
          <Panel title="Letra y movimiento">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <SelectField
                label="Letra de títulos"
                value={theme.fonts.heading}
                onChange={(e) => change({ fonts: { ...theme.fonts, heading: e.target.value } })}
              >
                {fontOptions.map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </SelectField>
              <SelectField
                label="Letra de textos"
                value={theme.fonts.body}
                onChange={(e) => change({ fonts: { ...theme.fonts, body: e.target.value } })}
              >
                {fontOptions.map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </SelectField>
              <SelectField
                label="Esquinas"
                value={theme.radius}
                onChange={(e) => change({ radius: e.target.value })}
              >
                {Object.entries({
                  ...radii,
                  [theme.radius]: radii[theme.radius] ?? "A medida",
                }).map(([r, name]) => (
                  <option key={r} value={r}>
                    {name}
                  </option>
                ))}
              </SelectField>
              <SelectField
                label="Ambiente de la portada"
                value={theme.scene ?? "montanas"}
                onChange={(e) => change({ scene: e.target.value as Theme["scene"] })}
              >
                {Object.entries(scenes).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </SelectField>
              <SelectField
                label="Movimiento"
                value={theme.motion.preset}
                onChange={(e) =>
                  change({
                    motion: {
                      ...theme.motion,
                      preset: e.target.value as Theme["motion"]["preset"],
                    },
                  })
                }
              >
                <option value="suave">Suave</option>
                <option value="energico">Enérgico</option>
                <option value="sutil">Sutil</option>
              </SelectField>
              <SelectField
                label="Portada al bajar"
                value={theme.motion.scroll}
                onChange={(e) =>
                  change({
                    motion: {
                      ...theme.motion,
                      scroll: e.target.value as Theme["motion"]["scroll"],
                    },
                  })
                }
              >
                <option value="parallax">Capas en profundidad</option>
                <option value="fade-up">Sube y se desvanece</option>
                <option value="fade">Se desvanece</option>
              </SelectField>
              <TextField
                label="Animación Lottie (opcional)"
                type="url"
                placeholder="https://…/animacion.json"
                fieldClass="sm:col-span-2"
                value={theme.motion.lottie ?? ""}
                onChange={(e) =>
                  change({ motion: { ...theme.motion, lottie: orNull(e.target.value) } })
                }
              />
            </div>
          </Panel>
        </div>
        <Preview theme={theme} hero={hero} name={tenant.display_name} />
      </div>
    </form>
  );
}

const radii: Record<string, string> = {
  "0rem": "Rectas",
  "0.375rem": "Apenas redondas",
  "0.75rem": "Redondas",
  "1.25rem": "Muy redondas",
};
const scenes: Record<NonNullable<Theme["scene"]>, string> = {
  montanas: "Montañas de Loja",
  brasas: "Brasas que suben",
  vapor: "Vapor de café",
  noche: "Luces de la ciudad",
  azucar: "Azúcar en el aire",
  mantel: "Sin efectos",
};

/** Cómo se verá en un celular, antes de guardar. */
function Preview({
  theme,
  hero,
  name,
}: {
  theme: Theme;
  hero: { subtitle: string; image_url?: string | null };
  name: string;
}) {
  const c = theme.colors;
  const heading = { fontFamily: `"${theme.fonts.heading}", system-ui` };
  return (
    <div
      aria-label="Vista previa"
      role="img"
      className="overflow-hidden rounded-[2rem] border-8 border-ink shadow-float lg:sticky lg:top-6"
      style={{
        background: c.background,
        color: c.text,
        fontFamily: `"${theme.fonts.body}", system-ui`,
      }}
    >
      <div
        className="relative grid h-60 content-end gap-1 bg-cover bg-center p-4"
        style={
          hero.image_url
            ? {
                backgroundImage: `linear-gradient(to top, rgb(0 0 0 / 0.85), rgb(0 0 0 / 0.1)), url("${smallUrl(hero.image_url)}")`,
                color: "#fff",
              }
            : { background: c.primary, color: c.onPrimary }
        }
      >
        <p className="text-3xl font-bold leading-none" style={heading}>
          {name}
        </p>
        <p className="leading-snug">{hero.subtitle}</p>
      </div>
      <div className="grid gap-3 p-4">
        <p className="text-xl font-bold" style={heading}>
          Platos fuertes
        </p>
        <div
          className="border p-3"
          style={{ background: c.surface, borderColor: c.border, borderRadius: theme.radius }}
        >
          <p className="font-bold">Plato de ejemplo</p>
          <p className="text-sm" style={{ color: c.muted }}>
            Así se ve la descripción.
          </p>
          <p
            className="mt-3 px-3 py-2 text-center font-semibold"
            style={{
              background: c.primary,
              color: c.onPrimary,
              borderRadius: `min(${theme.radius}, .9rem)`,
            }}
          >
            Agregar
          </p>
        </div>
      </div>
    </div>
  );
}
