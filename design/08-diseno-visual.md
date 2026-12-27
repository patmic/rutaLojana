# Diseño visual

Todo se diseña primero para celular: ancho de 375 px, botones de al menos 44 px de alto y texto de
16 px en los campos.

## Marca Ruta Lojana

La usan el portal, la administración y el monitoreo. Se cambia en
[tokens.css](../packages/design-system/src/tokens.css).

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
[una plantilla](../packages/theme-templates/templates/) no modifica los negocios que ya existen.

|                  | Gastronomía típica      | Parrilla           | Cafetería                  |
| ---------------- | ----------------------- | ------------------ | -------------------------- |
| Carácter         | Cálida y artesanal      | Oscura e intensa   | Ligera y serena            |
| Principal        | `#9A3412`               | `#F97316`          | `#6F4E37`                  |
| Acento           | `#15803D`               | `#FACC15`          | `#0F766E`                  |
| Fondo            | `#FFFBF5`               | `#14100E`          | `#FAF7F2`                  |
| Tarjetas         | `#FFFFFF`               | `#211A17`          | `#FFFFFF`                  |
| Texto            | `#292017`               | `#F7EFE9`          | `#2B211B`                  |
| Títulos y textos | Fraunces y Nunito Sans  | Oswald e Inter     | DM Serif Display y DM Sans |
| Esquinas         | 1 rem                   | 0.375 rem          | 1.5 rem                    |
| Animación        | Suave, sube y desvanece | Enérgica, en capas | Sutil, se desvanece        |

## Animaciones

| Herramienta | Uso                                               |
| ----------- | ------------------------------------------------- |
| Motion      | Aparición de tarjetas, listas y promociones       |
| GSAP        | Portada al desplazarse                            |
| Lottie      | Animación opcional que cada negocio puede enlazar |

Los tres estilos (`suave`, `energico`, `sutil`) están en
[presets.ts](../packages/motion-kit/src/presets.ts).

## Pantallas

| Pantalla       | Estructura en celular                                                            |
| -------------- | -------------------------------------------------------------------------------- |
| Portal         | Buscador, mapa y tarjetas de negocios                                            |
| Landing        | Portada, carta, promociones, reservas o pedido, y barra inferior de secciones    |
| Ingreso        | Tarjeta de correo y contraseña; debajo, acceso rápido por perfil en demostración |
| Administración | Pestañas por sección que se desplazan de lado                                    |
| Monitoreo      | Alertas, estado por negocio, gráficas, trazas y eventos                          |

En el ingreso, desde 1024 px las dos tarjetas van una al lado de la otra.

## Componentes

Botones, campos, tarjetas, avisos y paneles están en
[design-system](../packages/design-system/src/). Las pantallas usan esos componentes y las variables
`--rl-*`, así que un cambio de color o de borde se hace en un solo lugar.
