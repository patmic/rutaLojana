# Estado

Una página. Se actualiza al cerrar cada sesión de trabajo (`/cerrar`).

**Última actualización:** 2027-01-01, patmic.

**Versión:** 0.2.0, etiqueta `v0.2.0` en GitHub. Une todo lo hecho por Micha y patmic hasta esa fecha.

## En curso

**Aviso para Micha (patmic, 2027-01-02):** en `apps/portal` la lista del mapa suma el filtro **Con reservas**; **Ver los
negocios** desde Reservas la abre filtrada. En la Ruta de café quedan Tamal Lojano y Cumandá.

**Aviso para Micha (patmic, 2027-01-01):** todo lo de estos avisos ya está en `main`, la única rama. Antes de `git pull`,
apaga la app con `docker compose --profile all down` (sin `-v`, que borra la base).

**Aviso para Micha (patmic, 2027-01-01):** el ingreso `admin` volvió a **Despachos** y **Gerencia**. Ya no se ofrecen
recepción ni «varios puestos» en el panel ni en el acceso rápido. No se tocó el backend de puestos ni las cuentas.
Los recorridos usan esas cuentas por la API; `sesion.spec.ts` se ajustó y falta correrlos.

**Aviso para Micha (patmic, 2027-01-02):** en `packages/map-kit` el mapa vuelve a usar el icono de la ruta como marcador de
cada lugar, con el número abajo a la derecha. Las tarjetas y la lista no cambian con eso. Además, en `apps/portal` los locales sin votos muestran solo las estrellas vacías,
sin el texto «Sin votos».

**Aviso para Micha (patmic, 2027-01-01):** en `apps/portal` se quitó el botón "Iniciar ruta" del selector de ruta en
computadora. El botón "Iniciar" del celular sigue igual. En computadora, la flecha del selector ahora despliega las
rutas sobre el mapa, no en el panel lateral. El selector muestra a la izquierda el icono de la ruta. Tipos y compilación pasan; falta verlo con datos reales.

**Aviso para Micha (patmic, 2027-01-01):** `localidad-ecosystem/` ahora es `webCore/`. Después de `git pull`, corre
`herramientas/ver-en-mi-pc.ps1`, que trae tu `.env` a la carpeta nueva, o muévelo a mano. Tu `.env` conserva
`COMPOSE_PROJECT_NAME=localidad`: así sigues con los mismos datos. Para pasar a `apprutalojana` hay que copiar antes los
volúmenes. `node_modules` se vuelve a instalar (`pnpm install`). Cambió el emisor de las sesiones (`JWT_ISSUER`): si tu
`.env` no lo fija, hay que volver a iniciar sesión.

**Aviso para patmic (Micha, 2026-12-31):** se cambió `backend/` y el contrato, con las migraciones 028 y 029: cupones que se
reclaman (`orders.coupons`), tandas impresas (`orders.coupon_batches`), cupones por plato, quién atendió cada pedido y la
calificación del trato. `orders-service` ahora consulta a `promos-service`
(`PROMOS_URL`, con valor por defecto). Está en [DECISIONES.md](DECISIONES.md) y se prueba con la
[guía](../design/02-guia-de-uso-y-pruebas.md). Falta verlo en celulares reales.

**Aviso para patmic (Micha, 2026-12-30):** se cambió `backend/` y el contrato, con las migraciones 024 a 027. La 026 suma
varios puestos por persona, `request_key` y pagos de varias formas; la 027, la lista de espera y el cambio de reservas. Con la
`025_menu_por_local.sql`, el menú pasó a ser de cada local, así que `/api/catalog/menu` acepta `?location=` y ya no existe `absent_at`. En
el mapa se conservó lo que hicieron tus iconos, tus votos y "Cómo llegar", con el aspecto anterior. Está en
[DECISIONES.md](DECISIONES.md). **Falta probarlo** en celulares reales y con una impresora de tickets.

**Aviso para Micha:** desde el 2026-12-29 solo existe `main`. `develop` y las ramas `feat/` se borraron, con todo su
contenido ya en `main`. En tu PC: `git fetch --prune`, `git switch main` y `git pull`. No vuelvas a subir `develop`.
Si tenías ahí algo sin subir, súbelo a `main`.

