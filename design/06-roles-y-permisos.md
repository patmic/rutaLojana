# Roles y permisos

| Acción | Visitante | Cliente | Cocina | Recepción | Salón | Despachos | Gerencia | superAdmin |
| --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| Ver el menú, las promociones y los premios | Sí | Sí | Sí | Sí | Sí | Sí | Sí | Sí |
| Ver el promedio de las calificaciones; quién votó no lo ve nadie | Sí | Sí | Sí | Sí | Sí | Sí | Sí | Sí |
| Ver el código de un cupón | | Sí | Sí | Sí | Sí | Sí | Sí | Sí |
| Pedir desde la mesa con solo el nombre, si el negocio lo permite | Sí | Sí | | | | | | |
| Pedir, reservar y juntar estrellas | | Sí | | | | | | |
| Llamar al mesero, pedir la cuenta y ver qué pidió cada quien en su mesa | Sí, si pidió | Sí | | | | | | |
| Calificar el negocio, tras un pedido pagado o una reserva cumplida, y los platos que pagó | | Sí | | | | | | |
| Marcar un plato como agotado | | | Sí | Sí | Sí | Sí | Sí | Sí |
| Mover los pedidos en el tablero de cocina | | | Sí | | Sí | Sí | Sí | Sí |
| Ver el salón y qué mesa está libre | | | | Sí | Sí | Sí | Sí | Sí |
| Sentar a quien llega sin reserva, llevar la lista de espera, y atender y cambiar reservas | | | | Sí | Sí | | Sí | Sí |
| Confirmar, corregir, entregar y cobrar pedidos; tomar uno en el local | | | | | Sí | Sí | Sí | Sí |
| Corregir con qué se pagó, con la caja abierta | | | | | | Sí | Sí | Sí |
| Poner un descuento; abrir, anotar y cerrar la caja | | | | | | Sí | Sí | Sí |
| Ver cuánto debía haber en la caja y los cierres | | | | | | | Sí | Sí |
| Ver la bitácora de pedidos atendidos | | | | | | Sí | Sí | Sí |
| Leer el código de premios: sumar estrellas y entregar premios | | | | Sí | Sí | Sí | Sí | Sí |
| Cambiar menú, imágenes, promociones, horarios, locales y apariencia | | | | | | | Sí | Sí |
| Subir el QR de cobro | | | | | | | Sí | Sí |
| Ver ventas, resultados, el resumen del día y las opiniones | | | | | | | Sí | Sí |
| Ver y bloquear clientes | | | | | | | Sí | Sí |
| Crear cuentas del equipo | | | | | | | Sí | Sí |
| Crear, suspender o dar de baja negocios | | | | | | | | Sí |
| Módulos, dominios, cobros y destacados | | | | | | | | Sí |
| Ver el monitoreo y la demanda | | | | | | | | Sí |

El equipo y la gerencia trabajan solo en su negocio. El superAdmin puede entrar a todos. El servidor aplica estos
permisos en cada petición; el panel solo muestra lo que corresponde.

El panel crea cuentas de **Despachos**, **Salón** (mesero) o **Cocina**. La columna Recepción y las personas con varios
puestos siguen en el servidor para las cuentas que ya los tenían, que entran con su correo y clave; el panel ya no los
ofrece.

La gerencia puede limitar a cada persona de su equipo a uno o varios locales. Entonces no ve ni toca los pedidos, las
mesas, las reservas, la caja ni los agotados de los demás. Lo aplica la base de datos, igual que la separación entre negocios.
Un cambio de puesto o de local le llega al volver a la app, o en unos diez minutos si la tiene abierta.

## Perfil al entrar

En `/admin` se elige **Despachos** o **Gerencia**.

| Cuenta | Con Despachos | Con Gerencia |
| --- | --- | --- |
| Gerencia | Entra solo a despachar, con esos permisos | Entra con todo lo de su negocio |
| Despacho, salón, recepción o cocina | Entra con los permisos de su puesto | No entra |
| superAdmin | Entra con acceso a todo | Entra con acceso a todo |

## Cómo se identifica cada uno

| Rol | Entrada | Duración de la sesión |
| --- | --- | --- |
| Visitante | Token anónimo automático, para un solo negocio | Corta, se renueva sola |
| Cliente | Google, o correo y contraseña; acepta su cuenta una vez desde un correo | 365 días, se alarga con las visitas |
| Invitado de una mesa | Solo su nombre, para un negocio | 12 horas; al entrar con su cuenta, sus pedidos pasan a ella |
| Equipo y gerencia | Correo y contraseña en `/admin` | El token dura 60 minutos (`JWT_TTL_MINUTES`) y se renueva solo. Con **No pedirme la clave en este equipo**, hasta siete días sin abrir la app |
| superAdmin | Correo y contraseña en `/admin` | 60 minutos; se renueva mientras el panel está abierto |

## Casos especiales

- **Cliente bloqueado:** no puede pedir ni reservar en ese negocio. Los demás negocios no cambian.
- **Negocio suspendido o de baja:** no atiende al público. Su gerencia entra y consulta, pero no
  puede cambiar nada, y su equipo no entra. El superAdmin conserva todos sus permisos y los datos se
  quedan.
- **Cuenta borrada:** el cliente puede borrar su cuenta desde la app. Se cancelan sus reservas
  pendientes y los pedidos quedan sin sus datos personales.
- **Acceso rápido de demostración:** permite entrar sin contraseña al superAdmin y a las
  cuentas de gerencia y de despachos (en el acceso rápido del panel) en los dos negocios de demostración. Exige `DEMO_QUICK_LOGIN=true`, `SEED_DEMO_DATA=true` y
  `ENVIRONMENT=development` a la vez. En un servidor queda apagado.
