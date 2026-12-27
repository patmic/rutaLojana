# localidad-ecosystem

Ruta Lojana: una plataforma para muchos negocios. Cada negocio tiene su propia landing, armada
con microfrontends, y un portal los reúne en un mapa de Loja.

## Arranque

Hace falta Docker. Para trabajar en los frontends, también Node 22.12 o posterior.

```sh
cp .env.example .env          # cambia los valores "cambia_esto"
docker compose --profile all up --build -d --wait
```

| Qué                   | Dirección                                    |
| --------------------- | -------------------------------------------- |
| Portal con el mapa    | http://localhost:4005                        |
| Landing de un negocio | http://tamal-lojano.localhost:4000           |
| Administración        | http://localhost:4010                        |
| Monitoreo             | http://localhost:4011                        |
| Correos de prueba     | http://localhost:8025                        |
| API Gateway           | http://localhost:8180                        |
| Grafana, Prometheus   | http://localhost:3030, http://localhost:9090 |

Las cuentas salen de `.env`: `SUPERADMIN_EMAIL` con `SUPERADMIN_PASSWORD`, y con datos de
demostración `admin@tamal-lojano.test` y `admin@el-fogon.test` con `DEMO_ADMIN_PASSWORD`.
Con `DEMO_QUICK_LOGIN=true`, Administración y Monitoreo ofrecen entrar a esas cuentas con un toque.

## Levantar solo una parte

```sh
docker compose --profile catalog up -d --wait               # la carta, su servicio y la base
docker compose --profile monitoring --profile core up -d    # los perfiles se combinan
docker compose --profile all up -d --no-deps orders-service # un solo contenedor
```

Perfiles: `core`, `auth`, `catalog`, `promos`, `reservations`, `orders`, `frontends`, `admin`,
`monitoring` y `all`. `make help` muestra los atajos; en Windows, donde no viene `make`, los
principales existen como `pnpm docker:*`.

## Desarrollo

```sh
npm install -g pnpm@12.31.0
pnpm install
pnpm dev                          # todos los frontends con recarga
pnpm --filter @localidad/mfe-catalog dev
```

Usa los mismos puertos que los contenedores: detén antes los frontends de Docker. Un
microfrontend también corre sin el shell: http://localhost:4001/?tenant=el-fogon.

El contrato de la API está en `backend/openapi/openapi.yaml`. Después de cambiarlo, ejecuta
`pnpm --filter @localidad/api-sdk generate`.

## Pruebas

```sh
node tests/smoke.mjs                  # API completa; usa el entorno levantado y le deja datos
docker compose --profile core run --rm db-migrate /database/tests/run.sh   # aislamiento
docker run --rm -v ./backend:/w -w /w golang:1.27-alpine go test ./...
pnpm typecheck && pnpm test
```

## Estructura

Los documentos y diseños del sistema están en [design](design/README.md). Un cambio en el sistema
incluye el cambio en esa carpeta.

```text
design/     definición, guía, arquitectura, base de datos, flujos, roles, API y diseño visual
apps/       shell-host        landing: resuelve el negocio, aplica su tema y carga sus módulos
            mfe-*             carta, promociones, reservas y pedidos
            portal            mapa y lista de negocios
            admin-onboarding  superAdmin y administradores de cada negocio
            admin-monitoring  estado, trazas, latencia, errores y eventos en vivo
packages/   design-system, theme-templates, motion-kit, map-kit, site-kit, api-sdk, telemetry-sdk
backend/    api-gateway, services/, shared/ (Go), openapi/, database/, infra/monitoring/
docker/     Nginx de los frontends
tests/      prueba de punta a punta
```

## Reglas del proyecto

- **Aislamiento.** Cada petición fija su negocio en la transacción
  (`set_config('app.tenant_id', …, true)`) y RLS está forzado en todas las tablas con
  `tenant_id`. Sin negocio fijado, una consulta no devuelve filas.
- **Migraciones.** Una migración aplicada no se edita: se crea una nueva.
- **Estilos de los microfrontends.** Las utilidades de Tailwind van dentro de
  `[data-mfe="…"]`; sin ese alcance, las hojas de dos módulos se pisan.
- **Trazas.** El navegador crea `X-Trace-ID` y viaja hasta el último servicio.

## Antes de producción

Cambia todas las contraseñas y `JWT_SECRET`, pon `ENVIRONMENT=production`,
`SEED_DEMO_DATA=false` y `DEMO_QUICK_LOGIN=false`, conecta el correo
(`.env.example` explica cómo hacerlo con una cuenta de Google) y sirve todo por HTTPS detrás de
un proxy.

El mapa usa OpenFreeMap, gratuito y sin clave, pero sin garantía de servicio. Se cambia con
`PUBLIC_MAP_STYLE_URL`.
