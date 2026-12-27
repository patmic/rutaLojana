# Roles y permisos

| Acción                                          | Visitante | Cliente | Administrador | superAdmin |
| ----------------------------------------------- | :-------: | :-----: | :-----------: | :--------: |
| Ver la landing, la carta y las promociones      |    Sí     |   Sí    |      Sí       |     Sí     |
| Ver el código de un cupón                       |           |   Sí    |      Sí       |     Sí     |
| Pedir y reservar                                |           |   Sí    |               |            |
| Anotar una reserva por teléfono (solo por API)  |           |         |  Su negocio   |     Sí     |
| Gestionar carta, promociones, pedidos, reservas |           |         |  Su negocio   |     Sí     |
| Subir el QR de cobro                            |           |         |  Su negocio   |     Sí     |
| Ver y bloquear clientes                         |           |         |  Su negocio   |     Sí     |
| Cambiar datos, ubicación y apariencia           |           |         |  Su negocio   |     Sí     |
| Crear, suspender o dar de baja negocios         |           |         |               |     Sí     |
| Activar módulos, dominios y administradores     |           |         |               |     Sí     |
| Ver el monitoreo                                |           |         |               |     Sí     |

## Cómo se identifica cada uno

| Rol           | Entrada                                        | Duración de la sesión              |
| ------------- | ---------------------------------------------- | ---------------------------------- |
| Visitante     | Token anónimo automático, para un solo negocio | Corta, se renueva sola             |
| Cliente       | Código enviado a su correo                     | 365 días, se alarga en cada visita |
| Administrador | Correo y contraseña                            | 60 minutos (`JWT_TTL_MINUTES`)     |
| superAdmin    | Correo y contraseña                            | 60 minutos (`JWT_TTL_MINUTES`)     |

## Casos especiales

- **Cliente bloqueado:** no puede pedir, reservar ni ver cupones en ese negocio. Lo que tenía en
  curso sigue igual y los demás negocios no cambian.
- **Negocio suspendido o de baja:** su administrador entra y consulta, pero no puede cambiar nada.
  El superAdmin conserva todos sus permisos.
- **Acceso rápido de demostración:** permite entrar sin contraseña al superAdmin y a los dos
  administradores de demostración. Exige `DEMO_QUICK_LOGIN=true`, `SEED_DEMO_DATA=true` y
  `ENVIRONMENT=development` a la vez.
