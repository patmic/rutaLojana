// Mide si el recorrido de un cliente va fluido en un teléfono lento. Frena el procesador y cuenta
// los cuadros por segundo de cada momento. La cifra depende del equipo donde se corre: sirve para
// comparar versiones, no para prometer un número en un teléfono real.
//
//   APP_URL=http://localhost:4100 node tests/fluidez.mjs tiktok     versión ligera
//   APP_URL=http://localhost:4100 node tests/fluidez.mjs chrome     versión completa
//
// FRENO=4 es un teléfono normal; 6, uno lento. VER=carpeta guarda una imagen de cada momento.
import { chromium } from "@playwright/test";

const who = process.argv[2] ?? "tiktok";
const app = process.env.APP_URL ?? "http://localhost:4000";
const look = process.env.VER;
const agents = {
  tiktok:
    "Mozilla/5.0 (Linux; Android 13; SM-A135M; wv) AppleWebKit/537.36 (KHTML, like Gecko) " +
    "Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36 musical_ly_2024 BytedanceWebview/d8a21c6",
  chrome: undefined,
};
const browser = await chromium.launch({
  channel: process.env.PW_CHANNEL ?? "chrome",
  args: ["--use-angle=default", "--enable-gpu", "--ignore-gpu-blocklist"],
});
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  locale: "es-EC",
  timezoneId: "America/Guayaquil",
  userAgent: agents[who],
});
await context.addInitScript(() => {
  if (top !== window) return;
  window.__gaps = [];
  let last = 0;
  const tick = (t) => {
    if (last) window.__gaps.push(t - last);
    last = t;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
let requests = 0;
let bytes = 0;
const cdp = await context.newCDPSession(page);
await cdp.send("Network.enable");
cdp.on("Network.loadingFinished", (e) => {
  requests++;
  bytes += e.encodedDataLength;
});
await cdp.send("Emulation.setCPUThrottlingRate", { rate: Number(process.env.FRENO ?? 4) });

const rows = [];
async function moment(name, act) {
  await page.evaluate(() => void (window.__gaps.length = 0));
  const start = performance.now();
  await act();
  const gaps = await page.evaluate(() => window.__gaps.slice());
  const time = gaps.reduce((a, b) => a + b, 0) || 1;
  const stuck = gaps.filter((g) => g > 50);
  rows.push({
    momento: name,
    "cuadros/s": Math.round((gaps.length / time) * 1000),
    "peor (ms)": Math.round(Math.max(0, ...gaps)),
    "trabado (ms)": Math.round(stuck.reduce((a, b) => a + b, 0)),
    "duró (ms)": Math.round(performance.now() - start),
  });
  if (look) await page.screenshot({ path: `${look}/${who}-${rows.length}.png` });
}
/** Un dedo que arrastra, como lo hace una persona. */
async function drag(from, to, ms = 300) {
  const touch = (type, x, y) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x, y }],
    });
  await touch("touchStart", from.x, from.y);
  const steps = Math.round(ms / 16);
  for (let i = 1; i <= steps; i++) {
    const f = i / steps;
    await touch("touchMove", from.x + (to.x - from.x) * f, from.y + (to.y - from.y) * f);
    await page.waitForTimeout(8);
  }
  await touch("touchEnd");
}

await page.goto(app, { waitUntil: "commit" });
await page.waitForFunction(() => window.__gaps && document.getElementById("entrada"));
await moment("animación de entrada", () =>
  page.waitForFunction(() => !document.getElementById("entrada"), null, { timeout: 30_000 }),
);
const stay = page.getByRole("button", { name: who === "tiktok" ? "Seguir aquí" : "Entendido" });
await moment("ventana de bienvenida", async () => {
  await stay.waitFor();
  await page.waitForTimeout(500);
  await stay.tap();
  await page.waitForTimeout(500);
});
await moment("mover el mapa", async () => {
  await drag({ x: 200, y: 350 }, { x: 90, y: 260 });
  await drag({ x: 120, y: 260 }, { x: 260, y: 380 });
  await page.waitForTimeout(500);
});
await moment("pasar fichas", async () => {
  for (let i = 0; i < 3; i++) {
    await drag({ x: 330, y: 660 }, { x: 60, y: 660 }, 200);
    await page.waitForTimeout(450);
  }
});
await moment("subir la lista", async () => {
  await page
    .getByRole("button", { name: /paradas/ })
    .first()
    .tap();
  await page.waitForTimeout(900);
});
await moment("bajar la lista", async () => {
  await page.evaluate(() => history.back());
  await page.waitForTimeout(800);
});
await moment("abrir un negocio", async () => {
  await page.touchscreen.tap(75, 710);
  await page.waitForTimeout(3000);
});
await moment("recorrer la carta", async () => {
  for (let i = 0; i < 5; i++) {
    await drag({ x: 195, y: 680 }, { x: 195, y: 180 }, 200);
    await page.waitForTimeout(250);
  }
  await page.waitForTimeout(300);
});
const site = page.frameLocator("iframe:not([inert])");
await moment("ir a premios", async () => {
  await site.getByRole("link", { name: "Premios" }).first().tap();
  await page.waitForTimeout(900);
});
await moment("volver al mapa", async () => {
  await site
    .getByRole("button", { name: /Volver|ruta/i })
    .first()
    .tap();
  await page.waitForTimeout(900);
});
console.log(`\n${who}, procesador frenado ${process.env.FRENO ?? 4} veces`);
console.log("".padEnd(24) + "cuadros/s peor ms trabado ms duró ms");
for (const r of rows)
  console.log(
    Object.values(r)
      .map((v, i) => (i ? String(v).padStart(8) : v.padEnd(24)))
      .join(""),
  );
console.log(
  `${requests} archivos, ${(bytes / 1e6).toFixed(1)} MB. Errores: ${errors.join(" | ") || "ninguno"}`,
);
await browser.close();