La carpeta `Webs` de la PC de Micha ya no se usa: las webs están en `webs/`. Lo privado quedó en su PC, en `privado/`.

**Ruta de café (patmic):** están listos la migración 020 y `herramientas/rutaCafe.ps1`, cargados en la PC de patmic:
17 paradas, con ubicaciones y horarios de KmCero. Ocho cafeterías de la app siguen sin ubicación confirmada.
Las pendientes están anotadas en el script. Se cambió `backend/`.

**Rediseño para el celular (Micha):** publicado el 2026-12-28 en la instalación de prueba, con la migración 022 y el
aspecto de los 46 negocios. Falta probarlo en celulares reales, sobre todo el QR con la cámara de un negocio.

**Locales, pedidos y reservas (Micha):** listo en `develop` y `main`, con la migración 023. Falta publicarlo en la
instalación de prueba. Se cambió `backend/`: el pedido y la reserva guardan su local, y pedidos consulta a reservas.

**Ruta del café en la instalación de prueba:** muestra 5 paradas, no las 17 de `rutaCafe.ps1`. Falta cargarlas ahí.

## Siguiente

| Qué | Quién | Listo cuando |
| --- | --- | --- |
| Poner el repositorio privado | patmic | GitHub lo muestra como privado; entonces entran los datos reales de las webs |
| Probar la versión unida con la [guía](../design/02-guia-de-uso-y-pruebas.md) | patmic | Tiene comentarios o el visto bueno |
| Conectar las webs con la app | Los dos | La web de un negocio usa los datos de la app y la abre para pedir |
| Comprobar el correo que envía el servidor | Micha | Llega un correo real para aceptar una cuenta, y su enlace abre la app |
| Dirección definitiva de la app | Los dos | El dominio apunta al servidor y se corre `desplegar.sh --dominio` |
| Probar en celulares reales | Micha | El mapa y el 360 van fluidos en un Android modesto y en un iPhone |
| Firmar la app de Android y publicarla en Google Play. Ya se arma una de prueba | Micha | Se instala desde la tienda y abre sin la barra del navegador |
| Foto de la fachada, para reconocer el local al llegar. Su lugar ya se ve, marcado "En desarrollo" | Los dos | El contrato tiene el campo, el panel la sube y la parada la muestra |
| Piloto | Los dos | Dos o tres negocios reales reciben pedidos |

## Hecho

- **Cuenta única.** El cliente entra con Google, o con correo y contraseña, y sirve en toda la ruta. Acepta su cuenta una
  vez, desde un correo; no hay códigos para entrar. Puede corregir sus datos o borrar su cuenta.
- **Rutas.** El mapa dibuja la ruta elegida, con sus paradas en orden, y la camina al pasar las fichas. Son datos:
  el superAdmin las cambia con `PUT /api/routes`, y un negocio suspendido sale solo de su ruta.
- **Iconos de ruta.** Cada ruta tiene dos SVG (tono base sin visitar, color fuerte visitado). Es el marcador del
  mapa, con el número abajo a la derecha, y sale en las tarjetas sin foto. Visita es un pedido pagado, una reserva
  cumplida o una estrella. Visto en la PC de patmic en tamaño celular, sin sesión iniciada. **Falta comprobar:** el
  color fuerte con un cliente real, la pantalla ancha y celulares. La compilación completa de Docker falló allí por
  la conexión con Docker Hub; solo se reconstruyó el portal. Se cambió `apps/` y `packages/` (patmic).
- **Mapa siempre a la vista.** En pantallas anchas el panel se esconde, se asoma al acercar el mouse y se
  amplía; en el celular es una hoja que se arrastra. Los negocios vecinos se preparan antes de tocarlos. Hay modo nocturno, "Iniciar ruta" con sus pasos, rutas por antojo y una ruta propia guardada en el equipo.
- **Página del negocio.** Tres secciones iguales en todos: Carta, Reservar y Premios. La portada lleva directo a la
  carta, y el código del cliente sale con un toque. Cada negocio lleva los colores y las letras de su propia web.
