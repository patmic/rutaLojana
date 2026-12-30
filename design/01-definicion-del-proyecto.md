# Ruta Lojana: documento de definición del proyecto

Ruta Lojana es una plataforma para negocios de la ciudad de Loja. Cada negocio tiene su propia página, pensada para el celular, y un portal central los reúne en un mapa. La primera versión está construida y funciona en tu computadora. Aún no está lista para el público.

El texto marca el origen de cada decisión, para que puedas analizarla:

- **Pedido:** lo escribiste tú.
- **Aceptado:** lo propuso Claude y lo aprobaste.
- **Supuesto:** Claude lo asumió y falta que lo confirmes. La lista completa está en la sección de decisiones.

Cuando dos pedidos se contradicen, vale el más reciente. El estado es el del 27-12-2026. La foto del primer día está en [DEFINICION.md](../docs/DEFINICION.md).

## Novedades desde la versión anterior

El 27-12-2026 se unió en `main` el trabajo de las dos computadoras. Los pasos para probar cada parte están en la [Guía de uso y pruebas](02-guia-de-uso-y-pruebas.md).

| Cambio | Estado el 27-12-2026 |
| --- | --- |
| Una sola dirección para portal, negocios, panel y monitoreo, con una sola sesión de cliente | Implementado |
| App del cliente instalable: mapa, pedidos, premios y cuenta | Implementado |
| Logo de Ruta Lojana en SVG, en toda la plataforma y en el ícono de la app | Implementado |
| Ingreso `admin` en una sola pantalla centrada | Implementado |
| Rutas a pie en el mapa, con sus paradas en orden | Implementado; cada instalación carga las suyas |
| Página del negocio con Carta, Reservar y Premios, y niveles con beneficios | Implementado |
| Premios con estrellas (`loyalty-service`) y archivos con 3D y 360 (`media-service`) | Implementado |
| Mesas elegidas en una foto de 360 o en una lista, y QR por mesa | Implementado |
| Tablero de cocina, opciones por plato y cobro con QR, efectivo o tarjeta | Implementado |
| Ingreso `admin` con perfiles Despachos y Gerencia, y equipo con puestos de despacho, salón y cocina | Implementado |
| Cobros de la suscripción, puestos promocionados y demanda para el superAdmin | Implementado |
| Acceso rápido por perfil, solo en modo demostración | Implementado |
| La sesión del cliente queda abierta; la contraseña se pide solo en un equipo nuevo o al cerrar sesión | Implementado |
| Negocio suspendido o de baja: gerencia en solo lectura | Implementado |
| Bitácora de pedidos atendidos, para Despachos y Gerencia | Implementado |
| Calificación de los clientes, de 1 a 5 estrellas, en las tarjetas de los negocios y en cada plato | Implementado |
| Despliegue en un servidor y respaldos con un comando | Implementado |
| Web propia para cada negocio, en [`webs/`](../webs/README.md) | Implementada; sus datos siguen aparte |
| Pago en línea, WhatsApp automático y entregas a domicilio | Para después |

**Falta probar** con un celular, un dominio y un correo reales.

| Pantalla | Dirección |
| --- | --- |
| Portal con mapa | http://localhost:4100 |
| Tamal Lojano | http://localhost:4100/n/tamal-lojano |
| El Fogón | http://localhost:4100/n/el-fogon |
| Panel | http://localhost:4100/admin |
| Monitoreo | http://localhost:4100/admin#/monitoreo, solo superAdmin |
| Buzón de prueba | http://localhost:8025 |

## 1. Visión y actores

Los clientes de la plataforma son los negocios, y cada negocio tiene sus propios clientes. Los ejemplos iniciales son `tamal-lojano` y `el-fogon`. El proyecto técnico se llama `localidad-ecosystem`.

