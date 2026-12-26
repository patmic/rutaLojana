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

/** Aplicación independiente: portal y paneles. */
export const appConfig = (port) => ({
  plugins: [react(), tailwindcss()],
  server: server(port),
  build: { target: "es2022" },
});

/** Shell: comparte React y registra los microfrontends en tiempo de ejecución. */
export const hostConfig = (port) => ({
  plugins: [
    federation({ name: "shell_host", remotes: {}, shared, dts: false }),
    react(),
    tailwindcss(),
  ],
  server: server(port),
  build: { target: "es2022" },
});

/** Microfrontend: expone ./App y publica mf-manifest.json. */
export const remoteConfig = (name, port) => ({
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
  build: { target: "es2022" },
});
