# Diagramas de Ruta Lojana

Salen de 7 páginas de bocetos a mano. Están agrupados por tema, porque cada tema aparece repartido
en varias páginas. **Verde:** ya existe en el código de `rutaLojana` (revisado el 2026-12-27).
**Amarillo:** solo está en los bocetos.

| Diagrama | Qué muestra | Bocetos |
| --- | --- | --- |
| [01-contexto](01-contexto.puml) | Quién la usa y con qué se conecta | 1, 2, 5, 7 |
| [02-casos-de-uso](02-casos-de-uso.puml) | Qué puede hacer cada persona | 1, 2, 5, 7 |
| [03-arquitectura](03-arquitectura.puml) | Microfrontends, API, servicios y base de datos | 6, 7 |
| [04-entradas](04-entradas.puml) | Cómo llega un cliente: portal, dominio, QR o ícono | 5, 6 |
| [05-pantallas](05-pantallas.puml) | Pantallas y cómo se pasa de una a otra | 1, 5, 6 |
| [06-pedido](06-pedido.puml) | Un pedido, del celular a la cocina | 1, 5, 6 |
| [07-reserva-3d](07-reserva-3d.puml) | Una reserva eligiendo la mesa | 1, 5 |
| [08-alta-de-negocio](08-alta-de-negocio.puml) | Cómo entra un negocio a la plataforma | 1, 5, 7 |
| [09-monitoreo](09-monitoreo.puml) | Monitoreo y bitácora del dueño | 1, 7 |

`_estilo.iuml` guarda los colores y la leyenda. Para verlos en VS Code: extensión PlantUML, `Alt+D`.

## Qué cubre cada vista

| Idea del boceto | App (`localidad-ecosystem/`) | Webs (`webs/`) |
| --- | --- | --- |
| Portal con mapa de todos los negocios | Sí | No |
| Pedidos | Con cuenta, cocina y cobro por QR | Sin cuenta, por WhatsApp |
| Reservas | Por turnos y cupos, con mesa | Solo por WhatsApp |
| Pantalla de pedidos para el personal | Dentro del panel, por puesto | Página para meseros |
| Platos en 3D y recorrido 360° | Sí | Sí |
| Planes y cobros de la suscripción | Sí, en el panel del superAdmin | Sí, en la consola de agencia |
| App instalable | Sí | No |
| Calificar la atención, bitácora del dueño | No | No |

## Por confirmar

Partes de los bocetos que no se leen con seguridad.

1. **«Comp.»** (boceto 6): se leyó «compartir»; también puede ser «compra» o «comprobante».
2. **«Sist. Rec…»** (boceto 1): ¿recomendador o recaudación? No está en ningún diagrama.
3. **«S.E», «1F»** (boceto 1): sin interpretar.
