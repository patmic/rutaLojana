// Recorre la API como lo harían un visitante, un cliente, un administrador de
// negocio y el superAdmin. Necesita el ecosistema levantado con los datos semilla.
// Crea un negocio "prueba-..." y lo deja dado de baja al terminar.
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { deflateSync, crc32 } from "node:zlib";

// Las variables del entorno mandan sobre .env: así corre también donde no existe
// ese archivo, como un servidor de pruebas.
const envFile = new URL("../.env", import.meta.url);
const env = {
  ...Object.fromEntries(
    (process.env.JWT_SECRET || !existsSync(envFile) ? "" : readFileSync(envFile, "utf8"))
      .split(/\r?\n/)
      .filter((l) => /^[A-Z_]+=/.test(l))
      .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
  ),
  ...process.env,
};
const API = env.PUBLIC_API_URL.replace(/\$\{(\w+)\}/g, (_, name) => env[name]);
const MAIL = `http://localhost:${env.MAILPIT_PORT ?? 8025}`;
const run = Date.now().toString(36);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(method, path, opts, tries = 4) {
  const r = await request(method, path, opts);
  if (r.data?.code !== "rate_limited" || tries === 0) return r;
  await sleep(6500);
  return call(method, path, opts, tries - 1);
}

async function request(method, path, { token, tenant, body, raw, headers = {} } = {}) {
  const res = await fetch(API + path, {
    method,
    headers: {
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(tenant && { "X-Tenant-ID": tenant }),
      ...(body !== undefined && { "Content-Type": "application/json" }),
      ...headers,
    },
    body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
  });
  const type = res.headers.get("content-type") ?? "";
  const data = type.includes("json") ? await res.json() : new Uint8Array(await res.arrayBuffer());
  return { status: res.status, data, headers: res.headers };
}
async function ok(method, path, opts, status = 200) {
  const r = await call(method, path, opts);
  const got = JSON.stringify(r.data)?.slice(0, 300);
  assert.equal(r.status, status, `${method} ${path}: ${r.status} ${got}`);
  return r.data;
}
const denied = (status, method, path, opts) => ok(method, path, opts, status);
const visitor = (tenant) => ok("POST", "/api/auth/visitor", { tenant }).then((s) => s.access_token);
const until = async (check, what) => {
  for (let i = 0; i < 40; i++) {
    const found = await check();
    if (found) return found;
    await sleep(150);
  }
  assert.fail(what);
};
const login = (email, password) =>
  ok("POST", "/api/auth/login", { body: { email, password } }).then((s) => s.access_token);

const PASSWORD = `clave-${run}`;

/** Enlace del correo más reciente que recibió esa persona. */
async function mailedToken(email, subject) {
  const query = encodeURIComponent(`to:${email} subject:"${subject}"`);
  const id = await until(async () => {
    const found = await fetch(`${MAIL}/api/v1/search?query=${query}`);
    return (await found.json()).messages?.[0]?.ID;
  }, `llegó el correo: ${subject}`);
  const text = (await (await fetch(`${MAIL}/api/v1/message/${id}`)).json()).Text;
  return text.match(/#\/aceptar\/([\w-]+)/)[1];
}

/** Se registra con correo y contraseña y acepta la cuenta desde el correo. */
async function customer(tenant, email) {
  await ok(
    "POST",
    "/api/auth/customer/register",
    { tenant, body: { email, password: PASSWORD } },
    202,
  );
  const token = await mailedToken(email, "Acepta tu cuenta");
  const session = await ok("POST", "/api/auth/customer/accept", {
    body: { token, name: "Cliente Prueba", phone: "+593990001234" },
  });
  return session.access_token;
}

function png(width, height = width) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(8 + data.length + 4);
    out.writeUInt32BE(data.length);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), 8 + data.length);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(Buffer.alloc(height * (width + 1)))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** Devuelve una promesa que se cumple con el primer evento con ese nombre. */
async function waitEvent(path, opts, event) {
  const ctl = new AbortController();
  const res = await fetch(API + path, {
    signal: ctl.signal,
    headers: {
      Authorization: `Bearer ${opts.token}`,
      ...(opts.tenant && { "X-Tenant-ID": opts.tenant }),
    },
  });
  assert.equal(res.status, 200, path);
  const reader = res.body.getReader();
  const first = await reader.read();
  let text = new TextDecoder().decode(first.value);
  const done = (async () => {
    const timer = setTimeout(() => ctl.abort(), 8000);
    while (!text.includes(`event: ${event}\n`)) {
      const { value, done } = await reader.read();
      if (done) throw new Error(`${path} se cerró sin ${event}`);
      text += new TextDecoder().decode(value);
    }
    clearTimeout(timer);
    ctl.abort();
  })();
  return { done };
}

const steps = [];
const step = (name, fn) => steps.push([name, fn]);
const T = "tamal-lojano";
const F = "el-fogon";
const s = {};

step("sitio público y token de visitante", async () => {
  const sites = await ok("GET", "/api/public/sites");
  assert.ok(sites.find((x) => x.tenant_id === T)?.latitude);
  const site = await ok("GET", "/api/public/site", { tenant: T });
  assert.equal(site.theme.colors.primary, "#B45309");
  assert.deepEqual(
    site.modules.map((m) => m.key),
    ["catalog", "promos", "reservations", "orders", "loyalty"],
  );
  await denied(404, "GET", "/api/public/site", { tenant: "no-existe" });
  s.visitor = (await ok("POST", "/api/auth/visitor", { tenant: T })).access_token;
});

step("traza, CORS y encabezados del gateway", async () => {
  const trace = "a".repeat(32);
  const r = await call("GET", "/api/public/sites", { headers: { "X-Trace-ID": trace } });
  assert.equal(r.headers.get("x-trace-id"), trace);
  await denied(400, "GET", "/api/public/site", { headers: { "X-Tenant-ID": "../malo" } });
  const cors = (origin) =>
    call("GET", "/api/public/sites", { headers: { Origin: origin } }).then((x) =>
      x.headers.get("access-control-allow-origin"),
    );
  assert.equal(
    await cors("http://tamal-lojano.localhost:4000"),
    "http://tamal-lojano.localhost:4000",
  );
  assert.equal(await cors("https://malicioso.example"), null);
  // El navegador pregunta con OPTIONS antes de cada petición con encabezados propios.
  for (const [path, method] of [
    ["/api/auth/visitor", "POST"],
    ["/api/auth/login", "POST"],
    ["/api/auth/customer/register", "POST"],
    ["/api/auth/customer/login", "POST"],
    ["/api/auth/customer/google", "POST"],
    ["/api/telemetry", "POST"],
    ["/api/catalog/menu", "GET"],
    ["/api/orders", "POST"],
    ["/api/tenants/x/config", "PUT"],
  ]) {
    const pre = await call("OPTIONS", path, {
      headers: {
        Origin: "http://localhost:4000",
        "Access-Control-Request-Method": method,
        "Access-Control-Request-Headers": "x-trace-id",
      },
    });
    assert.equal(
      pre.headers.get("access-control-allow-origin"),
      "http://localhost:4000",
      `preflight ${path}`,
    );
  }
});

step("permisos del visitante", async () => {
  const v = { token: s.visitor, tenant: T };
  const menu = await ok("GET", "/api/catalog/menu", v);
  const products = menu.flatMap((c) => c.products);
  s.product = products.find((p) => p.price && !p.options.length);
  s.withOptions = products.find((p) => p.options.length);
  assert.ok(
    s.product && s.withOptions?.ingredients.length,
    "la carta trae opciones e ingredientes",
  );
  assert.ok(
    (await ok("GET", "/api/loyalty/program", v)).rewards.length,
    "los premios se ven sin cuenta",
  );
  await denied(403, "GET", "/api/loyalty/card", v);
  const promos = await ok("GET", "/api/promos/current", v);
  const coupon = promos.find((p) => p.has_coupon);
  assert.equal(coupon.coupon_code, null, "el cupón se oculta sin cuenta");
  await denied(401, "GET", "/api/catalog/menu", { tenant: T });
  await denied(403, "GET", "/api/catalog/menu", { token: s.visitor, tenant: F });
  await denied(403, "GET", "/api/catalog/products", v);
  const order = { notes: "", items: [{ product_id: s.product.product_id, quantity: 1 }] };
  await denied(403, "POST", "/api/orders", { ...v, body: order });
});

step("cuentas de administración", async () => {
  await denied(401, "POST", "/api/auth/login", {
    body: { email: env.SUPERADMIN_EMAIL, password: "incorrecta" },
  });
  s.super = await login(env.SUPERADMIN_EMAIL, env.SUPERADMIN_PASSWORD);
  s.tamal = await login("admin@tamal-lojano.test", env.DEMO_ADMIN_PASSWORD);
  s.fogon = await login("admin@el-fogon.test", env.DEMO_ADMIN_PASSWORD);
  const profiles = await ok("GET", "/api/auth/demo");
  if (profiles.length) {
    const quick = await ok("POST", "/api/auth/demo", { body: { email: profiles.at(-1).email } });
    assert.equal(quick.role, "tenant_admin");
    // Una cuenta por puesto en cada negocio de demostración.
    const team = profiles.filter((p) => p.role === "tenant_staff").slice(0, 4);
    assert.deepEqual(
      team.map((p) => p.job),
      ["salon", "cocina", "recepcion", "despacho"],
    );
    const waiter = await ok("POST", "/api/auth/demo", { body: { email: team[0].email } });
    assert.equal(waiter.job, "salon");
    await denied(403, "POST", "/api/auth/demo", { body: { email: "otra@prueba.test" } });
  } else {
    await denied(404, "POST", "/api/auth/demo", { body: { email: env.SUPERADMIN_EMAIL } });
  }
  await denied(403, "GET", "/api/tenants", { token: s.tamal });
  await denied(403, "GET", `/api/tenants/${F}`, { token: s.tamal });
  await denied(403, "PUT", `/api/tenants/${T}/status`, {
    token: s.tamal,
    body: { status: "closed" },
  });
  await denied(403, "GET", "/api/monitoring/snapshot", { token: s.tamal });
});

step("carta: administrador propio y superAdmin", async () => {
  const cats = await ok("GET", "/api/catalog/categories", { token: s.tamal, tenant: T });
  const body = {
    category_id: cats[0].category_id,
    name: `Producto ${run}`,
    description: "",
    price: 1.1,
    image_url: null,
    tags: [],
    position: 99,
    is_available: true,
  };
  const p = await ok("POST", "/api/catalog/products", { token: s.tamal, tenant: T, body }, 201);
  const path = `/api/catalog/products/${p.product_id}`;
  await denied(403, "PUT", path, { token: s.fogon, tenant: T, body });
  await denied(404, "PUT", path, { token: s.fogon, tenant: F, body });
  const edited = await ok("PUT", path, {
    token: s.super,
    tenant: T,
    body: { ...body, price: 2.25 },
  });
  assert.equal(edited.price, 2.25);
  const js = { ...body, image_url: "javascript:alert(1)" };
  await denied(422, "PUT", path, { token: s.tamal, tenant: T, body: js });
  await ok("DELETE", path, { token: s.tamal, tenant: T }, 204);
});

step("promociones con vigencia", async () => {
  const now = Date.now();
  const body = {
    title: `Promo ${run}`,
    description: "",
    kind: "percentage",
    discount_value: 10,
    coupon_code: `T-${run}`.toUpperCase(),
    starts_at: new Date(now + 864e5).toISOString(),
    ends_at: new Date(now + 2 * 864e5).toISOString(),
    is_active: true,
    animation: "fade",
  };
  const auth = { token: s.tamal, tenant: T };
  const p = await ok("POST", "/api/promos", { ...auth, body }, 201);
  assert.equal(p.validity, "scheduled");
  await denied(409, "POST", "/api/promos", { ...auth, body });
  await denied(422, "PUT", `/api/promos/${p.promotion_id}`, {
    ...auth,
    body: { ...body, discount_value: 150 },
  });
  await ok("DELETE", `/api/promos/${p.promotion_id}`, auth, 204);
});

step("cliente: contraseña y aceptación por correo", async () => {
  const email = `clave-${run}@prueba.test`;
  const auth = (path, body, status = 200) =>
    ok("POST", `/api/auth/customer/${path}`, { tenant: T, body }, status);
  const code = async (path, body) =>
    (await call("POST", `/api/auth/customer/${path}`, { tenant: T, body })).data.code;
  await auth("register", { email, password: "corta" }, 422);
  await auth("register", { email, password: PASSWORD }, 202);
  assert.equal(await code("register", { email, password: PASSWORD }), "link_recently_sent");
  assert.equal(await code("login", { email, password: PASSWORD }), "email_unconfirmed");
  assert.equal(await code("login", { email, password: "otra-clave" }), "invalid_credentials");
  const token = await mailedToken(email, "Acepta tu cuenta");
  assert.equal(await code("link", { token: "no-existe" }), "invalid_link");
  const info = await auth("link", { token });
  assert.deepEqual(info, { email, tenant_id: T, needs_password: false, needs_profile: true });
  assert.equal(await code("accept", { token }), "profile_required");
  await auth("accept", { token, name: "Cliente Prueba", phone: "+593990001234" });
  assert.equal(await code("accept", { token }), "invalid_link", "el enlace sirve una vez");
  assert.equal(
    (await auth("login", { email: email.toUpperCase(), password: PASSWORD })).role,
    "customer",
  );

  // Registrarse con un correo que ya tiene cuenta no le cambia la contraseña.
  await auth("register", { email, password: "de-un-extraño" }, 202);
  assert.equal(await code("login", { email, password: "de-un-extraño" }), "invalid_credentials");
  const reset = await mailedToken(email, "Elige tu contraseña");
  assert.ok((await auth("link", { token: reset })).needs_password);
  await auth("accept", { token: reset }, 422);
  await auth("accept", { token: reset, password: `nueva-${run}` });
  assert.equal(await code("login", { email, password: PASSWORD }), "invalid_credentials");
  const again = await auth("login", { email, password: `nueva-${run}` });
  await ok("DELETE", "/api/auth/customer/me", { token: again.access_token }, 204);
});

