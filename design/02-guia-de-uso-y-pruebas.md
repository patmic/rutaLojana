# Guía para usar y probar Ruta Lojana

Todo corre en tu computadora con Docker y trae dos negocios de demostración: Tamal Lojano y El Fogón. El recorrido completo toma unos 40 minutos.

## 1. Encender y entrar

Abre Docker Desktop y ejecuta esto en PowerShell, dentro de la carpeta del repositorio:

```powershell
cd webCore
docker compose --profile all up --build -d --wait
```

Para apagar sin perder datos:

```powershell
docker compose --profile all down
```

### Accesos por perfil

El ingreso `admin` es una sola pantalla centrada, con el logo arriba y el acceso rápido debajo del botón **Entrar**.

| Perfil | Dirección | Cómo entra |
| --- | --- | --- |
| Cliente | http://localhost:4100 | Con su correo y contraseña. La primera vez toca **Crear cuenta** y la acepta desde el correo que llega al buzón de prueba, http://localhost:8025. Con `GOOGLE_CLIENT_ID` en `.env`, también con Google |
| Despachos | http://localhost:4100/admin | Marca **Despachos** y usa el acceso rápido, o `despacho@tamal-lojano.test` con la clave `DEMO_ADMIN_PASSWORD` de `.env`. Las cuentas de mesero y cocina (`salon@`, `cocina@tamal-lojano.test`) entran igual, con la misma clave, sin acceso rápido |
| Gerencia | http://localhost:4100/admin | Marca **Gerencia** y usa el acceso rápido, o `admin@tamal-lojano.test` y `admin@el-fogon.test` con la misma clave |
| superAdmin | http://localhost:4100/admin | Acceso rápido, o `superadmin@rutalojana.test` con la clave `SUPERADMIN_PASSWORD` de `.env`. No importa qué perfil esté marcado |
| superAdmin, monitoreo | http://localhost:4100/admin | La misma cuenta, en **Monitoreo**. `/monitoreo` lleva ahí |

La dirección anterior, `/panel`, lleva a `/admin`. La gerencia también puede marcar **Despachos** con su propia
cuenta para atender pedidos; mientras tanto solo ve eso. Una cuenta del equipo no puede entrar como Gerencia.
Donde esta guía pide Mesero o Cocina, entra con el correo de esa cuenta.

| También | Dirección |
| --- | --- |
| Sitio de Tamal Lojano | http://localhost:4100/n/tamal-lojano |
| Sitio de El Fogón | http://localhost:4100/n/el-fogon |
| Buzón de prueba (Mailpit) | http://localhost:8025 |
| Grafana | http://localhost:3030 |

**Usa siempre el puerto 4100.** Ahí la cuenta del cliente sirve en toda la ruta. Cada pieza también abre sola en su puerto (portal 4005, sitios 4000, panel 4010), pero el navegador las trata como sitios distintos y pide entrar en cada una.

Para ver las pantallas como en un celular, abre Chrome, pulsa F12 y luego Ctrl + Shift + M. Para usar dos perfiles a la vez, abre uno en una ventana de incógnito.

## 2. Portal y mapa

1. Abre la app. Deben verse dos marcadores sobre Loja.
2. Escribe un antojo en el buscador o toca **Abiertos ahora**. Si hay rutas cargadas, elige una arriba: el mapa la dibuja con sus paradas en orden.
   **Con reservas** deja solo los negocios que las reciben; tócalo otra vez para verlos todos. En **Reservas**, **Ver los
   negocios** abre la lista con ese filtro puesto.
3. En computadora, las flechas sobre las tarjetas pasan de una parada a otra, y se apagan al inicio y al final.
   Entre las dos, **Cómo llegar** abre Google Maps hasta la parada elegida, a pie o en vehículo según el modo.
4. Toca la tarjeta para ver el negocio. En su página, **Cómo llegar** abre el mapa del celular.
5. Abajo están **Pedidos**, **Premios** y **Yo**: reúnen lo del cliente en todos los negocios.

