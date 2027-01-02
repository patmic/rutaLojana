# Flujos

## Pedido con pago por QR

```mermaid
sequenceDiagram
  actor C as Cliente
  participant S as Ruta Lojana
  actor N as Negocio
  C->>S: Arma y envía el pedido
  S-->>N: Aparece al instante
  N->>S: Confirma
  C->>N: Llega al local
  N->>S: Activa el QR
  S-->>C: Muestra el QR y el total
  C->>N: Paga con su banco
  N->>S: Revisa su banco y marca pagado
```

```mermaid
stateDiagram-v2
  [*] --> pending
  pending --> confirmed: el negocio confirma
  confirmed --> payment: activa el QR
  payment --> confirmed: oculta el QR
  payment --> paid: marca pagado
  pending --> cancelled
  confirmed --> cancelled
  payment --> cancelled
  paid --> [*]
  cancelled --> [*]
```

También puede cobrarse en efectivo, con tarjeta o por transferencia, sin mostrar el QR. Si quien pide no usa la app, el
QR se le muestra en la pantalla del mesero. La base de datos rechaza cualquier
otro cambio de estado. El cliente puede cancelar solo antes de la confirmación. Los precios los pone el
servidor, y el sistema no comprueba el pago con el banco.

### La cuenta de la mesa

```mermaid
flowchart TD
  A[Llegan sin reserva] --> S[Recepción o salón los sienta]
  R[Llegan con reserva] --> L[Ya llegó, o se lee su QR]
  S --> P[Uno o varios pedidos en la misma mesa]
  L --> P
  P --> K[Cocina] --> E[Entregado]
  P --> C[El cliente llama o pide la cuenta]
  E --> Q[Cobrar la mesa entera o algunos pedidos]
  C --> Q
  Q --> D{¿Descuento o cupón?}
  D -- Sí --> M[Despachos o gerencia, con el motivo]
  D -- No --> F[Efectivo, transferencia, tarjeta o QR]
  M --> F
  F --> G[Se levantan: desocupar la mesa]
```

- La mesa no guarda un estado propio: se deduce de sus pedidos abiertos y de su reserva.
- Cobrar, descontar y cambiar de mesa se aplican a todos los pedidos elegidos o a ninguno. Dos personas no cobran lo mismo.
- Con el QR a la vista del cliente no se cambia el total: primero se quita.
- Cada persona puede pedir desde su celular con el mismo código de la mesa, con su cuenta o solo con su nombre. Ve lo de
  las demás cuando el negocio confirma su pedido: escribir un número de mesa desde fuera no enseña la cuenta de nadie.
- Al pedir la cuenta dicen si es una sola o cada quien lo suyo. Quien cobra elige a la persona, y después sigue lo que falta.
- Al corregir solo se quitan platos. Lo que se agrega es otro pedido de la mesa, para que la cocina lo vea entrar.

### Caja

```mermaid
stateDiagram-v2
  [*] --> abierta: con cuánto efectivo empieza
  abierta --> abierta: entra o sale dinero, con su motivo
  abierta --> cerrada: se cuenta el efectivo
  cerrada --> [*]
```

Lo que debería haber es el fondo inicial, más las ventas en efectivo del turno, más lo que entró y menos lo que salió. Al
cerrar queda escrito y no cambia. Hay una sola caja abierta por local. Se puede cobrar con la caja cerrada.

## Ingreso a `/admin`

```mermaid
flowchart TD
  A[Elige Despachos o Gerencia] --> B{Correo y contraseña correctos}
  B -- No --> A
  B -- Sí --> C{Tipo de cuenta}
  C -- superAdmin --> D[Acceso a todo, sin mirar el perfil]
  C -- Gerencia --> E{Perfil elegido}
  E -- Gerencia --> F[Personaliza su negocio]
  E -- Despachos --> G[Salón, pedidos, cocina, caja, bitácora y código de premios]
  C -- Equipo --> H{Perfil elegido}
  H -- Despachos --> I[Lo de su puesto]
  H -- Gerencia --> J[No entra: su cuenta no es de Gerencia]
```

## Cocina

El cobro y la cocina son caminos separados, porque en un local se puede pagar antes o después de comer.

```mermaid
stateDiagram-v2
  [*] --> queued: el negocio confirma
  queued --> preparing: cocina empieza
  preparing --> ready: listo
  ready --> delivered: entregado
  delivered --> [*]
```

El cliente elige servirse en el local o pasar a retirar. Si escanea el QR de su mesa, el pedido llega con
el número de mesa. Si no, la elige en la foto de 360 o en la lista, igual que en las reservas:

- Una mesa reservada por otra persona para ese momento o el turno que sigue no se puede elegir.
- Una mesa donde ya hay un pedido dice "En uso", pero se puede elegir: un grupo la comparte y cada persona envía el suyo.
- Elegir mesa no es obligatorio, y se recuerda cuatro horas para el siguiente pedido.
- Si el negocio no registró sus mesas, se escribe el número.

Cada paso del cobro y de la cocina queda en la bitácora con su hora y quién lo dio. El pedido pasa a la bitácora al
estar pagado y entregado, o al cancelarse.

## Calificación

```mermaid
flowchart TD
  A[Pedido pagado] --> C[Voto del negocio]
  A --> D[Voto de cada plato que pidió]
  R[Reserva cumplida] --> C
  C --> E[Promedio en la tarjeta del portal]
  D --> F[Promedio en la carta]
```