step("cliente: cuenta única", async () => {
  s.email = `cliente-${run}@prueba.test`;
  s.customer = await customer(T, s.email);
  const mine = await ok("GET", `/api/tenants/${T}/customers`, { token: s.tamal });
  assert.ok(mine.some((c) => c.email === s.email));
  const other = await ok("GET", `/api/tenants/${F}/customers`, { token: s.fogon });
  assert.ok(!other.some((c) => c.email === s.email), "otro negocio no ve al cliente");
  const promos = await ok("GET", "/api/promos/current", { token: s.customer, tenant: T });
  assert.ok(promos.find((p) => p.has_coupon).coupon_code, "con cuenta se ve el cupón");
});

step("pedido, cobro con QR y aviso en vivo", async () => {
  const c = { token: s.customer, tenant: T };
  const a = { token: s.tamal, tenant: T };
  const live = await waitEvent("/api/orders/stream", a, "changed");
  const body = { notes: "Prueba", items: [{ product_id: s.product.product_id, quantity: 3 }] };
  const o = await ok("POST", "/api/orders", { ...c, body }, 201);
  await live.done;
  assert.equal(o.total, Math.round(s.product.price * 300) / 100);
  const path = `/api/orders/${o.order_id}/status`;
  await denied(422, "PUT", path, { ...a, body: { status: "paid" } });
  await ok("PUT", path, { ...a, body: { status: "confirmed" } });
  await denied(404, "GET", `/api/orders/mine/${o.order_id}/payment-qr`, c);
  await denied(422, "PUT", "/api/orders/payment-qr", { ...a, raw: "<svg/>" });
  const before = await call("GET", "/api/orders/payment-qr", a);
  if (before.status === 204) {
    await denied(409, "PUT", path, { ...a, body: { status: "payment" } });
    await ok("PUT", "/api/orders/payment-qr", { ...a, raw: png(200) }, 204);
  }
  const phone = await waitEvent("/api/orders/stream", c, "changed");
  await ok("PUT", path, { ...a, body: { status: "payment" } });
  await phone.done;
  const qr = await call("GET", `/api/orders/mine/${o.order_id}/payment-qr`, c);
  assert.equal(qr.status, 200);
  assert.match(qr.headers.get("content-type"), /^image\//);
  const paid = await ok("PUT", path, { ...a, body: { status: "paid" } });
  assert.equal(paid.status, "paid");
  await denied(404, "GET", `/api/orders/mine/${o.order_id}/payment-qr`, c);
});

step("calificaciones: solo quien pagó, un voto por persona", async () => {
  const c = { token: s.customer, tenant: T };
  const guest = { token: await visitor(T), tenant: T };
  const path = "/api/orders/mine/ratings";
  const dish = s.product.product_id;
  const find = async (id) =>
    (await ok("GET", "/api/orders/ratings", guest)).find((r) => r.product_id === id);
  await denied(403, "PUT", path, { ...guest, body: { product_id: null, stars: 5 } });
  await denied(422, "PUT", path, { ...c, body: { product_id: null, stars: 6 } });
  await denied(409, "PUT", path, { ...c, tenant: F, body: { product_id: null, stars: 1 } });
  const never = "00000000-0000-4000-8000-000000000000";
  await denied(409, "PUT", path, { ...c, body: { product_id: never, stars: 1 } });
  const votes = (await find(null))?.count ?? 0;
  await ok("PUT", path, { ...c, body: { product_id: null, stars: 2 } });
  await ok("PUT", path, { ...c, body: { product_id: null, stars: 4 } });
  assert.equal((await find(null)).count, votes + 1, "cambiar el voto no suma otro");
  await ok("PUT", path, { ...c, body: { product_id: dish, stars: 5 } });
  assert.ok((await find(dish)).average > 0);
  const mine = await ok("GET", path, c);
  assert.equal(mine.find((r) => r.product_id === null).stars, 4);
  const all = await ok("GET", "/api/public/ratings");
  assert.equal(all.find((r) => r.tenant_id === T).count, votes + 1);
  assert.ok((await ok("GET", "/api/me/orders", { token: s.customer })).every((o) => o.rated));
});

step("reservas: cupos y simultaneidad", async () => {
  const guest = await customer(F, `mesa-${run}@prueba.test`);
  const a = { token: s.fogon, tenant: F };
  let slot, avail;
  for (let d = 20; d < 28 && !slot; d++) {
    const date = new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);
    avail = await ok("GET", `/api/reservations/availability?date=${date}`, {
      token: guest,
      tenant: F,
    });
    slot = avail.slots.find((x) => x.available === 40);
  }
  assert.ok(slot, "hay un turno libre");
  const make = (party_size) => ({ reserved_for: slot.starts_at, party_size, notes: "" });
  await denied(422, "POST", "/api/reservations", { token: guest, tenant: F, body: make(99) });
  const results = await Promise.all(
    Array.from({ length: 5 }, () =>
      call("POST", "/api/reservations", { token: guest, tenant: F, body: make(12) }),
    ),
  );
  assert.equal(
    results.filter((r) => r.status === 201).length,
    3,
    "40 cupos admiten 3 grupos de 12",
  );
  assert.equal(results.filter((r) => r.data.code === "slot_full").length, 2);
  const booked = results.filter((x) => x.status === 201);

  // Quien cumplió una reserva califica el negocio, pero no los platos.
  const g = { token: guest, tenant: F };
  const vote = (product_id) => ({ ...g, body: { product_id, stars: 5 } });
  const path = `/api/reservations/${booked.pop().data.reservation_id}/status`;
  for (const status of ["confirmed", "seated"]) await ok("PUT", path, { ...a, body: { status } });
  await denied(409, "PUT", "/api/orders/mine/ratings", vote(null));
  await ok("PUT", path, { ...a, body: { status: "completed" } });
  await ok("PUT", "/api/orders/mine/ratings", vote(null));
  const dish = (await ok("GET", "/api/catalog/menu", g)).flatMap((x) => x.products)[0];
  await denied(409, "PUT", "/api/orders/mine/ratings", vote(dish.product_id));
  assert.deepEqual(await ok("GET", "/api/me/ratings", { token: guest }), [
    { tenant_id: F, stars: 5 },
  ]);
  for (const r of booked) {
    await ok("PUT", `/api/reservations/${r.data.reservation_id}/status`, {
      ...a,
      body: { status: "cancelled" },
    });
  }
});

step("una cuenta para toda la ruta", async () => {
  // La sesión se abrió en un negocio y pide en otro, sin volver a entrar.
  const c = { token: s.customer, tenant: F };
  const menu = await ok("GET", "/api/catalog/menu", c);
  s.steak = menu.flatMap((x) => x.products).find((p) => p.options.some((o) => o.required));
  // Una mesa que nadie más usa: así también corre con pedidos abiertos en la base.
  const seat = `Mesa ${run}`;
  const order = (options) => ({
    notes: "",
    mode: "dine_in",
    table_label: seat,
    items: [{ product_id: s.steak.product_id, quantity: 2, options, note: "Sin sal" }],
  });
  await denied(422, "POST", "/api/orders", { ...c, body: order([]) });
  const picked = [
    { group: "Término", choice: "Medio" },
    { group: "Extras", choice: "Queso a la parrilla" },
  ];
  const gone = [picked[0], { group: "Extras", choice: "Trufa" }];
  await denied(409, "POST", "/api/orders", { ...c, body: order(gone) });
  const o = await ok("POST", "/api/orders", { ...c, body: order(picked) }, 201);
  assert.equal(o.total, (s.steak.price + 2.5) * 2, "el extra se suma por unidad");
  assert.equal(o.table_label, seat);
  const guest = { token: await visitor(F), tenant: F };
  assert.ok((await ok("GET", "/api/orders/tables", guest)).tables.includes(seat), "en uso");
  const other = { token: await visitor(T), tenant: T };
  assert.ok(!(await ok("GET", "/api/orders/tables", other)).tables.includes(seat));
  assert.ok(Array.isArray((await ok("GET", "/api/reservations/now", guest)).taken_tables));
  s.grill = o.order_id;
  const mine = await ok("GET", "/api/me/orders", { token: s.customer });
  assert.deepEqual(new Set(mine.map((x) => x.tenant_id)), new Set([T, F]));
  await denied(403, "GET", "/api/me/orders", { token: s.tamal });
  await denied(403, "GET", "/api/orders", c);
  const fresh = await ok("POST", "/api/auth/customer/refresh", { token: s.customer });
  assert.equal(fresh.email, s.email);
});

step("perfiles: despacho atiende y gerencia personaliza", async () => {
  const a = { token: s.fogon, tenant: F };
  const body = {
    email: `despacho-${run}@prueba.test`,
    password: `clave-${run}-larga`,
    name: "Despacho",
    job: "despacho",
  };
  await ok("POST", `/api/tenants/${F}/staff`, { ...a, body }, 201);
  const enter = (email, password, profile) => ({ body: { email, password, profile } });
  await denied(403, "POST", "/api/auth/login", enter(body.email, body.password, "gerencia"));
  await denied(422, "POST", "/api/auth/login", enter(body.email, body.password, "otro"));
  // Al superAdmin no se le mira el perfil.
  for (const profile of ["despacho", "gerencia"]) {
    const top = await ok(
      "POST",
      "/api/auth/login",
      enter(env.SUPERADMIN_EMAIL, env.SUPERADMIN_PASSWORD, profile),
    );
    assert.equal(top.role, "superadmin");
  }
  // La gerencia que entra a despachar queda con los permisos de despacho, también al renovar.
  const boss = await ok(
    "POST",
    "/api/auth/login",
    enter("admin@el-fogon.test", env.DEMO_ADMIN_PASSWORD, "despacho"),
  );
  assert.equal(boss.job, "despacho");
  const renewed = await ok("POST", "/api/auth/refresh", { token: boss.access_token });
  assert.equal(renewed.role, "tenant_staff");
  const staff = await ok("POST", "/api/auth/login", enter(body.email, body.password, "despacho"));
  for (const token of [staff.access_token, renewed.access_token]) {
    const d = { token, tenant: F };
    await ok("GET", "/api/orders", d);
    for (const path of [
      "/api/catalog/products",
      "/api/orders/summary",
      "/api/reservations",
      "/api/reservations/stream",
      "/api/loyalty/members",
      `/api/tenants/${F}/staff`,
      `/api/tenants/${F}/locations`,
    ])
      await denied(403, "GET", path, d);
    await denied(403, "PUT", "/api/orders/settings", { ...d, body: {} });
  }
  s.dispatch = { token: staff.access_token, tenant: F };
});