| Actor                     | Qué puede hacer                                                                                     | Qué no puede hacer                                        |
| ------------------------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| superAdmin                | Crear, suspender y dar de baja negocios. Gestionar todo lo de cualquier negocio y ver el monitoreo. | Sin restricciones (acceso total).                         |
| Gerencia (administra el negocio) | Personalizar menú, imágenes, servicios, promociones, apariencia, horarios, locales y equipo. Confirmar pedidos, subir su QR de cobro y marcar pagos.          | Ver o cambiar otros negocios. Darse de alta por sí mismo. |
| Despachos | Llevar el pedido del cliente: confirmarlo, pasarlo por la cocina, entregarlo y cobrarlo. Al cobrar, sumar las estrellas y entregar los premios. | Ver ventas, clientes o reservas, ni cambiar la configuración. |
| Resto del equipo | Salón atiende pedidos, reservas y premios. Cocina mueve los pedidos en su tablero. | Ver las ventas ni cambiar la carta o la configuración. |
| Cliente del negocio       | Ver la página, pedir, reservar y usar promociones con su cuenta.                                    | Administrar contenido.                                    |
| Visitante sin cuenta      | Ver la carta y las promociones. Pedir desde su mesa con solo su nombre, si el negocio lo permite.   | Retirar pedidos, reservar, usar promociones o juntar premios. |

## 2. Requisitos funcionales

| Área               | Requisito                                                                                               | Origen   |
| ------------------ | ------------------------------------------------------------------------------------------------------- | -------- |
| Alta de negocios   | El superAdmin crea el negocio, elige plantilla y activa módulos. No hay autorregistro.                  | Pedido   |
| Ciclo de vida      | El negocio puede estar activo, suspendido o de baja.                                                    | Pedido   |
| Personalización    | Una plantilla define colores, fuentes y animaciones. Hay seis: gastronomía, parrilla, cafetería, bar con vista, dulces y mesa de autor.       | Pedido   |
| Sitio del negocio  | Landing personalizada, armada con microfrontends, con dominio propio.                                   | Pedido   |
| Portal Ruta Lojana | Dominio central con todos los negocios y un mapa de Loja para llegar a cada uno.                        | Pedido   |
| Carta              | Categorías y productos o servicios, en menú interactivo.                                                | Pedido   |
| Promociones        | Promociones con vigencia, cupones y banners animados.                                                   | Pedido   |
| Reservas           | Reservas en tiempo real.                                                                                | Pedido   |
| Pedidos            | El cliente arma el pedido, el negocio lo confirma y se paga en el local con QR.                         | Pedido   |
| QR de cobro        | Cada administrador sube el QR de su negocio.                                                            | Pedido   |
| Cuenta del cliente | Con correo y celular (para WhatsApp). Se pide para compras, servicios o promociones.                    | Pedido   |
| Acceso del cliente | Google, o correo y contraseña. La cuenta se acepta una vez desde un correo. La sesión queda abierta en el equipo.               | Aceptado |
| Cuenta única       | Una sola cuenta para toda Ruta Lojana. Cada negocio ve solo a sus propios clientes y puede bloquearlos. | Pedido   |
| Visitantes         | Token anónimo de corta duración, limitado a ese negocio.                                                | Aceptado |
| Móvil primero      | Todo responsive, incluidos los paneles de administración.                                               | Pedido   |
| Monitoreo          | Panel en vivo de errores, latencia, trazas y estado por negocio.                                        | Pedido   |

Se añadieron después: premios con estrellas, rutas a pie, mesas en 360, cocina, equipo por puestos, varios locales, cobros y destacados.

Los módulos (carta, promociones, reservas, pedidos y premios) se activan o desactivan por negocio.

### Alta de un negocio

1. El superAdmin registra el negocio con su identificador, por ejemplo `el-fogon`.
2. Elige la plantilla, que se clona como configuración propia del negocio.
3. Activa los módulos y registra dirección, coordenadas y dominio.
4. Entrega el acceso al administrador del negocio.
5. El administrador carga su carta, sus promociones y su QR.

### Pedido y pago

1. El cliente arma su pedido desde el celular y se identifica con su cuenta.
2. El negocio confirma el pedido.
3. En el local, el negocio activa el cobro y el QR aparece en el celular del cliente.
4. El cliente paga con su banco o billetera.
5. El negocio verifica el dinero y marca el pedido como pagado.

El sistema no genera el QR ni confirma el pago solo. No hay pasarela de pagos ni pago en línea con tarjeta.

## 3. Arquitectura

El diagrama y el detalle están en [Arquitectura](03-arquitectura.md).

Los tres frentes web comparten una sola entrada. Cada petición lleva el negocio (`X-Tenant-ID`), el token (`Authorization`) y un identificador de traza (`X-Trace-ID`).

### Stack

