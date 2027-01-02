import type { Theme } from "@localidad/api-sdk";
import { displayFonts, fontSpec } from "./fonts";
import cafeteria from "../templates/template-cafeteria.json";
import dulceria from "../templates/template-dulceria.json";
import gastronomia from "../templates/template-gastronomia.json";
import mesa from "../templates/template-mesa.json";
import mirador from "../templates/template-mirador.json";
import parrilla from "../templates/template-parrilla.json";

export const templates = [gastronomia, parrilla, cafeteria, mirador, dulceria, mesa];

export * from "./fonts";

/** Tipografías que ofrece el panel. Todas existen en Google Fonts. */
export const fontOptions = [
  ...new Set([
    ...Object.keys(displayFonts),
    "Nunito Sans",
    "Oswald",
    "Inter",
    "DM Sans",
    "Playfair Display",
    "Lora",
    "Poppins",
    "Montserrat",
    "Figtree",
    "Cormorant Garamond",
    "Mulish",
    "Atkinson Hyperlegible Next",
  ]),
].sort();

const vars = {
  primary: "--rl-primary",
  onPrimary: "--rl-on-primary",
  accent: "--rl-accent",
  background: "--rl-background",
  surface: "--rl-surface",
  text: "--rl-text",
  muted: "--rl-muted",
  border: "--rl-border",
} as const;

/** Escribe el tema como variables CSS. Todos los componentes leen de ellas. */
export function applyTheme(theme: Theme, root: HTMLElement = document.documentElement) {
  root.dataset.theme = theme.dataTheme;
  root.style.colorScheme = isDark(theme.colors.background) ? "dark" : "light";
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", theme.colors.background);
  for (const [key, name] of Object.entries(vars)) {
    root.style.setProperty(name, theme.colors[key as keyof typeof vars]);
  }
  root.style.setProperty("--rl-radius", theme.radius);
  // Un negocio de formas redondas tiene botones redondos; uno recto, rectos.
  const round = parseFloat(theme.radius);
  root.style.setProperty(
    "--rl-control-radius",
    round >= 1.4 ? "999px" : `${Math.min(round, 0.9)}rem`,
  );
  const display = fontSpec(theme.fonts.heading);
  root.dataset.brand = "";
  root.style.setProperty("--rl-heading-weight", String(display.weight));
  root.style.setProperty("--rl-heading-case", display.upper ? "uppercase" : "none");
  root.style.setProperty("--rl-heading-tracking", `${display.tracking ?? 0}em`);
  root.style.setProperty("--rl-font-heading", `"${theme.fonts.heading}"`);
  root.style.setProperty("--rl-font-body", `"${theme.fonts.body}"`);
}

/** Fondo oscuro: el navegador dibuja claros sus propios controles y barras. */
export function isDark(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return (r! * 299 + g! * 587 + b! * 114) / 1000 < 110;
}

/** Color con carácter, ni blanco ni gris: puede llenar media pantalla por sí solo. */
export function isVivid(hex: string) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return Math.max(...c) - Math.min(...c) > 60;
}

export function fontsUrl(theme: Theme) {
  const { heading, body } = theme.fonts;
  const weights = new Map([[body, new Set([400, 600, 700])]]);
  weights.set(heading, (weights.get(heading) ?? new Set()).add(fontSpec(heading).weight));
  const query = [...weights]
    .map(
      ([f, w]) =>
        `family=${encodeURIComponent(f).replaceAll("%20", "+")}:wght@${[...w].sort((a, b) => a - b).join(";")}`,
    )
    .join("&");
  return `https://fonts.googleapis.com/css2?${query}&display=swap`;
}

/** Baja la letra de los títulos sin usarla: quien la pida después ya la encuentra. */
export function warmHeading(theme: Theme) {
  const { heading } = theme.fonts;
  const href = fontsUrl(theme);
  if (document.querySelector(`link[href="${CSS.escape(href)}"]`)) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = href;
  link.onload = () =>
    void document.fonts.load(`${fontSpec(heading).weight} 48px "${heading}"`).catch(() => {});
  document.head.append(link);
}

export function loadFonts(theme: Theme) {
  const href = fontsUrl(theme);
  let link = document.querySelector<HTMLLinkElement>("link[data-rl-fonts]");
  if (!link) {
    link = document.createElement("link");
    link.rel = "stylesheet";
    link.dataset.rlFonts = "";
    document.head.append(link);
  }
  if (link.href !== href) link.href = href;
}