step("equipo: despacho y cocina, sin tocar la carta", async () => {
  const a = { token: s.fogon, tenant: F };
  const body = {
    email: `cocina-${run}@prueba.test`,
    password: `clave-${run}-larga`,
    name: "Cocina",
    job: "cocina",
  };
  const member = await ok("POST", `/api/tenants/${F}/staff`, { ...a, body }, 201);
  const k = { token: await login(body.email, body.password), tenant: F };
  const path = `/api/orders/${s.grill}`;
  await denied(422, "PUT", `${path}/kitchen`, { ...k, body: { kitchen_status: "preparing" } });
  await denied(403, "PUT", `${path}/status`, { ...k, body: { status: "confirmed" } });
  const d = s.dispatch;
  const confirmed = await ok("PUT", `${path}/status`, { ...d, body: { status: "confirmed" } });
  assert.ok(confirmed.ready_by, "al confirmar se sabe para cuándo");
  for (const kitchen_status of ["preparing", "ready"])
    await ok("PUT", `${path}/kitchen`, { ...k, body: { kitchen_status } });
  await denied(422, "PUT", `${path}/status`, { ...d, body: { status: "paid" } });
  await ok("PUT", `${path}/status`, { ...d, body: { status: "paid", payment_method: "cash" } });
  await denied(403, "GET", "/api/catalog/products", k);
  await denied(403, "GET", "/api/orders/summary", k);
  await denied(403, "GET", "/api/orders", { ...k, tenant: T });
  // Lo que anota el mesero nace confirmado y sin cuenta de cliente.
  const walkIn = await ok(
    "POST",
    "/api/orders",
    {
      ...d,
      body: {
        notes: "",
        mode: "dine_in",
        customer_name: "Mesa 3",
        items: [
          {
            product_id: s.steak.product_id,
            quantity: 1,
            options: [{ group: "Término", choice: "Medio" }],
          },
        ],
      },
    },
    201,
  );
  assert.equal(walkIn.status, "confirmed");
  await ok("PUT", `/api/orders/${walkIn.order_id}/status`, { ...d, body: { status: "cancelled" } });
  // Al cobrar, despacho también lee el código de premios; la lista de clientes no es suya.
  await denied(404, "GET", "/api/loyalty/codes/000000", d);
  await denied(403, "GET", "/api/loyalty/members", d);
  await denied(403, "GET", "/api/loyalty/codes/000000", k);
  // Bitácora: lo cerrado, con quién dio cada paso. Es de despachos y gerencia.
  await ok("PUT", `${path}/kitchen`, { ...d, body: { kitchen_status: "delivered" } });
  const day = new Date().toLocaleDateString("en-CA", { timeZone: "America/Guayaquil" });
  const log = (extra = "") => `/api/orders/log?from=${day}&to=${day}${extra}`;
  for (const who of [a, d]) {
    const entry = (await ok("GET", log(), who)).find((x) => x.order_id === s.grill);
    assert.deepEqual(
      entry.steps.map((x) => x.step),
      ["pending", "confirmed", "preparing", "ready", "paid", "delivered"],
    );
    assert.deepEqual(
      [0, 1, 2, 5].map((i) => entry.steps[i].actor),
      ["Cliente", "Despacho (Despachos)", "Cocina (Cocina)", "Despacho (Despachos)"],
    );
  }
  const dropped = await ok("GET", log("&result=cancelled&q=mesa%203"), d);
  assert.ok(dropped.some((x) => x.order_id === walkIn.order_id));
  assert.ok(!(await ok("GET", log(), d)).some((x) => x.order_id === walkIn.order_id));
  await denied(403, "GET", log(), k);
  await denied(403, "GET", log(), { ...d, tenant: T });
  await denied(422, "GET", "/api/orders/log?from=ayer&to=hoy", d);
  const other = await ok("GET", log(), { token: s.tamal, tenant: T });
  assert.ok(!other.some((x) => x.order_id === s.grill), "otro negocio no la ve");
  const sum = await ok("GET", "/api/orders/summary?days=7", a);
  assert.ok(sum.sales > 0 && sum.series.length === 7 && sum.products.length);
  await ok("PUT", `/api/tenants/${F}/staff/${member.user_id}`, {
    ...a,
    body: { name: "Cocina", job: "cocina", is_active: false },
  });
  await denied(401, "POST", "/api/auth/login", {
    body: { email: body.email, password: body.password },
  });
});

step("mesas: nadie toma una ocupada", async () => {
  const c = { token: s.customer, tenant: F };
  const spaces = await ok("GET", "/api/reservations/spaces", {
    token: await visitor(F),
    tenant: F,
  });
  const table = spaces.flatMap((x) => x.tables).find((t) => t.seats === 4);
  let slot;
  for (let d = 30; d < 38 && !slot; d++) {
    const date = new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);
    const day = await ok("GET", `/api/reservations/availability?date=${date}`, c);
    slot = day.slots.find((x) => x.available >= 8 && !x.taken_tables.includes(table.table_id));
  }
  const body = { reserved_for: slot.starts_at, party_size: 4, notes: "", table_id: table.table_id };
  await denied(422, "POST", "/api/reservations", { ...c, body: { ...body, party_size: 5 } });
  const both = await Promise.all(
    [1, 2].map(() => call("POST", "/api/reservations", { ...c, body })),
  );
  assert.deepEqual(both.map((r) => r.status).sort(), [201, 409]);
  assert.equal(both.find((r) => r.status === 409).data.code, "table_taken");
  const mine = await ok("GET", "/api/me/reservations", { token: s.customer });
  const r = mine.find((x) => x.table_label === table.label);
  const path = `/api/reservations/${r.reservation_id}/status`;
  const a = { token: s.fogon, tenant: F };
  await denied(422, "PUT", path, { ...a, body: { status: "completed" } });
  await ok("PUT", path, { ...a, body: { status: "cancelled" } });
  const far = new Date(Date.now() + 200 * 864e5).toISOString().slice(0, 10);
  assert.equal((await ok("GET", `/api/reservations/availability?date=${far}`, c)).slots.length, 0);
});

step("premios: sumar, canjear y no repetir", async () => {
  const c = { token: s.customer, tenant: F };
  const a = { token: s.fogon, tenant: F };
  // El pedido pagado suma solo, y una vez.
  const card = await until(
    () => ok("GET", "/api/loyalty/card", c).then((x) => x.balance > 0 && x),
    "el pedido pagado sumó una estrella",
  );
  assert.equal(card.balance, 1);
  assert.equal((await ok("GET", "/api/loyalty/card", c)).balance, 1);
  const code = (reward_id) => ok("POST", "/api/loyalty/code", { ...c, body: { reward_id } }, 201);
  const reward = card.program.rewards[0];
  await denied(409, "POST", "/api/loyalty/code", { ...c, body: { reward_id: reward.reward_id } });
  const visit = await code(null);
  const read = await ok("GET", `/api/loyalty/codes/${visit.code}`, a);
  assert.ok(read.already_earned, "avisa que el pedido ya sumó");
  await denied(404, "GET", `/api/loyalty/codes/${visit.code}`, { token: s.tamal, tenant: T });
  await denied(403, "POST", `/api/loyalty/codes/${visit.code}/use`, { ...c, body: {} });
  const used = await Promise.all(
    [1, 2, 3].map(() => call("POST", `/api/loyalty/codes/${visit.code}/use`, { ...a, body: {} })),
  );
  assert.equal(used.filter((r) => r.status === 200).length, 1, "un código sirve una vez");
  const me = (await ok("GET", "/api/loyalty/members", a)).find((m) => m.balance === 2);
  const adjust = `/api/loyalty/members/${me.customer_id}/adjust`;
  await denied(422, "POST", adjust, { ...a, body: { delta: -9, detail: "De más" } });
  await ok("POST", adjust, { ...a, body: { delta: reward.cost - 2, detail: "Prueba" } });
  const redeem = await code(reward.reward_id);
  const phone = await waitEvent("/api/loyalty/stream", c, "changed");
  const done = await ok("POST", `/api/loyalty/codes/${redeem.code}/use`, { ...a, body: {} });
  await phone.done;
  assert.deepEqual([done.balance, done.reward_name], [0, reward.name]);
  const passport = await ok("GET", "/api/me/loyalty", { token: s.customer });
  assert.ok(passport.find((x) => x.tenant_id === F)?.goal);
  assert.equal((await ok("GET", "/api/loyalty/summary", a)).days, 30);
});

step("salón: la cuenta de la mesa, entre varios pedidos", async () => {
  const a = { token: s.fogon, tenant: F };
  const d = s.dispatch;
  const c = { token: s.customer, tenant: F };
  const staff = async (job) => {
    const body = {
      email: `equipo-${job}-${run}@prueba.test`,
      password: `clave-${run}-larga`,
      name: job,
      job,
    };
    await ok("POST", `/api/tenants/${F}/staff`, { ...a, body }, 201);
    return { token: await login(body.email, body.password), tenant: F };
  };
  s.floor = await staff("salon");
  s.host = await staff("recepcion");
  s.cook = await staff("cocina");

  const dish = (await ok("GET", "/api/catalog/menu", a))
    .flatMap((x) => x.products)
    .find((p) => p.price && !p.options.length);
  const label = `M${run}`.slice(0, 20);
  const take = (who, quantity, extra = {}) =>
    ok(
      "POST",
      "/api/orders",
      {
        ...who,
        body: {
          notes: "",
          mode: "dine_in",
          table_label: label,
          items: [{ product_id: dish.product_id, quantity }],
          ...extra,
        },
      },
      201,
    );
  const cents = (n) => Math.round(n * 100);
  const one = await take(s.floor, 3);
  assert.equal(one.from_app, false);
  assert.equal(one.total, dish.price * 3);

  // El cliente trae cupón y factura, y llama desde su mesa. Una cédula mal escrita no pasa.
  const invoice = { id_number: "1710034065", name: "Ana Paz", email: "ana@correo.test" };
  const input = { product_id: dish.product_id, quantity: 1 };
  await denied(422, "POST", "/api/orders", {
    ...c,
    body: {
      notes: "",
      mode: "dine_in",
      items: [input],
      invoice: { ...invoice, id_number: "1710034064" },
    },
  });
  const two = await take(c, 1, { coupon: " brasa-10 ", invoice });
  assert.deepEqual([two.coupon, two.invoice, two.from_app], ["BRASA-10", invoice, true]);
  const bill = { ...c, body: { kind: "bill" } };
  assert.equal((await ok("POST", `/api/orders/mine/${two.order_id}/call`, bill)).call, "bill");
  await denied(422, "POST", `/api/orders/mine/${two.order_id}/call`, { ...c, body: { kind: "x" } });
  await denied(404, "POST", `/api/orders/mine/${one.order_id}/call`, bill);
  assert.equal((await ok("PUT", `/api/orders/${two.order_id}/attend`, s.floor)).call, null);
  await ok("POST", `/api/orders/mine/${two.order_id}/call`, bill);

  // Corregir: se quita, no se agrega, y no se queda vacío.
  const items = (quantity) => ({ items: [{ item_id: one.items[0].item_id, quantity }] });
  await denied(422, "PUT", `/api/orders/${one.order_id}/items`, { ...s.floor, body: items(4) });
  await denied(409, "PUT", `/api/orders/${one.order_id}/items`, { ...s.floor, body: items(0) });
  const less = await ok("PUT", `/api/orders/${one.order_id}/items`, { ...s.floor, body: items(2) });
  assert.equal(cents(less.total), cents(dish.price) * 2);

  // El descuento se reparte entre los pedidos. El mesero no lo pone, y dice por qué.
  const order_ids = [one.order_id, two.order_id];
  const amount = dish.price * 2 + 0.5;
  const discount = { order_ids, amount, reason: "Cupón BRASA-10" };
  await denied(403, "POST", "/api/orders/discount", { ...s.floor, body: discount });
  await denied(422, "POST", "/api/orders/discount", { ...d, body: { ...discount, reason: "" } });
  await denied(422, "POST", "/api/orders/discount", { ...d, body: { ...discount, amount: 9999 } });
  const cut = await ok("POST", "/api/orders/discount", { ...d, body: discount });
  assert.deepEqual(
    cut.map((o) => cents(o.total)),
    [0, cents(dish.price) - 50],
  );

  // Un cupón ya dice cuánto vale: el mesero sí lo aplica, y quitarlo lo devuelve. El 2 × 1 no.
  const now = Date.now();
  const promo = (kind, discount_value, code) =>
    ok(
      "POST",
      "/api/promos",
      {
        ...a,
        body: {
          title: `Cupón ${code}`,
          description: "",
          kind,
          discount_value,
          coupon_code: code,
          coupon_limit: 1,
          starts_at: new Date(now - 6e4).toISOString(),
          ends_at: new Date(now + 36e5).toISOString(),
          is_active: true,
          animation: "fade",
        },
      },
      201,
    );
  const half = await promo("percentage", 50, `C-${run}`.toUpperCase());
  const pair = await promo("two_for_one", null, `D-${run}`.toUpperCase());
  const claim = { promotion_id: half.promotion_id };
  const mineNow = await ok("POST", "/api/orders/coupons/mine", { ...c, body: claim });
  const again = await ok("POST", "/api/orders/coupons/mine", { ...c, body: claim });
  assert.equal(again.coupon_id, mineNow.coupon_id, "reclamarlo otra vez no da otro");
  await denied(403, "POST", "/api/orders/coupons/mine", { ...s.floor, body: claim });
  await denied(403, "GET", "/api/orders/coupons/summary", s.floor);
  const use = { order_ids, promotion_id: half.promotion_id };
  await denied(403, "POST", "/api/orders/coupons/apply", { ...s.host, body: use });
  await denied(409, "POST", "/api/orders/coupons/apply", { ...s.floor, body: use });
  await ok("POST", "/api/orders/discount", { ...d, body: { order_ids, amount: 0, reason: "" } });
  const off = await ok("POST", "/api/orders/coupons/apply", { ...s.floor, body: use });
  assert.equal(
    off.reduce((n, o) => n + cents(o.total), 0),
    off.reduce((n, o) => n + cents(o.total + o.discount), 0) -
      Math.round((cents(dish.price) * 3) / 2),
  );
  // Corregir un pedido suelta el cupón: su valor era el de la cuenta anterior.
  const fixed = await ok("PUT", `/api/orders/${one.order_id}/items`, {
    ...s.floor,
    body: items(1),
  });
  assert.deepEqual([fixed.discount, fixed.coupon_applied], [0, false]);
  const redo = await ok("POST", "/api/orders/coupons/apply", { ...s.floor, body: use });
  assert.equal(
    redo.reduce((n, o) => n + cents(o.discount), 0),
    cents(dish.price),
  );
  const back = await ok("POST", "/api/orders/coupons/remove", { ...s.floor, body: { order_ids } });
  assert.ok(back.every((o) => o.discount === 0 && !o.coupon_applied));
  const free = await ok("GET", `/api/orders/coupons?orders=${order_ids}`, s.host);
  assert.ok(free.some((x) => x.coupon_id === mineNow.coupon_id));
  await denied(403, "POST", "/api/orders/coupons/apply", {
    ...s.floor,
    body: { order_ids, promotion_id: pair.promotion_id, amount: 1 },
  });
  for (const p of [half, pair]) await ok("DELETE", `/api/promos/${p.promotion_id}`, a, 204);
  await denied(409, "POST", "/api/orders/coupons/apply", { ...s.floor, body: use });
  const last = { ...discount, amount: dish.price + 0.5 };
  await ok("POST", "/api/orders/discount", { ...d, body: last });

  // Mudar de mesa y cobrar todo junto: o entra todo, o nada.
  await ok("POST", "/api/orders/move", { ...s.floor, body: { order_ids, table_label: "Terraza" } });
  const charge = { ...s.floor, body: { order_ids, payment_method: "transfer" } };
  await denied(409, "POST", "/api/orders/charge", charge);
  await ok("PUT", `/api/orders/${two.order_id}/status`, {
    ...s.floor,
    body: { status: "confirmed" },
  });
  await denied(403, "POST", "/api/orders/charge", { ...s.host, body: charge.body });
  await denied(404, "POST", "/api/orders/charge", { ...charge, token: s.tamal, tenant: T });
  const twice = await Promise.all([
    call("POST", "/api/orders/charge", charge),
    call("POST", "/api/orders/charge", {
      ...charge,
      body: { ...charge.body, payment_method: "cash" },
    }),
  ]);
  assert.deepEqual(twice.map((r) => r.status).sort(), [200, 409], "la mesa se cobra una sola vez");
  const mine = (await ok("GET", "/api/orders/mine", c)).find((o) => o.order_id === two.order_id);
  assert.deepEqual([mine.status, mine.call, mine.table_label], ["paid", null, "Terraza"]);
  await denied(409, "POST", "/api/orders/discount", { ...d, body: discount });

  // Cancelar deja el motivo, y todo queda en la bitácora con su autor.
  const three = await take(s.floor, 1);
  await ok("PUT", `/api/orders/${three.order_id}/status`, {
    ...s.floor,
    body: { status: "cancelled", cancel_reason: "El cliente se fue" },
  });
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Guayaquil" });
  const report = await ok("GET", `/api/orders/day?day=${today}`, a);
  assert.equal(report.cancelled[0].reason, "El cliente se fue");
  assert.equal(report.cancelled[0].actor, "salon (Salón)");
  assert.equal(cents(report.sales), cents(report.cash + report.card + report.qr + report.transfer));
  assert.ok(report.discounts >= amount);
  await denied(403, "GET", `/api/orders/day?day=${today}`, d);
  for (const id of order_ids) {
    for (const kitchen_status of ["preparing", "ready", "delivered"])
      await ok("PUT", `/api/orders/${id}/kitchen`, { ...s.cook, body: { kitchen_status } });
  }
  await denied(403, "PUT", `/api/orders/${one.order_id}/kitchen`, {
    ...s.host,
    body: { kitchen_status: "ready" },
  });
  const entry = (await ok("GET", `/api/orders/log?from=${today}&to=${today}`, a)).find(
    (o) => o.order_id === one.order_id,
  );
  const said = Object.fromEntries(entry.steps.map((x) => [x.step, x.detail]));
  assert.equal(said.edited, `Quitó 1 × ${dish.name}`);
  assert.equal(said.moved, `De ${label} a Terraza`);
  assert.match(said.discounted, /Cupón BRASA-10$/);
});

