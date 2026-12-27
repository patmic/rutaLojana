import { defineConfig } from 'astro/config';
import node from '@astrojs/node';

export default defineConfig({
  trailingSlash: 'always',
  build: { inlineStylesheets: 'auto' },
  // Without a target the minifier folds `animation-timeline` into the `animation` shorthand, which no browser
  // reads: every scroll-driven animation works in dev and stands still in production.
  vite: { build: { cssTarget: ['chrome111', 'edge111', 'safari16.4', 'firefox114'] } },
  // Pages stay static; only routes with `prerender = false` (order sheets and their API) run on the server.
  adapter: node({ mode: 'standalone' }),
});
