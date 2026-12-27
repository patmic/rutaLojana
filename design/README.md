# Diseño de Ruta Lojana

Aquí están los documentos y diseños del sistema para revisarlos, corregirlos y mantenerlos. Son
archivos Markdown y los diagramas son texto [Mermaid](https://mermaid.js.org): GitHub los dibuja
solo, y en VS Code hace falta una extensión de Mermaid para la vista previa.

| Documento | Qué contiene |
| --- | --- |
| [01 Definición del proyecto](01-definicion-del-proyecto.md) | Visión, requisitos, decisiones, preguntas y riesgos |
| [02 Guía de uso y pruebas](02-guia-de-uso-y-pruebas.md) | Accesos por perfil y cómo encender, usar y probar cada parte |
| [03 Arquitectura](03-arquitectura.md) | Piezas, puertos, camino de una petición y monitoreo |
| [04 Base de datos](04-base-de-datos.md) | Tablas, relaciones y aislamiento entre negocios |
| [05 Flujos](05-flujos.md) | Pedido, cocina, reserva, premios, cuenta del cliente y ciclo del negocio |
| [06 Roles y permisos](06-roles-y-permisos.md) | Qué puede hacer cada persona |
| [07 API](07-api.md) | Reglas de la API y enlace a su contrato |
| [08 Diseño visual](08-diseno-visual.md) | Marca, plantillas, letras, animaciones y pantallas |

## Qué va en cada carpeta

| Carpeta | Para qué |
| --- | --- |
| `design/` | Cómo es el sistema |
| [`docs/`](../docs/ESTADO.md) | Cómo se trabaja: estado, decisiones, despliegue, recetas y los diagramas de los bocetos |
| [`herramientas/`](../herramientas/README.md) | Programas para preparar una PC, publicar, respaldar y cargar negocios |
| [`webs/`](../webs/README.md) | La web propia de cada negocio, con sus propios documentos |

## Archivos que se quedan junto al código

El sistema los lee desde su lugar. Se editan allí y aquí solo se enlazan, para no tener dos copias.

| Archivo | Qué define |
| --- | --- |
| [openapi.yaml](../localidad-ecosystem/backend/openapi/openapi.yaml) | Contrato de la API |
| [migrations](../localidad-ecosystem/backend/database/migrations/) | Estructura exacta de la base |
| [templates](../localidad-ecosystem/packages/theme-templates/templates/) | Plantillas visuales |
| [tokens.css](../localidad-ecosystem/packages/design-system/src/tokens.css) | Marca Ruta Lojana |
| [logo.svg](../localidad-ecosystem/packages/design-system/src/logo.svg) | Logo de Ruta Lojana |
| [docker-compose.yml](../localidad-ecosystem/docker-compose.yml) | Servicios y perfiles |
| [.env.example](../localidad-ecosystem/.env.example) | Configuración, explicada |

## Regla de mantenimiento

Un cambio en el sistema incluye el cambio en estos documentos. Una decisión nueva se anota además en
[DECISIONES.md](../docs/DECISIONES.md).