- **Carta.** Precio opcional, opciones por plato, ingredientes, foto y modelo 3D.
- **Pedidos.** Servirse o retirar, mesa por QR, cocina en vivo, cobro con QR, efectivo o tarjeta.
- **Calificaciones.** Quien pagó un pedido califica el negocio y sus platos. Quien cumplió una reserva califica el negocio.
- **Salón en vivo.** Cada mesa dice si está libre, ocupada, reservada, si llama o si pide la cuenta, y cuánto debe. Desde
  ahí se toma el pedido, se cobra toda la mesa o por pedidos, se divide, se da vuelto y se cambia de mesa. Recepción
  sienta a quien llega sin reserva.
- **Cobro.** Efectivo con vuelto, transferencia, tarjeta o QR en la pantalla del mesero, o de varias formas a la vez. Descuento con motivo, cupón del
  cliente, datos para la factura, y comanda y cuenta para imprimir desde el navegador.
- **Caja.** Se abre con un fondo, se anota lo que entra y sale, y se cierra contando. La gerencia ve la diferencia y los cierres.
- **Resumen del día.** Cuánto se vendió y cómo, quién cobró, qué se canceló y por qué, demoras y reservas. Se envía por WhatsApp.
- **Cliente en la mesa.** Llama al mesero o pide la cuenta desde su celular, y deja un comentario que solo lee el negocio.
- **Avisos por puesto.** Cada quien oye solo lo suyo y lo de su local. Un pedido cancelado, o corregido después de empezar,
  queda a la vista en la cocina hasta que alguien lo lee, aunque se recargue.
- **El turno en el celular.** Arriba se ve en qué local se trabaja y de quién es la sesión, que se cierra ahí mismo. Una
  persona puede tener varios puestos, con uno principal. La cocina y los pedidos van por pestañas, y despachos busca un
  pedido por nombre.
- **Sin internet.** Lo que se envía dos veces no se duplica, un pedido a medio tomar se conserva en su mesa, y lo que la
  cocina marca se guarda al volver la señal. Después de un corte, la app dice si se cobró y cuánto es el vuelto.
- **Agotados.** Cocina, salón y despachos apagan un plato desde su pantalla, en su local. A las seis horas se les
  pregunta si ya hay.
- **Mesa compartida.** Cada persona escanea el mismo código y pide desde su celular, con su cuenta o solo con su nombre.
  Todas ven qué pidió quién. El mesero cobra la mesa junta o persona por persona.
- **Tomar un pedido con fotos.** El mesero le muestra al cliente cada plato en grande, con lo que lleva. Tocar fuera de
  una ventana con algo escrito pregunta antes de cerrarla, en todo el panel y en la página del negocio.
- **Reservas.** Mesa elegida dentro del 360 o en una lista, sin cruces, con anticipación mínima. El negocio cambia la hora o
  las personas sin volver a anotarla, y lleva la lista de espera de quienes llegan sin reserva.
- **Varios locales.** El nombre del local está siempre arriba, junto al del negocio, y se cambia ahí o en un mapa con
  solo sus locales y la persona. Cada local tiene su menú, que se copia de otro al crearlo. Las mesas, los cupos, los
  pedidos y la cocina son de cada local, y sus QR impresos llevan local y mesa. El equipo ve solo los locales que le tocan.
- **Pedido para una reserva.** "Servirme aquí" pregunta si la persona ya está en el local. Si va a ir, reserva sin salir
  del pedido y la comida queda para esa hora. Antes de enviar se confirma el local. Lo que no se envió queda como borrador.
- **Llegada con QR.** El negocio lee el QR del cliente y ve su reserva, su mesa y su pedido; ahí lo sienta o lo cambia de mesa.
- **Premios.** Niveles con beneficios, y estrellas por visita o por consumo, con un QR que el negocio
  lee con la cámara, o su número de seis cifras. El QR es el mismo en toda la ruta y una guía corta muestra dónde está.
- **Panel del negocio.** Todo lo anterior, más equipo con permisos, varios locales, horario partido, apariencia,
  clientes con bloqueo y resultados.
- **Panel de la agencia.** Negocios, cobros, destacados y demanda: qué busca Loja y no encuentra. Los cobros tienen un
  registro con el mes que paga, el día en que se cobró, filtros y descarga para Excel.
