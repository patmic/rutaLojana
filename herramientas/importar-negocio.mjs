// Crea o completa negocios a partir de un archivo: datos, horario, carta con fotos y
// 3D, mesas en el 360, premios y promociones. Usa la misma API que el panel, así que
// pasa por las mismas reglas. Se puede repetir: lo que ya existe se actualiza.
//
//   node herramientas/importar-negocio.mjs herramientas/demo/*.json
//
// Con --sin-pisar, un negocio que ya está completo no se toca, y al que le falta algo
// conserva la portada que tenga con foto.
//
// Con --solo-tema se cambian los colores y las letras de los negocios que ya existen y
// nada más: ni textos, ni fotos, ni carta, ni rutas.
//
// Un archivo con "routes" cambia las rutas del mapa: va al final, cuando sus negocios
// ya existen.
//
// Variables: RUTA_URL (http://localhost:4100), RUTA_CORREO y RUTA_CLAVE del
// superAdmin. CLAVE_NEGOCIO es la contraseña del administrador de cada negocio
// nuevo; si falta, se inventa una y se muestra una sola vez.
import { randomBytes } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, extname, join } from "node:path";

const {
  RUTA_URL = "http://localhost:4100",
  RUTA_CORREO,
  RUTA_CLAVE,
  CLAVE_NEGOCIO,
} = process.env;
const args = process.argv.slice(2);
const keep = args.includes("--sin-pisar");
const onlyTheme = args.includes("--solo-tema");
const files = args.filter((a) => !a.startsWith("--")).flatMap((a) =>
  // PowerShell no expande el asterisco.
  basename(a).startsWith("*")
    ? readdirSync(dirname(a))
        .filter((f) => f.endsWith(extname(a)) && f !== "creditos.json")
        .map((f) => join(dirname(a), f))
    : [a],
);
if (!RUTA_CORREO || !RUTA_CLAVE || files.length === 0) {
  console.error(
    "Uso: RUTA_CORREO=… RUTA_CLAVE=… node herramientas/importar-negocio.mjs negocio.json",
  );
  process.exit(1);
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let token;

async function api(method, path, { tenant, body, file, allow = [] } = {}) {
  for (let turn = 0; ; turn++) {
    const res = await fetch(RUTA_URL + path, {
      method,
      headers: {
        ...(token && { Authorization: `Bearer ${token}` }),
        ...(tenant && { "X-Tenant-ID": tenant }),
        "Content-Type": file ? file.type : "application/json",
      },
      body: file ? file.data : body && JSON.stringify(body),
    });
    if (res.status === 429 && turn < 8) {
      await wait(3000);
      continue;
    }
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    if (res.ok || allow.includes(res.status))
      return { status: res.status, data };
    throw new Error(`${method} ${path}: ${res.status} ${data?.message ?? ""}`);
  }
}
const get = async (path, tenant) => (await api("GET", path, { tenant })).data;
const byName = (list, name, key = "name") =>
  list.find((x) => x[key].toLowerCase() === name.toLowerCase());

const types = {
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".glb": "model/gltf-binary",
};

const allModules = ["catalog", "promos", "reservations", "orders", "loyalty"];

const mix = (theme, own) => ({
  ...theme,
  ...own,
  colors: { ...theme.colors, ...own?.colors },
  fonts: { ...theme.fonts, ...own?.fonts },
});

async function updateTheme(b) {
  const id = b.tenant_id;
  const found = await api("GET", `/api/tenants/${id}`, { allow: [404] });
  if (found.status === 404) return console.log("  no existe: no se cambia");
  const { theme, content } = found.data;
  await api("PUT", `/api/tenants/${id}/config`, {
    body: { theme: mix(theme, b.theme), content },
  });
}

async function importBusiness(path, b) {
  const id = b.tenant_id;
  const folder = dirname(path);
  const creditsFile = join(folder, "creditos.json");
  const credits = existsSync(creditsFile)
    ? JSON.parse(readFileSync(creditsFile, "utf8"))
    : {};
  const creditOf = (f) => (f && credits[f]?.credit) || "";

  // ---- Negocio
  const found = await api("GET", `/api/tenants/${id}`, { allow: [404] });
  const hero =
    keep && found.data?.content?.hero?.image_url ? found.data.content.hero : null;
  if (hero) {
    const areas = b.spaces ? await get("/api/reservations/areas", id) : [];
    if (!b.spaces || areas.some((a) => a.panorama_url)) {
      console.log("  ya estaba completo: no se cambia");
      return;
    }
  }
  if (found.status === 404) {
    const password = CLAVE_NEGOCIO ?? randomBytes(9).toString("base64url");
    const admin_email = b.admin_email ?? b.profile.contact_email;
    await api("POST", "/api/tenants", {
      body: {
        ...b.profile,
        tenant_id: id,
        template_id: b.template_id,
        admin_email,
        admin_password: password,
      },
    });
    console.log(
      `  negocio creado. Entra con ${admin_email}${CLAVE_NEGOCIO ? "" : ` y ${password}`}`,
    );
  } else {
    await api("PUT", `/api/tenants/${id}/profile`, { body: b.profile });
  }
  for (const key of allModules) {
    await api("PUT", `/api/tenants/${id}/modules/${key}`, {
      body: { enabled: (b.modules ?? allModules).includes(key) },
    });
  }
  await api("PUT", `/api/tenants/${id}/hours`, {
    body: { opening_hours: b.hours },
  });
  const locations = await get(`/api/tenants/${id}/locations`);
  for (const [position, l] of (b.locations ?? []).entries()) {
    const old = byName(locations, l.name);
    await api(
      old ? "PUT" : "POST",
      `/api/tenants/${id}/locations${old ? `/${old.location_id}` : ""}`,
      {
        body: { ...l, position },
      },
    );
  }

  // ---- Archivos: se reconocen por su título para no subirlos dos veces
  const library = (await get("/api/media", id)).files;
  const uploads = new Map(library.map((f) => [f.title, f.url]));
  const upload = async (file, kind) => {
    if (!file) return null;
    if (!uploads.has(file)) {
      const query = new URLSearchParams({ kind, title: file });
      const { data } = await api("POST", `/api/media?${query}`, {
        tenant: id,
        file: {
          data: readFileSync(join(folder, file)),
          type: types[extname(file)],
        },
      });
      uploads.set(file, data.url);
    }
    return uploads.get(file);
  };

  // ---- Portada
  const { theme } = (await api("GET", `/api/tenants/${id}`)).data;
  await api("PUT", `/api/tenants/${id}/config`, {
    body: {
      theme: mix(theme, b.theme),
      content: {
        hero: hero ?? {
          title: b.hero.title,
          subtitle: b.hero.subtitle,
          image_url: await upload(b.hero.photo, "photo"),
          image_credit: creditOf(b.hero.photo),
        },
        about: b.about ?? "",
        notice: b.notice ?? "",
        social: b.social ?? {},
      },
    },
  });

  // ---- Carta
  const categories = await get("/api/catalog/categories", id);
  const products = await get("/api/catalog/products", id);
  for (const [i, c] of b.catalog.entries()) {
    const body = {
      name: c.name,
      description: c.description ?? "",
      position: i + 1,
      is_active: true,
    };
    const old = byName(categories, c.name);
    const { data: saved } = await api(
      old ? "PUT" : "POST",
      `/api/catalog/categories${old ? `/${old.category_id}` : ""}`,
      { tenant: id, body },
    );
    const category_id = old?.category_id ?? saved.category_id;
    for (const [j, p] of c.products.entries()) {
      const current = byName(products, p.name);
      await api(
        current ? "PUT" : "POST",
        `/api/catalog/products${current ? `/${current.product_id}` : ""}`,
        {
          tenant: id,
          body: {
            category_id,
            name: p.name,
            description: p.description ?? "",
            price: p.price ?? null,
            image_url: await upload(p.photo, "photo"),
            image_credit: creditOf(p.photo),
            model_url: await upload(p.model, "model"),
            tags: p.tags ?? [],
            ingredients: p.ingredients ?? [],
            options: p.options ?? [],
            position: j + 1,
            is_available: true,
          },
        },
      );
    }
  }

  // Cada local tiene su propio menú. El que todavía no tiene empieza con una copia; el que ya
  // lo armó no se toca, porque es suyo.
  for (const { location_id } of await get(`/api/tenants/${id}/locations`)) {
    if ((await get(`/api/catalog/categories?location=${location_id}`, id)).length) continue;
    await api("POST", "/api/catalog/copy", {
      tenant: id,
      body: { from: null, to: location_id, replace: false },
    });
  }

  // ---- Reservas: horario, zonas y mesas
  if (b.reservations) {
    await api("PUT", "/api/reservations/settings", {
      tenant: id,
      body: { timezone: "America/Guayaquil", ...b.reservations },
    });
  }
  if (b.spaces) {
    const areas = await get("/api/reservations/areas", id);
    for (const [position, a] of b.spaces.entries()) {
      const old = byName(areas, a.name);
      const { data } = await api(
        old ? "PUT" : "POST",
        `/api/reservations/areas${old ? `/${old.area_id}` : ""}`,
        {
          tenant: id,
          body: {
            name: a.name,
            panorama_url: await upload(a.panorama, "panorama"),
            credit: creditOf(a.panorama),
            initial_yaw: a.initial_yaw ?? 0,
            position,
            location_id: old?.location_id ?? null,
          },
        },
      );
      const area_id = old?.area_id ?? data.area_id;
      for (const [n, t] of a.tables.entries()) {
        const table = byName(
          areas.flatMap((x) => x.tables),
          t.label,
          "label",
        );
        await api(
          table ? "PUT" : "POST",
          `/api/reservations/tables${table ? `/${table.table_id}` : ""}`,
          {
            tenant: id,
            body: {
              yaw: null,
              pitch: null,
              note: "",
              ...t,
              area_id,
              is_active: true,
              position: n,
            },
          },
        );
      }
    }
    for (const a of areas.filter((a) => !byName(b.spaces, a.name))) {
      console.log(`  la zona "${a.name}" no está en el archivo y se conserva`);
    }
  }

  // ---- Premios
  if (b.loyalty) {
    const { rewards, ...rules } = b.loyalty;
    const current = await get("/api/loyalty/settings", id);
    await api("PUT", "/api/loyalty/settings", {
      tenant: id,
      body: { is_active: true, ...rules },
    });
    for (const { photo, ...r } of rewards) {
      const old = byName(current.rewards, r.name);
      await api(
        old ? "PUT" : "POST",
        `/api/loyalty/rewards${old ? `/${old.reward_id}` : ""}`,
        {
          tenant: id,
          body: {
            ...r,
            image_url: await upload(photo, "photo"),
            is_active: true,
          },
        },
      );
    }
  }

  // ---- Promociones: "days" es cuánto dura desde hoy
  const promos = b.promos ? await get("/api/promos", id) : [];
  for (const { days = 30, ...p } of b.promos ?? []) {
    const old = byName(promos, p.title, "title");
    const starts = old ? new Date(old.starts_at) : new Date();
    await api(
      old ? "PUT" : "POST",
      `/api/promos${old ? `/${old.promotion_id}` : ""}`,
      {
        tenant: id,
        body: {
          discount_value: null,
          coupon_code: null,
          animation: "fade",
          ...p,
          starts_at: starts.toISOString(),
          ends_at: new Date(Date.now() + days * 86_400_000).toISOString(),
          is_active: true,
        },
      },
    );
  }
}

token = (
  await api("POST", "/api/auth/login", {
    body: { email: RUTA_CORREO, password: RUTA_CLAVE },
  })
).data.access_token;
let failed = 0;
let routes;
for (const f of files.filter((f) => basename(f) !== "creditos.json")) {
  console.log(basename(f, ".json"));
  try {
    const data = JSON.parse(readFileSync(f, "utf8"));
    if (data.routes) routes = onlyTheme ? undefined : data;
    else if (onlyTheme) await updateTheme(data);
    else await importBusiness(f, data);
  } catch (e) {
    failed++;
    console.error(`  no se completó: ${e.message}`);
  }
}
if (routes) {
  try {
    await api("PUT", "/api/routes", { body: { routes: routes.routes } });
    console.log(`${routes.routes.length} rutas guardadas`);
  } catch (e) {
    failed++;
    console.error(`  no se guardaron las rutas: ${e.message}`);
  }
}
process.exitCode = failed ? 1 : 0;