step("tandas de cupones impresos, de la agencia y de un negocio", async () => {
  const sup = { token: s.super };
  const a = { token: s.fogon, tenant: F };
  const find = async (who) =>
    (await ok("GET", "/api/catalog/menu", who))
      .flatMap((x) => x.products)
      .find((p) => p.price && !p.options.length);
  const dish = await find(a);
  const tamal = await find({ token: s.tamal, tenant: T });
  const offer = (tenant_id, p, quantity, extra = {}) => ({
    tenant_id,
    kind: "percentage",
    discount_value: 20,
    product_ids: [p.product_id],
    product_name: p.name,
    quantity,
    ...extra,
  });
  const body = {
    title: `Tanda ${run}`,
    ends_at: new Date(Date.now() + 864e5).toISOString(),
    cards: 4,
    offers: [offer(F, dish, 4), offer(T, tamal, 2)],
  };
  const url = "/api/coupon-batches";
  await denied(403, "POST", url, { ...a, body });
  await denied(422, "POST", url, { ...sup, body: { ...body, cards: 3 } });
  await denied(422, "POST", url, { ...sup, body: { ...body, cards: 7 } });
  const b = await ok("POST", url, { ...sup, body });
  assert.deepEqual([b.cards, b.claimed, b.offers.length], [4, 0, 2]);
  assert.equal(b.offers[0].title, `20 % menos en 1 ${dish.name}`);
  const cards = await ok("GET", `${url}/${b.batch_id}/cards`, sup);
  assert.equal(new Set(cards.map((c) => c.code)).size, 4, "cada papel tiene su código");
  const both = cards.filter((c) => c.offer_ids.length === 2);
  assert.equal(both.length, 2);

  // El negocio ve cómo va lo suyo; ni los códigos ni lo de los demás. Y no ofrece por otro.
  const own = "/api/orders/coupons/batches";
  const seen = (await ok("GET", own, a)).find((x) => x.batch_id === b.batch_id);
  assert.deepEqual([seen.agency, seen.offers.map((o) => o.tenant_id)], [true, [F]]);
  await denied(404, "GET", `${own}/${b.batch_id}/cards`, a);
  await denied(404, "POST", `${own}/${b.batch_id}/cancel`, a);
  await denied(403, "POST", own, { ...a, body });
  await denied(403, "GET", own, s.floor);

  // Lo que se ve al escanear, sin cuenta. Guardarlo dos veces no da más, y en otra cuenta no entra.
  const [one, two] = both.map((c) => c.code);
  const shown = await ok(
    "GET",
    `/api/public/cards/${one.slice(0, 5)}-${one.slice(5).toLowerCase()}`,
  );
  assert.deepEqual([shown.state, shown.offers.length], ["free", 2]);
  await denied(404, "GET", "/api/public/cards/2222222222");
  const me = { token: s.customer };
  await denied(401, "POST", `/api/me/cards/${one}`);
  assert.equal((await ok("POST", `/api/me/cards/${one}`, me)).length, 2);
  assert.equal((await ok("POST", `/api/me/cards/${one}`, me)).length, 2);
  assert.equal((await ok("GET", `/api/public/cards/${one}`)).state, "claimed");
  await denied(409, "POST", `/api/me/cards/${two}`, me);
  const net = await ok("GET", "/api/me/coupons", me);
  assert.equal(net.filter((c) => c.offer_id).length, 2);

  // En la cuenta: solo si está el plato, en un solo plato, y una vez por persona.
  const take = (who, product_id, quantity) =>
    ok(
      "POST",
      "/api/orders",
      { ...who, body: { notes: "", mode: "pickup", items: [{ product_id, quantity }] } },
      201,
    );
  const cents = (n) => Math.round(n * 100);
  const fee = b.offers[0].offer_id;
  const use = (o, extra = {}) => ({
    ...s.floor,
    body: { order_ids: [o.order_id], offer_id: fee, ...extra },
  });
  const apply = "/api/orders/coupons/apply";
  const first = await take({ ...me, tenant: F }, dish.product_id, 3);
  const free = await ok("GET", `/api/orders/coupons?orders=${first.order_id}`, s.floor);
  assert.ok(free.some((c) => c.offer_id === fee && c.product_ids.includes(dish.product_id)));
  const [cut] = await ok("POST", apply, use(first));
  assert.equal(cents(cut.discount), Math.round(cents(dish.price) * 0.2), "vale para un solo plato");
  const second = await take({ ...me, tenant: F }, dish.product_id, 1);
  await denied(409, "POST", apply, use(second));

  // Con el papel y sin la app: se lee en la caja, vale una vez, y cancelar el pedido lo devuelve.
  const walk = await take(s.floor, dish.product_id, 1);
  await denied(409, "POST", apply, use(walk));
  const read = await ok("GET", `/api/orders/coupons/cards/${two}`, s.floor);
  assert.deepEqual(
    read.offers.map((o) => o.tenant_id),
    [F],
    "lee solo lo de su negocio",
  );
  const [off] = await ok("POST", apply, use(walk, { card: two }));
  assert.ok(off.coupon_applied);
  const next = await take(s.floor, dish.product_id, 1);
  await denied(409, "POST", apply, use(next, { card: two }));
  await ok("PUT", `/api/orders/${walk.order_id}/status`, {
    ...s.floor,
    body: { status: "cancelled", cancel_reason: "Prueba" },
  });
  await ok("POST", apply, use(next, { card: two }));

  // Anular: lo que nadie guardó deja de valer.
  const last = cards.find((c) => c.offer_ids.length === 1).code;
  assert.equal((await ok("POST", `${url}/${b.batch_id}/cancel`, sup)).cancelled, true);
  await denied(409, "POST", `/api/me/cards/${last}`, me);
  for (const o of [first, second, next])
    await ok("PUT", `/api/orders/${o.order_id}/status`, {
      ...s.floor,
      body: { status: "cancelled", cancel_reason: "Prueba" },
    });
  // Un negocio, para sí mismo.
  const mine = await ok("POST", own, {
    ...a,
    body: { ...body, cards: 2, offers: [offer(F, dish, 2)] },
  });
  assert.equal((await ok("GET", `${own}/${mine.batch_id}/cards`, a)).length, 2);
  await ok("POST", `${own}/${mine.batch_id}/cancel`, a);
});

step("caja: se cuenta a ciegas y la gerencia ve la diferencia", async () => {
  const a = { token: s.fogon, tenant: F };
  const d = s.dispatch;
  const open = (await ok("GET", "/api/orders/cash", a)).shift;
  if (open) await ok("POST", "/api/orders/cash/close", { ...a, body: { counted: 0, note: "" } });
  const post = (path, body, who = d) => ok("POST", `/api/orders/cash/${path}`, { ...who, body });
  await denied(409, "POST", "/api/orders/cash/movements", {
    ...d,
    body: { kind: "out", amount: 1, reason: "Hielo" },
  });
  await denied(403, "GET", "/api/orders/cash", s.floor);
  const started = (await post("open", { opening: 20 })).shift;
  assert.deepEqual(
    [started.expected, started.takings],
    [null, null],
    "el equipo no ve lo esperado",
  );
  await denied(409, "POST", "/api/orders/cash/open", { ...d, body: { opening: 5 } });
  await post("movements", { kind: "out", amount: 3.25, reason: "Hielo" });
  await post("movements", { kind: "in", amount: 1, reason: "Monedas" });
  const dish = (await ok("GET", "/api/catalog/menu", a))
    .flatMap((x) => x.products)
    .find((p) => p.price && !p.options.length);
  for (const payment_method of ["cash", "card"]) {
    const body = {
      notes: "",
      mode: "pickup",
      items: [{ product_id: dish.product_id, quantity: 1 }],
    };
    const { order_id } = await ok("POST", "/api/orders", { ...d, body }, 201);
    await ok("POST", "/api/orders/charge", {
      ...d,
      body: { order_ids: [order_id], payment_method },
    });
  }
  const cents = (n) => Math.round(n * 100);
  const seen = (await ok("GET", "/api/orders/cash", a)).shift;
  assert.equal(cents(seen.expected), cents(17.75 + dish.price), "solo cuenta el efectivo");
  assert.equal(cents(seen.takings.card), cents(dish.price));
  assert.equal(seen.movements.length, 2);
  // Un pedido cobrado no se vuelve a cobrar de otra forma, ni se cancela.
  const [last_paid] = (await ok("GET", "/api/orders", d)).filter((o) => o.status === "paid");
  for (const body of [
    { status: "paid", payment_method: "card" },
    { status: "paid" },
    { status: "cancelled" },
  ])
    await denied(409, "PUT", `/api/orders/${last_paid.order_id}/status`, { ...d, body });
  const closed = (await post("close", { counted: 17.75, note: "Faltó un vuelto" })).shift;
  assert.equal(closed.expected, null);
  const [last] = await ok("GET", "/api/orders/cash/history", a);
  assert.equal(last.shift_id, started.shift_id);
  assert.equal(cents(last.counted - last.expected), -cents(dish.price), "lo que falta");
  assert.equal(last.closed_by, "Despacho (Despachos)");
  await denied(403, "GET", "/api/orders/cash/history", d);
  assert.equal((await ok("GET", "/api/orders/cash", a)).shift, null);

  // Cobros y gastos justo cuando se cierra: cada uno queda antes o después, nunca en medio.
  for (let round = 0; round < 4; round++) {
    await post("open", { opening: 0 });
    const ids = [];
    for (let i = 0; i < 5; i++) {
      const body = {
        notes: "",
        mode: "pickup",
        items: [{ product_id: dish.product_id, quantity: 1 }],
      };
      ids.push((await ok("POST", "/api/orders", { ...d, body }, 201)).order_id);
    }
    const results = await Promise.all([
      ...ids.map((id) =>
        call("POST", "/api/orders/charge", {
          ...d,
          body: { order_ids: [id], payment_method: "cash" },
        }),
      ),
      call("POST", "/api/orders/cash/close", { ...d, body: { counted: 0, note: "" } }),
      call("POST", "/api/orders/cash/movements", {
        ...d,
        body: { kind: "in", amount: 7, reason: "Monedas" },
      }),
    ]);
    assert.ok(results.slice(0, 6).every((r) => r.status === 200));
    assert.ok([200, 409].includes(results[6].status), "o entra antes, o la caja ya cerró");
    const [shift] = await ok("GET", "/api/orders/cash/history", a);
    const moved = shift.movements.reduce((sum, m) => sum + m.amount, 0);
    assert.equal(
      cents(shift.expected),
      cents(shift.takings.cash + moved),
      "el cierre cuadra consigo mismo",
    );
  }
});