- **Servidor.** Una sola dirección, despliegue en un comando y respaldos. Ver [DESPLIEGUE.md](DESPLIEGUE.md).
  Hay una instalación de prueba en línea desde el 2026-12-27, con los 46 negocios de la bitácora como demostración:
  sus premios, niveles y mesas son de ejemplo. No aparece en buscadores. La cuenta del superAdmin ya existe; falta
  comprobar que lleguen los correos para aceptar cuentas. La dirección la tiene Micha.
- **Acceso rápido.** En desarrollo, el panel se abre con un toque por perfil.
- **Ingreso `admin` por perfiles.** Despachos lleva el pedido de principio a fin; Gerencia personaliza el negocio. Al
  superAdmin no se le mira el perfil. La dirección es `/admin`, y `/panel` lleva ahí.
- **Bitácora.** Despachos y Gerencia ven los pedidos atendidos y cancelados: cada paso, su hora y quién lo dio.
- **Monitoreo dentro de `admin`.** Es una sección más del superAdmin; `/monitoreo` lleva ahí. Ya no hay un contenedor
  aparte para esa pantalla.
- **Datos a salvo al bajar todo.** La base tiene su contenedor y su volumen. Ver [la guía](../design/02-guia-de-uso-y-pruebas.md).
- **Logo e ingreso.** El logo de Ruta Lojana es un SVG y está en el portal, los paneles, el pie de los sitios y el ícono
  de la app. El ingreso `admin` es una sola pantalla centrada. Ver [diseño visual](../design/08-diseno-visual.md).
- **Negocio suspendido o de baja.** Su gerencia entra y consulta; la API y el panel no lo dejan cambiar nada.
- **Webs de los negocios.** Están en `webs/`, con su propio panel y su consola. Todavía guardan sus datos aparte y
  piden por WhatsApp: el código está junto, los datos no.

Los cuatro pendientes que se encontraron en la base quedaron resueltos: sesión única, conteo detrás de un proxy,
estados de las reservas, y bloqueo con anticipación mínima.

## Todavía no

Pago en línea, facturación electrónica, domicilio, WhatsApp Business, notificaciones con la app cerrada y tiendas
de aplicaciones.

## Probado