Las ubicaciones son inventadas, y los dos negocios de demostración no traen rutas. El superAdmin las carga con `PUT /api/routes`; sin ellas el mapa muestra todos los negocios a la vez. Se corrigen en el panel, en **Locales y horarios**.

**Insignias:** al visitar un lugar, su número gana el dibujo de la ruta. Para probarlo, entra como cliente, cumple una
reserva o paga un pedido en un negocio y vuelve al mapa.

### A pie, en vehículo y con guía

1. A la izquierda del mapa, dos botones eligen cómo vas: **a pie** o **en vehículo**. Cambian el camino y los tiempos; en
   vehículo se respeta el sentido de las calles. El modo queda recordado en ese equipo.
2. Toca **Iniciar** y permite tu ubicación. Una tarjeta dice el siguiente giro y cuánto falta, y el mapa te sigue. Si te
   sales del camino, busca otro. Al llegar lo avisa, y **Siguiente** te lleva a la próxima parada.
3. El parlante de la tarjeta lee los giros en voz alta.
4. Sin permiso, o lejos de Loja, la ruta se recorre igual con **Siguiente**.
5. Con la cuenta abierta en dos equipos, la ruta que empiezas en la computadora se ofrece en el teléfono con
   **Continuar**. Desde ahí avanzan juntas: el otro equipo tarda hasta 8 segundos en seguirte.
6. En vehículo, **Cómo llegar** abre la navegación de Google Maps hasta esa parada.

El camino se calcula en el teléfono: la ubicación no se envía ni se guarda. En la cuenta solo queda en qué parada vas.

Las calles son de OpenStreetMap y están en `apps/portal/public/calles`. Si cambian, se vuelven a preparar con
`node herramientas/trazar-calles.mjs`. No conoce el tráfico ni las calles cerradas por obras.

### La versión ligera

Quien toca el enlace en TikTok, Instagram o Facebook lo abre dentro de esa app, en un navegador más limitado. Ahí Ruta
Lojana se ve igual, pero con menos carga:

| | Versión completa | Versión ligera |
| --- | --- | --- |
| Mapa | En 3D | En 2D, con un botón **3D** para cambiarlo |
| Negocios vecinos | Quedan abiertos detrás | Solo se adelanta su portada |
| Portada del negocio | Con brasas, vapor o luces | Solo la foto |
| Cambiar de sección | Se funde la página entera | Fundido corto |

Carta, pedidos, reservas y premios funcionan igual en las dos.

Para probarla, envíate el enlace por TikTok o Instagram y ábrelo ahí:

1. Al terminar la animación sale una ventana: **Abrir en Chrome** (Safari en iPhone) o **Seguir aquí**. Se puede cerrar
   desde el primer momento y no vuelve a salir en esa visita.
2. Si esa red social no deja abrir Chrome, la ventana explica cómo hacerlo desde su menú.
3. Arriba queda un botón para abrirla en el navegador cuando se quiera.

Un teléfono que se nota lento en cualquier navegador también pasa a la versión ligera, sin ventana, y la app lo recuerda
dos semanas.

El mapa 2D son imágenes guardadas en la app. Si cambian los colores del mapa, o un negocio queda fuera de la zona dibujada,
se vuelven a hacer con `node herramientas/dibujar-mapa.mjs`. La zona está en `packages/map-kit/src/tiles.ts`.

## 3. Pedido, cocina y cobro

Usa dos ventanas: Tamal Lojano como cliente, y `/admin` como **Equipo**, puesto **Despachos**. El primer paso es de **Gerencia**.

