import { defineConfig } from "@playwright/test";

// Recorridos de personas en un celular. Necesitan el ecosistema levantado con los datos
// semilla y el acceso rápido de demostración (DEMO_QUICK_LOGIN=true).
//
//   pnpm recorridos                     todos
//   pnpm recorridos sin-internet        un archivo
//   pnpm recorridos --headed            mirando el navegador
export default defineConfig({
  testDir: ".",
  outputDir: "../../test-results",
  // Comparten el mismo negocio de prueba: cada archivo usa sus propias mesas y nombres.
  workers: 3,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  forbidOnly: !!process.env.CI,
  reporter: [["list"]],
  use: {
    baseURL: process.env.APP_URL ?? "http://localhost:4000",
    channel: process.env.PW_CHANNEL ?? "chrome",
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: "es-EC",
    timezoneId: "America/Guayaquil",
    actionTimeout: 10_000,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    launchOptions: { args: ["--disable-3d-apis", "--autoplay-policy=no-user-gesture-required"] },
  },
});
