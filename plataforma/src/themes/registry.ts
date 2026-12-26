import type { Tenant } from '../lib/schema';

/**
 * Visual layer only. Each theme lives in its own folder and never changes data or logic:
 *   theme.ts      hero composition, section layouts, fonts to preload
 *   theme.css     colours, type and every rule of its look, scoped by [data-theme='<id>']
 *   Art.astro     optional: the drawing or effect that lives inside the hero
 *   Moment.astro  optional: the theme's signature scene, in place of the plain statement
 *   Overlay.astro optional: something that stays with the visitor (a tape measure, a rev counter)
 */
export interface Theme {
  hero: 'photo' | 'split' | 'type';
  themeColor: string;
  kicker?: string;
  statement?: (t: Tenant) => string; // HTML with <em> for the accent word
  /** Section headings in the voice of this business; without them, the neutral ones of the rubro. */
  titles?: { catalog?: string; perks?: string; events?: string; visit?: string };
  /** How each shared section is composed, so two businesses never share the same page. */
  layout?: {
    featured?: 'row' | 'mosaic' | 'cinema' | 'index';
    perks?: 'boxes' | 'lines' | 'flow' | 'big';
    gallery?: 'grid' | 'strip' | 'wall';
  };
  /** Display font files, fetched before the CSS asks for them: the name never flashes in another font. */
  preload?: string[];
}

type Dir<T> = Record<string, T>;
const byFolder = <T>(modules: Record<string, T>): Dir<T> =>
  Object.fromEntries(Object.entries(modules).map(([path, mod]) => [path.split('/')[1], mod]));

const defaults = <T>(modules: Record<string, { default: T }>): Dir<T> =>
  byFolder(Object.fromEntries(Object.entries(modules).map(([path, mod]) => [path, mod.default])));

export const THEMES: Dir<Theme> = defaults(import.meta.glob<{ default: Theme }>('./*/theme.ts', { eager: true }));

/** Each page links only the stylesheet of its own theme. */
export const THEME_CSS: Dir<string> = byFolder(
  import.meta.glob<string>('./*/theme.css', { eager: true, query: '?url', import: 'default' }),
);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Part = (props: { tenant: Tenant }) => any;
export const HERO_ART: Dir<Part> = defaults(import.meta.glob<{ default: Part }>('./*/Art.astro', { eager: true }));
export const MOMENTS: Dir<Part> = defaults(import.meta.glob<{ default: Part }>('./*/Moment.astro', { eager: true }));
export const OVERLAYS: Dir<Part> = defaults(import.meta.glob<{ default: Part }>('./*/Overlay.astro', { eager: true }));
