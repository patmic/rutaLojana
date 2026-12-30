# Arquitectura

```mermaid
flowchart TB
  cliente([Cliente]) --> edge
  equipo([Negocio: gerencia, despacho, salón y cocina]) --> edge
  super([superAdmin]) --> edge

  edge[edge<br/>una sola dirección] --> portal[Portal con mapa]
  edge --> shell[Sitio del negocio<br/>shell-host]
  edge --> panel[Panel con monitoreo<br/>admin-onboarding]
  edge --> gw[api-gateway]

  shell -. carga .-> mfe[mfe-catalog, mfe-promos, mfe-reservations<br/>mfe-orders, mfe-loyalty]

  gw --> auth[tenant-auth-service]
  gw --> catalog[catalog-service]
  gw --> promos[promos-service]
  gw --> reservations[reservations-service]
  gw --> orders[orders-service]
  gw --> loyalty[loyalty-service]
  gw --> media[media-service]
  gw --> obs[observability-service]
  orders -- precios --> catalog

  auth --> db[(PostgreSQL 16)]
  catalog --> db
  promos --> db
  reservations --> db
  orders --> db
  loyalty --> db
  media --> db
  obs --> db
  media --> files[(Fotos, 3D y 360)]
  auth -- enlaces de acceso --> mail[Correo SMTP]
  auth -- comprueba el ingreso --> google[Google]
```

## Una sola dirección

`edge` reúne todo en http://localhost:4100, igual que en producción. Por eso el cliente entra una vez
y su sesión sirve en toda la ruta.

| Ruta | Qué abre |
| --- | --- |
| `/` | Portal |
| `/n/<negocio>` | Sitio de un negocio |
| `/admin` | Panel del negocio y del superAdmin. `/panel` lleva aquí |
| `/admin#/monitoreo` | Monitoreo, solo superAdmin. `/monitoreo` lleva aquí |
| `/api/` | API |

Cada pieza también responde sola en su puerto, para desarrollarla o revisarla aparte.

## Piezas

| Pieza | Puerto | Función |
| --- | --- | --- |
| `edge` | 4100 | Dirección única |
| `shell-host` | 4000 | Reconoce el negocio, aplica su tema y carga sus módulos |
| `mfe-catalog` | 4001 | Carta |
| `mfe-promos` | 4002 | Promociones y cupones |
| `mfe-reservations` | 4003 | Reservas y mesas en 360 |
| `mfe-orders` | 4004 | Pedido, seguimiento y QR de cobro |
| `portal` | 4005 | App del cliente: mapa, pedidos, premios y cuenta. Se puede instalar |
| `mfe-loyalty` | 4006 | Estrellas, niveles y premios |
| `admin-onboarding` | 4010 | Panel del superAdmin, con el monitoreo en vivo, y de cada negocio con su equipo |
| `api-gateway` | 8180 | Única entrada: token, permisos, CORS, límite de uso, módulos activos y clientes bloqueados |
| `tenant-auth-service` | 8001 | Negocios, locales, equipo, plantillas, módulos, cobros, destacados y cuentas |
| `catalog-service` | 8002 | Menú de cada local: categorías, productos, opciones y agotados |
| `promos-service` | 8003 | Promociones |
| `reservations-service` | 8004 | Reservas, zonas, mesas, horario y cupos |
| `observability-service` | 8005 | Eventos, trazas, alertas y demanda |
| `orders-service` | 8006 | Pedidos, cocina, ventas y QR de cobro |
| `loyalty-service` | 8007 | Programa de estrellas, niveles, premios y códigos |
| `media-service` | 8008 | Fotos, modelos 3D y fotos de 360 |

El portal abre cada negocio en un marco. Mientras se mira uno, pide los datos, la foto y la letra de los tres vecinos a cada
lado, y deja cargados de verdad al siguiente y al anterior, o dos a cada lado en una computadora con memoria. Con el ahorro de
datos del celular no adelanta nada. Está en [ahead.ts](../localidad-ecosystem/apps/portal/src/ahead.ts).

PostgreSQL (5432), Mailpit (8025), Prometheus (9090), Loki (3100) y Grafana (3030) completan el
entorno. Los perfiles de [docker-compose.yml](../localidad-ecosystem/docker-compose.yml) permiten
levantar solo una parte. En un servidor se usa además `docker-compose.produccion.yml`: publica solo
`edge` y apaga las ayudas de desarrollo. Ver [DESPLIEGUE.md](../docs/DESPLIEGUE.md).

## Las webs propias

[`webs/`](../webs/README.md) es la segunda vista del proyecto: una web con diseño propio para cada
negocio, hecha con Astro. Tiene su panel, su consola y sus datos, y pide por WhatsApp. Comparte el
repositorio con la app, pero todavía no comparte los datos ni entra en su Docker Compose.

## Cómo se reconoce un negocio

El sitio prueba en este orden: `?tenant=`, la ruta `/n/<id>`, el subdominio y el dominio propio.
Después pide el tema, el contenido y los módulos de ese negocio, y carga solo esos módulos. Si uno
falla, los demás siguen funcionando.

En el dominio propio de un negocio se mira la carta. Pedir, reservar y ganar premios abre la app,
donde vive la cuenta del cliente.

## Camino de una petición

```mermaid
sequenceDiagram
  participant N as Navegador
  participant G as api-gateway
  participant S as Servicio
  participant P as PostgreSQL
  N->>G: Authorization, X-Tenant-ID, X-Trace-ID
  G->>G: Valida token, estado del negocio, módulo y bloqueo
  G->>S: Misma petición y misma traza
  S->>P: set_config('app.tenant_id') y consulta
  P-->>S: Solo filas de ese negocio
  S-->>N: Respuesta con X-Trace-ID
```

El gateway recuerda el estado de cada negocio durante 5 segundos. Una suspensión tarda como máximo
ese tiempo en aplicarse.

## Tiempo real

Los pedidos, la cocina, las reservas, los premios y el monitoreo usan SSE: el servidor avisa que algo
cambió y la pantalla vuelve a pedir los datos.

## Monitoreo

Los navegadores y los servicios envían sus eventos a `observability-service`. Se abre una alerta
cuando los errores pasan del 5 % en los últimos 5 minutos. Ambos valores se cambian con
`ALERT_ERROR_RATE_THRESHOLD` y `ALERT_WINDOW_SECONDS`.
