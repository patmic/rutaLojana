import type { Theme } from "@localidad/api-sdk";
import cafeteria from "../templates/template-cafeteria.json";
import gastronomia from "../templates/template-gastronomia.json";
import parrilla from "../templates/template-parrilla.json";

export const templates = [gastronomia, parrilla, cafeteria];

/** Tipografías que ofrece el panel. Todas existen en Google Fonts. */
export const fontOptions = [
  "Fraunces",
  "Nunito Sans",
  "Oswald",
  "Inter",
  "DM Serif Display",
  "DM Sans",
  "Playfair Display",
  "Lora",
  "Poppins",
  "Montserrat",
  "Bebas Neue",
  "Karla",
];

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
  for (const [key, name] of Object.entries(vars)) {
    root.style.setProperty(name, theme.colors[key as keyof typeof vars]);
  }
  root.style.setProperty("--rl-radius", theme.radius);
  root.style.setProperty("--rl-font-heading", `"${theme.fonts.heading}"`);
  root.style.setProperty("--rl-font-body", `"${theme.fonts.body}"`);
}

export function loadFonts(theme: Theme) {
  const families = [...new Set([theme.fonts.heading, theme.fonts.body])];
  const query = families
    .map((f) => `family=${encodeURIComponent(f).replaceAll("%20", "+")}:wght@400;600;700`)
    // Estas familias solo tienen un peso; pedir otros devuelve un error.
    .map((q) => (/Bebas|Serif\+Display/.test(q) ? q.split(":")[0] : q))
    .join("&");
  const href = `https://fonts.googleapis.com/css2?${query}&display=swap`;
  let link = document.querySelector<HTMLLinkElement>("link[data-rl-fonts]");
  if (!link) {
    link = document.createElement("link");
    link.rel = "stylesheet";
    link.dataset.rlFonts = "";
    document.head.append(link);
  }
  if (link.href !== href) link.href = href;
}
