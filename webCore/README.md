# webCore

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

## Rutas por usuario

Direcciones sobre http://localhost:4100. `<negocio>` es su identificador, por ejemplo `tamal-lojano`.

### Visitante (sin cuenta)

| Dirección | Pantalla |
| --- | --- |
| `/` o `/#/mapa` | Mapa con las rutas y los negocios |
| `/#/n/<negocio>` | El negocio abierto dentro del portal, junto al mapa |
| `/n/<negocio>` | Sitio del negocio. Secciones: `#carta`, `#reservar`, `#premios` y `#pedido`, según sus módulos |
| `/n/<negocio>?mesa=5` | Lo que abre el QR de una mesa (con varios locales, suma `&local=…`). Permite pedir solo con el nombre, si el negocio lo admite |
| `/#/pedidos`, `/#/reservas`, `/#/premios` | Lo propio de cada persona: invitan a entrar |
| `/#/cupon/<código>` | Cupón impreso; para guardarlo hay que entrar |
| `/#/privacidad` | Privacidad |

### Cliente (con cuenta)

Todo lo del visitante, y además:

| Dirección | Pantalla |
| --- | --- |
| `/#/pedidos` | Sus pedidos en todos los negocios |
| `/#/reservas` | Sus reservas |
| `/#/premios` | Sus estrellas y premios |
| `/#/qr` | Su QR, para identificarse en el local |
| `/#/yo` | Su cuenta |
| `/#/aceptar/<enlace>` | El enlace del correo que acepta la cuenta |

### Equipo y administrador del negocio

Entran en `/admin` con **Despachos** o **Gerencia**. Cada sección es `/admin#/n/<negocio>/<sección>` y solo aparece si
el negocio tiene su módulo.

| Sección | Pantalla | Gerencia | Despacho | Salón | Recepción | Cocina |
| --- | --- | :-: | :-: | :-: | :-: | :-: |
| `inicio` | Resumen del negocio | Sí | | | | |
| `carta` | Menú | Sí | | | | |
| `promociones` | Promociones | Sí | | | | |
| `apariencia` | Apariencia del sitio | Sí | | | | |
| `local` | Locales y horarios | Sí | | | | |
| `equipo` | Cuentas del equipo | Sí | | | | |
| `clientes` | Clientes y bloqueos | Sí | | | | |
| `salon` | Mesas del salón | Sí | Sí | Sí | Sí | |
| `pedidos` | Pedidos | Sí | Sí | Sí | | |
| `cocina` | Tablero de cocina | Sí | Sí | | | Sí |
| `caja` | Caja | Sí | Sí | | | |
| `bitacora` | Bitácora de pedidos | Sí | Sí | | | |
| `reservas` | Reservas | Sí | | Sí | Sí | |
| `premios` | Estrellas y premios | Sí | Sí | Sí | Sí | |
| `cuenta` | Mi cuenta | Sí | Sí | Sí | Sí | Sí |

`/panel` redirige a `/admin`.

### SuperAdmin

| Dirección | Pantalla |
| --- | --- |
| `/admin#/negocios` | Todos los negocios |
| `/admin#/nuevo` | Crear un negocio |
| `/admin#/cobros` | Suscripciones y pagos |
| `/admin#/cupones` | Tandas de cupones de Ruta Lojana |
| `/admin#/destacados` | Puestos promocionados |
| `/admin#/demanda` | Lo que busca la gente |
| `/admin#/monitoreo` | Estado, trazas y eventos en vivo (`/monitoreo` redirige aquí) |
| `/admin#/cuenta` | Su contraseña |
| `/admin#/n/<negocio>/<sección>` | Cualquier negocio, con todo lo de Gerencia y además `plataforma` |

### API por rol

Todo pasa por el gateway, bajo `/api`. Fuera de las rutas abiertas se envía `Authorization: Bearer <token>`, y lo de un
negocio lleva `X-Tenant-ID`. El superAdmin entra a cualquier negocio; la gerencia y el equipo, solo al suyo.