step("recepción sienta, la cocina marca lo agotado y la gerencia lee opiniones", async () => {
  const a = { token: s.fogon, tenant: F };
  const c = { token: s.customer, tenant: F };
  const areas = await ok("GET", "/api/reservations/areas", s.host);
  const area = areas.find((x) => x.tables.length) ?? areas[0];
  const seat = {
    area_id: area.area_id,
    label: `W${run}`,
    seats: 4,
    yaw: null,
    pitch: null,
    is_active: true,
  };
  const { table_id } = await ok("POST", "/api/reservations/tables", { ...a, body: seat }, 201);
  const walkIn = { table_id, party_size: 3 };
  await denied(403, "POST", "/api/reservations/walk-in", { ...s.dispatch, body: walkIn });
  await denied(403, "POST", "/api/reservations/walk-in", { ...c, body: walkIn });
  const seated = await ok("POST", "/api/reservations/walk-in", { ...s.host, body: walkIn }, 201);
  assert.deepEqual([seated.status, seated.table_id], ["seated", table_id]);
  await denied(409, "POST", "/api/reservations/walk-in", { ...s.host, body: walkIn });
  const taken = (await ok("GET", "/api/reservations/now", c)).taken_tables;
  assert.ok(!taken.includes(table_id), "quien está sentado ahí puede pedir desde su celular");
  const busy = (await ok("GET", "/api/reservations/now", s.dispatch)).taken_tables;
  assert.ok(busy.includes(table_id), "despacho la ve tomada, aunque no tenga cuenta de cliente");
  // Despacho ve las mesas para elegir una, pero no quién reservó.
  assert.ok((await ok("GET", "/api/reservations/areas", s.dispatch)).length);
  await denied(403, "GET", "/api/reservations", s.dispatch);
  const done = { body: { status: "completed" } };
  await denied(403, "PUT", `/api/reservations/${seated.reservation_id}/status`, {
    ...s.dispatch,
    ...done,
  });
  await ok("PUT", `/api/reservations/${seated.reservation_id}/status`, { ...s.host, ...done });
  await ok("DELETE", `/api/reservations/tables/${table_id}`, a, 204);
  await denied(403, "POST", "/api/orders", {
    ...s.host,
    body: { notes: "", mode: "pickup", items: [{ product_id: s.steak.product_id, quantity: 1 }] },
  });

  const stock = (id, body, who = s.cook) =>
    ok("PUT", `/api/catalog/products/${id}/stock`, { ...who, body });
  const { product_id } = (await ok("GET", "/api/catalog/stock", s.cook)).find(
    (p) => p.is_available,
  );
  const listed = async () =>
    (await ok("GET", "/api/catalog/menu", c))
      .flatMap((x) => x.products)
      .find((p) => p.product_id === product_id);
  const out = await stock(product_id, { available: false });
  assert.equal(await listed(), undefined, "lo agotado sale de la carta");
  assert.ok(Date.now() - Date.parse(out.sold_out_at) < 60_000);
  assert.equal(out.ask, false, "recién se agotó: todavía no se pregunta");
  for (const ask of ["later", "never"])
    assert.equal((await stock(product_id, { available: false, ask })).ask, false);
  await denied(422, "PUT", `/api/catalog/products/${product_id}/stock`, {
    ...s.cook,
    body: { available: false, ask: "x" },
  });
  assert.equal((await stock(product_id, { available: true })).sold_out_at, null);
  assert.ok(await listed(), "vuelve a la carta");
  await denied(403, "PUT", `/api/catalog/products/${product_id}/stock`, {
    ...c,
    body: { available: false },
  });

  await ok("PUT", "/api/orders/mine/ratings", {
    ...c,
    body: { product_id: null, stars: 2, comment: ` Demoró, ${run} ` },
  });
  // Cambiar las estrellas no borra lo escrito.
  await ok("PUT", "/api/orders/mine/ratings", { ...c, body: { product_id: null, stars: 4 } });
  const reviews = await ok("GET", "/api/orders/reviews", a);
  const mine = reviews.comments.find((x) => x.comment === `Demoró, ${run}`);
  assert.deepEqual(
    Object.keys(mine).sort(),
    ["at", "comment", "stars"],
    "no dice quién lo escribió",
  );
  assert.equal(mine.stars, 4);
  assert.equal(
    reviews.stars.reduce((x, y) => x + y),
    reviews.count,
  );
  for (const who of [s.dispatch, s.floor, c]) await denied(403, "GET", "/api/orders/reviews", who);
});

step("locales: cada uno con su menú, sus mesas y sus pedidos", async () => {
  const c = { token: s.customer, tenant: F };
  const a = { token: s.fogon, tenant: F };
  const place = await ok(
    "POST",
    `/api/tenants/${F}/locations`,
    {
      token: s.fogon,
      body: {
        name: `Local ${run}`,
        address: "Prueba",
        phone: null,
        latitude: -4.01,
        longitude: -79.2,
        opening_hours: {},
      },
    },
    201,
  );
  const location_id = place.location_id;
  const detail = await ok("GET", `/api/tenants/${F}`, { token: s.fogon });
  assert.ok(detail.locations.some((l) => l.location_id === location_id));

  // El local nuevo empieza sin menú. Copiado el del principal, cada uno sigue por su cuenta.
  const products = (at = "") => ok("GET", `/api/catalog/products${at}`, a);
  const there = `?location=${location_id}`;
  const copy = (from, to, replace = false) => ({ ...a, body: { from, to, replace } });
  assert.deepEqual(await products(there), []);
  await denied(409, "POST", "/api/catalog/copy", copy(location_id, null, true));
  await denied(422, "POST", "/api/catalog/copy", copy(null, null));
  await denied(403, "POST", "/api/catalog/copy", {
    ...s.cook,
    body: { from: null, to: location_id, replace: false },
  });
  const all = await products();
  assert.equal(
    (await ok("POST", "/api/catalog/copy", copy(null, location_id))).products,
    all.length,
  );
  assert.equal(
    (await ok("POST", "/api/catalog/copy", copy(null, location_id))).products,
    0,
    "no repite",
  );
  // El mismo local escrito de otra forma: copiarlo sobre sí mismo sería borrarlo.
  const same = copy(location_id, location_id.toUpperCase(), true);
  await denied(422, "POST", "/api/catalog/copy", same);
  assert.equal((await products(there)).length, all.length, "el menú sigue entero");
  const dish = all.find((p) => p.price && p.is_available && !p.options.length);
  const { product_id } = dish;
  const twin = (await products(there)).find((p) => p.name === dish.name);
  assert.deepEqual([twin.price, twin.location_id], [dish.price, location_id]);
  await ok("DELETE", `/api/catalog/products/${twin.product_id}`, a, 204);
  assert.ok(
    (await products()).some((p) => p.product_id === product_id),
    "el principal lo conserva",
  );
  const order = (extra) => ({
    ...c,
    body: { notes: "", mode: "pickup", items: [{ product_id, quantity: 1 }], ...extra },
  });
  await denied(409, "POST", "/api/orders", order({ location_id }));
  await denied(409, "POST", "/api/orders", order({ location_id: crypto.randomUUID() }));
  const here = await ok("POST", "/api/orders", order({}), 201);
  assert.deepEqual([here.location_id, here.location_name], [null, "Local principal"]);
  await ok("POST", `/api/orders/mine/${here.order_id}/cancel`, c);
  const copied = await ok("POST", "/api/catalog/copy", copy(null, location_id, true));
  assert.equal(copied.products, all.length, "reemplazar deja una copia completa");
  const local = (await products(there)).find((p) => p.name === dish.name).product_id;
  const atPlace = { location_id, items: [{ product_id: local, quantity: 1 }] };

  // La misma mesa puede existir en los dos locales, y no se mezclan.
  const label = (await ok("GET", "/api/reservations/areas", a)).flatMap((x) => x.tables)[0].label;
  const area = await ok(
    "POST",
    "/api/reservations/areas",
    { ...a, body: { name: `Zona ${run}`, panorama_url: null, location_id } },
    201,
  );
  const seat = { area_id: area.area_id, label, seats: 4, yaw: null, pitch: null, is_active: true };
  const table = await ok("POST", "/api/reservations/tables", { ...a, body: seat }, 201);
  await denied(409, "POST", "/api/reservations/tables", { ...a, body: seat });

  let slot;
  for (let d = 10; d < 18 && !slot; d++) {
    const date = new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);
    const day = await ok(
      "GET",
      `/api/reservations/availability?date=${date}&location=${location_id}`,
      c,
    );
    slot = day.slots.find((x) => x.available >= 2);
  }
  const book = { reserved_for: slot.starts_at, party_size: 2, notes: "", table_id: table.table_id };
  await denied(404, "POST", "/api/reservations", { ...c, body: book });
  const r = await ok("POST", "/api/reservations", { ...c, body: { ...book, location_id } }, 201);
  assert.equal(r.location_name, `Local ${run}`);

  // El pedido para una reserva toma su local, su mesa y su hora. Solo la propia.
  const other = await customer(F, `ajena-${run}@prueba.test`);
  const joined = order({ ...atPlace, location_id: undefined, reservation_id: r.reservation_id });
  await denied(409, "POST", "/api/orders", { ...joined, token: other });
  const o = await ok("POST", "/api/orders", joined, 201);
  assert.deepEqual(
    [o.mode, o.location_id, o.table_label, Date.parse(o.scheduled_for)],
    ["dine_in", location_id, label, Date.parse(r.reserved_for)],
  );
  const confirmed = await ok("PUT", `/api/orders/${o.order_id}/status`, {
    ...a,
    body: { status: "confirmed" },
  });
  assert.equal(Date.parse(confirmed.ready_by), Date.parse(r.reserved_for), "listo a esa hora");
  const inUse = (q) => ok("GET", `/api/orders/tables${q}`, c).then((x) => x.tables);
  assert.ok(!(await inUse(`?location=${location_id}`)).includes(label), "todavía no llega");

  // Con su QR, el negocio ve la reserva y el pedido de esa persona, y de nadie más.
  const pass = await ok("POST", "/api/me/loyalty/code", { token: s.customer }, 201);
  const who = (await ok("GET", `/api/loyalty/codes/${pass.code}`, a)).customer_id;
  const booked = await ok("GET", `/api/reservations?customer=${who}`, a);
  assert.ok(booked.some((x) => x.reservation_id === r.reservation_id));
  assert.ok(booked.every((x) => x.customer_name === r.customer_name));
  const orders = await ok("GET", `/api/orders?customer=${who}`, a);
  assert.ok(orders.some((x) => x.order_id === o.order_id));
  await denied(403, "GET", `/api/reservations?customer=${who}`, c);

  await ok("PUT", `/api/orders/${o.order_id}/status`, { ...a, body: { status: "cancelled" } });
  await ok("PUT", `/api/reservations/${r.reservation_id}/status`, {
    ...a,
    body: { status: "cancelled" },
  });
  // Al cerrar un local se van sus mesas; el historial conserva su nombre.
  await ok("DELETE", `/api/tenants/${F}/locations/${location_id}`, { token: s.fogon }, 204);
  const areas = await ok("GET", "/api/reservations/areas", a);
  assert.ok(!areas.some((x) => x.area_id === area.area_id));
  const mine = await ok("GET", "/api/orders/mine", c);
  assert.equal(mine.find((x) => x.order_id === o.order_id).location_name, `Local ${run}`);
});

