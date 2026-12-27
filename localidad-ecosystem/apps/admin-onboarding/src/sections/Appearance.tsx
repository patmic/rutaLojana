import type { Theme } from "@localidad/api-sdk";
import {
  Button,
  Card,
  Notice,
  SelectField,
  TextArea,
  TextField,
  useAction,
  useReadOnly,
} from "@localidad/design-system";
import { fontOptions, loadFonts, templates } from "@localidad/theme-templates";
import { useEffect, useState, type FormEvent } from "react";
import { orNull, type SectionProps } from "../shared";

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
  const readOnly = useReadOnly();
  const [theme, setTheme] = useState<Theme>(tenant.theme);
  const [hero, setHero] = useState(tenant.content.hero);
  const [saved, setSaved] = useState(false);
  const { busy, error, run } = useAction();
  useEffect(() => loadFonts(theme), [theme]);

  const change = (next: Partial<Theme>) => {
    setTheme((t) => ({ ...t, ...next }));
    setSaved(false);
  };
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
      setSaved(true);
    });
  };

  return (
    <form onSubmit={submit} className="grid items-start gap-5 lg:grid-cols-[1fr_20rem]">
      <div className="grid gap-5">
        <Card className="grid gap-4">
          <h2 className="text-xl font-bold">Portada</h2>
          <TextField
            label="Título"
            required
            maxLength={120}
            value={hero.title}
            onChange={(e) => {
              setHero({ ...hero, title: e.target.value });
              setSaved(false);
            }}
          />
          <TextArea
            label="Subtítulo"
            maxLength={240}
            rows={2}
            value={hero.subtitle}
            onChange={(e) => {
              setHero({ ...hero, subtitle: e.target.value });
              setSaved(false);
            }}
          />
        </Card>
        <Card className="grid gap-4">
          <h2 className="text-xl font-bold">Colores</h2>
          <div className="flex flex-wrap gap-2">
            {templates.map((t) => (
              <Button
                key={t.template_id}
                variant="secondary"
                size="sm"
                onClick={() => change(t.config.theme as Theme)}
              >
                Usar {t.name}
              </Button>
            ))}
          </div>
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
        </Card>
        <Card className="grid gap-4 sm:grid-cols-2">
          <h2 className="text-xl font-bold sm:col-span-2">Letra y movimiento</h2>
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
            {[...new Set(["0rem", "0.25rem", "0.5rem", "1rem", "1.5rem", theme.radius])].map(
              (r) => (
                <option key={r} value={r}>
                  {r === "0rem" ? "Rectas" : `Redondeo ${r.replace("rem", "")}`}
                </option>
              ),
            )}
          </SelectField>
          <SelectField
            label="Estilo de animación"
            value={theme.motion.preset}
            onChange={(e) =>
              change({
                motion: { ...theme.motion, preset: e.target.value as Theme["motion"]["preset"] },
              })
            }
          >
            <option value="suave">Suave</option>
            <option value="energico">Enérgico</option>
            <option value="sutil">Sutil</option>
          </SelectField>
          <SelectField
            label="Portada al desplazarse"
            value={theme.motion.scroll}
            onChange={(e) =>
              change({
                motion: { ...theme.motion, scroll: e.target.value as Theme["motion"]["scroll"] },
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
            value={theme.motion.lottie ?? ""}
            onChange={(e) =>
              change({ motion: { ...theme.motion, lottie: orNull(e.target.value) } })
            }
          />
        </Card>
        {error && <Notice tone="bad">{error}</Notice>}
        {saved && <Notice tone="good">Apariencia guardada. Tus clientes ya la ven.</Notice>}
        <Button type="submit" busy={busy} className="justify-self-start">
          Guardar apariencia
        </Button>
      </div>
      <div
        className="overflow-hidden border shadow-sm lg:sticky lg:top-4"
        style={{
          borderRadius: theme.radius,
          background: c.background,
          color: c.text,
          borderColor: c.border,
          fontFamily: `"${theme.fonts.body}", system-ui`,
        }}
      >
        <div className="grid gap-2 p-5" style={{ background: c.primary, color: c.onPrimary }}>
          <p
            className="text-3xl font-bold leading-tight"
            style={{ fontFamily: `"${theme.fonts.heading}", system-ui` }}
          >
            {hero.title || "Título"}
          </p>
          <p>{hero.subtitle}</p>
        </div>
        <div className="p-4">
          <div
            className="border p-4"
            style={{ background: c.surface, borderColor: c.border, borderRadius: theme.radius }}
          >
            <p className="font-bold" style={{ fontFamily: `"${theme.fonts.heading}", system-ui` }}>
              Plato de ejemplo
            </p>
            <p style={{ color: c.muted }}>Así se ve la descripción.</p>
            <p
              className="mt-2 inline-block px-3 py-1.5 font-semibold"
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
    </form>
  );
}
