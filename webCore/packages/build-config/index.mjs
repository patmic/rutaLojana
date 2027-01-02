import { federation } from "@module-federation/vite";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";

const shared = {
  react: { singleton: true },
  "react/": { singleton: true },
  "react-dom": { singleton: true },
  "react-dom/": { singleton: true },
};

const server = (port) => ({
  port,
  strictPort: true,
  cors: true,
  origin: `http://localhost:${port}`,
});

/**
 * Cada aplicación guarda sus archivos en una carpeta con su nombre: detrás de
 * una sola dirección (docker/nginx/edge.conf) no se pisan entre sí.
 */
const build = (name) => ({
  target: "es2022",
  assetsDir: `assets/${name}`,
  chunkSizeWarningLimit: 1200,
});

/** Aplicación independiente: portal y paneles. */
export const appConfig = (port, name) => ({
  plugins: [react(), tailwindcss()],
  server: server(port),
  build: build(name),
});

/**
 * El shell arranca en dos pasos, para compartir React con los módulos. La página anuncia también
 * los archivos del segundo: se bajan a la vez, y no uno detrás de otro.
 */
const announceBootstrap = () => ({
  name: "anunciar-arranque",
  transformIndexHtml: {
    order: "post",
    handler(html, { bundle }) {
      const chunks = Object.values(bundle ?? {});
      const start = chunks.find((c) => c.facadeModuleId?.endsWith("/src/bootstrap.tsx"));
      if (!start) return;
      const files = new Set([start.fileName, ...start.imports]);
      return [...files]
        .filter((file) => bundle[file] && !html.includes(file))
        .map((file) => ({
          tag: "link",
          attrs: { rel: "modulepreload", crossorigin: true, href: `/${file}` },
          injectTo: "head",
        }));
    },
  },
});

/** Shell: comparte React y registra los microfrontends en tiempo de ejecución. */
export const hostConfig = (port) => ({
  plugins: [
    federation({
      name: "shell_host",
      filename: "assets/shell/remoteEntry-[hash].js",
      remotes: {},
      shared,
      dts: false,
    }),
    react(),
    tailwindcss(),
    announceBootstrap(),
  ],
  server: server(port),
  build: build("shell"),
});

/**
 * Microfrontend: expone ./App y publica mf-manifest.json. Sus archivos se piden
 * en relación con el manifiesto, así funciona en su propio puerto o en
 * /mfe/<módulo>/.
 */
export const remoteConfig = (name, port) => ({
  base: "./",
  plugins: [
    federation({
      name,
      filename: "remoteEntry.js",
      manifest: true,
      exposes: { "./App": "./src/App.tsx" },
      shared,
      dts: false,
    }),
    react(),
    tailwindcss(),
  ],
  server: server(port),
  build: { target: "es2022", chunkSizeWarningLimit: 1200 },
});
