# Arquitectura

```mermaid
flowchart TB
  cliente([Cliente]) --> portal[Portal con mapa]
  cliente --> shell[Landing del negocio<br/>shell-host]
  admin([Administrador]) --> onboarding[Administración]
  super([superAdmin]) --> onboarding
  super --> monitor[Monitoreo]

  shell -. carga .-> mfe[mfe-catalog, mfe-promos<br/>mfe-reservations, mfe-orders]

  portal --> gw[api-gateway]
  shell --> gw
  mfe --> gw
  onboarding --> gw
  monitor --> gw

  gw --> auth[tenant-auth-service]
  gw --> catalog[catalog-service]
  gw --> promos[promos-service]
  gw --> reservations[reservations-service]
  gw --> orders[orders-service]
  gw --> obs[observability-service]
  orders -- precios --> catalog

  auth --> db[(PostgreSQL 16)]
  catalog --> db
  promos --> db
  reservations --> db
  orders --> db
  obs --> db
  auth -- códigos --> mail[Correo SMTP]
```

## Piezas

| Pieza                   | Puerto | Función                                                               |
| ----------------------- | ------ | --------------------------------------------------------------------- |
| `shell-host`            | 4000   | Reconoce el negocio, aplica su tema y carga sus módulos               |
| `mfe-catalog`           | 4001   | Carta                                                                 |
| `mfe-promos`            | 4002   | Promociones y cupones                                                 |
| `mfe-reservations`      | 4003   | Reservas                                                              |
| `mfe-orders`            | 4004   | Pedido y QR de cobro                                                  |
| `portal`                | 4005   | Mapa y lista de negocios                                              |
| `admin-onboarding`      | 4010   | Panel del superAdmin y de los administradores                         |
| `admin-monitoring`      | 4011   | Monitoreo en vivo                                                     |
| `api-gateway`           | 8180   | Única entrada: token, permisos, CORS, límite de uso y módulos activos |
| `tenant-auth-service`   | 8001   | Negocios, plantillas, módulos, cuentas y tokens                       |
| `catalog-service`       | 8002   | Categorías y productos                                                |
| `promos-service`        | 8003   | Promociones                                                           |
| `reservations-service`  | 8004   | Reservas, horario y cupos                                             |
| `orders-service`        | 8005   | Pedidos y QR de cobro                                                 |
| `observability-service` | 8006   | Eventos, trazas y alertas                                             |

PostgreSQL, Mailpit, Prometheus, Loki y Grafana completan el entorno. Los perfiles de
[docker-compose.yml](../docker-compose.yml) permiten levantar solo una parte.

## Cómo se reconoce un negocio

La landing prueba en este orden: `?tenant=`, la ruta `/n/<id>`, el subdominio y el dominio propio.
Después pide el tema, el contenido y los módulos de ese negocio, y carga solo esos módulos. Si
uno falla, los demás siguen funcionando.

## Camino de una petición

```mermaid
sequenceDiagram
  participant N as Navegador
  participant G as api-gateway
  participant S as Servicio
  participant P as PostgreSQL
  N->>G: Authorization, X-Tenant-ID, X-Trace-ID
  G->>G: Valida token, estado del negocio y módulo
  G->>S: Misma petición y misma traza
  S->>P: set_config('app.tenant_id') y consulta
  P-->>S: Solo filas de ese negocio
  S-->>N: Respuesta con X-Trace-ID
```

El gateway recuerda el estado de cada negocio durante 5 segundos. Una suspensión tarda como máximo
ese tiempo en aplicarse.

## Tiempo real

Los pedidos, las reservas y el monitoreo usan SSE: el servidor avisa que algo cambió y la pantalla
vuelve a pedir los datos.

## Monitoreo

Los navegadores y los servicios envían sus eventos a `observability-service`. Se abre una alerta
cuando los errores pasan del 5 % en los últimos 5 minutos. Ambos valores se cambian con
`ALERT_ERROR_RATE_THRESHOLD` y `ALERT_WINDOW_SECONDS`.
