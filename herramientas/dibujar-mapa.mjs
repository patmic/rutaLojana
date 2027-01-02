// Dibuja las imágenes del mapa 2D con los colores de la app. Hace falta solo si cambian los
// colores o la zona (packages/map-kit/src/tiles.ts). Necesita internet, Chrome y Node 22.18 o más.
//
//   node herramientas/dibujar-mapa.mjs
import { createRequire } from "node:module";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "webCore",
);
const kit = new URL(
  "../webCore/packages/map-kit/src/",
  import.meta.url,
);
const { LEVELS, TILE, rangeOf, tilePath } = await import(
  new URL("tiles.ts", kit)
);
const { mapStyle, palettes } = await import(new URL("style.ts", kit));
const { chromium } = createRequire(join(root, "package.json"))(
  "@playwright/test",
);
const engine = join(root, "packages/map-kit/node_modules/maplibre-gl/dist");
const out = join(root, "apps/portal/public");

/** El mismo estilo, visto desde arriba: los edificios son manchas y no volúmenes. */
function flat(tone) {
  const style = mapStyle(tone);
  style.layers = style.layers
    .filter((l) => l.source !== "walk" && l.source !== "guide")
    .map((l) =>
      l.type === "fill-extrusion"
        ? {
            id: l.id,
            type: "fill",
            source: l.source,
            "source-layer": l["source-layer"],
            minzoom: 14.5,
            paint: {
              "fill-color": palettes[tone].building,
              "fill-outline-color": palettes[tone].edge,
            },
          }
        : l,
    );
  delete style.sources.walk;
  delete style.sources.guide;
  return style;
}

/** Cuántas imágenes por lado salen de cada dibujo, y cuántas de margen para los nombres. */
const SIDE = 6;
const EDGE = 1;
const size = (SIDE + EDGE * 2) * TILE;
const browser = await chromium.launch({
  channel: process.env.PW_CHANNEL ?? "chrome",
});
const page = await browser.newPage({ viewport: { width: size, height: size } });
await page.route("http://mapa.local/**", async (route) => {
  const { pathname } = new URL(route.request().url());
  if (pathname === "/")
    return route.fulfill({
      contentType: "text/html",
      body: `<style>body{margin:0}#m{width:${size}px;height:${size}px}</style><div id="m"></div>`,
    });
  await route.fulfill({
    contentType: "text/javascript",
    body: await readFile(join(engine, pathname)),
  });
});
await page.goto("http://mapa.local/");
await rm(join(out, "mapa"), { recursive: true, force: true });

let files = 0;
let bytes = 0;
for (const tone of Object.keys(palettes)) {
  await page.evaluate(
    async ({ style }) => {
      const gl = await import("/maplibre-gl.mjs");
      gl.setWorkerUrl("/maplibre-gl-worker.mjs");
      globalThis.map?.remove();
      globalThis.map = new gl.Map({
        container: "m",
        style,
        center: [-79.2, -4],
        zoom: 14,
        pixelRatio: 2,
        maxCanvasSize: [8192, 8192],
        fadeDuration: 0,
        interactive: false,
        attributionControl: false,
        canvasContextAttributes: {
          antialias: true,
          preserveDrawingBuffer: true,
        },
      });
      await map.once("idle");
    },
    { style: flat(tone) },
  );
  for (const level of Object.keys(LEVELS).map(Number)) {
    const { x0, y0, x1, y1 } = rangeOf(level);
    for (let x = x0; x <= x1; x += SIDE)
      for (let y = y0; y <= y1; y += SIDE) {
        const tiles = await page.evaluate(
          async ({ x, y, level, TILE, SIDE, EDGE, x1, y1 }) => {
            const world = TILE * 2 ** level;
            const cx = (x + SIDE / 2) * TILE;
            const cy = (y + SIDE / 2) * TILE;
            const lng = (cx / world) * 360 - 180;
            const lat =
              (Math.atan(Math.sinh(Math.PI * (1 - (2 * cy) / world))) * 180) /
              Math.PI;
            // MapLibre cuenta los acercamientos con imágenes de 512: uno menos.
            const idle = map.once("idle");
            map.jumpTo({ center: [lng, lat], zoom: level - 1 });
            map.triggerRepaint();
            await idle;
            const all = [];
            for (let i = 0; i < SIDE && x + i <= x1; i++)
              for (let j = 0; j < SIDE && y + j <= y1; j++) {
                const c = new OffscreenCanvas(TILE * 2, TILE * 2);
                c.getContext("2d").drawImage(
                  map.getCanvas(),
                  -(i + EDGE) * TILE * 2,
                  -(j + EDGE) * TILE * 2,
                );
                const blob = await c.convertToBlob({
                  type: "image/webp",
                  quality: 0.72,
                });
                const data = new Uint8Array(await blob.arrayBuffer());
                all.push({
                  x: x + i,
                  y: y + j,
                  data: btoa(String.fromCharCode(...data)),
                });
              }
            return { all, width: map.getCanvas().width };
          },
          { x, y, level, TILE, SIDE, EDGE, x1, y1 },
        );
        if (tiles.width !== size * 2)
          throw new Error(`El lienzo salió de ${tiles.width} píxeles`);
        for (const t of tiles.all) {
          const file = join(out, tilePath(tone, level, t.x, t.y));
          const data = Buffer.from(t.data, "base64");
          await mkdir(dirname(file), { recursive: true });
          await writeFile(file, data);
          files++;
          bytes += data.length;
        }
      }
  }
}
await browser.close();
console.log(`${files} imágenes, ${(bytes / 1e6).toFixed(1)} MB`);
