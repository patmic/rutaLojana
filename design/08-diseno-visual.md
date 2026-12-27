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

Los tres estilos (`suave`, `energico`, `sutil`) están en
[presets.ts](../localidad-ecosystem/packages/motion-kit/src/presets.ts).

## Pantallas

| Pantalla | Estructura en celular |
| --- | --- |
| Portal | Mapa a pantalla completa, buscador y filtros arriba, tarjeta del negocio abajo y barra con Mapa, Pedidos, Premios y Yo |
| Sitio del negocio | Portada con cómo llegar, WhatsApp y llamar; barra con Carta, Reservar y Premios; el pedido aparece al agregar un plato |
| Ingreso | Correo y contraseña; debajo, el acceso rápido por perfil en demostración |
| Panel | Inicio con lo pendiente y barra inferior; el resto de secciones en Más. En computadora, menú lateral |
| Monitoreo | Alertas, estado por negocio, gráficas, trazas y eventos |

En computadora, el ingreso muestra a la izquierda un panel verde con montañas.

## Componentes

Botones, campos, tarjetas, avisos y paneles están en
[design-system](../localidad-ecosystem/packages/design-system/src/). Las pantallas usan esos componentes y las variables
`--rl-*`, así que un cambio de color o de borde se hace en un solo lugar.
