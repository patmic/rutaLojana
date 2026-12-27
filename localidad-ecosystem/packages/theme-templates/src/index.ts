import type { Theme } from "@localidad/api-sdk";
import cafeteria from "../templates/template-cafeteria.json";
import dulceria from "../templates/template-dulceria.json";
import gastronomia from "../templates/template-gastronomia.json";
import mesa from "../templates/template-mesa.json";
import mirador from "../templates/template-mirador.json";
import parrilla from "../templates/template-parrilla.json";

export const templates = [gastronomia, parrilla, cafeteria, mirador, dulceria, mesa];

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
  "Syne",
  "Figtree",
  "Gloock",
  "Cormorant Garamond",
  "Mulish",
  "Bricolage Grotesque",
  "Atkinson Hyperlegible Next",
];

/** Estas familias solo tienen un peso; pedir otros devuelve un error. */
const singleWeight = new Set(["Bebas Neue", "DM Serif Display", "Gloock"]);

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
  root.style.setProperty("--rl-font-heading", `"${theme.fonts.heading}"`);
  root.style.setProperty("--rl-font-body", `"${theme.fonts.body}"`);
}

/** Fondo oscuro: el navegador dibuja claros sus propios controles y barras. */
export function isDark(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return (r! * 299 + g! * 587 + b! * 114) / 1000 < 110;
}

export function loadFonts(theme: Theme) {
  const families = [...new Set([theme.fonts.heading, theme.fonts.body])];
  const query = families
    .map((f) => {
      const family = `family=${encodeURIComponent(f).replaceAll("%20", "+")}`;
      return singleWeight.has(f) ? family : `${family}:wght@400;600;700`;
    })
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
