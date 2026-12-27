# API

El contrato completo está en [openapi.yaml](../backend/openapi/openapi.yaml). Es el archivo que se
corrige; de él salen los tipos de los frontends, y una prueba comprueba que los servicios atienden
exactamente las rutas que describe.

Para verlo con formato, ábrelo en VS Code con una extensión de OpenAPI o pégalo en
[Swagger Editor](https://editor.swagger.io).

| Grupo                 | Para qué                                                        |
| --------------------- | --------------------------------------------------------------- |
| `/api/public/*`       | Lista de negocios, tema de un sitio y dominios propios          |
| `/api/auth/*`         | Entrada de administradores, clientes, visitantes y demostración |
| `/api/tenants/*`      | Negocios, módulos, administradores y clientes                   |
| `/api/templates`      | Plantillas visuales                                             |
| `/api/catalog/*`      | Carta                                                           |
| `/api/promos/*`       | Promociones y cupones                                           |
| `/api/reservations/*` | Reservas, turnos y horario                                      |
| `/api/orders/*`       | Pedidos y QR de cobro                                           |
| `/api/telemetry`      | Eventos que envían los navegadores                              |
| `/api/monitoring/*`   | Estado, trazas y eventos en vivo                                |

## Encabezados

| Encabezado                      | Uso                                 |
| ------------------------------- | ----------------------------------- |
| `Authorization: Bearer <token>` | Identifica a la persona             |
| `X-Tenant-ID`                   | Negocio sobre el que se trabaja     |
| `X-Trace-ID`                    | Une todos los pasos de una petición |

## Errores

Todos tienen la misma forma. El mensaje está listo para mostrarse a una persona.

```json
{ "code": "tenant_read_only", "message": "Tu negocio no está activo…", "trace_id": "00ce2e7d…" }
```

## Cómo cambiar la API

1. Corrige `openapi.yaml`.
2. Ejecuta `pnpm --filter @localidad/api-sdk generate`.
3. Cambia el servicio y las pantallas.
4. Ejecuta las pruebas de Go y `node tests/smoke.mjs`.
