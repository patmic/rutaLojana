# Diseño y documentos de Ruta Lojana

Aquí están los documentos y diseños del sistema para revisarlos, corregirlos y mantenerlos.
Son archivos Markdown y los diagramas son texto [Mermaid](https://mermaid.js.org): GitHub los
dibuja solo, y en VS Code hace falta una extensión de Mermaid para la vista previa.

| Documento                                                   | Qué contiene                                            |
| ----------------------------------------------------------- | ------------------------------------------------------- |
| [01 Definición del proyecto](01-definicion-del-proyecto.md) | Visión, requisitos, decisiones, preguntas y riesgos     |
| [02 Guía de uso y pruebas](02-guia-de-uso-y-pruebas.md)     | Cómo encender, usar y probar cada parte                 |
| [03 Arquitectura](03-arquitectura.md)                       | Piezas, puertos, camino de una petición y monitoreo     |
| [04 Base de datos](04-base-de-datos.md)                     | Tablas, relaciones y aislamiento entre negocios         |
| [05 Flujos](05-flujos.md)                                   | Pedido, reserva, cuenta del cliente y ciclo del negocio |
| [06 Roles y permisos](06-roles-y-permisos.md)               | Qué puede hacer cada persona                            |
| [07 API](07-api.md)                                         | Reglas de la API y enlace a su contrato                 |
| [08 Diseño visual](08-diseno-visual.md)                     | Marca, plantillas, letras, animaciones y pantallas      |

## Archivos que se quedan junto al código

El sistema los lee desde su lugar. Se editan allí y aquí solo se enlazan, para no tener dos copias.

| Archivo                                                | Qué define                   |
| ------------------------------------------------------ | ---------------------------- |
| [openapi.yaml](../backend/openapi/openapi.yaml)        | Contrato de la API           |
| [migrations](../backend/database/migrations/)          | Estructura exacta de la base |
| [templates](../packages/theme-templates/templates/)    | Plantillas visuales          |
| [tokens.css](../packages/design-system/src/tokens.css) | Marca Ruta Lojana            |
| [docker-compose.yml](../docker-compose.yml)            | Servicios y perfiles         |
| [.env.example](../.env.example)                        | Configuración, explicada     |

## Regla de mantenimiento

Un cambio en el sistema incluye el cambio en estos documentos. Los documentos 01 y 02 también
tienen una versión web; si difieren, vale la de esta carpeta.