step("equipo por local: la base no le enseña los demás", async () => {
  const a = { token: s.fogon, tenant: F };
  const c = { token: s.customer, tenant: F };
  const { location_id } = await ok(
    "POST",
    `/api/tenants/${F}/locations`,
    {
      ...a,
      body: {
        name: `Equipo ${run}`,
        address: "",
        phone: null,
        latitude: null,
        longitude: null,
        opening_hours: {},
      },
    },
    201,
  );
  await ok("POST", "/api/catalog/copy", {
    ...a,
    body: { from: null, to: location_id, replace: false },
  });
  const area = { name: `Sala ${run}`, panorama_url: null, location_id };
  await ok("POST", "/api/reservations/areas", { ...a, body: area }, 201);
  const person = {
    email: `rota-${run}@prueba.test`,
    password: `clave-${run}-larga`,
    name: "Rota",
    job: "despacho",
    places: [location_id],
  };
  const staff = `/api/tenants/${F}/staff`;
  await denied(422, "POST", staff, { ...a, body: { ...person, places: [crypto.randomUUID()] } });
  const { user_id } = await ok("POST", staff, { ...a, body: person }, 201);
  const enter = async () => ({ token: await login(person.email, person.password), tenant: F });
  let w = await enter();

  const menu = (at) =>
    ok("GET", `/api/catalog/menu${at}`, a).then((m) => m.flatMap((x) => x.products));
  const pick = (list) => list.find((p) => p.price && !p.options.length).product_id;
  const [mine, main] = [pick(await menu(`?location=${location_id}`)), pick(await menu(""))];
  const take = (who, id, at) => ({
    ...who,
    body: {
      notes: "",
      mode: "pickup",
      location_id: at,
      customer_name: "Prueba",
      items: [{ product_id: id, quantity: 1 }],
    },
  });
  const theirs = await ok("POST", "/api/orders", take(a, main, null), 201);
  const own = await ok("POST", "/api/orders", take(w, mine, location_id), 201);
  assert.equal(own.order_number, theirs.order_number + 1, "la numeración es una sola");
  const no = await call("POST", "/api/orders", take(w, main, null));
  assert.ok(no.status >= 400, "no toma pedidos de otro local");
  const seen = await ok("GET", "/api/orders", w);
  assert.ok(seen.some((o) => o.order_id === own.order_id));
  assert.ok(seen.every((o) => o.location_id === location_id));
  await denied(404, "PUT", `/api/orders/${theirs.order_id}/status`, {
    ...w,
    body: { status: "cancelled" },
  });
  const areas = await ok("GET", "/api/reservations/areas", w);
  assert.deepEqual(
    areas.map((x) => x.location_id),
    [location_id],
  );
  assert.ok(
    (await ok("GET", "/api/catalog/stock?location=all", w)).every(
      (p) => p.location_id === location_id,
    ),
  );
  await denied(404, "PUT", `/api/catalog/products/${main}/stock`, {
    ...w,
    body: { available: false },
  });

  // Tampoco sienta a nadie en una mesa de otro local, ni cambiando una reserva suya.
  const spot = (area_id, n) => ({
    area_id,
    label: `${n}${run}`.slice(0, 20),
    seats: 4,
    yaw: null,
    pitch: null,
    is_active: true,
  });
  const here = await ok(
    "POST",
    "/api/reservations/tables",
    { ...a, body: spot(areas[0].area_id, "R") },
    201,
  );
  const abroad = (await ok("GET", "/api/reservations/areas", a)).find(
    (x) => x.location_id === null,
  );
  const seat = await ok(
    "POST",
    "/api/reservations/walk-in",
    { ...a, body: { table_id: here.table_id, party_size: 2 } },
    201,
  );
  await denied(404, "PUT", `/api/reservations/${seat.reservation_id}/table`, {
    ...a,
    body: { table_id: abroad.tables[0].table_id },
  });
  await ok("PUT", `/api/reservations/${seat.reservation_id}/status`, {
    ...a,
    body: { status: "completed" },
  });

  // Rota al principal: con su próxima entrada ve los dos.
  const change = { name: "Rota", job: "despacho", is_active: true, password: null };
  const moved = await ok("PUT", `${staff}/${user_id}`, {
    ...a,
    body: { ...change, places: ["principal", location_id] },
  });
  assert.equal(moved.places.length, 2);
  assert.equal((await ok("PUT", `${staff}/${user_id}`, { ...a, body: change })).places.length, 2);
  w = await enter();
  assert.ok((await ok("GET", "/api/orders", w)).some((o) => o.order_id === theirs.order_id));

  // Si cierra su único local pasa al principal. Vacío le abriría todos.
  await ok("PUT", `${staff}/${user_id}`, { ...a, body: { ...change, places: [location_id] } });
  for (const o of [own, theirs])
    await ok("PUT", `/api/orders/${o.order_id}/status`, { ...a, body: { status: "cancelled" } });
  await ok("DELETE", `/api/tenants/${F}/locations/${location_id}`, { token: s.fogon }, 204);
  const after = (await ok("GET", staff, a)).find((x) => x.user_id === user_id);
  assert.deepEqual(after.places, ["principal"]);
  assert.deepEqual(await ok("GET", `/api/catalog/products?location=${location_id}`, a), []);
  assert.ok((await ok("GET", "/api/catalog/products", a)).length);
  await ok("PUT", `${staff}/${user_id}`, { ...a, body: { ...change, is_active: false } });
  void c;
});

/** El mismo token, como si se hubiera pedido hace `hours` horas. */
function aged(token, hours) {
  const [head, body] = token.split(".");
  const claims = JSON.parse(Buffer.from(body, "base64url"));
  for (const k of ["iat", "exp"]) claims[k] -= hours * 3600;
  const text = `${head}.${Buffer.from(JSON.stringify(claims)).toString("base64url")}`;
  return `${text}.${createHmac("sha256", env.JWT_SECRET).update(text).digest("base64url")}`;
}

step("turnos: varios puestos, y una sesión que aguanta el celular guardado", async () => {
  const a = { token: s.fogon, tenant: F };
  const person = {
    email: `varios-${run}@prueba.test`,
    password: `clave-${run}-larga`,
    name: "Varios",
    job: "cocina",
    other_jobs: ["recepcion", "cocina", "recepcion"],
  };
  const path = `/api/tenants/${F}/staff`;
  const made = await ok("POST", path, { ...a, body: person }, 201);
  assert.deepEqual(made.other_jobs, ["recepcion"], "sin repetidos ni el principal");
  await denied(422, "POST", path, {
    ...a,
    body: { ...person, email: `x${person.email}`, other_jobs: ["gerencia"] },
  });
  const enter = () =>
    ok("POST", "/api/auth/login", { body: { email: person.email, password: person.password } });
  const first = await enter();
  assert.deepEqual([first.job, first.other_jobs], ["cocina", ["recepcion"]]);
  const w = { token: first.access_token, tenant: F };
  await ok("GET", "/api/reservations", w);
  await denied(403, "GET", "/api/orders/cash", w);
  const change = (body) =>
    ok("PUT", `${path}/${made.user_id}`, {
      ...a,
      body: { name: "Varios", job: "cocina", is_active: true, ...body },
    });
  // Quien no manda los demás puestos no los borra; el que pasa a principal deja de repetirse.
  assert.deepEqual((await change({})).other_jobs, ["recepcion"]);
  assert.deepEqual((await change({ job: "recepcion" })).other_jobs, []);
  await change({ other_jobs: ["despacho"] });

  // Al renovar recibe los puestos de ahora. Un token vencido solo sirve para eso.
  const renew = (token) => call("POST", "/api/auth/refresh", { token });
  const late = aged(first.access_token, 48);
  await denied(401, "GET", "/api/orders", { token: late, tenant: F });
  const back = await renew(late);
  assert.equal(back.status, 200, "dos días guardado y sigue adentro");
  assert.deepEqual(back.data.other_jobs, ["despacho"]);
  await ok("GET", "/api/orders/cash", { token: back.data.access_token, tenant: F });
  assert.equal((await renew(aged(first.access_token, 24 * 9))).status, 401, "más de una semana");
  assert.equal((await renew(aged(s.super, 2))).status, 401, "el superAdmin no");
  assert.equal((await renew(`${late.slice(0, -4)}AAAA`)).status, 401, "con otra firma");
  // Un celular perdido: con otra contraseña, o sin acceso, esa sesión ya no vuelve.
  await sleep(1100);
  await change({ password: `otra-${run}-larga` });
  assert.equal((await renew(back.data.access_token)).status, 401);
  person.password = `otra-${run}-larga`;
  const again = await enter();
  assert.equal((await renew(again.access_token)).status, 200);
  // Si la cambia la propia persona, los demás equipos quedan fuera y este sigue.
  await sleep(1100);
  const mine = await ok("PUT", "/api/auth/password", {
    token: again.access_token,
    body: { current_password: person.password, new_password: `mia-${run}-larga` },
  });
  assert.equal((await renew(again.access_token)).status, 401, "el celular perdido");
  assert.equal((await renew(mine.access_token)).status, 200, "donde la cambió");
  await change({ is_active: false });
  assert.equal((await renew(mine.access_token)).status, 401);
});

step("un envío repetido no se duplica, y un pago se corrige con la caja abierta", async () => {
  const d = s.dispatch;
  const a = { token: s.fogon, tenant: F };
  const c = { token: s.customer, tenant: F };
  const dish = (await ok("GET", "/api/catalog/menu", a))
    .flatMap((x) => x.products)
    .find((p) => p.price && !p.options.length);
  const order = (request_key, extra = {}) => ({
    request_key,
    notes: "",
    mode: "pickup",
    customer_name: `Teléfono ${run}`,
    customer_phone: "+593991112233",
    items: [{ product_id: dish.product_id, quantity: 2 }],
    ...extra,
  });
  const key = randomUUID();
  const sent = await Promise.all(
    [1, 2, 3].map(() => ok("POST", "/api/orders", { ...d, body: order(key) }, 201)),
  );
  assert.equal(new Set(sent.map((o) => o.order_id)).size, 1, "tres envíos, un pedido");
  assert.equal(sent[0].customer_phone, "+593991112233");
  // Aunque el plato se haya agotado entre un intento y otro.
  const stock = `/api/catalog/products/${dish.product_id}/stock`;
  await ok("PUT", stock, { ...a, body: { available: false } });
  const [same] = [await ok("POST", "/api/orders", { ...d, body: order(key) }, 201)];
  assert.equal(same.order_id, sent[0].order_id);
  await ok("PUT", stock, { ...a, body: { available: true } });
  // La clave de otra persona no enseña su pedido.
  const spy = await call("POST", "/api/orders", { ...c, body: order(key) });
  assert.notEqual(spy.data.order_id, sent[0].order_id);
  assert.ok(spy.status === 409, `con la clave ajena: ${spy.status}`);
  await denied(422, "POST", "/api/orders", {
    ...d,
    body: order(randomUUID(), { customer_phone: "099" }),
  });

  const cash = (path, body) => ok("POST", `/api/orders/cash/${path}`, { ...d, body });
  const open = (await ok("GET", "/api/orders/cash", a)).shift;
  if (open) await cash("close", { counted: 0, note: "" });
  await cash("open", { opening: 10 });
  const gas = { request_key: randomUUID(), kind: "out", amount: 3, reason: "Gas" };
  await cash("movements", gas);
  const { shift } = await cash("movements", gas);
  assert.equal(shift.movements.length, 1, "el gas se anotó una vez");
  // Con la misma clave y otro contenido no se contesta que quedó hecho.
  await denied(409, "POST", "/api/orders/cash/movements", { ...d, body: { ...gas, amount: 30 } });
  const more = { items: [{ product_id: dish.product_id, quantity: 5 }] };
  const edited = await call("POST", "/api/orders", { ...d, body: order(key, more) });
  assert.equal(edited.data.code, "already_sent");

  // Mitad y mitad, repartido entre dos pedidos.
  const other = await ok("POST", "/api/orders", { ...d, body: order(randomUUID()) }, 201);
  const ids = [sent[0].order_id, other.order_id];
  const due = sent[0].total + other.total;
  const round = (n) => Math.round(n * 100) / 100;
  const half = round(sent[0].total + 0.5);
  const pay = (payments) =>
    call("POST", "/api/orders/charge", { ...d, body: { order_ids: ids, payments } });
  const short = await pay([
    { method: "cash", amount: half },
    { method: "transfer", amount: round(due - half - 0.01) },
  ]);
  assert.equal(short.status, 422, "falta un centavo");
  const paid = (
    await pay([
      { method: "cash", amount: half },
      { method: "transfer", amount: round(due - half) },
    ])
  ).data;
  assert.deepEqual(
    paid.map((o) => [o.payment_method, o.pay_split]),
    [
      ["cash", null],
      ["mixed", { cash: 0.5, transfer: round(other.total - 0.5) }],
    ],
  );
  const seen = async () => (await ok("GET", "/api/orders/cash", a)).shift;
  assert.equal(round((await seen()).expected), round(10 - 3 + half), "a la caja va el efectivo");
  const fix = (body, who = d) =>
    call("PUT", `/api/orders/${other.order_id}/payment`, { ...who, body });
  assert.equal((await fix({ payment_method: "card" }, s.floor)).status, 403, "el mesero no");
  assert.equal((await fix({ payment_method: "mixed" })).status, 422);
  assert.equal((await fix({ payment_method: "card" })).data.payment_method, "card");
  assert.equal(round((await seen()).expected), round(10 - 3 + sent[0].total));
  await cash("close", { counted: 0, note: "" });
  assert.equal((await fix({ payment_method: "cash" })).status, 409, "la caja ya se contó");
  const day = new Date().toLocaleDateString("en-CA", { timeZone: "America/Guayaquil" });
  for (const id of ids)
    for (const kitchen_status of ["preparing", "ready", "delivered"])
      await ok("PUT", `/api/orders/${id}/kitchen`, { ...d, body: { kitchen_status } });
  const entry = (await ok("GET", `/api/orders/log?from=${day}&to=${day}`, d)).find(
    (o) => o.order_id === other.order_id,
  );
  assert.ok(entry.steps.some((x) => x.step === "payment_fixed" && x.detail.endsWith("a tarjeta")));

  // El cliente cancela lo que nadie confirmó; después, se le dice qué hacer.
  const mine = await ok("POST", "/api/orders", { ...c, body: order(randomUUID()) }, 201);
  const cancel = () => call("POST", `/api/orders/mine/${mine.order_id}/cancel`, c);
  await ok("PUT", `/api/orders/${mine.order_id}/status`, { ...d, body: { status: "confirmed" } });
  assert.equal((await cancel()).data.code, "order_confirmed");
  await ok("PUT", `/api/orders/${mine.order_id}/status`, {
    ...d,
    body: { status: "cancelled", cancel_reason: "Lo pidió" },
  });
  assert.equal((await cancel()).status, 200, "cancelar dos veces no es un error");
});