1. **Gerencia:** en **Pedidos**, abre **Cobro y opciones** y sube tu QR en PNG o JPG de hasta 1 MB. Sin QR se puede cobrar en efectivo o con tarjeta.
2. **Cliente:** agrega platos y toca **Ver mi pedido**. Elige **Servirme aquí** o **Pasar a retirar**. Con **Servirme aquí** se abre **¿Dónde te sientas?**: elige la mesa en la foto de 360 o en la lista. Hasta aquí no se pide cuenta.
3. **Cliente:** toca **Enviar mi pedido** y escribe un correo cualquiera, por ejemplo `cliente@ejemplo.test`.
4. **Cliente:** toca **Crear cuenta** y escribe correo y contraseña. Abre el correo en el buzón de prueba, toca el enlace, escribe nombre y celular, y **Aceptar y entrar**. Vuelve al negocio con su pedido guardado para enviarlo. Desde entonces entra solo con correo y contraseña.
5. **Despachos:** el pedido aparece solo. Toca **Confirmar y enviar a cocina**.
6. **Despachos:** toca **Empezar a preparar**, **Está listo** y, al darlo al cliente, **Entregar**. La pantalla **Cocina** muestra lo mismo en grande. El cliente ve cada paso al instante.
7. **Despachos:** toca **Cobrar** y elige efectivo, transferencia, tarjeta o QR. En efectivo calcula el vuelto. El QR sale en esa pantalla, y con **Mostrarlo en su celular** aparece en el del cliente.
8. **Despachos:** revisa en tu banco que el dinero llegó y márcalo como pagado.

El sistema no comprueba el pago con el banco. Lo confirma la persona del negocio.

### Salón y caja

Abre tres ventanas de Tamal Lojano: **Mesero**, **Cocina** y **Recepción** (`recepcion@tamal-lojano.test`). Toca la pantalla una vez para que suenen los avisos.

La primera vez del día, quien trabaja en varios locales dice en cuál está. Queda arriba a la izquierda, y ahí se cambia. Arriba
a la derecha está su sesión: quién es, sus puestos y **Cerrar sesión**.

1. **Recepción:** en **Salón**, toca una mesa libre y **Sentar aquí**. Esa mesa deja de ofrecerse en las reservas en línea.
2. **Mesero:** toca la mesa, **Tomar pedido**, elige platos y envíalo. La **Cocina** suena y lo muestra.
3. **Cocina:** **Empezar** y **Está listo**. El mesero oye el aviso y, al llevarlo, toca **Entregar**.
4. **Cliente:** abre `http://localhost:4100/n/tamal-lojano?mesa=Mesa%204`, pide y toca **Llamar al mesero** o **Pedir la cuenta**.
   La mesa cambia de color en el salón.
5. **Mesero:** toca la mesa y **Cobrar**. Se cobra toda la mesa o solo algunos pedidos, y **Dividir la cuenta** dice cuánto pone cada uno. Si pagan parte en efectivo y parte por transferencia, usa **De varias formas**.
   Pagar no desocupa la mesa: cuando se levanten, **Desocupar mesa**. Si nadie lo hace, media hora después de servir y diez minutos
   después de cobrar el salón pregunta **¿Ya se fueron?**, y **Siguen aquí** lo calla un cuarto de hora. A las tres horas se da por libre.
6. **Despachos:** con un cupón en el pedido, **Descontar** aplica la promoción. **Descuento** sirve para una cortesía, con su motivo.
   Si alguien se equivocó de forma de pago, **Corregir pago** lo arregla mientras la caja siga abierta.
7. **Despachos:** en **Caja**, ábrela con un fondo, anota un gasto y ciérrala contando el dinero. **Gerencia** ve en **Cierres** si cuadró.
8. **Cocina:** **Agotados** apaga un plato, y sale de la carta al instante. A las seis horas la pantalla pregunta si ya hay:
   **Sí, ya hay**, **Todavía no** o la **X**, que no vuelve a preguntar.

Al tomar un pedido, tocar la foto muestra el plato en grande para enseñárselo al cliente, y **Fotos** cambia toda la carta a
imágenes. Tocar el nombre o el **+** lo agrega. Si tocas fuera con algo a medias, primero pregunta.

