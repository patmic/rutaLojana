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

También puede cobrarse en efectivo o con tarjeta, sin mostrar el QR. La base de datos rechaza cualquier
otro cambio de estado. El cliente puede cancelar solo antes de la confirmación. Los precios los pone el
servidor, y el sistema no comprueba el pago con el banco.

## Ingreso a `/admin`

```mermaid
flowchart TD
  A[Elige Despachos o Gerencia] --> B{Correo y contraseña correctos}
  B -- No --> A
  B -- Sí --> C{Tipo de cuenta}
  C -- superAdmin --> D[Acceso a todo, sin mirar el perfil]
  C -- Gerencia --> E{Perfil elegido}
  E -- Gerencia --> F[Personaliza su negocio]
  E -- Despachos --> G[Pedidos, cocina, bitácora y código de premios]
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
  G -- Google --> E
  G -- Correo --> C[Escribe su correo]
  C --> D[Recibe un código de 6 números]
  D --> E{¿Primera vez<br/>en Ruta Lojana?}
  E -- Sí --> F[Escribe nombre y celular;<br/>con Google, el nombre ya está]
  E -- No --> Z
  F --> Z
```

Google y el código abren la misma cuenta: las une el correo. Si Google no administra ese correo (no es de Gmail ni de
una organización de Google), se confirma con el código. El botón no sale dentro de Instagram o Facebook, porque Google
no deja entrar desde ahí.

La sesión queda abierta y se alarga sola con las visitas, una vez al día. Se pide otro código en un equipo nuevo, al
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
