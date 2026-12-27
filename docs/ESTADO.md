# Estado

Una página. Se actualiza al cerrar cada sesión de trabajo (`/cerrar`).

**Última actualización:** 2026-12-27, Michael.

## En curso

| Qué | Quién | Rama |
| --- | --- | --- |
| Reglas comunes para las dos IA | Michael | `docs/reglas-comunes` |
| Backend para negocios reales, premios y archivos | Michael, para revisión de papá | `feat/base-negocios` |
| App del cliente y negocios de demostración | Michael, para revisión de papá | `feat/app-cliente` |
| Panel del negocio, panel de la agencia y monitoreo | Michael, para revisión de papá | `feat/paneles` |
| Dirección única, despliegue y guías | Michael, para revisión de papá | `feat/despliegue` |

Se unen en ese orden: cada rama parte de la anterior. El panel compila desde `feat/paneles`.

## Siguiente

| Qué | Quién | Listo cuando |
| --- | --- | --- |
| Revisar las cinco ramas y decidir si entran | Papá | Están en `main` o tienen comentarios |
| Cuenta del superAdmin y correo que envía los códigos | Los dos | `desplegar.sh --cuentas` corrido en el servidor; llega un código real |
| Dirección definitiva de la app | Los dos | El dominio apunta al servidor y se corre `desplegar.sh --dominio` |
| Probar en celulares reales | Michael | El mapa y el 360 van fluidos en un Android modesto y en un iPhone |
| Piloto | Los dos | Dos o tres negocios reales reciben pedidos |

## Hecho, falta unir

- **Cuenta única.** El cliente entra una vez y sirve en toda la ruta. Puede corregir sus datos o borrar su cuenta.
- **Carta.** Precio opcional, opciones por plato, ingredientes, foto y modelo 3D.
- **Pedidos.** Servirse o retirar, mesa por QR, cocina en vivo, cobro con QR, efectivo o tarjeta.
- **Reservas.** Mesa elegida dentro del 360 o en una lista, sin cruces, con anticipación mínima.
- **Premios.** Sellos por visita o por consumo, con un código de seis números que lee el negocio.
- **Panel del negocio.** Todo lo anterior, más equipo con permisos, varios locales, horario partido, apariencia,
  clientes con bloqueo y resultados.
- **Panel de la agencia.** Negocios, cobros, destacados y demanda: qué busca Loja y no encuentra.
- **Servidor.** Una sola dirección, despliegue en un comando y respaldos. Ver [DESPLIEGUE.md](DESPLIEGUE.md).
  Hay una instalación de prueba en línea desde el 2026-12-27, con los seis negocios ficticios. No aparece en
  buscadores, y nadie puede entrar todavía: falta la cuenta del superAdmin y el correo. La dirección la tiene Michael.

Los cuatro pendientes que se encontraron en la base quedaron resueltos: sesión única, conteo detrás de un proxy,
estados de las reservas, y bloqueo con anticipación mínima.

## Todavía no

Pago en línea, facturación electrónica, domicilio, WhatsApp Business, notificaciones con la app cerrada y tiendas
de aplicaciones.

## Probado

| Prueba | Resultado | Dónde |
| --- | --- | --- |
| `pnpm typecheck` y `pnpm test` | Pasan, 18 tareas | PC de Michael, 2026-12-27 |
| `go vet` y `go test ./...` | Pasan | PC de Michael, 2026-12-27 |
| `tests/smoke.mjs` | 19 de 19 | PC de Michael, 2026-12-27 |
| Aislamiento entre negocios | Pasa en los 8 servicios, sobre una base recién creada | PC de Michael, 2026-12-27 |
| Cliente, cocina y caja a la vez, en Chrome a 390 px y 1440 px | Pasa, también sobre las imágenes de producción | PC de Michael, 2026-12-27 |
| Instalar, actualizar, cambiar cuentas y dominio con `desplegar.sh` | Pasa | PC de Michael y servidor, 2026-12-27 |
| App en línea con HTTPS: mapa, carta, 3D, mesas en 360 y panel | Abren sin errores en Chrome, a 390 px y 1440 px | Servidor, 2026-12-27 |
| Correo real con el código | Sin hacer | |
| Celulares reales | Sin hacer | |