**Imprimir** aparece solo en los equipos donde se prende **Tiene una impresora de tickets**, en **Mi cuenta**. Son la comanda
para la cocina y la cuenta de la mesa. Ninguna es una factura.

### Una mesa, varios celulares

1. Abre `http://localhost:4100/n/tamal-lojano?mesa=Mesa%205` en dos ventanas privadas: son dos personas de la misma mesa.
2. En cada una agrega un plato, toca **Mi pedido**, **Enviar mi pedido** y escribe un nombre. No hace falta crear una cuenta.
3. **Mesero:** confirma los dos con **A cocina**. Desde ahí las dos personas ven **Lo que va en Mesa 5**: quién pidió qué, y cuánto va. **Invitar a mi mesa** muestra el mismo código para otra persona.
4. Una toca **Pedir la cuenta** y elige **Cada quien lo suyo** o **Una sola cuenta**.
5. **Mesero:** en la mesa, **Cobrar** deja elegir a una persona o **Todo junto**. Después de cobrar a una, sigue lo que falta.

Para pedir siempre con cuenta, Gerencia apaga **Pedir en la mesa sin crear una cuenta** en **Pedidos, Cobro y opciones**.

### Calificar

1. **Cliente:** con el pedido entregado y pagado, la app ofrece calificar una vez, sola. Después queda **Calificar** en ese
   pedido, y **Califica tu pedido** en el portal.
2. Son tres pasos: los platos, el local y el trato. Cada estrella se guarda al tocarla y se puede cambiar.
3. La X o **Más tarde** lo dejan para después. Tocar fuera pregunta antes.
4. En el paso del local, **Ver dónde te sentaste** abre el 360 en esa mesa, con las demás zonas abajo. Sale si el negocio subió
   sus fotos de 360.
5. En el paso del trato, **Ver quién te atendió** muestra al mesero, la cocina y el despacho. Se anota solo, con el nombre que
   cada persona tiene en **Equipo**.
6. **Gerencia:** en **Clientes, Opiniones**, está el trato del personal. La nota de cada persona sale desde 3 votos, para que no
   se sepa quién votó.

Vuelve a la carta: el plato ya muestra el promedio. En el portal, la tarjeta del negocio y la lista de la ruta muestran el suyo.

También se califica el negocio tras una reserva cumplida, pida o no comida por la app:

1. **Gerencia:** en **Reservas**, marca **Ya llegó** y luego **Ya se fue**.
2. **Cliente:** abre **Reservas** en el portal y toca **Califica tu visita**. Las estrellas están arriba, en **Reservar**.
   Si el negocio no marcó **Ya se fue**, se puede calificar cuando pasa la hora de la reserva.

El comentario es privado: la gerencia lo lee en **Clientes, Opiniones**, sin
saber de quién es. Lo que no tiene votos no lleva estrellas. Los seis negocios de demostración traen votos ficticios, cargados con
[`calificaciones.sql`](../herramientas/demo/calificaciones.sql); los de la bitácora son reales y empiezan sin votos.

### Bitácora de pedidos

Con **Despachos** o **Gerencia**, abre **Bitácora** en el menú. En el celular, Gerencia la encuentra en **Más**.

1. **Atendidos** reúne los pedidos pagados y entregados; **Cancelados**, los que no siguieron. Un pedido pagado sin
   entregar todavía está en **Pedidos**.
2. Toca un pedido: se ven sus pasos con la hora y quién dio cada uno, además de los platos y el total.
3. Cambia las fechas o busca por cliente o número. Al abrir muestra los últimos 7 días.

De los pedidos anteriores al 27-12-2026 se ven las horas que ya se guardaban, sin el nombre de quien los atendió.

## 4. Promociones y cupones

1. **Gerencia:** en **Promociones**, crea una con cupón, su fecha de inicio y de fin y, si quieres, cuántos hay. La lista dice
   cuántos se entregaron y cuántos se usaron.