| Capa                | Tecnología                                                                             | Origen                              |
| ------------------- | -------------------------------------------------------------------------------------- | ----------------------------------- |
| Frontend            | React, TypeScript, Vite y Module Federation 2.0                                        | Pedido                              |
| Estilos y animación | Tailwind con variables CSS, Motion, GSAP + ScrollTrigger y Lottie                      | Pedido                              |
| Gráficas            | Recharts o Apache ECharts                                                              | Pedido                              |
| Monorepo            | pnpm workspaces y Turborepo                                                            | Pedido (Turborepo lo eligió Claude) |
| Backend             | Go en su última versión estable (cumple 1.23+), sin Python                             | Pedido y aceptado                   |
| Bibliotecas Go      | Chi, pgx/v5, golang-jwt y slog con logs JSON                                           | Pedido y aceptado                   |
| Tiempo real         | SSE (del servidor al panel)                                                            | Aceptado                            |
| Base de datos       | PostgreSQL 16                                                                          | Pedido                              |
| Observabilidad      | `X-Trace-ID` de extremo a extremo (concepto OpenTelemetry), Prometheus, Loki y Grafana | Pedido                              |
| Contenedores        | Docker Compose. Imágenes multi-etapa: Go sobre Alpine y web sobre Nginx                | Pedido                              |

### Módulos del repositorio

| Carpeta             | Pieza                                                       | Función                                                                                                                     |
| ------------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `apps/`             | `shell-host`                                                | Detecta el negocio (dominio, subdominio o ruta), aplica su tema y carga solo sus módulos. Aísla fallos con `ErrorBoundary`. |
| `apps/`             | `mfe-catalog`, `mfe-promos`, `mfe-reservations`, `mfe-orders`, `mfe-loyalty` | Carta, promociones, reservas, pedidos y premios. |
| `apps/` | `admin-onboarding` | Panel de la agencia, con el monitoreo, y de cada negocio. |
| `apps/` | `portal` | App del cliente: mapa, pedidos, premios y cuenta. |
| `packages/`         | `design-system`, `theme-templates`, `motion-kit`            | Componentes, plantillas JSON y animaciones.                                                                                 |
| `packages/`         | `api-sdk`, `telemetry-sdk`                                  | Cliente HTTP tipado y envío de errores, latencia y Core Web Vitals.                                                         |
| `backend/`          | `api-gateway`                                               | Entrada única y enrutamiento.                                                                                               |
| `backend/services/` | `tenant-auth-service`                                       | Negocios, plantillas y emisión de JWT con `tenant_id` y `modules`.                                                          |
| `backend/services/` | `catalog-service`, `promos-service`, `reservations-service`, `orders-service`, `loyalty-service`, `media-service` | Datos de cada módulo, filtrados por negocio.                                                                                |
| `backend/services/` | `observability-service`                                     | Recibe métricas, logs y errores, emite en vivo y dispara alertas.                                                           |
| `backend/`          | `database/migrations`, `infra/monitoring`                   | SQL con RLS y semillas, y configuración de Prometheus y Loki.                                                               |

El backend son el gateway y ocho servicios en Go. La especificación original preveía cinco servicios; se sumaron pedidos, premios y archivos.

## 4. Datos, seguridad y APIs

Todos los negocios comparten una base de datos, y PostgreSQL impide que uno vea las filas de otro (Row-Level Security). El identificador legible del negocio, como `tamal-lojano`, es el mismo en el dominio, el token, la cabecera y la base.

### Información que se guarda

Esta es la vista conceptual. Los nombres exactos de tablas y columnas están en las migraciones.

| Entidad                | Contenido principal                                                                 | Alcance                   |
| ---------------------- | ----------------------------------------------------------------------------------- | ------------------------- |
| Negocio                | Identificador, estado, plantilla (JSONB), módulos, dirección, coordenadas y dominio | Plataforma                |
| Usuario administrador  | Rol (superAdmin o administrador de negocio)                                         | Plataforma o un negocio   |
| Cliente                | Correo y celular                                                                    | Plataforma (cuenta única) |
| Categorías y productos | Carta del negocio                                                                   | Un negocio                |
| Promociones y cupones  | Condiciones y vigencia                                                              | Un negocio                |
| Reservas               | Cliente, fecha y estado                                                             | Un negocio                |
| Pedidos                | Productos, estado y pago                                                            | Un negocio                |
| QR de cobro            | Imagen subida por el administrador                                                  | Un negocio                |
| Telemetría             | Errores, métricas y trazas                                                          | Por negocio y módulo      |

