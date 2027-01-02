# Decisiones

Una línea por decisión, la más nueva arriba. Si una cambia, se agrega otra que diga cuál reemplaza; no se borra.
**Quién:** `Micha` o `patmic`.

| Fecha | Decisión | Quién |
| --- | --- | --- |
| 2027-01-02 | El icono de la ruta es el marcador también en el mapa 2D. Sin visitar va en contorno, con un dibujo para el mapa de día y otro para el de noche; visitado va lleno | Micha |
| 2027-01-02 | En computadora vuelve **Iniciar ruta** junto al selector. Reemplaza lo del 1 de enero sobre ese botón | Micha |
| 2027-01-02 | En las fichas, el nombre y el rubro van arriba, y el horario y las estrellas abajo, junto a los botones. En computadora, el panel ocupa dos séptimos de la pantalla, con 25 rem como mínimo | Micha |
| 2027-01-02 | Entre paradas que no son seguidas el mapa va directo, sin recorrer las del medio. Las páginas vecinas se preparan cuando el mapa se queda quieto | Micha |
| 2027-01-01 | El ingreso `admin` vuelve a **Despachos** y **Gerencia**, y el acceso rápido a esos dos por negocio. El panel ya no ofrece recepción ni varios puestos; las cuentas y el servidor se conservan. Reemplaza lo del 30 sobre el ingreso y los puestos | patmic |
| 2027-01-02 | La lista del mapa tiene el filtro **Con reservas**, y **Ver los negocios** desde Reservas la abre con él puesto. No se activan reservas en ningún negocio | patmic |
| 2027-01-02 | Las estrellas sin votos van solas, sin el texto «Sin votos» en ninguna pantalla; el lector de pantalla oye «Sin calificaciones». Reemplaza el texto de la línea siguiente | patmic |
| 2027-01-02 | Cada local muestra sus estrellas aunque no tenga votos: van vacías y dicen «Sin votos». Quién puede votar no cambia | patmic |
| 2027-01-02 | En el mapa, el icono de la ruta vuelve a ser el marcador de cada lugar, visitado o no, con el número abajo a la derecha. Tarjetas y lista no cambian. Reemplaza, solo en el mapa, lo del 30 sobre los marcadores | patmic |
| 2027-01-01 | `localidad-ecosystem` pasa a llamarse `webCore` (carpeta `webCore/`; en npm, `webcore`; en Docker el proyecto se llama `apprutalojana`). `localidad` solo se mantiene en los paquetes `@localidad/*`, el módulo de Go y la base de datos | patmic |
| 2027-01-01 | En computadora, el selector de ruta del mapa ya no tiene "Iniciar ruta". En el celular sigue "Iniciar" | patmic |
| 2027-01-01 | En computadora, la flecha del selector de ruta despliega las rutas debajo de él. En el celular sigue subiendo la hoja | patmic |
| 2026-12-31 | Los cupones se imprimen por tandas: cada papel con un código único y ofertas de uno o varios negocios. Las hace la agencia o cada negocio, y solo se canjean en la plataforma | Micha |
| 2026-12-31 | Lo que dan los papeles no sale en la página del negocio. Cada oferta tiene su cantidad, y cada cupón impreso vale para un plato | Micha |
| 2026-12-31 | Un papel se guarda en una sola cuenta, y cada persona tiene cada oferta una vez: si le toca repetida, el papel sigue sirviendo para otro | Micha |
| 2026-12-31 | En una tanda de la agencia, cada negocio ve cuántos de los suyos se guardaron y se usaron, pero no los códigos ni lo de los demás | Micha |
| 2026-12-31 | Un cupón se reclama, uno por persona y promoción, y la gerencia puede limitar cuántos hay. El equipo se lo puede dar a quien no usa la app | Micha |
| 2026-12-31 | El mesero aplica cupones, porque ya dicen cuánto valen. Los descuentos libres y el 2 × 1 siguen siendo de despachos y gerencia. Cambia lo del 30 | Micha |
| 2026-12-31 | Los cupones entregados viven en `orders`, junto al pedido que los usa: descontar y gastar es una sola operación. `promos` solo dice cuánto valen y hasta cuándo | Micha |
| 2026-12-31 | El QR es uno por persona y sirve para recibirla en cualquier negocio, tenga o no premios. Quien lo lee ve todo lo pendiente y lo atiende ahí mismo | Micha |
| 2026-12-31 | Se califica en tres pasos: platos, local y trato. Quién atendió se anota solo y está a un toque, no a la vista | Micha |
| 2026-12-31 | La gerencia ve la nota de cada persona del equipo desde 3 votos: con menos se sabría quién votó | Micha |
| 2026-12-31 | Un paso de cocina dice desde cuál estado se tocó (`from`). Si un compañero ya lo movió, no se le pasa por encima | Micha |
| 2026-12-31 | En las pantallas se dice mesero, cocina y despacho, en todos los negocios | Micha |
| 2026-12-30 | Una persona del equipo puede cubrir varios puestos. Uno es el principal: con ese abre el panel y firma en la bitácora. Los permisos se suman | Micha |
| 2026-12-30 | La sesión del equipo y de la gerencia se renueva hasta siete días después de cerrar la app; el token para trabajar sigue durando una hora. Quitarle el acceso a alguien, o cambiarle la contraseña, corta sus sesiones en diez minutos con la app abierta, y al volver si la tenía cerrada. El superAdmin no tiene ese margen. Antes había que entrar otra vez cada hora que el celular pasaba guardado | Micha |
| 2026-12-30 | Quien trabaja en varios locales confirma en cuál está la primera vez de cada día, y el local se ve siempre arriba. El día empieza a las 5 de la mañana, para no preguntar a medianoche en pleno servicio. Los avisos y los contadores son solo de ese local | Micha |
| 2026-12-30 | Cada envío que crea algo lleva una clave (`request_key`): si se corta el internet y la persona repite, recibe lo mismo y no un duplicado. Vale para pedidos, reservas, lista de espera y movimientos de caja | Micha |
| 2026-12-30 | En las tareas que se repiten todo el día no se pregunta antes: se ofrece Deshacer unos segundos, y por un instante no cuenta un segundo toque, porque caería en el de abajo | Micha |
| 2026-12-30 | Una cuenta se puede pagar de varias formas a la vez. Con qué se pagó se corrige mientras la caja de ese cobro siga abierta, solo despachos y gerencia, y queda en la bitácora. Precisa lo del 30: lo demás de un pedido cobrado sigue sin cambiarse | Micha |
| 2026-12-30 | La lista de espera es una reserva sin mesa, en estado `waiting`: no ocupa cupos ni mesas | Micha |
| 2026-12-30 | Un turno de reserva puede empezar más seguido que lo que dura, por ejemplo cada media hora. Si el negocio no lo cambia, todo sigue igual | Micha |
| 2026-12-30 | El navegador guarda la pantalla del panel, nunca sus datos, para que recargar sin internet no saque a la cocina de la app. Cambia lo que decía `sw.js` | Micha |
| 2026-12-30 | Se suma Playwright (`@playwright/test`), solo para pruebas: `pnpm recorridos` hace de cliente y de cada puesto en un celular, también cuando falla el internet o el servidor | Micha |
| 2026-12-30 | Cada local tiene su propio menú y se copia de otro cuando hace falta. Cambiar o borrar en uno no toca los demás. Reemplaza la carta única con `absent_at` del 28 | Micha |
| 2026-12-30 | El equipo puede quedar limitado a uno o varios locales, y así se rota. Lo aplica la base de datos en cada consulta, no solo la pantalla. Quien trabajaba en un local que se borra pasa al principal | Micha |
| 2026-12-30 | Desde la mesa se pide con solo el nombre, sin crear una cuenta: cuatro personas no esperan cuatro correos para comer. Vale para un negocio, por medio día y solo para servirse ahí; retirar, reservar y juntar premios siguen pidiendo cuenta. El negocio lo puede apagar. Cambia "visitante sin cuenta no compra" | Micha |
| 2026-12-30 | En una mesa cada quien pide desde su teléfono y ve qué pidió quién. Solo lo ve quien tiene ahí un pedido que el negocio ya confirmó, y de los demás, el primer nombre. Al pedir la cuenta dicen si es una sola o cada quien lo suyo | Micha |
| 2026-12-30 | Imprimir comandas y cuentas queda apagado. Se prende por equipo en Mi cuenta, para quien tenga impresora: todo está ya en la pantalla | Micha |
| 2026-12-30 | Lo agotado se vuelve a preguntar a las seis horas, hasta que haya o digan que no | Micha |
| 2026-12-30 | Un pago de la suscripción dice qué meses cubre y qué día se cobró, y un mes no se paga dos veces | Micha |
| 2026-12-30 | El mapa adelanta la portada de tres negocios a cada lado y deja abiertos de verdad solo uno o dos, según el equipo. Se descartó tener siete páginas vivas: gastan memoria y datos del celular para ganar décimas | Micha |
| 2026-12-30 | La cuenta es de la mesa, no de un registro aparte: son sus pedidos abiertos. Cobrar, mover y descontar se aplican a todos o a ninguno | Micha |
| 2026-12-30 | La caja se cuenta a ciegas: el equipo no ve cuánto debería haber, y la gerencia ve la diferencia. Usarla es opcional | Micha |
| 2026-12-30 | El equipo suma el puesto de recepción: reservas, mesas y premios, sin tomar pedidos ni cobrar | Micha |
| 2026-12-30 | Descuentos y caja son de despachos y gerencia. El mesero ve el cupón, pero no lo aplica | Micha |
| 2026-12-30 | Cancelar un pedido pide el motivo. Corregirlo solo quita platos; agregar es otro pedido en la misma mesa | Micha |
| 2026-12-30 | El comentario del cliente lo lee solo la gerencia y no dice quién lo escribió. Cambia lo del 28: además del promedio, el negocio lee esas palabras | Micha |
| 2026-12-30 | Se piden los datos para la factura, pero no se emite: el negocio los copia en su facturador del SRI | Micha |
| 2026-12-30 | En el ingreso, el perfil Despachos se llama Equipo, porque ahí entran también meseros, cocina y recepción. El puesto Despachos no cambia | Micha |
| 2026-12-30 | En el mapa vuelven los marcadores con número, la tarjeta compacta y las flechas claras. El icono de la ruta aparece solo en los lugares ya visitados. "Cómo llegar" sigue entre las flechas. Reemplaza el aspecto de los iconos de ruta del 29 y 30 | Micha |
| 2026-12-30 | Las estrellas de un negocio salen solo cuando ya tiene votos, también en el celular. Reemplaza "Sin votos" del 29 | Micha |
| 2026-12-30 | En el mapa, las flechas de paradas van en rojo cuando se pueden usar y "Cómo llegar" va entre ellas. Sale del recuadro del recorrido | patmic |
| 2026-12-30 | El icono de la ruta es el marcador del mapa, con el número abajo a la derecha, y aparece en las tarjetas sin foto. Reemplaza el icono suelto junto al número | patmic |
| 2026-12-29 | Cada ruta tiene dos archivos SVG de su temática: tono base sin visitar y color fuerte visitado, sueltos junto al número. Reemplaza la insignia opaca | patmic |
| 2026-12-29 | Las estrellas de cada negocio salen siempre en su tarjeta y en la lista de la ruta, también en el celular. Sin votos van vacías y dicen "Sin votos". En los platos sigue la regla anterior: solo con votos | patmic |
| 2026-12-29 | Solo existe la rama `main`: se trabaja y se sube ahí, sin pull request. Reemplaza el trabajo en `develop` del 2026-12-28 | patmic |
| 2026-12-29 | Cada ruta tiene un icono SVG, que es la insignia de sus negocios en el mapa: opaca hasta visitarlos. Visita es un pedido pagado, una reserva cumplida o un movimiento de estrellas | patmic |
| 2026-12-29 | El negocio se califica también tras una reserva cumplida, así sirve para los que no reciben pedidos. Los platos, solo quien los pagó | patmic |
| 2026-12-28 | "Atrás" retrocede un paso dentro del negocio, al mismo punto donde estaba la persona. Desde la primera sección, vuelve al mapa | Micha |
| 2026-12-28 | El botón de la ruta abre y cierra la lista de rutas. Al cerrarla, todo vuelve a como estaba, también el negocio que se veía | Micha |
| 2026-12-28 | El cliente tiene un solo QR para toda la ruta, que suma estrellas en el negocio que lo lea. Se abre desde la esquina de arriba en cualquier pantalla. Canjear un premio sigue pidiendo el código de ese negocio (migración 022) | Micha |
| 2026-12-28 | Un negocio solo ve el código exacto que le muestran, mientras esté vigente: no puede listar clientes de otros. Los de la ruta empiezan de 5 a 9 y los de un negocio, de 0 a 4 | Micha |
| 2026-12-28 | En el celular, la barra de abajo tiene solo tres íconos y el pedido flota encima. Reemplaza al pedido dentro de la barra | Micha |
| 2026-12-28 | En el celular, cada plato con foto se ve en grande. Un botón en la esquina le da la vuelta y dice qué lleva | Micha y patmic |
| 2026-12-28 | La app de Android abre la misma dirección a pantalla completa (`webCore/android/`). Lo que se publica en la web se ve ahí sin actualizar la app | Micha |
| 2026-12-28 | El código de premios se muestra como QR, con el número debajo por si la cámara falla. El panel lo lee con la cámara | Micha |
| 2026-12-28 | Cada negocio lleva los colores y las letras de su web (`webs/centro/src/data/identidades.json`). Reemplaza los colores generados a partir de uno solo | Micha |
| 2026-12-28 | En el celular, el mapa ocupa más de media pantalla y lo demás va en una hoja que se arrastra. Reemplaza el panel lateral, que queda para pantallas anchas | Micha |
| 2026-12-28 | En el celular, la portada y el cierre de cada negocio caben en una pantalla, y el texto base es de 16 px. En pantallas anchas sigue más grande | Micha |
| 2026-12-28 | Las estrellas de calificación solo se ven cuando ya hay votos | Micha |
| 2026-12-28 | La plataforma usa los colores del logo: azul marino, atardecer y dorado. El nombre de un negocio nunca va en una pastilla | Micha |
| 2026-12-28 | La página del negocio que sigue se prepara antes de abrirla, y se guardan tres a la vez: el cambio es un fundido. Una visita se cuenta solo cuando la página se ve | Micha |
| 2026-12-28 | En el celular, el pedido va en la barra de abajo junto a las secciones. No se agregan más barras fijas | Micha |
| 2026-12-28 | Cada negocio puede tener un nombre corto, de hasta 24 letras. Sin él se usa el completo, y la pantalla lo corta en dos líneas (migración 021) | Micha |
| 2026-12-28 | El mapa nunca se cierra: rutas, pedidos, premios y la página del negocio se abren en un panel a su lado. Solo la cuenta ocupa toda la pantalla | Micha |
| 2026-12-28 | La página del negocio va en un marco (`iframe`) de la misma dirección: conserva su tema y sus módulos, y volver no recarga el mapa | Micha |
| 2026-12-28 | Las rutas por antojo, `cafe` y `brasa`, son datos del servidor como las de zona. La ruta propia se arma en el navegador, con distancia aproximada | Micha |
| 2026-12-28 | Lo que espera al servidor se muestra en su lugar con la marca "En desarrollo", sin simular que funciona | Micha |
| 2026-12-28 | Los dos trabajan en `develop`. `main` recibe solo versiones estables, por pull request. Reemplaza a una rama por función | Micha |
| 2026-12-28 | `rutaLojana` es la única carpeta de trabajo; el proyecto aparte de las webs se deja de usar | Micha |
| 2026-12-27 | El ingreso del negocio se llama `admin` y tiene dos perfiles: Despachos (pedido, cocina y entrega) y Gerente (personaliza el negocio). Al superAdmin no se le valora el perfil | patmic |
| 2026-12-27 | El equipo suma el puesto de despacho. Salón y cocina siguen, y la cocina ya no confirma ni cobra | patmic |
| 2026-12-27 | La sesión del cliente queda abierta en su celular: 365 días que se alargan con las visitas. Otro código, solo en un equipo nuevo o al cerrar sesión | patmic |
| 2026-12-27 | Un negocio suspendido o de baja no atiende al público. Su administrador entra y solo consulta, su equipo no entra y los datos se conservan | patmic |
| 2026-12-27 | El panel tiene un acceso rápido por perfil, solo con datos de demostración y en desarrollo | patmic |
| 2026-12-27 | Los documentos y diseños del sistema viven en `design/`. Un cambio en el sistema los actualiza | patmic |
| 2026-12-27 | Un solo proyecto con dos vistas: la app Ruta Lojana y la web propia de cada negocio. Las webs viven en `webs/` y conservan sus herramientas | Micha |
| 2026-12-27 | Todo lo hecho entra a `main`, y se sigue desde lo que está en la PC de Micha | Micha |
| 2026-12-26 | Toda la ruta se abre en una dirección: portal, `/n/negocio`, `/panel` y `/monitoreo`. Así la sesión es una sola | Micha |
| 2026-12-26 | En el dominio propio de un negocio se mira la carta; pedir, reservar y ganar premios abre la app | Micha |
| 2026-12-26 | El mapa usa MapLibre con OpenFreeMap: sin clave ni costo. Reemplaza a Leaflet con los servidores de OpenStreetMap | Micha |
| 2026-12-26 | Los archivos de los negocios los guarda un servicio propio, `media-service`, no un proveedor externo | Micha |
| 2026-12-26 | Los sellos se suman con un código que dura tres minutos y se usa una vez | Micha |
| 2026-12-26 | La demanda se cuenta sin saber quién: ni cuenta, ni correo, ni dispositivo | Micha |
| 2026-12-26 | Un negocio destacado siempre dice "Promocionado" | Micha |
| 2026-12-26 | El equipo de un negocio tiene dos puestos: salón y cocina. Ninguno ve las ventas ni cambia la configuración | Micha |
| 2026-12-26 | La arquitectura de `main` se respeta. Las funciones de las webs se adaptan a ella | Micha |
| 2026-12-26 | El repositorio es la única memoria común de las dos IA | Micha |
| 2026-12-26 | Cada negocio tiene las mismas tres secciones: carta, reservas y premios | Micha |
| 2026-12-26 | La app es el portal, instalable desde el navegador. Flutter queda descartado porque los frontends ya son React | Micha |
| 2026-12-26 | La mesa se elige dentro del recorrido 360 y también en una lista | Micha |
| 2026-12-26 | La web de cada negocio es aparte, usa los mismos datos y abre la app para pedir | Micha |
| 2026-12-26 | Una sola cuenta de cliente para toda la ruta. Cada negocio puede bloquear a un cliente | patmic |
| 2026-12-26 | La carta y las promociones se ven sin iniciar sesión | patmic |
| 2026-12-26 | El negocio activa el cobro, aparece su QR y marca el pago a mano | patmic |
| 2026-12-26 | Las reservas llevan cupos, horarios y anticipación mínima | patmic |
| 2026-12-26 | El mapa usa un proveedor sin costo | patmic |
| 2026-12-26 | Los códigos salen de una cuenta de Google creada para la plataforma | patmic |
| 2026-12-26 | Dominios de Ruta Lojana, sobre infraestructura de Google | patmic |
| 2026-12-26 | Cobro a los negocios por suscripción mensual | patmic |
| 2026-12-26 | Domicilio y WhatsApp Business, después | patmic |
| 2026-12-27 | El cliente llega por dos lados: Ruta Lojana o la web propia del negocio. Todos los negocios comparten la app y la misma estructura | Micha |
| 2026-12-27 | El mapa se organiza por rutas a pie: las mismas de la bitácora de visitas | Micha |
| 2026-12-27 | Se dice "estrellas", no "sellos". Los niveles cuentan lo ganado en total: canjear no baja de nivel | Micha |
| 2026-12-27 | El logo de la plataforma es la Puerta de la Ciudad con el camino, en SVG | patmic |
| 2026-12-27 | El ingreso `admin` es una sola pantalla centrada, con el logo arriba | patmic |
| 2026-12-27 | El perfil Gerente pasa a llamarse Gerencia. Reemplaza el nombre de la decisión de los dos perfiles | patmic |
| 2026-12-27 | Despachos y Gerencia tienen una bitácora de los pedidos atendidos, con quién dio cada paso. No se puede editar | patmic |
| 2026-12-28 | El monitoreo es una sección de `/admin`, solo para el superAdmin. `/monitoreo` lleva ahí. Reemplaza la dirección aparte | patmic |
| 2026-12-28 | La base va en su propio contenedor con un volumen: bajar todo el sistema no borra datos | patmic |
| 2026-12-27 | Despachos lee el código de premios: quien cobra suma las estrellas y entrega el premio. La lista de clientes sigue sin ser suya | Micha |
| 2026-12-27 | El cliente entra con Google o con el código al correo. Es la misma cuenta: las une el correo. El panel de los negocios sigue con contraseña | Micha |
| 2026-12-27 | Al pedir para servirse en el local, la mesa se elige igual que en la reserva. Las reservadas no se ofrecen; las que están en uso sí, porque un grupo pide por separado | Micha |
| 2026-12-28 | El cliente entra con correo y contraseña, sin códigos. Al crear la cuenta recibe un solo correo para aceptarla. Google sigue igual. Reemplaza al código por correo del 27 | patmic |
| 2026-12-28 | Los clientes califican con 1 a 5 estrellas el negocio y los platos de un pedido pagado. Un voto por persona, que puede cambiar. Los negocios reales empiezan sin votos | patmic |
| 2026-12-28 | Un negocio puede estar en su ruta de zona y además en una temática, como la del café. Antes solo podía estar en una (migración 020) | patmic |
| 2026-12-28 | El local va en la barra de arriba, junto al nombre del negocio, y no en un botón al lado de "Mi pedido": así se ve también sin pedido, en Reservar y en Premios, y no tapa los platos | Micha |
| 2026-12-28 | La carta es una sola por negocio y cada producto guarda en qué locales no hay (`absent_at`). Se descartó una carta por local: habría que mantener precios y fotos dos veces | Micha |
| 2026-12-28 | El botón de arriba a la izquierda vuelve siempre a Ruta Lojana. Reemplaza a "un paso atrás" del mismo día: entre secciones están las pestañas | Micha |
| 2026-12-28 | En el celular las pestañas son Pedidos, Reservas y Premios. Las rutas se abren desde la hoja del mapa | Micha |
| 2026-12-28 | Un pedido para servirse más tarde va siempre con una reserva, que pone el local, la mesa y la hora | Micha |
| 2026-12-31 | Entre carta, reservas y premios hay un fundido corto hecho por el navegador (View Transitions). Donde no existe, o con "reducir movimiento", cambia sin animar | Micha |
| 2026-12-31 | En computadora, sobre la portada, las secciones van al centro; al bajar se corren a la derecha y dejan el sitio al nombre y al local. "Ruta Lojana" es el par de la cápsula del panel, en la otra esquina | Micha |
| 2026-12-31 | La app del cliente olvida su mesa a las 3 horas, aunque siga abierta, y antes si el equipo la desocupa | Micha |
| 2026-12-31 | Para decir la mesa, primero el código del letrero. El recorrido de 360 queda para cuando no se encuentra, y para reservar | Micha |
| 2027-01-01 | Pagar no desocupa la mesa: lo dice quien atiende, y la pantalla se lo pregunta cuando ya dio tiempo de comer. Se descartó saberlo por la ubicación del cliente: una página cerrada no la puede leer | Micha |
| 2027-01-01 | La página del negocio se desplaza libre, sin acomodarse sola en las secciones. Reemplaza el ajuste al soltar | Micha |
| 2027-01-01 | Una página trae todas sus fotos al abrir, y las vecinas de la ruta antes de que las pidan. Con el ahorro de datos del celular activado, no | Micha |
| 2027-01-01 | Quien abre la app dentro de TikTok, Instagram o Facebook recibe una versión ligera: mapa en 2D, sin adornos y sin preparar negocios vecinos. También los teléfonos que se noten lentos en cualquier navegador. Carta, pedidos, reservas y premios son los mismos | Micha |
| 2027-01-01 | El mapa 2D son imágenes ya dibujadas con nuestros colores (`herramientas/dibujar-mapa.mjs`), y no el mapa 3D simplificado: lo que traba es arrancar el 3D, y simplificarlo no lo arregla. El 3D queda a un toque | Micha |
| 2027-01-01 | Desde una red social, al terminar la entrada sale una ventana: abrir en Chrome o seguir ahí. Se cierra desde el primer momento: se descartó bloquearla, porque parecería que la app se colgó. Sale una vez por visita | Micha |
| 2027-01-02 | Los caminos a pie y en vehículo se calculan en el teléfono con las calles de OpenStreetMap de Loja (147 KB, solo cuando hacen falta), y no con un servicio de rutas: no cuesta, sirve con poca señal y la ubicación de la persona no sale de su teléfono. No conoce el tráfico | Micha |
| 2027-01-02 | La ruta empezada se guarda en la cuenta del cliente, para seguirla en otro equipo. Solo la parada, nunca la ubicación | Micha |
| 2027-01-02 | Para el auto se usa Google Maps desde «Cómo llegar». Una pantalla propia en Android Auto necesita una app nativa publicada en Play Store: queda para después | Micha |

## Por decidir

| Pregunta | Propuesta |
| --- | --- |
| ¿Qué servicios de Google y con qué presupuesto? | Sin propuesta todavía |
| ¿Quién administra la cuenta de Google y los dominios? | Sin propuesta todavía |

El precio está conversado. Se anota aquí cuando el repositorio sea privado.