2. **Cliente:** en la página del negocio, toca **Reclamar cupón** y entra con su cuenta. Es uno por persona, y queda también en
   **Premios, Tus cupones**.
3. **Mesero o despacho:** al tocar **Cobrar**, el cupón de esa persona sale solo. **Descontar** lo aplica y **Quitar** lo
   devuelve.
4. **Alguien que no usa la app:** en **Cobrar**, toca **Usar un cupón** y elígelo de la lista. En la bitácora queda quién lo puso.
5. **Darle un cupón**, después de leer el QR de alguien, se lo guarda en su cuenta.

El 2 × 1 depende de los platos: lo calcula despacho o gerencia. Con la promoción en pausa o terminada, ningún cupón descuenta. Si
se cancela el pedido, el cupón vuelve a su dueño.

Una promoción puede ser para toda la cuenta o para un plato, y valer para uno solo o para todos los que pidan.

### Cupones impresos

Papeles para repartir, cada uno con un código que no se repite y vale una vez. Solo se canjean en la plataforma.

1. **Agencia:** como superAdmin, abre **Cupones** y toca **Tanda de cupones**. Agrega lo que ofrece cada negocio: el plato, el
   descuento y cuántos. Por ejemplo, 20 % en un tamal, 100 cupones, y 10 % en una cecina, 50.
2. Elige cuántos papeles. Las ofertas se reparten parejo y ninguna se repite en el mismo papel.
3. **Imprimir:** tarjeta, 10 por hoja, o volante, 4 por hoja. Se puede volver a imprimir: no salen los que ya tienen dueño.
4. **Cliente:** escanea el papel con la cámara, toca **Guardar en mi cuenta** y entra o crea su cuenta. Si tiene que aceptarla en el
   correo, al volver sigue en su cupón. Queda en **Premios, Tus cupones**.
5. **Mesero o despacho:** al cobrarle, el cupón sale solo. Si trae el papel y no usa la app, **Cobrar, Leer cupón impreso** lo lee
   con la cámara o escribiendo el código.
6. **Un negocio** hace sus propias tandas en **Promociones, Cupones impresos**. Ahí ve también cómo van las de la agencia donde
   participa: cuántos se guardaron y cuántos se usaron, sin los códigos ni lo de los demás.
7. **Anular** deja sin valor los papeles que nadie guardó. Los que ya están en una cuenta siguen valiendo.

El QR impreso lleva la dirección de la app. **Imprime las tandas de verdad cuando esa dirección sea la definitiva**: si cambia, los
papeles repartidos dejan de abrir, aunque el código escrito debajo sigue sirviendo.

## 5. Reservas y mesas

1. En El Fogón, toca **Reservar**. Elige día, personas y hora. Los lunes está cerrado.
2. Elige una mesa en la lista. Si el negocio subió su foto de 360, también se elige dentro de la foto.
3. Como gerencia de El Fogón, abre **Reservas** y toca **Confirmar**. El cliente ve el cambio sin recargar.
4. **Cambiar** corrige la hora, las personas o la nota. Si su mesa sigue ocupada cuando llegan, **Ya llegó** pide elegir otra.
5. **Anotar grupo** lleva la lista de espera, en orden de llegada. Está en **Reservas** y en **Salón**.
6. Ahí mismo se configuran zonas, mesas, cupos, anticipación mínima y cada cuánto empieza un turno. **QR para las mesas** imprime un letrero por mesa: al escanearlo, el pedido llega con su número.

## 6. Premios

1. **Cliente:** abre **Premios** y muestra su código. Dura 3 minutos y sirve una vez.
2. **Gerencia o salón:** en **Premios**, escribe el código. Se ven el nombre y las estrellas, y se suman o se entrega el premio.
3. En **Premios y reglas** se decide si la estrella es por visita o por consumo, qué premios hay y qué niveles, con el beneficio de cada uno. Canjear no baja de nivel.

## 7. Perfiles de un negocio