| Quién | Rutas |
| --- | --- |
| Abiertas, sin token | `/api/public/*`, `/api/auth/*` para entrar y registrarse, `/api/media/files/*`, `POST /api/telemetry`, `POST /api/demand` |
| Cualquier token, incluido el de visitante | `GET /api/catalog/menu`, `/api/promos/current`, `/api/reservations/{availability,spaces,now}`, `/api/loyalty/program`, `/api/orders/{settings,tables,ratings}` |
| Cliente e invitado de mesa | `POST /api/orders`, `/api/orders/mine`, `/api/orders/mine/{id}/*`, `GET /api/orders/stream` |
| Solo cliente con cuenta | `/api/auth/customer/{me,refresh}`, `/api/me/*`, `/api/orders/mine/ratings`, `/api/orders/coupons/mine`, `POST /api/reservations`, `/api/reservations/mine`, `/api/loyalty/{card,code,stream}` |
| Todo el equipo | `/api/catalog/stock`, `PUT /api/catalog/products/{id}/stock`, `GET /api/orders`, `GET /api/tenants/{tenant}`, `PUT /api/auth/password`, `POST /api/auth/refresh` |
| Cocina, despacho y salón | `PUT /api/orders/{id}/kitchen` |
| Despacho y salón | `POST /api/orders`, `PUT /api/orders/{id}/{status,items,invoice,attend}`, `POST /api/orders/{charge,move}`, `/api/orders/coupons/{apply,remove}`, `GET /api/orders/payment-qr` |
| Despacho, salón y recepción | `/api/orders/coupons`, `/api/orders/coupons/{give,cards/*}`, `POST /api/orders/left`, `/api/loyalty/codes/*`, `GET /api/reservations/areas` |
| Despacho | `/api/orders/cash` (abrir, anotar, cerrar), `GET /api/orders/log`, `POST /api/orders/discount`, `PUT /api/orders/{id}/payment` |
| Salón y recepción | `/api/reservations` (ver, crear, cambiar, sentar sin reserva, `stream`) |
| Salón | `GET /api/loyalty/members`, `/api/loyalty/stream` |
| Gerencia | Administración: `/api/catalog/*`, `/api/promos/*`, `/api/reservations/{areas,tables,settings}`, `/api/loyalty/{settings,rewards,summary,members/{cliente}/adjust}`, `/api/orders/{settings,payment-qr,summary,day,reviews}`, `/api/orders/coupons/{summary,batches}`, `/api/orders/cash/history`, `/api/media`, `/api/insights`, `PUT /api/auth/name` y, en `/api/tenants/{tenant}`: `customers`, `hours`, `locations`, `staff`, `billing` (ver), `profile`, `config` |
| Solo superAdmin | `/api/tenants` (crear, listar, `status`, `domain`, `modules`, `admins`, cobros), `/api/billing`, `/api/featured`, `/api/templates`, `PUT /api/routes`, `/api/coupon-batches`, `/api/monitoring/*` |

Donde una fila nombra puestos del equipo, la gerencia y el superAdmin también pueden. El contrato completo está en
[`openapi.yaml`](backend/openapi/openapi.yaml) y los permisos por acción, en
[roles y permisos](../design/06-roles-y-permisos.md).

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

## Estructura del proyecto

Desde la raíz del repositorio. No aparecen lo generado (`node_modules/`, `.turbo/`) ni lo que Git ignora (`.env`,
`privado/`).

```text
rutaLojana/
├── README.md, AGENTS.md            entrada al proyecto y reglas comunes
├── design/                         cómo es el sistema: definición, guía, arquitectura, datos, flujos, roles, API
├── docs/                           estado, decisiones, despliegue, recetas y diagramas
├── herramientas/                   preparar una PC, publicar, respaldar y cargar negocios (demo/: datos de ejemplo)
├── webs/                           la web propia de cada negocio
│   ├── plataforma/                 webs con panel del dueño y consola de la agencia
│   ├── centro/                     colección de webs del centro, visitas y tráfico
│   └── guardia/                    límites, respaldo y baja de las webs publicadas
└── webCore/                        la app
    ├── apps/
    │   ├── portal/                 app del cliente: mapa, pedidos, reservas, premios y cuenta. Se instala
    │   ├── shell-host/             sitio de cada negocio: aplica su tema y carga sus módulos
    │   ├── mfe-catalog/            microfrontend de la carta
    │   ├── mfe-promos/             microfrontend de promociones
    │   ├── mfe-reservations/       microfrontend de reservas
    │   ├── mfe-orders/             microfrontend de pedidos
    │   ├── mfe-loyalty/            microfrontend de premios
    │   └── admin-onboarding/       panel (`/admin`) de negocios y superAdmin, con el monitoreo
    ├── packages/
    │   ├── api-sdk/                cliente de la API y tipos generados del contrato
    │   ├── site-kit/               sesión, carrito y piezas comunes de los sitios y el panel
    │   ├── design-system/          componentes, marca e íconos
    │   ├── theme-templates/        plantillas visuales de los negocios
    │   ├── map-kit/                mapa
    │   ├── motion-kit/             animaciones
    │   ├── viewer-kit/             visor 3D y 360
    │   ├── telemetry-sdk/          eventos y trazas del navegador
    │   └── build-config/           configuración común de compilación
    ├── backend/                    Go
    │   ├── api-gateway/            única entrada: CORS, límites, token, módulos y enrutamiento
    │   ├── services/
    │   │   ├── tenant-auth-service/    negocios, cuentas, equipo, locales, rutas y cobros
    │   │   ├── catalog-service/        carta y agotados
    │   │   ├── promos-service/         promociones
    │   │   ├── reservations-service/   reservas, mesas y turnos
    │   │   ├── orders-service/         pedidos, cocina, caja, cupones y calificaciones
    │   │   ├── loyalty-service/        estrellas y premios
    │   │   ├── media-service/          fotos, modelos 3D y 360
    │   │   └── observability-service/  monitoreo, trazas, demanda y visitas
    │   ├── shared/                 auth, config, db, hours, httpx, logging, notify, sse, telemetry
    │   ├── openapi/                contrato de la API
    │   ├── database/               migraciones, datos iniciales y pruebas de aislamiento
    │   └── infra/monitoring/       Prometheus, Loki y Grafana
    ├── docker/                     Nginx de los frontends, edge (la dirección única) y Caddy
    ├── android/                    app de Android que abre Ruta Lojana
    ├── tests/                      prueba de punta a punta (`smoke.mjs`) y recorridos en el navegador
    ├── docker-compose*.yml         servicios y perfiles: local, proxy y producción
    └── .env.example                configuración explicada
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
