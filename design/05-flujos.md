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

La base de datos rechaza cualquier otro cambio de estado. El cliente puede cancelar solo antes de la
confirmación. Los precios los pone el servidor, y el sistema no comprueba el pago con el banco.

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
```

Este es el orden que ofrece el panel; a diferencia de los pedidos, la base no lo impone.

- Los cupos se cuentan por turno, y dos reservas simultáneas no pueden pasarse del límite.
- La anticipación mínima la elige cada negocio y empieza en 1 hora. Vale solo para clientes.
- El cliente puede cancelar mientras la hora no haya pasado.

## Entrada del cliente

```mermaid
flowchart TD
  A[Quiere pedir, reservar o ver un cupón] --> B{¿Sesión abierta<br/>en este navegador?}
  B -- Sí --> Z[Continúa]
  B -- No --> C[Escribe su correo]
  C --> D[Recibe un código de 6 números]
  D --> E{¿Primera vez<br/>en Ruta Lojana?}
  E -- Sí --> F[Escribe nombre y celular]
  E -- No --> Z
  F --> Z
```

La sesión queda abierta y se alarga sola con cada visita. Se pide otro código en un equipo nuevo, al
cerrar sesión o después de 365 días sin entrar (`CUSTOMER_SESSION_DAYS`).

Límites que pone el navegador:

- La sesión se guarda por dirección web. En cada negocio se entra una vez, aunque la cuenta sea la
  misma.
- Safari puede borrar lo guardado si pasan 7 días de uso del navegador sin visitar el sitio.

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

| Estado               | Sitio y clientes | Su administrador | Datos        |
| -------------------- | ---------------- | ---------------- | ------------ |
| Activo               | Atiende          | Consulta y edita | Se conservan |
| Suspendido o de baja | No atiende       | Solo consulta    | Se conservan |