Las cuentas nuevas se crean como **Despachos**, **Salón** (mesero) o **Cocina**. Las de recepción o varios puestos que ya
existían siguen entrando con su correo y clave.

**Mesero** ve **Salón**, **Pedidos**, **Reservas** y **Premios**. **Recepción** ve **Salón**, **Reservas** y **Premios**, sin tomar pedidos
ni cobrar. **Cocina** ve solo su pantalla.

**Despachos** ve **Salón**, **Pedidos**, **Cocina**, **Caja**, **Bitácora**, **Premios** y **Mi cuenta**: recibe, prepara, entrega y cobra. En **Premios** solo lee el código del cliente. No ve los resultados de ventas, clientes ni configuración.

**Gerencia** personaliza su negocio y puede consultar y atender el día a día:

- **Inicio:** lo pendiente, el resumen de hoy o de otro día, lo que le falta a la página y los resultados.
- **Caja:** el turno abierto con lo que debería haber, y los cierres anteriores.
- **Menú:** productos y servicios con foto, precio, opciones, ingredientes y modelo 3D. Agotado, deja de poder pedirse.
- **Clientes:** quienes entraron, con un botón que abre WhatsApp, y sus opiniones. Bloquear impide pedir y reservar solo en ese negocio.
- **Apariencia:** título, colores, letra y animación, con vista previa.
- **Locales y horarios:** datos, mapa, horario partido y otros locales. Un local nuevo empieza con el menú copiado de otro,
  o vacío. En **Menú** se elige el local y se cambia solo el suyo; **Copiar menú** trae el de otro. Cada zona de mesas es de
  un local, y Salón, Pedidos, Cocina y Reservas se filtran por local.
- **QR para imprimir:** en Reservas, Mesas. Hay uno por mesa y uno de la carta, por cada local.
- **Leer QR:** en Salón, Pedidos, Reservas y Premios. Es un solo QR por persona: muestra su reserva, su pedido y sus cupones, y
  desde ahí se la sienta, se le entrega y se le cobra, según el puesto. Sirve aunque el negocio no dé premios.
- **Promociones:** ofertas y cupones con fecha de inicio y de fin.
- **Equipo:** cuentas de despacho y caja, de mesero, de recepción y de cocina. Ninguna ve las ventas ni cambia la configuración.
  Con varios locales se marca en cuáles trabaja cada persona: solo ve los pedidos, las mesas y las reservas de esos.

### superAdmin

1. En **Negocios**, crea uno: datos, ubicación, plantilla, y correo y clave de su gerencia.
2. Abre un negocio. El superAdmin hace todo lo anterior y además ve **Plataforma**: módulos, dominio, estado y cobros.
3. Apaga un módulo. Su sección desaparece del sitio al recargar.
4. Toca **Suspender**. En unos segundos el sitio deja de verse. Su gerencia todavía entra, pero solo consulta. **Reactivar** lo devuelve.
5. En **Cobros**, **Anotar pago** pide desde qué mes paga, cuántos meses y qué día se cobró. **Registro** los filtra por fecha,
   negocio, forma de pago y concepto, y los descarga para Excel.
6. **Dar de baja** lo saca de la plataforma y conserva sus datos.

### Recorridos automáticos

`pnpm recorridos`, desde `webCore/` y con el entorno levantado, abre Chrome del tamaño de un celular y hace de
cada persona. Si tu entorno usa otro puerto, define antes `APP_URL`. Con el nombre de un archivo corre solo ese.