step("la puerta: lista de espera, cambiar una reserva y deshacer", async () => {
  const f = s.floor;
  const areas = await ok("GET", "/api/reservations/areas", f);
  const main = areas.filter((x) => x.location_id === null).flatMap((x) => x.tables);
  const wait = (extra) => ({ party_size: 2, customer_name: `Espera ${run}`, ...extra });
  const seat = (id, body) => call("PUT", `/api/reservations/${id}/status`, { ...f, body });
  const key = randomUUID();
  const line = { ...wait({ table_id: null, location_id: null }), request_key: key };
  const group = await ok("POST", "/api/reservations/walk-in", { ...f, body: line }, 201);
  const twice = await ok("POST", "/api/reservations/walk-in", { ...f, body: line }, 201);
  assert.deepEqual([group.status, group.table_id], ["waiting", null]);
  assert.equal(twice.reservation_id, group.reservation_id);
  // La primera mesa que de verdad esté libre.
  let table;
  for (const t of main.filter((x) => x.is_active)) {
    const r = await seat(group.reservation_id, { status: "seated", table_id: t.table_id });
    if (r.status === 200) {
      table = t;
      assert.ok(r.data.seated_at && r.data.table_id === t.table_id);
      break;
    }
    assert.equal(r.data.code, "table_taken", JSON.stringify(r.data));
  }
  assert.ok(table, "hay una mesa libre");
  const second = await ok(
    "POST",
    "/api/reservations/walk-in",
    { ...f, body: wait({ table_id: null, location_id: null }) },
    201,
  );
  const clash = await seat(second.reservation_id, { status: "seated", table_id: table.table_id });
  assert.equal(clash.data.code, "table_taken", "no se sienta a nadie encima de otro");
  await ok("PUT", `/api/reservations/${second.reservation_id}/status`, {
    ...f,
    body: { status: "cancelled" },
  });
  assert.equal((await seat(second.reservation_id, { status: "waiting" })).status, 200);
  await seat(second.reservation_id, { status: "cancelled" });
  await seat(group.reservation_id, { status: "completed" });
  assert.equal((await seat(group.reservation_id, { status: "seated" })).status, 200, "deshacer");
  await seat(group.reservation_id, { status: "completed" });

  let day;
  for (let n = 20; n < 28 && !(day?.slots.length > 1); n++) {
    const date = new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
    day = await ok("GET", `/api/reservations/availability?date=${date}`, f);
  }
  const [one, two] = day.slots.filter((x) => x.available >= 3);
  const request_key = randomUUID();
  const book = {
    reserved_for: one.starts_at,
    party_size: 2,
    notes: "",
    customer_name: `Cambia ${run}`,
    customer_phone: "+593991112233",
  };
  const bad = { ...book, customer_phone: "+59399123456" };
  await denied(422, "POST", "/api/reservations", { ...f, body: bad });
  const r = await ok("POST", "/api/reservations", { ...f, body: { ...book, request_key } }, 201);
  const r2 = await ok("POST", "/api/reservations", { ...f, body: { ...book, request_key } }, 201);
  assert.equal(r2.reservation_id, r.reservation_id);
  const five = { ...book, request_key, party_size: 5 };
  assert.equal(
    (await call("POST", "/api/reservations", { ...f, body: five })).data.code,
    "already_sent",
  );
  const moved = await ok("PUT", `/api/reservations/${r.reservation_id}`, {
    ...f,
    body: {
      ...book,
      reserved_for: two.starts_at,
      party_size: 3,
      notes: "Cumpleaños",
      table_id: null,
    },
  });
  assert.deepEqual(
    [Date.parse(moved.reserved_for), moved.party_size, moved.status],
    [Date.parse(two.starts_at), 3, "confirmed"],
  );
  await denied(422, "PUT", `/api/reservations/${r.reservation_id}`, {
    ...f,
    body: { ...book, reserved_for: "2099-01-01T03:07:00Z", table_id: null },
  }).catch(() =>
    denied(409, "PUT", `/api/reservations/${r.reservation_id}`, {
      ...f,
      body: { ...book, reserved_for: "2099-01-01T03:07:00Z", table_id: null },
    }),
  );
  for (const status of ["cancelled", "confirmed", "no_show", "confirmed", "cancelled"])
    assert.equal((await seat(r.reservation_id, { status })).status, 200, status);

  // Turnos cada media hora aunque la mesa se ocupe una hora.
  const a = { token: s.fogon, tenant: F };
  const was = await ok("GET", "/api/reservations/settings", a);
  const put = (body) => ok("PUT", "/api/reservations/settings", { ...a, body });
  await put({ ...was, slot_minutes: 60, start_every: 30 });
  const date = day.date;
  const half = await ok("GET", `/api/reservations/availability?date=${date}`, f);
  const gap = (Date.parse(half.slots[1].starts_at) - Date.parse(half.slots[0].starts_at)) / 6e4;
  assert.equal(gap, 30);
  await put(was);
});

step("mesa compartida: cada quien pide desde su celular, con o sin cuenta", async () => {
  const a = { token: s.fogon, tenant: F };
  const guest = async (name) => {
    const { access_token } = await ok("POST", "/api/auth/guest", { tenant: F, body: { name } });
    return { token: access_token, tenant: F };
  };
  await denied(422, "POST", "/api/auth/guest", { tenant: F, body: { name: " " } });
  const [ana, luis, far] = await Promise.all(["Ana Paz", "Luis", "Eva"].map(guest));
  const dish = (await ok("GET", "/api/catalog/menu", a))
    .flatMap((x) => x.products)
    .find((p) => p.price && !p.options.length);
  const table_label = `C${run}`.slice(0, 20);
  const make = (who, quantity, extra = {}) => ({
    ...who,
    body: {
      notes: "",
      mode: "dine_in",
      table_label,
      items: [{ product_id: dish.product_id, quantity }],
      ...extra,
    },
  });
  const first = await ok("POST", "/api/orders", make(ana, 2), 201);
  assert.deepEqual([first.is_guest, first.customer_name], [true, "Ana Paz"]);
  const second = await ok("POST", "/api/orders", make(luis, 1), 201);
  const third = await ok("POST", "/api/orders", make({ token: s.customer, tenant: F }, 1), 201);
  const away = await ok(
    "POST",
    "/api/orders",
    make(far, 1, { table_label: `D${run}`.slice(0, 20) }),
    201,
  );

  const table = (o, who) => ok("GET", `/api/orders/mine/${o.order_id}/table`, who);
  // Escribir un número de mesa no basta para ver la cuenta de otros: el negocio lo confirma antes.
  assert.deepEqual(
    (await table(first, ana)).people.map((p) => p.mine),
    [true],
  );
  for (const o of [first, second, third, away])
    await ok("PUT", `/api/orders/${o.order_id}/status`, { ...a, body: { status: "confirmed" } });
  const { people } = await table(first, ana);
  assert.deepEqual(people.map((p) => [p.name, p.mine]).slice(0, 2), [
    ["Ana", true],
    ["Luis", false],
  ]);
  assert.equal(people.length, 3);
  assert.equal(people[0].items[0].quantity, 2);
  assert.equal(people[0].due, first.total);
  assert.deepEqual((await table(away, far)).people.length, 1, "otra mesa no se mezcla");
  await denied(404, "GET", `/api/orders/mine/${first.order_id}/table`, far);
  const bill = { kind: "bill", bill_mode: "each" };
  const asked = await ok("POST", `/api/orders/mine/${second.order_id}/call`, {
    ...luis,
    body: bill,
  });
  assert.equal(asked.bill_mode, "each");
  await denied(422, "POST", `/api/orders/mine/${second.order_id}/call`, {
    ...luis,
    body: { ...bill, bill_mode: "x" },
  });

  // Al entrar con su cuenta, lo que pidió como invitado pasa a ella.
  const later = await customer(F, `luego-${run}@prueba.test`);
  const claim = { token: later, tenant: F, body: { guest_token: far.token } };
  await denied(422, "POST", "/api/orders/mine/claim", { ...claim, body: { guest_token: later } });
  await ok("POST", "/api/orders/mine/claim", claim, 204);
  const claimed = await ok("GET", "/api/orders/mine", { token: later, tenant: F });
  assert.deepEqual(
    claimed.map((x) => [x.order_id, x.is_guest]),
    [[away.order_id, false]],
  );
  assert.deepEqual(await ok("GET", "/api/orders/mine", far), []);

  // Sin cuenta solo se pide desde la mesa.
  await denied(
    403,
    "POST",
    "/api/orders",
    make(ana, 1, { mode: "pickup", table_label: undefined }),
  );
  await denied(403, "POST", "/api/reservations", { ...ana, body: {} });
  await denied(403, "GET", "/api/loyalty/mine", ana);
  await denied(403, "GET", "/api/me/orders", { token: ana.token });
  await denied(403, "DELETE", "/api/auth/customer/me", { token: ana.token });
  const offers = await ok("GET", "/api/promos/current", ana);
  assert.ok(
    offers.every((x) => x.coupon_code === null),
    "el cupón es para quien tiene cuenta",
  );
  await denied(403, "GET", "/api/orders", ana);
  const elsewhere = await call("GET", "/api/orders/mine", { ...ana, tenant: T });
  assert.ok(elsewhere.status >= 400, "su sesión vale en un solo negocio");
  const settings = await ok("GET", "/api/orders/settings", a);
  await ok("PUT", "/api/orders/settings", { ...a, body: { ...settings, guests: false } });
  await denied(403, "POST", "/api/orders", make(ana, 1));
  await ok("PUT", "/api/orders/settings", { ...a, body: settings });
  for (const o of [first, second, third, away])
    await ok("PUT", `/api/orders/${o.order_id}/status`, { ...a, body: { status: "cancelled" } });
  await denied(404, "GET", `/api/orders/mine/${first.order_id}/table`, ana);
});

step("un solo código para toda la ruta", async () => {
  const me = { token: s.customer };
  const a = { token: s.fogon, tenant: F };
  const t = { token: s.tamal, tenant: T };
  const pass = () => ok("POST", "/api/me/loyalty/code", me, 201);
  await denied(403, "POST", "/api/me/loyalty/code", { token: s.fogon });
  const first = await pass();
  assert.match(first.code, /^[5-9]\d{5}$/);
  // Lo lee el negocio donde esté la persona, sin que ella elija cuál.
  assert.equal(
    (await ok("GET", `/api/loyalty/codes/${first.code}`, a)).customer_name,
    (await ok("GET", `/api/loyalty/codes/${first.code}`, t)).customer_name,
  );
  await denied(403, "GET", `/api/loyalty/codes/${first.code}`, { ...me, tenant: F });
  const second = await pass();
  await denied(404, "GET", `/api/loyalty/codes/${first.code}`, a);
  const before = (await ok("GET", `/api/loyalty/codes/${second.code}`, a)).balance;
  const used = await Promise.all(
    [a, a, t].map((who) =>
      call("POST", `/api/loyalty/codes/${second.code}/use`, { ...who, body: { amount: 50 } }),
    ),
  );
  const good = used.filter((r) => r.status === 200);
  assert.equal(good.length, 1, "sirve una sola vez, aunque lo lean dos negocios");
  assert.ok(good[0].data.stamps > 0 && good[0].data.balance >= before * (used[2].status !== 200));
  await denied(404, "GET", `/api/loyalty/codes/${second.code}`, a);
});

step("fotos y 360 del negocio", async () => {
  const a = { token: s.tamal, tenant: T };
  const up = (kind, raw, status = 201) =>
    ok("POST", `/api/media?kind=${kind}&title=Prueba`, { ...a, raw }, status);
  await up("photo", "<svg onload=alert(1)>", 422);
  await up("panorama", png(400, 300), 422);
  const file = await up("photo", png(900, 600));
  const again = await up("photo", png(900, 600));
  assert.equal(again.file_id, file.file_id, "la misma foto ocupa una vez");
  const got = await call("GET", file.small_url);
  assert.equal(got.status, 200);
  assert.match(got.headers.get("cache-control"), /immutable/);
  const path = `/api/media/${file.file_id}`;
  await denied(404, "DELETE", path, { token: s.fogon, tenant: F });
  await denied(403, "POST", "/api/media?kind=photo&title=x", {
    token: s.customer,
    tenant: T,
    raw: png(300),
  });
  await ok("DELETE", path, a, 204);
  await denied(404, "GET", file.url);
  await denied(404, "GET", "/api/media/files/tamal-lojano/..%2f..%2fetc%2fpasswd");
});