El negocio lo califica quien pagó un pedido o cumplió una reserva; un plato, solo quien lo pidió y lo pagó. Cada persona
tiene un voto y puede cambiarlo. Una reserva está cumplida cuando el negocio marca **Ya se fue**, o cuando marcó **Ya llegó**
y pasó su hora. Pedidos lo pregunta a reservas, sin guardar una copia.

Al calificar el negocio puede dejar unas palabras. Las lee solo la gerencia, en **Clientes, Opiniones**, sin el nombre.

## Insignias de la ruta

Cada ruta tiene su dibujo (la del café, un grano tostado). Un negocio gana la insignia de la ruta que se está viendo; si
no se ve ninguna suya, la de su antojo y después la de su zona.

En el mapa, el icono es el marcador de cada lugar: tono base sin visitar y color fuerte visitado. En la tarjeta y en la
lista aparece junto al número cuando la persona ya visitó el lugar. Cuenta
como visita, en ese negocio: un pedido pagado, una reserva cumplida o un movimiento en la tarjeta de estrellas.
Sin entrar a la cuenta no hay insignias. No se guarda nada nuevo: se calcula con lo que la persona ya tiene.

Los dos dibujos de cada ruta están en `webCore/packages/design-system/src/route-icons/`. Una ruta
nueva muestra un marcador genérico hasta que se le agregan los suyos.

## Reserva

```mermaid
stateDiagram-v2
  [*] --> pending: la pide un cliente
  [*] --> confirmed: la anota el negocio
  pending --> confirmed
  pending --> cancelled
  confirmed --> seated: ya llegó
  confirmed --> no_show: no asistió
  confirmed --> cancelled
  seated --> completed
  seated --> confirmed: corrige un toque
  no_show --> seated: llegó tarde
```

La base de datos rechaza cualquier otro cambio.

- Los cupos se cuentan por turno, y dos reservas simultáneas no pueden pasarse del límite.
- La anticipación mínima la elige cada negocio y empieza en 1 hora. Vale solo para clientes.
- El cliente puede cancelar mientras la hora no haya pasado.
- Si el negocio registró sus mesas, el cliente elige una en la foto de 360 o en la lista. Una mesa no se
  da dos veces a la misma hora.

## Premios

```mermaid
sequenceDiagram
  actor C as Cliente
  participant S as Ruta Lojana
  actor N as Negocio
  C->>S: Abre Premios y pide su código
  S-->>C: 6 números que duran 3 minutos
  C->>N: Los dice en la caja
  N->>S: Escribe el código en Premios
  S-->>N: Nombre del cliente y sus estrellas
  N->>S: Suma estrellas o entrega el premio
  S-->>C: Ve el cambio al instante
```

Cada negocio decide si da una estrella por visita o por consumo, cuántas al día como máximo y qué premios
ofrece. Un código se usa una sola vez.

## Entrada del cliente

```mermaid
flowchart TD
  A[Quiere pedir, reservar o ver un cupón] --> B{¿Sesión abierta<br/>en este navegador?}
  B -- Sí --> Z[Continúa]
  B -- No --> G{¿Google o correo?}
  G -- Google --> P{¿Primera vez<br/>en Ruta Lojana?}
  P -- Sí --> Q[Escribe su celular;<br/>el nombre ya está]
  P -- No --> Z
  Q --> Z
  G -- Correo --> K{¿Tiene cuenta?}
  K -- Sí --> L[Escribe correo y contraseña]
  L --> Z
  K -- No --> C[Crear cuenta:<br/>correo y contraseña]
  C --> D[Recibe un correo<br/>para aceptar su cuenta]
  D --> F[Abre el enlace; escribe<br/>nombre y celular, y acepta]
  F --> Z
```

La aceptación es una sola vez; no hay códigos. El enlace vence en 24 horas y sirve una vez. Abrirlo no acepta nada
hasta tocar el botón, porque algunos correos revisan los enlaces por su cuenta. Al aceptar, vuelve al negocio desde
el que se registró, con su pedido guardado si usa el mismo navegador.

**Olvidé mi contraseña** envía un enlace para elegir otra. También sirve a las cuentas creadas antes de que hubiera
contraseñas. Si alguien se registra con un correo que ya tiene cuenta, la contraseña no cambia: llega ese mismo enlace
al dueño del correo.

Google y la contraseña abren la misma cuenta: las une el correo. Si Google no administra ese correo (no es de Gmail ni
de una organización de Google), se crea la cuenta con una contraseña. El botón no sale dentro de Instagram o Facebook,
porque Google no deja entrar desde ahí.

La sesión queda abierta y se alarga sola con las visitas, una vez al día. La contraseña se pide en un equipo nuevo, al
cerrar sesión o después de 365 días sin entrar (`CUSTOMER_SESSION_DAYS`).

En la dirección única, la sesión sirve en el portal y en todos los negocios. Si cada pieza se abre en su
propio puerto, el navegador las trata como sitios distintos y pide entrar en cada una. Safari puede
borrar lo guardado si pasan 7 días de uso sin visitar el sitio.

## Vida de un negocio

```mermaid
stateDiagram-v2
  [*] --> active: el superAdmin lo crea
  active --> suspended
  active --> closed
  suspended --> active
  suspended --> closed
  closed --> active: reactivar
```

| Estado | Sitio y clientes | Su gerencia | Su equipo | Datos |
| --- | --- | --- | --- | --- |
| Activo | Atiende | Consulta y edita | Entra | Se conservan |
| Suspendido o de baja | No atiende | Solo consulta | No entra | Se conservan |