### Reglas de seguridad

- El gateway valida cabeceras y token, aplica CORS y limita peticiones.
- El JWT lleva el negocio y sus módulos activos.
- RLS está forzado, de modo que un error en una consulta no expone datos de otro negocio.
- El token anónimo solo sirve para un negocio y no permite administrar.
- La cuenta del cliente vive en la app. En el dominio propio de un negocio se mira la carta, y pedir o reservar abre la app.
- El `.env` trae contraseñas de ejemplo que deben cambiarse antes de usarlo.

### APIs

El contrato OpenAPI describe las APIs, y de él salen los tipos del `api-sdk` (aceptado: contrato primero). En la práctica, el backend se escribió antes que el contrato, aunque luego se probó contra él. Para tu análisis, conviene revisar que no haya quedado como documentación posterior.

| Grupo               | Operaciones esperadas                                                            | Quién                                        |
| ------------------- | -------------------------------------------------------------------------------- | -------------------------------------------- |
| Negocios y acceso   | Alta, suspensión, baja, plantilla, módulos, inicio de sesión y aceptación por correo | superAdmin, administradores y clientes       |
| Carta y promociones | Consultar y administrar                                                          | Visitantes consultan, administradores editan |
| Reservas y pedidos  | Crear, confirmar, cambiar estado y cobrar                                        | Clientes crean, administradores gestionan    |
| Telemetría          | Recibir eventos y emitir el flujo en vivo (SSE)                                  | Aplicaciones envían, superAdmin consulta     |

## 5. Monitoreo y despliegue

### Panel de monitoreo en vivo

- Matriz de estado por negocio, como un semáforo.
- Trazas `X-Trace-ID` entre el microfrontend y el backend.
- Latencia y errores por módulo.
- Eventos recientes.
- Alertas cuando la tasa de error supera un umbral. En la prueba, la alerta se abrió en el panel en unos 10 segundos y mide los errores de los últimos 5 minutos.

Las aplicaciones envían errores de JavaScript, fallos al cargar módulos, latencia y Core Web Vitals sin bloquear la página (`sendBeacon` o `fetch` con `keepalive`).

### Docker Compose

El archivo maestro usa los perfiles `core`, `auth`, `catalog`, `promos`, `reservations`, `orders`, `loyalty`, `media`, `frontends`, `edge`, `admin`, `monitoring` y `all`.

| Objetivo                     | Cómo                                                         |
| ---------------------------- | ------------------------------------------------------------ |
| Levantar todo                | `docker compose --profile all up --build -d` o `make up-all` |
| Solo el núcleo               | `make up-core`                                               |
| Solo monitoreo               | `make up-monitoring`                                         |
| Un servicio                  | `make up-service NAME=...`                                   |
| Un servicio sin dependencias | `docker compose up --no-deps <servicio>`                     |
| Apagar                       | `make down`                                                  |

Todo junto responde en el puerto 4100 y la API en el 8180.

Para un servidor hay un despliegue con HTTPS y respaldos: [DESPLIEGUE.md](../docs/DESPLIEGUE.md). La integración continua no está definida.

## 6. Plan y estado

| N.º | Entrega                                                  | Estado         |
| --- | -------------------------------------------------------- | -------------- |
| 1   | Árbol de directorios y configuración raíz                | Hecho          |
| 2   | Base de datos con RLS, roles y semillas                  | Hecho          |
| 3   | Gateway y microservicios en Go                           | Hecho          |
| 4   | Cuenta de cliente, mapa, dominio propio y pedidos con QR | Hecho          |
| 5   | Contrato OpenAPI y prueba de cumplimiento                | Hecho          |
| 6   | Paquetes compartidos                                     | Hecho          |
| 7   | Landing y microfrontends                                 | Hecho          |
| 8   | Portal central con mapa                                  | Hecho          |
| 9   | Paneles de administración y monitoreo                    | Hecho          |
| 10  | Levantar todo y probar de punta a punta                  | Hecho en local |
| 11  | Guía de uso y pruebas                                    | Hecho          |
| 12  | Premios, archivos, cocina, mesas en 360 y equipo         | Hecho          |
| 13  | Dirección única, despliegue y respaldos                  | Hecho          |
| 14  | Webs propias de los negocios en el mismo repositorio     | Hecho; faltan datos compartidos |

