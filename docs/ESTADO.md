# Estado

Una página. Se actualiza al cerrar cada sesión de trabajo (`/cerrar`).

**Última actualización:** 2026-12-26, Michael.

## En curso

| Qué | Quién | Rama |
| --- | --- | --- |
| Reglas comunes para las dos IA | Michael | `docs/reglas-comunes` |
| Mapa, carta, mesas en 360 y apertura | Michael | Una rama por función |

## Siguiente

| Qué | Quién | Listo cuando |
| --- | --- | --- |
| Base para negocios reales: precio opcional, opciones por plato, varios locales, horario partido | Papá | Un negocio con dos locales se carga completo |
| Una sola sesión para toda la ruta | Papá | Se entra una vez y se pide en dos negocios |
| Fotos, 3D y 360 subidos desde el panel | Los dos | Un negocio se arma sin tocar código |
| Pedido completo con cocina y QR de mesa | Los dos | Un pedido real de punta a punta |
| Premios | Los dos | Se gana y se canjea sin trampas |

## Hecho

- **2026-12-26, papá:** portal, landings, administración, monitoreo, carta, promociones, reservas, pedidos con QR y pruebas.

## Encontrado al revisar el código

Pendientes de la base, para la rama de papá:

| Qué | Dónde (en `localidad-ecosystem/backend/`) |
| --- | --- |
| La sesión del cliente sirve para un solo negocio | `services/tenant-auth-service/api/customers.go:174`, `shared/auth/auth.go:41` |
| Detrás de un proxy, el límite de peticiones cuenta a todos como una persona | `api-gateway/api/api.go:338` |
| Una reserva puede pasar de cualquier estado a cualquier otro | `services/reservations-service/api/api.go:260` |
| Falta bloquear a un cliente y la anticipación mínima para reservar | Decididos, sin construir |

## Probado

| Prueba | Resultado | Dónde |
| --- | --- | --- |
| `pnpm typecheck` y `pnpm test` | Pasan, 15 paquetes | PC de Michael, 2026-12-26 |
| `go test ./...` | Pasan | PC de Michael, 2026-12-26 |
| `tests/smoke.mjs` y aislamiento | Pasan según el documento; sin repetir en la PC de Michael | PC de papá |
