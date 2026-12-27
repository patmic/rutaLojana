# Ruta Lojana: documento de definición del proyecto

Versión web: https://claude.ai/artifact/52MwkTfpLJcJnrhFimvBzR

Ruta Lojana es una plataforma para negocios de la ciudad de Loja. Cada negocio tiene su propia página, pensada para el celular, y un portal central los reúne en un mapa. La primera versión está construida y funciona en tu computadora. Aún no está lista para el público.

El texto marca el origen de cada decisión, para que puedas analizarla:

- **Pedido:** lo escribiste tú.
- **Aceptado:** lo propuso Claude y lo aprobaste.
- **Supuesto:** Claude lo asumió y falta que lo confirmes. La lista completa está en la sección de decisiones.

Cuando dos pedidos se contradicen, vale el más reciente. El estado es el reportado por la construcción el 26-12-2026 a las 17:32, hora de Loja. No se revisó el código para escribir este documento.

## Novedades desde la versión anterior

La construcción terminó y la aplicación quedó encendida en `pat_leno`. Los pasos para probar cada parte están en la [Guía de uso y pruebas](02-guia-de-uso-y-pruebas.md).

| Cambio                                                                                                         | Estado el 26-12-2026             |
| -------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| Portal, landings, administración y monitoreo en Docker                                                         | Implementado                     |
| Pedidos con pago por QR (`orders-service`, perfil `orders`)                                                    | Implementado                     |
| Cada negocio puede bloquear a un cliente, solo en ese negocio                                                  | Implementado                     |
| Anticipación mínima de reservas por negocio (empieza en 1 hora)                                                | Implementado                     |
| Mapa sin costo con [OpenFreeMap](https://openfreemap.org), sin garantía de servicio; reemplaza a OpenStreetMap | Implementado                     |
| Envío de correo configurable para la cuenta de Google (pasos en `.env.example`)                                | Preparado; falta crear la cuenta |
| Pruebas automáticas (13 pasos) y de aislamiento entre negocios                                                 | Pasaron                          |
| Nueva pantalla de ingreso con acceso rápido por perfil, solo en modo demostración                              | Implementado                     |
| La sesión del cliente queda abierta; otro código solo en un equipo nuevo o al cerrar sesión                    | Implementado                     |
| Negocio suspendido o de baja: administrador en solo lectura                                                    | Implementado                     |
| WhatsApp automático, entregas a domicilio, suscripción mensual y alojamiento en Google                         | Para después                     |

**Falta probar** con un celular, un dominio y un correo reales.

| Pantalla (en esa computadora) | Dirección                          |
| ----------------------------- | ---------------------------------- |
| Portal con mapa               | http://localhost:4005              |
| Tamal Lojano (pedidos)        | http://tamal-lojano.localhost:4000 |
| El Fogón (reservas)           | http://el-fogon.localhost:4000     |
| Administración                | http://localhost:4010              |
| Monitoreo                     | http://localhost:4011              |
| Buzón de prueba               | http://localhost:8025              |

## 1. Visión y actores

Los clientes de la plataforma son los negocios, y cada negocio tiene sus propios clientes. Los ejemplos iniciales son `tamal-lojano` y `el-fogon`. El proyecto técnico se llama `localidad-ecosystem`.

| Actor                     | Qué puede hacer                                                                                     | Qué no puede hacer                                        |
| ------------------------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| superAdmin                | Crear, suspender y dar de baja negocios. Gestionar todo lo de cualquier negocio y ver el monitoreo. | Sin restricciones (acceso total).                         |
| Administrador del negocio | Actualizar carta, ofertas y demás. Confirmar pedidos, subir su QR de cobro y marcar pagos.          | Ver o cambiar otros negocios. Darse de alta por sí mismo. |
| Cliente del negocio       | Ver la página, pedir, reservar y usar promociones con su cuenta.                                    | Administrar contenido.                                    |
| Visitante sin cuenta      | Ver la carta y las promociones.                                                                     | Comprar, reservar o usar promociones.                     |

## 2. Requisitos funcionales

| Área               | Requisito                                                                                               | Origen   |
| ------------------ | ------------------------------------------------------------------------------------------------------- | -------- |
| Alta de negocios   | El superAdmin crea el negocio, elige plantilla y activa módulos. No hay autorregistro.                  | Pedido   |
| Ciclo de vida      | El negocio puede estar activo, suspendido o de baja.                                                    | Pedido   |
| Personalización    | Una plantilla define colores, fuentes y animaciones. Hay tres: gastronomía, parrilla y cafetería.       | Pedido   |
| Sitio del negocio  | Landing personalizada, armada con microfrontends, con dominio propio.                                   | Pedido   |
| Portal Ruta Lojana | Dominio central con todos los negocios y un mapa de Loja para llegar a cada uno.                        | Pedido   |
| Carta              | Categorías y productos o servicios, en menú interactivo.                                                | Pedido   |
| Promociones        | Promociones con vigencia, cupones y banners animados.                                                   | Pedido   |
| Reservas           | Reservas en tiempo real.                                                                                | Pedido   |
| Pedidos            | El cliente arma el pedido, el negocio lo confirma y se paga en el local con QR.                         | Pedido   |
| QR de cobro        | Cada administrador sube el QR de su negocio.                                                            | Pedido   |
| Cuenta del cliente | Con correo y celular (para WhatsApp). Se pide para compras, servicios o promociones.                    | Pedido   |
| Acceso del cliente | Código enviado al correo, sin contraseña. La sesión queda abierta en el equipo.                         | Aceptado |
| Cuenta única       | Una sola cuenta para toda Ruta Lojana. Cada negocio ve solo a sus propios clientes y puede bloquearlos. | Pedido   |
| Visitantes         | Token anónimo de corta duración, limitado a ese negocio.                                                | Aceptado |
| Móvil primero      | Todo responsive, incluidos los paneles de administración.                                               | Pedido   |
| Monitoreo          | Panel en vivo de errores, latencia, trazas y estado por negocio.                                        | Pedido   |

Los módulos (carta, promociones, reservas y pedidos) se activan o desactivan por negocio.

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
| `apps/`             | `mfe-catalog`, `mfe-promos`, `mfe-reservations`             | Carta, promociones y reservas.                                                                                              |
| `apps/`             | `admin-onboarding`, `admin-monitoring`                      | Alta de negocios y monitoreo.                                                                                               |
| `apps/`             | Pedidos, portal con mapa y administración                   | Añadidos después de la especificación. Ya están construidos.                                                                |
| `packages/`         | `design-system`, `theme-templates`, `motion-kit`            | Componentes, plantillas JSON y animaciones.                                                                                 |
| `packages/`         | `api-sdk`, `telemetry-sdk`                                  | Cliente HTTP tipado y envío de errores, latencia y Core Web Vitals.                                                         |
| `backend/`          | `api-gateway`                                               | Entrada única y enrutamiento.                                                                                               |
| `backend/services/` | `tenant-auth-service`                                       | Negocios, plantillas y emisión de JWT con `tenant_id` y `modules`.                                                          |
| `backend/services/` | `catalog-service`, `promos-service`, `reservations-service` | Datos de cada módulo, filtrados por negocio.                                                                                |
| `backend/services/` | `observability-service`                                     | Recibe métricas, logs y errores, emite en vivo y dispara alertas.                                                           |
| `backend/`          | `database/migrations`, `infra/monitoring`                   | SQL con RLS y semillas, y configuración de Prometheus y Loki.                                                               |

La construcción reporta 7 imágenes Go de unos 33 MB. La especificación original preveía 6 (gateway y 5 servicios); la adicional es la de pedidos, orders-service.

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
- Con dominios propios, la sesión del cliente no se comparte por cookies entre sitios. Una cuenta única puede requerir iniciar sesión en cada dominio.
- El `.env` trae contraseñas de ejemplo que deben cambiarse antes de usarlo.

### APIs

El contrato OpenAPI describe las APIs, y de él salen los tipos del `api-sdk` (aceptado: contrato primero). En la práctica, el backend se escribió antes que el contrato, aunque luego se probó contra él. Para tu análisis, conviene revisar que no haya quedado como documentación posterior.

| Grupo               | Operaciones esperadas                                                            | Quién                                        |
| ------------------- | -------------------------------------------------------------------------------- | -------------------------------------------- |
| Negocios y acceso   | Alta, suspensión, baja, plantilla, módulos, inicio de sesión y código por correo | superAdmin, administradores y clientes       |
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

El archivo maestro usa diez perfiles: `core`, `auth`, `catalog`, `promos`, `reservations`, `orders`, `frontends`, `admin`, `monitoring` y `all`.

| Objetivo                     | Cómo                                                         |
| ---------------------------- | ------------------------------------------------------------ |
| Levantar todo                | `docker compose --profile all up --build -d` o `make up-all` |
| Solo el núcleo               | `make up-core`                                               |
| Solo monitoreo               | `make up-monitoring`                                         |
| Un servicio                  | `make up-service NAME=...`                                   |
| Un servicio sin dependencias | `docker compose up --no-deps <servicio>`                     |
| Apagar                       | `make down`                                                  |

En tu computadora, el sitio usa el puerto 4000 y la API el 8180, porque otros contenedores ocupan el 3000 y el 8080. El proyecto está en `C:\pat_mic\pat_dev\webAppRutaLojana\localidad-ecosystem`.

El alcance actual es local, con Docker Compose. Hosting, dominios reales, certificados HTTPS, copias de seguridad e integración continua no están definidos.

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

“Hecho” significa reportado por la construcción, no verificado para este documento. Las pruebas automáticas se repitieron al final y pasaron. Loki falló una prueba inicial (no devolvía los logs) y el informe final no dice si se repitió.

## 7. Decisiones tomadas

Respondidas por pat_mic el 26-12-2026. El avance de cada una está en Novedades.

| Tema                         | Decisión                                                                                                                                                           |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Visitantes                   | La carta y las promociones se ven sin iniciar sesión.                                                                                                              |
| Cuenta del cliente           | Una sola para toda Ruta Lojana. Cada negocio puede bloquear a un cliente. La sesión queda abierta; se pide otro código solo en un equipo nuevo o al cerrar sesión. |
| Cobro                        | El negocio activa el cobro, aparece el QR y el negocio marca el pago a mano.                                                                                       |
| Negocio suspendido o de baja | No atiende al público, su administrador solo consulta y los datos se conservan.                                                                                    |
| Correo                       | Una cuenta de Google creada para la plataforma enviará los códigos.                                                                                                |
| WhatsApp Business            | Se activará conforme avance el producto.                                                                                                                           |
| Mapa                         | Un proveedor sin costo.                                                                                                                                            |
| Alojamiento y dominios       | Dominios de Ruta Lojana, sobre infraestructura de Google.                                                                                                          |
| Reservas                     | Con cupos, horarios y anticipación mínima.                                                                                                                         |
| Entregas a domicilio         | Se implementarán después.                                                                                                                                          |
| Cobro a los negocios         | Suscripción mensual.                                                                                                                                               |

## 8. Preguntas abiertas

- [ ] ¿Cuál es el precio de la suscripción mensual, cómo se paga y qué pasa si un negocio no paga?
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