| Archivo | Qué hace la persona |
| --- | --- |
| `cliente` | Pide con el QR y solo su nombre, cambia de idea, cancela a tiempo y tarde, le cancelan, comparte la mesa, se le agota un plato, pide para llevar, reserva y cancela |
| `cliente-fallos` | Se le corta el internet antes y después de enviar, recarga, toca dos veces, el servidor falla, su pedido ya no existe, su sesión vence, la carta no carga |
| `mesero` | Toma, corrige y mueve pedidos, recarga a la mitad, se agota un plato, cancela una mesa entera, se le corta el internet |
| `cocina` | Toca dos veces, se equivoca, le corrigen y le cancelan lo que ya empezó, marca sin internet |
| `recepcion` | Lista de espera, reserva por teléfono, cambio de hora, mesa ocupada, cancelar por error |
| `despacho` | Busca un pedido, cobra de varias formas, se corta al cobrar, otro ya cobró, corrige el pago |
| `qr-y-cupones` | Llega con un QR y tiene reserva y pedido, reclama un cupón, recibe uno sin usar la app, dos piden el último |
| `tandas` | La gerencia imprime una tanda, alguien guarda el papel en su cuenta, otra persona lo trae sin usar la app, dos pelean el mismo |
| `computadora` | En pantalla grande: amplía, esconde y cambia de sección. También vacía su pedido, vuelve otro día y la app ya no recuerda su mesa |
| `telefono` | Desocupa una mesa que ya pagó, baja por un pedido largo sin perder de quién es, vuelve al mapa con atrás, y revisa fichas, fotos y transiciones |
| `ligera` | Llega desde TikTok o Instagram: cierra la ventana, mueve y acerca el mapa 2D, pasa fichas, pide, reserva y ve sus premios |
| `guia` | Cambia entre a pie y en vehículo, sigue la guía hasta la primera parada, se sale del camino, está lejos o sin permiso, y continúa en el teléfono la ruta que empezó en la computadora |
| `calificar` | Califica por pasos, toca fuera, lo deja para más tarde y lo termina |
| `equipo` | Dos cocineros y dos meseros sobre los mismos pedidos, cada uno con su celular |
| `sesion` | Cierra sesión en cada puesto, elige su local del día, varios puestos, celular guardado, le quitan el acceso |

Dejan datos de prueba en Tamal Lojano.

## 8. Monitoreo en vivo

Entra a `/admin` como superAdmin, abre **Monitoreo** (en el celular, dentro de **Más**) y deja la ventana abierta mientras navegas por una landing.

- **Estado por negocio:** verde es bien, amarillo es atención y rojo es falla. Un círculo vacío significa que nadie lo usó en los últimos 5 minutos.
- **Trazas:** toca una para ver el recorrido de la petición, del navegador al gateway y al servicio, con su `X-Trace-ID`.
- **Latencia y errores:** por módulo y en el tiempo.
- **Eventos recientes:** llegan al instante. **Solo problemas** filtra los avisos y errores.

Para ver una falla real, detén el servicio de promociones:

```powershell
docker compose stop promos-service
```

Abre la landing de El Fogón y recárgala unas 8 veces. El resto del sitio sigue funcionando, la celda pasa a rojo y se abre una alerta en unos 10 segundos. Para volver a la normalidad:

```powershell
docker compose start promos-service
```

Con `docker compose stop mfe-promos` pruebas lo mismo, pero con el microfrontend caído. La alerta se cierra sola cuando los errores salen de la ventana de 5 minutos.

## 9. Probar desde tu celular

El celular y la computadora deben estar en la misma red wifi. Busca la IP de tu computadora con `ipconfig`, cambia esta línea de `.env` y vuelve a ejecutar el comando de encendido:

```text
BIND_ADDRESS=0.0.0.0
```

Abre en el celular `http://192.168.1.23:4100`, con tu IP en lugar de la del ejemplo. Si no carga, permite Docker en el Firewall de Windows para redes privadas.

Esto deja los puertos a la vista de toda la red, incluida la base de datos. Con `DEMO_QUICK_LOGIN=true`, cualquiera en esa red podría entrar como superAdmin. Hazlo solo en una red de confianza y regresa a `127.0.0.1` al terminar.

## 10. Dominio propio de un negocio

