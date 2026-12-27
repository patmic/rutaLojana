import { defineConfig } from 'astro/config';
import { pedidosLocales } from './scripts/pedidos-locales.mjs';

// Fully static: every business is one self-contained page with its own CSS.
export default defineConfig({
  trailingSlash: 'always',
  build: { inlineStylesheets: 'auto' },
  devToolbar: { enabled: false },
  integrations: [pedidosLocales],
});
