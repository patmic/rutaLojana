// Recorre la API como lo harían un visitante, un cliente, un administrador de
// negocio y el superAdmin. Necesita el ecosistema levantado con los datos semilla.
// Crea un negocio "prueba-..." y lo deja dado de baja al terminar.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { deflateSync, crc32 } from "node:zlib";

const env = Object.fromEntries(
  readFileSync(new URL("../.env", import.meta.url), "utf8")
    .split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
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
  assert.equal(r.status, status, `${method} ${path}: ${r.status} ${JSON.stringify(r.data)}`);
  return r.data;
}
const denied = (status, method, path, opts) => ok(method, path, opts, status);
const login = (email, password) =>
  ok("POST", "/api/auth/login", { body: { email, password } }).then((s) => s.access_token);

async function customer(tenant, email) {
  await ok("POST", "/api/auth/customer/code", { tenant, body: { email } }, 202);
  let code;
  for (let i = 0; i < 20 && !code; i++) {
    const found = await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`);
    code = (await found.json()).messages?.[0]?.Subject.match(/^\d{6}/)?.[0];
    if (!code) await sleep(150);
  }
  assert.ok(code, "llegó el correo con el código");
  const bad = code === "000000" ? "111111" : "000000";
  await denied(401, "POST", "/api/auth/customer/verify", { tenant, body: { email, code: bad } });
  const incomplete = await call("POST", "/api/auth/customer/verify", {
    tenant,
    body: { email, code },
  });
  assert.equal(incomplete.data.code, "profile_required");
  const body = { email, code, name: "Cliente Prueba", phone: "+593990001234" };
  const session = await ok("POST", "/api/auth/customer/verify", { tenant, body });
  await denied(401, "POST", "/api/auth/customer/verify", { tenant, body });
  return session.access_token;
}

function png(size) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(8 + data.length + 4);
    out.writeUInt32BE(data.length);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), 8 + data.length);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(Buffer.alloc(size * (size + 1), 200))),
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
    ["catalog", "promos", "orders"],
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
    ["/api/auth/customer/code", "POST"],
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
  s.product = menu[0].products[0];
  const promos = await ok("GET", "/api/promos/current", v);
  const coupon = promos.find((p) => p.has_coupon);
  assert.equal(coupon.coupon_code, null, "el cupón se oculta sin cuenta");
  await denied(401, "GET", "/api/catalog/menu", { tenant: T });
  await denied(403, "GET", "/api/catalog/menu", { token: s.visitor, tenant: F });
  await denied(403, "GET", "/api/catalog/products", v);
  await denied(403, "GET", "/api/reservations/availability?date=2030-01-05", v);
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

step("cliente: código por correo y cuenta única", async () => {
  s.email = `cliente-${run}@prueba.test`;
  s.customer = await customer(T, s.email);
  const renewed = await ok("POST", "/api/auth/customer/renew", { token: s.customer });
  assert.equal(renewed.email, s.email);
  await ok("GET", "/api/orders/mine", { token: renewed.access_token, tenant: T });
  await denied(403, "POST", "/api/auth/customer/renew", { token: s.visitor });
  await denied(401, "POST", "/api/auth/customer/renew");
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
  if (before.status === 404) {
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

step("bloqueo de un cliente en un solo negocio", async () => {
  const c = { token: s.customer, tenant: T };
  const list = await ok("GET", `/api/tenants/${T}/customers`, { token: s.tamal });
  const { customer_id } = list.find((x) => x.email === s.email);
  const path = (tenant) => `/api/tenants/${tenant}/customers/${customer_id}/block`;
  await denied(403, "PUT", path(T), { token: s.fogon, body: { blocked: true } });
  await denied(404, "PUT", path(F), { token: s.fogon, body: { blocked: true } });
  const blocked = await ok("PUT", path(T), { token: s.tamal, body: { blocked: true } });
  assert.equal(blocked.blocked, true);
  const body = { notes: "", items: [{ product_id: s.product.product_id, quantity: 1 }] };
  // La sesión que ya tenía abierta deja de servir para pedir.
  const refused = await call("POST", "/api/orders", { ...c, body });
  assert.equal(refused.status, 403);
  assert.equal(refused.data.code, "customer_blocked");
  const promos = await ok("GET", "/api/promos/current", c);
  assert.equal(promos.find((p) => p.has_coupon).coupon_code, null, "bloqueado no ve cupones");
  await ok("GET", "/api/orders/mine", c);
  await ok("PUT", path(T), { token: s.super, body: { blocked: false } });
  const o = await ok("POST", "/api/orders", { ...c, body }, 201);
  await ok("POST", `/api/orders/mine/${o.order_id}/cancel`, c);
});

step("reservas: anticipación mínima", async () => {
  const guest = { token: await customer(F, `pronto-${run}@prueba.test`), tenant: F };
  const a = { token: s.fogon, tenant: F };
  const before = await ok("GET", "/api/reservations/settings", a);
  const save = (minutes) =>
    ok("PUT", "/api/reservations/settings", {
      ...a,
      body: { ...before, min_notice_minutes: minutes },
    });
  try {
    await save(0);
    let day, slot;
    for (let d = 1; d < 5 && !slot; d++) {
      day = `/api/reservations/availability?date=${new Date(Date.now() + d * 864e5).toISOString().slice(0, 10)}`;
      slot = (await ok("GET", day, guest)).slots[0];
    }
    await save(10 * 1440);
    assert.deepEqual((await ok("GET", day, guest)).slots, []);
    assert.ok((await ok("GET", day, a)).slots.length, "el negocio sí ve esos turnos");
    const body = { reserved_for: slot.starts_at, party_size: 1, notes: "" };
    const early = await call("POST", "/api/reservations", { ...guest, body });
    assert.equal(early.status, 409);
    assert.equal(early.data.code, "too_soon");
    const contact = { customer_name: "Por teléfono", customer_phone: "+593990001235" };
    const r = await ok("POST", "/api/reservations", { ...a, body: { ...body, ...contact } }, 201);
    const status = `/api/reservations/${r.reservation_id}/status`;
    await ok("PUT", status, { ...a, body: { status: "cancelled" } });
    await denied(422, "PUT", "/api/reservations/settings", {
      ...a,
      body: { ...before, min_notice_minutes: -1 },
    });
  } finally {
    await save(before.min_notice_minutes);
  }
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
  for (const r of results.filter((x) => x.status === 201)) {
    await ok("PUT", `/api/reservations/${r.data.reservation_id}/status`, {
      ...a,
      body: { status: "cancelled" },
    });
  }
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
  const domain = `prueba-${run}.example.com`;
  await ok("PUT", `/api/tenants/${id}/domain`, { ...sup, body: { domain: `www.${domain}` } });
  assert.equal((await ok("GET", `/api/public/resolve?host=${domain}`)).tenant_id, id);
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