| Prueba | Resultado | Dónde |
| --- | --- | --- |
| `pnpm typecheck` y `pnpm test` | Pasan, 18 tareas | PC de Micha, 2026-12-27 |
| `go vet` y `go test ./...` | Pasan | PC de Micha, 2026-12-27 |
| `tests/smoke.mjs`, con lo de los dos unido | 21 de 21 | PC de Micha, 2026-12-27 |
| Aislamiento entre negocios | Pasa en los 8 servicios, sobre una base recién creada | PC de Micha, 2026-12-27 |
| Cliente, cocina y caja a la vez, en Chrome a 390 px y 1440 px | Pasa, también sobre las imágenes de producción | PC de Micha, 2026-12-27 |
| Instalar, actualizar, cambiar cuentas y dominio con `desplegar.sh` | Pasa | PC de Micha y servidor, 2026-12-27 |
| App en línea con HTTPS: mapa, carta, 3D, mesas en 360 y panel | Abren sin errores en Chrome, a 390 px y 1440 px | Servidor, 2026-12-27 |
| Versión unida: tipos, unidad, Go, recorrido 19 de 19 y aislamiento en 8 servicios | Pasa | PC de patmic, 2026-12-27 |
| Migrar la base que ya existía, y una recién creada | Pasa, sin perder datos | PC de patmic, 2026-12-27 |
| Pantallas de cliente, administrador, superAdmin, solo lectura y monitoreo, a 375 px y en computadora | Pasa | PC de patmic, 2026-12-27 |
| Perfiles Despachos y Gerencia: recorrido 20 de 20, aislamiento, y pantallas a 375 px y en computadora | Pasa | PC de patmic, 2026-12-27 |
| Webs: 49 pruebas de `plataforma` y compilación de `plataforma` y `centro` | Pasa | PC de patmic, 2026-12-27 |
| Rutas y página del negocio unidas a `main`: tipos, Go, `tests/smoke.mjs`, aislamiento y migración 016 | Pasa | PC de patmic, 2026-12-27 |
| Logo e ingreso centrado, a 375 px y 1366 px | Pasa | PC de patmic, 2026-12-27 |
| Bitácora y perfil Gerencia: tipos, Go, `tests/smoke.mjs` 21 de 21, aislamiento, y pantallas a 375 px y 1366 px | Pasa | PC de patmic, 2026-12-27 |
| Monitoreo en `/admin`: tipos, `tests/smoke.mjs` 21 de 21, y pantallas a 375 px y 1366 px | Pasa | PC de patmic, 2026-12-28 |
| Bajar todo con `down` y volver a subir: las 35 tablas del negocio comparadas antes y después | Iguales | PC de patmic, 2026-12-28 |
| Cuenta con contraseña y aceptación por correo: tipos, Go, `tests/smoke.mjs` 22 de 22, aislamiento, y pantallas a 375 px y 1366 px | Pasa | PC de patmic, 2026-12-28 |
| Mapa con panel, a 390 px y 1536 px, con datos públicos y sin enviar nada: volver de un negocio, de la cuenta y de pedidos deja el mapa igual | Pasa | PC de Micha, 2026-12-28 |
| Panel unido a las calificaciones y a la ruta de café: tipos, Go, `tests/smoke.mjs` 23 de 23, aislamiento, y pantallas a 390 px | Pasa | PC de Micha, 2026-12-28 |
| Versión con el panel, publicada con las migraciones 018 a 020 y seis rutas: mapa y reservas abren a 390 px | Pasa | Servidor, 2026-12-28 |
| Nombre del negocio en la esquina y nombre corto (migración 021): tipos, Go, `tests/smoke.mjs` 23 de 23, aislamiento, y pantallas a 390 px y 1440 px | Pasa | PC de Micha, 2026-12-28 |
| Cambio de parada sin saltos, en Chrome con tarjeta gráfica a 1536 px, y pedido a 390 px | Pasa | PC de Micha, 2026-12-28 |
| Publicada con la migración 021: mapa, pedido a medio armar y recorrido, en Chrome a 390 y 1536 px, sin errores | Pasa | Servidor, 2026-12-28 |
| Reservar y entrar con la cuenta dentro del panel, y seguir la ubicación | Sin hacer | |
| `ver-en-mi-pc.ps1` desde cero: seis ejemplos, los de la bitácora, cuatro rutas y reserva en 360. Otra vez encima: no cambia ningún negocio | Pasa | PC de patmic, 2026-12-28 |
| Calificaciones: tipos, Go, `tests/smoke.mjs` 23 de 23, aislamiento, y pantallas a 375 px y 1366 px | Pasa | PC de patmic, 2026-12-28 |
| Calificar tras una reserva: tipos, Go, `tests/smoke.mjs` 25 de 25, aislamiento, y pantallas a 375 px y 1366 px | Pasa | PC de patmic, 2026-12-29 |
| Salón, caja, recepción y avisos (migración 024): tipos, 8 pruebas del panel, Go, `tests/smoke.mjs` 26 de 26 y aislamiento en 8 servicios | Pasa | PC de Micha, 2026-12-30 |
| Mesero, cocina, despachos y recepción a la vez; dueño, superAdmin y cliente de principio a fin, en Chrome a 390, 820 y 1440 px | Pasa | PC de Micha, 2026-12-30 |
| Turnos del equipo (migraciones 026 y 027): tipos, 14 pruebas del panel, Go, `tests/smoke.mjs` 33 de 33, aislamiento, y 68 recorridos con Playwright a 390 px | Pasa | PC de Micha, 2026-12-30 |
| Avisos con el celular bloqueado, corte de wifi real, sonido y cámara en un celular | Sin hacer | |
| Imprimir en una impresora de tickets, y sonido en una tableta real | Sin hacer | |
| Correo real para aceptar una cuenta | Sin hacer | |
| Celulares reales | Sin hacer | |
| Código QR de toda la ruta (migración 022): tipos, Go, `tests/smoke.mjs` 24 de 24, aislamiento, y pantallas a 360 px y 1536 px | Pasa | PC de Micha, 2026-12-28 |
