# Diseño visual

Todo se diseña primero para celular: ancho de 390 px, texto de 18 px en lo que se lee, botones
principales de 56 px e íconos siempre con su palabra.

## Marca Ruta Lojana

La usan el portal, la administración y el monitoreo. Se cambia en
[tokens.css](../localidad-ecosystem/packages/design-system/src/tokens.css).

| Uso              | Color     |
| ---------------- | --------- |
| Principal        | `#0B5D4E` |
| Acento           | `#C2410C` |
| Fondo            | `#F3F6F5` |
| Tarjetas         | `#FFFFFF` |
| Texto            | `#13211E` |
| Texto secundario | `#566661` |
| Bordes           | `#D5DEDB` |

### Logo

![Logo de Ruta Lojana](../localidad-ecosystem/packages/design-system/src/logo.svg)

La Puerta de la Ciudad con su torre, las montañas, el sol y el camino, dentro de un aro. Es un SVG de trazos, con
fondo transparente, dibujado a partir de la imagen que entregó patmic.

| Archivo | Dónde se usa |
| --- | --- |
| [logo.svg](../localidad-ecosystem/packages/design-system/src/logo.svg) | Ingreso, panel del superAdmin, pie del sitio de cada negocio e ícono de esas pestañas |
| [icono.svg](../localidad-ecosystem/apps/portal/public/icono.svg) | Portal e ícono de su pestaña. Es una copia: si cambia el logo, se cambian los dos |
| `icono-180`, `icono-192`, `icono-512` y `icono-mascara-512` en [public](../localidad-ecosystem/apps/portal/public/) | App instalada en el celular. Se exportan del SVG |

En las pantallas va junto al nombre escrito "Ruta Lojana" siempre que hay espacio. No se estira ni se le cambian los
colores. El sitio de cada negocio conserva su propia marca: el logo de la plataforma solo sale en el pie.

Los títulos usan Bricolage Grotesque y los textos, la letra del sistema.

## Plantillas de los negocios

Un negocio nuevo copia una plantilla y después cambia lo que quiera en **Apariencia**. Editar
[una plantilla](../localidad-ecosystem/packages/theme-templates/templates/) no modifica los negocios que ya existen.

| | Gastronomía típica | Parrilla | Cafetería | Bar con vista | Dulces y postres | Mesa de autor |
| --- | --- | --- | --- | --- | --- | --- |
| Carácter | Cálida y artesanal | Oscura e intensa | Ligera y serena | Noche y luces | Clara y alegre | Sobria y elegante |
| Principal | `#9A3412` | `#F97316` | `#6F4E37` | `#E0A93B` | `#A8325E` | `#1F3D36` |
| Acento | `#15803D` | `#FACC15` | `#0F766E` | `#7DD3C0` | `#0E7C66` | `#9C6B1E` |
| Fondo | `#FFFBF5` | `#14100E` | `#FAF7F2` | `#120E1F` | `#FFF7F5` | `#F7F3EA` |
| Tarjetas | `#FFFFFF` | `#211A17` | `#FFFFFF` | `#1E1832` | `#FFFFFF` | `#FFFDF8` |
| Texto | `#292017` | `#F7EFE9` | `#2B211B` | `#F4EFFA` | `#331A24` | `#1C2421` |
| Títulos | Fraunces | Oswald | DM Serif Display | Syne | Gloock | Cormorant Garamond |
| Textos | Nunito Sans | Inter | DM Sans | Figtree | Karla | Mulish |
| Esquinas | 1 rem | 0.375 rem | 1.5 rem | 1.25 rem | 1.5 rem | 0.25 rem |
| Animación | Suave | Enérgica | Sutil | Suave | Sutil | Sutil |
| Dibujo de portada | Montañas | Brasas | Vapor | Noche | Azúcar | Mantel |

## Animaciones

| Herramienta | Uso                                               |
| ----------- | ------------------------------------------------- |
| Motion      | Aparición de tarjetas, listas y promociones       |
| GSAP        | Portada al desplazarse                            |
| Lottie      | Animación opcional que cada negocio puede enlazar |

Lo que se abre desde algo sale de ahí y vuelve ahí: el negocio, de la foto de su ficha; el pedido, de su cápsula; el panel
ancho, del borde del angosto. Son transiciones, así que a medio camino se pueden devolver. Quien pidió menos movimiento en su
equipo no las ve.

Los tres estilos (`suave`, `energico`, `sutil`) están en
[presets.ts](../localidad-ecosystem/packages/motion-kit/src/presets.ts).

