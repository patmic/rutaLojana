# localidad-ecosystem

Ruta Lojana: una plataforma para muchos negocios. Cada negocio tiene su propia landing, armada
con microfrontends, y un portal los reúne en un mapa de Loja.

La [guía de uso y pruebas](../design/02-guia-de-uso-y-pruebas.md) recorre cada parte, y
[`design/`](../design/README.md) explica cómo está hecho.

## Arranque

**En Windows, un solo comando**, desde la raíz del repositorio y con Docker Desktop encendido. Completa las
claves que falten en `.env`, arranca todo y carga seis negocios de ejemplo:

```powershell
powershell -ExecutionPolicy Bypass -File herramientas\ver-en-mi-pc.ps1
```

A mano:

Hace falta Docker. Para trabajar en los frontends, también Node 22.12 o posterior.

```sh
cp .env.example .env          # cambia los valores "cambia_esto" y define DB_PASSWORD_LOYALTY y DB_PASSWORD_MEDIA
docker compose --profile all up --build -d --wait
```

**Todo junto, como en producción: http://localhost:4100.** El portal está en `/`, cada negocio en
`/n/tamal-lojano` y el panel en `/admin`, donde el superAdmin tiene el monitoreo. Así la cuenta del cliente
sirve en toda la ruta. Cada aplicación también responde sola en su puerto:

| Qué                  | Dirección                                    |
| -------------------- | -------------------------------------------- |
| Portal con el mapa   | http://localhost:4005                        |
| Página de un negocio | http://tamal-lojano.localhost:4000           |
| Panel                | http://localhost:4010                        |
| Correos de prueba    | http://localhost:8025                        |
| API Gateway          | http://localhost:8180                        |
| Grafana, Prometheus  | http://localhost:3030, http://localhost:9090 |

Las cuentas salen de `.env`: `SUPERADMIN_EMAIL` con `SUPERADMIN_PASSWORD`, y con datos de
demostración `admin@tamal-lojano.test` y `admin@el-fogon.test` con `DEMO_ADMIN_PASSWORD`. En
desarrollo, el panel también deja entrar con un toque (`DEMO_QUICK_LOGIN`). Para ver seis negocios completos, con fotos, 3D y 360, usa `herramientas/importar-negocio.mjs`.

## Levantar solo una parte

```sh
docker compose --profile catalog up -d --wait               # la carta, su servicio y la base
docker compose --profile monitoring --profile core up -d    # los perfiles se combinan
docker compose --profile all up -d --no-deps orders-service # un solo contenedor
```

Perfiles: `core`, `auth`, `catalog`, `promos`, `reservations`, `orders`, `loyalty`, `media`,
`edge`, `frontends`, `admin`, `monitoring` y `all`. `make help` muestra los atajos; en Windows, donde no viene `make`, los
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
pnpm recorridos                       # personas en un celular, con Playwright y Chrome
docker compose --profile core run --rm db-migrate /database/tests/run.sh   # aislamiento
docker run --rm -v ./backend:/w -w /w golang:1.27-alpine go test ./...
pnpm typecheck && pnpm test
```

## Estructura

```text
apps/       shell-host        landing: resuelve el negocio, aplica su tema y carga sus módulos
            mfe-*             carta, promociones, reservas, pedidos y premios
            portal            app del cliente: mapa, pedidos, premios y cuenta. Se instala
            admin-onboarding  panel de la agencia, con el monitoreo en vivo, y de cada negocio, con su equipo
packages/   design-system, theme-templates, motion-kit, map-kit, viewer-kit, site-kit, api-sdk,
            telemetry-sdk
backend/    api-gateway, services/, shared/ (Go), openapi/, database/, infra/monitoring/
docker/     Nginx de los frontends, edge (la dirección única) y Caddy
tests/      prueba de punta a punta y recorridos en el navegador
```

## Reglas del proyecto

- **Aislamiento.** Cada petición fija su negocio en la transacción
  (`set_config('app.tenant_id', …, true)`) y RLS está forzado en todas las tablas con
  `tenant_id`. Sin negocio fijado, una consulta no devuelve filas.
- **Migraciones.** Una migración aplicada no se edita: se crea una nueva.
- **Estilos de los microfrontends.** Las utilidades de Tailwind van dentro de
  `[data-mfe="…"]`; sin ese alcance, las hojas de dos módulos se pisan.
- **Trazas.** El navegador crea `X-Trace-ID` y viaja hasta el último servicio.

## Producción

`bash herramientas/desplegar.sh`, en el servidor. Crea las claves, compila y arranca. La guía
completa está en [`docs/DESPLIEGUE.md`](../docs/DESPLIEGUE.md).
