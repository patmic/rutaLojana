# API

El contrato completo está en [openapi.yaml](../webCore/backend/openapi/openapi.yaml). Es el archivo que se
corrige; de él salen los tipos de los frontends, y una prueba comprueba que los servicios atienden
exactamente las rutas que describe.

Para verlo con formato, ábrelo en VS Code con una extensión de OpenAPI o pégalo en
[Swagger Editor](https://editor.swagger.io).

| Grupo | Para qué |
| --- | --- |
| `/api/public/*` | Lista de negocios, su calificación, tema de un sitio, dominios propios y vista previa al compartir |
| `/api/auth/*` | Entrada de la gerencia, equipo, clientes, visitantes y demostración |
| `/api/tenants/*` | Negocios, locales, equipo, módulos, clientes y cobros |
| `/api/routes` | Rutas a pie y sus paradas, solo superAdmin. Se leen en `/api/public/routes` |
| `/api/templates` | Plantillas visuales |
| `/api/catalog/*` | Menú de cada local (`?location=`; sin valor, el principal), copia entre locales y agotados |
| `/api/promos/*` | Promociones y cupones |
| `/api/reservations/*` | Reservas, zonas, mesas, turnos y horario |
| `/api/orders/*` | Pedidos, cocina, cuenta de la mesa, descuentos, caja, resumen del día, bitácora, ventas, QR de cobro, calificaciones y opiniones |
| `/api/loyalty/*` | Estrellas, niveles, premios y códigos |
| `/api/media/*` | Fotos, modelos 3D y fotos de 360 |
| `/api/me/*` | Pedidos, reservas, calificaciones y premios del cliente en toda la ruta, y el recorrido que tiene empezado |
| `/api/billing`, `/api/featured` | Suscripciones y puestos promocionados, solo superAdmin |
| `/api/insights` | Visitas y horas fuertes de un negocio |
| `/api/telemetry`, `/api/demand` | Eventos y búsquedas que envían los navegadores |
| `/api/monitoring/*` | Estado, trazas, demanda y eventos en vivo |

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

## Repetir sin duplicar

Al crear un pedido, una reserva o un movimiento de caja, el navegador manda `request_key`, un UUID que conserva entre
intentos. Si la respuesta se perdió y lo envía otra vez, recibe lo mismo que ya se guardó. Un código que respondió el
intermediario y no el servicio (502, 503 o 504 sin cuerpo JSON) se trata como un corte: no se sabe si llegó.

## Cómo cambiar la API

1. Corrige `openapi.yaml`.
2. Ejecuta `pnpm --filter @localidad/api-sdk generate`.
3. Cambia el servicio y las pantallas.
4. Ejecuta las pruebas de Go y `node tests/smoke.mjs`.