1. Apunta el DNS del dominio al servidor donde publiques Ruta Lojana.
2. En **Plataforma**, el superAdmin escribe el dominio, por ejemplo `mi-negocio.com`.
3. En ese dominio se mira la carta. Pedir, reservar y ganar premios abre la app.

Falta probarlo con un dominio real y su certificado.

## 11. Encender solo una parte

| Quiero                           | Comando                                                       |
| -------------------------------- | ------------------------------------------------------------- |
| La carta con su servicio         | `docker compose --profile catalog up -d --wait`               |
| El backend básico y el monitoreo | `docker compose --profile core --profile monitoring up -d`    |
| Un solo contenedor               | `docker compose --profile all up -d --no-deps orders-service` |

Los perfiles son `core`, `auth`, `catalog`, `promos`, `reservations`, `orders`, `loyalty`, `media`, `edge`, `frontends`, `admin`, `monitoring` y `all`.

### Bajar todo sin perder datos

```powershell
docker compose --profile all down
docker compose --profile all up --build -d --wait
```

La base corre en su propio contenedor, `postgres`, y guarda todo en el volumen `apprutalojana_postgres-data`. Las fotos
están en `apprutalojana_media-data`. Bajar borra los contenedores, no los volúmenes. **No agregues `-v`:** eso sí los borra.

Para guardar una copia de la base antes de un cambio grande:

```powershell
docker compose exec -T postgres sh -c 'pg_dump -U $POSTGRES_USER -d $POSTGRES_DB -Fc -f /tmp/base.dump'
docker compose cp postgres:/tmp/base.dump base.dump
```

Mueve `base.dump` fuera del repositorio: tiene datos de clientes.

## 12. Pruebas automáticas

```powershell
node tests/smoke.mjs
```

Recorre la API completa en 26 pasos y termina con “Todo correcto”. Deja clientes, pedidos y dos cuentas de prueba en la base.

```powershell
docker compose --profile core run --rm db-migrate /database/tests/run.sh
```

Comprueba que un negocio no puede ver los datos de otro.

```powershell
node tests/fluidez.mjs tiktok
```

Hace el recorrido de un cliente con el procesador frenado y dice cuántos cuadros por segundo tuvo cada momento. Con
`chrome` mide la versión completa. Sirve para comparar antes y después de un cambio en la misma computadora; no dice cómo
irá en un teléfono concreto.

Para borrar **todos** los datos y empezar de cero con los dos negocios de demostración:

```powershell
docker compose --profile all down
docker volume rm apprutalojana_postgres-data
docker compose --profile all up -d --wait
```

## Las webs propias

La web propia de cada negocio está en `webs/` y se enciende aparte. Los pasos están en su [README](../webs/README.md).

## Antes de abrirlo al público

- [ ] Publicar con `herramientas/desplegar.sh`: crea claves nuevas, apaga los datos y el acceso de demostración y deja abierta una sola dirección. Ver [DESPLIEGUE.md](../docs/DESPLIEGUE.md).
- [ ] Conectar la cuenta de correo de Google. Hoy los correos de aceptación llegan solo al buzón de prueba.
- [ ] Programar los respaldos con `herramientas/respaldar.sh`.
- [ ] Tener en cuenta que el mapa usa OpenFreeMap: es gratis y sin clave, pero no garantiza el servicio.

WhatsApp funciona con enlaces que abren el chat. El sistema no envía mensajes por su cuenta.

## Si algo falla

| Qué pasa                                | Qué hacer                                                                      |
| --------------------------------------- | ------------------------------------------------------------------------------ |
| Una pantalla no abre                    | `docker compose --profile all ps` y busca lo que no diga “healthy” o “Up”      |
| Quiero ver el error de un servicio      | `docker compose logs --tail 50 orders-service`                                 |
| “Demasiados intentos” al entrar         | Espera un minuto: hay un límite de 10 entradas por minuto                      |
| Las horas del monitoreo salen atrasadas | Reinicia Docker Desktop. Su reloj se retrasa cuando la computadora se suspende |