## Pantallas

| Pantalla | Estructura en celular |
| --- | --- |
| Portal | Mapa a pantalla completa, logo y buscador arriba, tarjeta del negocio abajo y barra con Rutas, Pedidos, Premios y Yo |
| Sitio del negocio | Portada con cómo llegar, WhatsApp y llamar; barra con Carta, Reservar y Premios; el pedido aparece al agregar un plato |
| Ingreso | Una sola columna centrada: logo, nombre, perfil, correo, contraseña y acceso rápido en demostración |
| Panel | Inicio con lo pendiente y barra inferior; el resto de secciones en Más. En computadora, menú lateral |
| Monitoreo | Alertas, estado por negocio, gráficas, trazas y eventos |

El ingreso es igual en celular y en computadora. El logo se achica cuando la pantalla es baja, para que todo quepa sin
desplazarse desde 768 px de alto en computadora y 812 px en celular.

## Calificación con estrellas

Cinco estrellas doradas, iguales en todos los negocios, con el promedio y el número de votos: **4,6 (39)**. La última
se llena en parte. Salen solo cuando ya hay votos, en la tarjeta, en la lista de la ruta y en los platos. En la tarjeta del
celular van sobre la foto, con una estrella y el promedio. Nunca se muestra un promedio que nadie dio. Para calificar
son botones de 49 px, cómodos con el dedo. El componente es `Stars`, y `StarInput` para votar.

## Iconos de ruta

Cada ruta tiene dos archivos SVG de su temática. El de color fuerte es la insignia de los lugares ya visitados: va pequeña
junto al número en el mapa, sobre la foto de la tarjeta y en la lista. También identifica cada ruta al elegirla. El de tono
base queda disponible. El marcador del mapa es siempre el número de la parada, con el color del negocio.

| Ruta | Sin visitar | Visitado |
| --- | --- | --- |
| Café: grano tostado | [cafe-base.svg](../localidad-ecosystem/packages/design-system/src/route-icons/cafe-base.svg) | [cafe-visitado.svg](../localidad-ecosystem/packages/design-system/src/route-icons/cafe-visitado.svg) |
| Norte: aguja de brújula | [norte-base.svg](../localidad-ecosystem/packages/design-system/src/route-icons/norte-base.svg) | [norte-visitado.svg](../localidad-ecosystem/packages/design-system/src/route-icons/norte-visitado.svg) |
| Sur: sol | [sur-base.svg](../localidad-ecosystem/packages/design-system/src/route-icons/sur-base.svg) | [sur-visitado.svg](../localidad-ecosystem/packages/design-system/src/route-icons/sur-visitado.svg) |
| Miradores: cerros | [miradores-base.svg](../localidad-ecosystem/packages/design-system/src/route-icons/miradores-base.svg) | [miradores-visitado.svg](../localidad-ecosystem/packages/design-system/src/route-icons/miradores-visitado.svg) |
| Centro: torre | [centro-base.svg](../localidad-ecosystem/packages/design-system/src/route-icons/centro-base.svg) | [centro-visitado.svg](../localidad-ecosystem/packages/design-system/src/route-icons/centro-visitado.svg) |
| Brasa: llama | [brasa-base.svg](../localidad-ecosystem/packages/design-system/src/route-icons/brasa-base.svg) | [brasa-visitado.svg](../localidad-ecosystem/packages/design-system/src/route-icons/brasa-visitado.svg) |
| Mi ruta: corazón | [mi-ruta-base.svg](../localidad-ecosystem/packages/design-system/src/route-icons/mi-ruta-base.svg) | [mi-ruta-visitado.svg](../localidad-ecosystem/packages/design-system/src/route-icons/mi-ruta-visitado.svg) |
| Otra ruta: punto | [otra-base.svg](../localidad-ecosystem/packages/design-system/src/route-icons/otra-base.svg) | [otra-visitado.svg](../localidad-ecosystem/packages/design-system/src/route-icons/otra-visitado.svg) |

## Componentes

Una ventana (`Sheet`) con algo escrito pregunta antes de cerrarse, por cualquier camino. Si guarda cada cambio al hacerlo, lleva
`autosave`. Los formularios de página completa los cuida `LeaveGuard`, sin agregar nada en cada uno.

Botones, campos, tarjetas, avisos y paneles están en
[design-system](../localidad-ecosystem/packages/design-system/src/). Las pantallas usan esos componentes y las variables
`--rl-*`, así que un cambio de color o de borde se hace en un solo lugar.