El detalle de lo probado, y dónde, está en [ESTADO.md](../docs/ESTADO.md).

## 7. Decisiones tomadas

Respondidas por patmic el 26-12-2026. La lista completa y al día está en [DECISIONES.md](../docs/DECISIONES.md).

| Tema                         | Decisión                                                                                                                                                           |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Visitantes                   | La carta y las promociones se ven sin iniciar sesión.                                                                                                              |
| Cuenta del cliente           | Una sola para toda Ruta Lojana. Cada negocio puede bloquear a un cliente. La sesión queda abierta; la contraseña se pide solo en un equipo nuevo o al cerrar sesión. |
| Cobro                        | El negocio activa el cobro, aparece el QR y el negocio marca el pago a mano.                                                                                       |
| Negocio suspendido o de baja | No atiende al público, su administrador solo consulta y los datos se conservan.                                                                                    |
| Correo                       | Una cuenta de Google creada para la plataforma enviará los correos para aceptar cuentas y cambiar contraseñas.                                                                                                |
| WhatsApp Business            | Se activará conforme avance el producto.                                                                                                                           |
| Mapa                         | Un proveedor sin costo.                                                                                                                                            |
| Alojamiento y dominios       | Dominios de Ruta Lojana, sobre infraestructura de Google.                                                                                                          |
| Reservas                     | Con cupos, horarios y anticipación mínima.                                                                                                                         |
| Entregas a domicilio         | Se implementarán después.                                                                                                                                          |
| Cobro a los negocios         | Suscripción mensual.                                                                                                                                               |

## 8. Preguntas abiertas

- [ ] ¿Qué pasa si un negocio no paga su mensualidad? El sistema registra los cobros, pero no suspende solo.
- [ ] ¿Qué servicios de Google se usarán para alojar la plataforma y con qué presupuesto?
- [ ] ¿Cuáles son las direcciones reales de los dos negocios? Las actuales son inventadas.

### Antes de abrirlo al público

- [ ] Cambiar las contraseñas del `.env` y `JWT_SECRET`.
- [ ] Poner `SEED_DEMO_DATA=false`.
- [ ] Configurar el servidor de correo.
- [ ] Publicar detrás de un proxy con HTTPS y comprobar que el acceso rápido de demostración esté apagado.

## 9. Riesgos para tu análisis

Estas son observaciones de Claude, no decisiones tomadas.

| Riesgo                    | Por qué importa                                                                                      | Qué evaluar                                                        |
| ------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Complejidad alta          | Microservicios y microfrontends exigen mucha operación para pocos negocios.                          | Comparar con un backend modular único y una sola app web.          |
| Alcance creciente         | Cuentas, pedidos, portal y mapa se sumaron a la especificación.                                      | Definir una primera versión mínima.                                |
| Peso en el celular        | Module Federation y tres bibliotecas de animación pueden volver lenta la carga.                      | Fijar un límite de tiempo y tamaño, y medir en un celular modesto. |
| Visibilidad en buscadores | Una página armada en el navegador puede posicionar mal.                                              | Prerenderizar la landing y el portal.                              |
| Pago manual               | Se pueden aceptar comprobantes falsos o cambiar el QR sin permiso.                                   | Verificar en la app del banco y registrar quién cambia el QR.      |
| Datos personales          | Se guardan correos y celulares. En Ecuador aplica la Ley Orgánica de Protección de Datos Personales. | Consentimiento, política de privacidad y borrado de cuenta.        |
| Una sola base de datos    | Si cae, caen todos los negocios.                                                                     | Copias de seguridad y restauración probada.                        |

## 10. Criterios para dar por terminada la primera versión

Son una propuesta para que la ajustes. La construcción reporta haberlos probado en local; márcalos cuando los compruebes tú.

- [ ] Todo levanta con un solo comando y sin imports rotos.
- [ ] `tamal-lojano` y `el-fogon` se ven con su propio tema en un celular.
- [ ] Un administrador no puede leer ni cambiar datos de otro negocio.
- [ ] El superAdmin crea y suspende un negocio desde el panel.
- [ ] Un pedido completo recorre confirmación, QR y marca de pagado.
- [ ] El portal muestra ambos negocios en el mapa.
- [ ] Un error provocado aparece en el monitoreo con su traza.