step("demanda sin nombres y resumen del dueño", async () => {
  // La lista trae las 15 primeras y desempata por nombre: el de esta corrida va antes que los
  // de las anteriores, o al repetir la prueba muchas veces dejaría de salir.
  const term = `0 plato ${(9e12 - Date.now()).toString(36)}`;
  const events = [
    { kind: "visit", key: "" },
    { kind: "product", key: s.product.name },
    { kind: "search", key: term },
    { kind: "search_empty", key: "alguien@correo.test" },
  ];
  await ok(
    "POST",
    `/api/demand?tenant=${T}`,
    {
      raw: JSON.stringify(events),
      headers: { "Content-Type": "text/plain" },
    },
    202,
  );
  const own = await ok("GET", "/api/insights?days=7", { token: s.tamal, tenant: T });
  assert.ok(own.visits > 0 && own.searches.some((x) => x.term === term));
  assert.ok(!JSON.stringify(own).includes("@"), "no guarda correos");
  const other = await ok("GET", "/api/insights?days=7", { token: s.fogon, tenant: F });
  assert.ok(!other.searches.some((x) => x.term === term), "otro negocio no lo ve");
  await denied(403, "GET", "/api/monitoring/demand", { token: s.tamal });
  const all = await ok("GET", "/api/monitoring/demand", { token: s.super });
  assert.ok(all.businesses.some((b) => b.tenant_id === T));
});

step("cliente bloqueado y cuenta borrada", async () => {
  const c = { token: s.customer, tenant: T };
  const a = { token: s.tamal, tenant: T };
  const row = (await ok("GET", `/api/tenants/${T}/customers`, a)).find((x) => x.email === s.email);
  const block = (blocked) =>
    ok("PUT", `/api/tenants/${T}/customers/${row.customer_id}/block`, {
      ...a,
      body: { blocked, reason: "Prueba" },
    });
  const order = { notes: "", items: [{ product_id: s.product.product_id, quantity: 1 }] };
  await block(true);
  await sleep(5500); // el gateway recuerda la respuesta unos segundos
  assert.equal(
    (await call("POST", "/api/orders", { ...c, body: order })).data.code,
    "customer_blocked",
  );
  await block(false);
  await sleep(5500);
  const o = await ok("POST", "/api/orders", { ...c, body: order }, 201);
  await denied(409, "DELETE", "/api/auth/customer/me", { token: s.customer });
  await ok("PUT", `/api/orders/${o.order_id}/status`, { ...a, body: { status: "cancelled" } });
  await ok("DELETE", "/api/auth/customer/me", { token: s.customer }, 204);
  const orders = await ok("GET", "/api/orders", a);
  const kept = orders.find((x) => x.order_id === o.order_id);
  assert.equal(kept.customer_phone, "", "el pedido queda sin datos personales");
});

step("superAdmin: cobros y puestos promocionados", async () => {
  const sup = { token: s.super };
  const path = `/api/tenants/${F}/billing`;
  await denied(403, "PUT", path, { token: s.fogon, body: {} });
  const today = new Date().toISOString().slice(0, 10);
  await ok("PUT", path, {
    ...sup,
    body: { setup_price: 1, monthly_price: 1, started_on: today, notes: "" },
  });
  const pay = { concept: "month", amount: 1, method: "cash", months: 1, reference: run };
  const paid = await ok("POST", `${path}/payments`, { ...sup, body: pay }, 201);
  const p = paid.payments.find((x) => x.reference === run);
  assert.ok(paid.days_left > 0);
  // Cada pago dice qué meses cubre y qué día se cobró, y un mes no se paga dos veces.
  assert.ok(p.covers_from < p.covers_until);
  const again = { ...pay, covers_from: p.covers_from };
  await denied(409, "POST", `${path}/payments`, { ...sup, body: again });
  const future = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
  await denied(422, "POST", `${path}/payments`, { ...sup, body: { ...pay, paid_on: future } });
  const day = new Date(Date.now() - 5 * 864e5).toISOString().slice(0, 10);
  const next = { ...pay, covers_from: p.covers_until, paid_on: day, reference: `${run}-2` };
  const more = await ok("POST", `${path}/payments`, { ...sup, body: next }, 201);
  // Un mes suelto más adelante no lo pone al día: sigue debiendo el que se saltó.
  const later = new Date(Date.now() + 200 * 864e5).toISOString().slice(0, 10);
  const ahead = { ...pay, covers_from: later, reference: `${run}-3` };
  const skipped = await ok("POST", `${path}/payments`, { ...sup, body: ahead }, 201);
  assert.equal(skipped.paid_until, more.paid_until);
  const loose = skipped.payments.find((x) => x.reference === ahead.reference);
  await ok("POST", `${path}/payments/${loose.payment_id}/void`, sup);
  await denied(422, "POST", `${path}/payments`, {
    ...sup,
    body: { ...ahead, covers_from: "9999-12-01" },
  });
  const late = more.payments.find((x) => x.reference === next.reference);
  assert.deepEqual([late.covers_from, late.paid_at.slice(0, 10)], [p.covers_until, day]);
  const range0 = `/api/billing/payments?from=${day}&to=${day}`;
  const log = await ok("GET", range0, sup);
  assert.ok(log.some((x) => x.payment_id === late.payment_id && x.tenant_id === F));
  assert.ok(!log.some((x) => x.payment_id === p.payment_id), "el de hoy no es de ese día");
  await denied(403, "GET", range0, { token: s.fogon });
  await denied(422, "GET", "/api/billing/payments?from=x&to=y", sup);
  await ok("POST", `${path}/payments/${late.payment_id}/void`, sup);
  assert.ok((await ok("GET", path, { token: s.fogon })).payments.length, "el negocio ve sus pagos");
  await ok("POST", `${path}/payments/${p.payment_id}/void`, sup);
  // Una hora de margen: el reloj de Docker se atrasa cuando la computadora se suspende.
  const range = {
    starts_at: new Date(Date.now() - 36e5).toISOString(),
    ends_at: new Date(Date.now() + 6e5).toISOString(),
  };
  const f = await ok("POST", "/api/featured", { ...sup, body: { tenant_id: F, ...range } }, 201);
  const promoted = async () =>
    (await ok("GET", "/api/public/sites")).find((x) => x.tenant_id === F).promoted;
  assert.equal(await promoted(), true);
  await ok("DELETE", `/api/featured/${f.featured_id}`, sup, 204);
});

step("rutas: el superAdmin las cambia, todos las ven y un negocio suspendido sale", async () => {
  const sup = { token: s.super };
  const before = await ok("GET", "/api/public/routes");
  const stop = (tenant_id, path = []) => ({ tenant_id, meters: path.length ? 120 : 0, path });
  const walk = [
    [-79.2, -3.99],
    [-79.201, -3.991],
  ];
  const routes = [{ route_id: "prueba", name: "Prueba", stops: [stop(T), stop(F, walk)] }];
  await denied(403, "PUT", "/api/routes", { token: s.tamal, body: { routes } });
  await denied(422, "PUT", "/api/routes", {
    ...sup,
    body: { routes: [{ ...routes[0], stops: [stop("no-existe")] }] },
  });
  await ok("PUT", "/api/routes", { ...sup, body: { routes } });
  const ids = async () => (await ok("GET", "/api/public/routes"))[0].stops.map((x) => x.tenant_id);
  assert.deepEqual(await ids(), [T, F]);
  await ok("PUT", `/api/tenants/${F}/status`, { ...sup, body: { status: "suspended" } });
  assert.deepEqual(await ids(), [T]);
  await ok("PUT", `/api/tenants/${F}/status`, { ...sup, body: { status: "active" } });
  await ok("PUT", "/api/routes", { ...sup, body: { routes: before } });
});

step("superAdmin: alta, módulos, dominio, suspensión y baja", async () => {
  const id = `prueba-${run}`;
  const sup = { token: s.super };
  const body = {
    tenant_id: id,
    display_name: "Negocio de prueba",
    contact_name: "Prueba",
    contact_email: "p@prueba.test",
    contact_phone: null,
    address: "",
    latitude: null,
    longitude: null,
    template_id: "template-cafeteria",
    admin_email: `admin-${run}@prueba.test`,
    admin_password: `clave-${run}-larga`,
  };
  await denied(403, "POST", "/api/tenants", { token: s.tamal, body });
  await ok("POST", "/api/tenants", { ...sup, body }, 201);
  await denied(409, "POST", "/api/tenants", { ...sup, body });
  const admin = await login(body.admin_email, body.admin_password);
  const d = await ok("PUT", `/api/tenants/${id}/modules/promos`, {
    ...sup,
    body: { enabled: true },
  });
  assert.ok(d.modules.includes("promos"));
  await ok("PUT", `/api/tenants/${id}/modules/reservations`, { ...sup, body: { enabled: false } });
  await sleep(5500); // el gateway recuerda los módulos durante 5 segundos
  await denied(403, "GET", "/api/reservations/availability?date=2030-01-05", {
    token: admin,
    tenant: id,
  });
  const domain = `prueba-${run}.example.com`;
  await ok("PUT", `/api/tenants/${id}/domain`, { ...sup, body: { domain: `www.${domain}` } });
  assert.equal((await ok("GET", `/api/public/resolve?host=${domain}`)).tenant_id, id);
  // El nombre corto lo pone el negocio, y quien no lo envía no lo borra.
  const profile = (extra) => {
    const { display_name, contact_name, contact_email, contact_phone, address } = body;
    const base = { display_name, contact_name, contact_email, contact_phone, address };
    return { token: admin, body: { ...base, latitude: null, longitude: null, ...extra } };
  };
  const short = async () => (await ok("GET", "/api/public/site", { tenant: id })).short_name;
  assert.equal(await short(), "");
  await ok("PUT", `/api/tenants/${id}/profile`, profile({ short_name: " Prueba ñ " }));
  assert.equal(await short(), "Prueba ñ");
  await ok("PUT", `/api/tenants/${id}/profile`, profile());
  assert.equal(await short(), "Prueba ñ");
  await denied(422, "PUT", `/api/tenants/${id}/profile`, profile({ short_name: "x".repeat(25) }));
  await ok("PUT", `/api/tenants/${id}/profile`, profile({ short_name: "" }));
  assert.equal(await short(), "");
  const evil = structuredClone({ theme: d.theme, content: d.content });
  evil.theme.colors.primary = "red;} body{display:none";
  await denied(422, "PUT", `/api/tenants/${id}/config`, { token: admin, body: evil });
  const visitor = (await ok("POST", "/api/auth/visitor", { tenant: id })).access_token;
  await ok("PUT", `/api/tenants/${id}/status`, { ...sup, body: { status: "suspended" } });
  await sleep(5500); // el gateway recuerda el estado durante 5 segundos
  await denied(403, "GET", "/api/catalog/menu", { token: visitor, tenant: id });
  await denied(403, "GET", "/api/public/site", { tenant: id });
  await ok("PUT", `/api/tenants/${id}/status`, { ...sup, body: { status: "closed" } });
  // Su administrador todavía entra, consulta sus datos y no puede cambiarlos.
  const reader = { token: await login(body.admin_email, body.admin_password), tenant: id };
  await ok("GET", `/api/tenants/${id}`, reader);
  await ok("GET", "/api/catalog/products", reader);
  const category = { name: "No", description: "", is_active: true, position: 0 };
  await denied(403, "POST", "/api/catalog/categories", { ...reader, body: category });
  await denied(403, "PUT", `/api/tenants/${id}/config`, {
    token: admin,
    body: { theme: d.theme, content: d.content },
  });
});

step("telemetría, trazas y monitoreo en vivo", async () => {
  const trace = [...crypto.getRandomValues(new Uint8Array(16))]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  const live = await waitEvent("/api/monitoring/stream", { token: s.super }, "events");
  await ok("GET", "/api/catalog/menu", {
    token: s.visitor,
    tenant: T,
    headers: { "X-Trace-ID": trace },
  });
  const event = {
    trace_id: trace,
    module: "mfe-catalog",
    kind: "request",
    level: "info",
    message: "GET /api/catalog/menu",
    duration_ms: 50,
    http_status: 200,
    occurred_at: new Date().toISOString(),
  };
  await ok(
    "POST",
    `/api/telemetry?tenant=${T}`,
    { raw: JSON.stringify([event]), headers: { "Content-Type": "text/plain" } },
    202,
  );
  await live.done;
  await sleep(2000);
  const spans = await ok("GET", `/api/monitoring/traces/${trace}`, { token: s.super });
  const modules = spans.map((x) => x.module);
  assert.equal(modules[0], "mfe-catalog");
  assert.ok(modules.includes("api-gateway") && modules.includes("catalog-service"));
  assert.ok(spans.every((x) => x.tenant_id === T));
});

let failed = 0;
for (const [name, fn] of steps) {
  try {
    await fn();
    console.log(`✓ ${name}`);
  } catch (e) {
    failed++;
    console.log(
      `✗ ${name}\n    ${e.message.split("\n").slice(0, 6).join("\n    ")}\n    ${e.stack.match(/smoke\.mjs:\d+/g)?.join(" < ")}`,
    );
  }
}
console.log(failed ? `\n${failed} pasos fallaron` : "\nTodo correcto");
process.exit(failed ? 1 : 0);
