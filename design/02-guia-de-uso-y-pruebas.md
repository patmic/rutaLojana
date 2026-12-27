# Guía para usar y probar Ruta Lojana

Versión web: https://claude.ai/artifact/DcD8N1AypCXPzbykghjYNq

Todo corre en `pat_leno` con Docker y trae dos negocios de demostración: Tamal Lojano (pedidos) y El Fogón (reservas). El recorrido completo de esta guía toma unos 30 minutos.

## 1. Encender y apagar

Abre Docker Desktop y ejecuta esto en PowerShell:

```powershell
cd C:\pat_mic\pat_dev\webAppRutaLojana\localidad-ecosystem
docker compose --profile all up --build -d --wait
```

Para apagar sin perder datos:

```powershell
docker compose --profile all down
```

| Pantalla                    | Dirección                          |
| --------------------------- | ---------------------------------- |
| Portal con el mapa          | http://localhost:4005              |
| Landing de Tamal Lojano     | http://tamal-lojano.localhost:4000 |
| Landing de El Fogón         | http://el-fogon.localhost:4000     |
| Administración              | http://localhost:4010              |
| Monitoreo                   | http://localhost:4011              |
| Correos de prueba (Mailpit) | http://localhost:8025              |

| Cuenta                | Correo                     | Contraseña                            |
| --------------------- | -------------------------- | ------------------------------------- |
| superAdmin            | superadmin@rutalojana.test | la de `SUPERADMIN_PASSWORD` en `.env` |
| Admin de Tamal Lojano | admin@tamal-lojano.test    | la de `DEMO_ADMIN_PASSWORD` en `.env` |
| Admin de El Fogón     | admin@el-fogon.test        | la de `DEMO_ADMIN_PASSWORD` en `.env` |

En Administración y Monitoreo no hace falta escribirlas: toca un perfil en “Acceso rápido de demostración” y entras. Para ver las pantallas como en un celular, abre Chrome, pulsa F12 y luego Ctrl + Shift + M.

## 2. Portal y mapa

1. Abre el portal. Deben verse dos marcadores sobre Loja y la lista de negocios.
2. Busca “mesa”. Queda solo El Fogón, porque es el que recibe reservas.
3. Toca **Ver en el mapa** y luego **Cómo llegar**. Google Maps abre la ruta.
4. Toca **Entrar** para ir a la landing del negocio.

Las ubicaciones de los dos negocios son inventadas. Se corrigen en Administración, en **Datos y ubicación**.

## 3. Pedido con pago por QR

Usa dos ventanas: la landing de Tamal Lojano como cliente, y Administración con la cuenta de Tamal Lojano.

1. **Negocio:** en **Pedidos**, abre **QR de cobro** y sube una imagen PNG o JPG de hasta 1 MB.
2. **Cliente:** en la landing, agrega platos y toca **Ver pedido**. Hasta aquí no se pide cuenta.
3. **Cliente:** toca **Enviar pedido** y escribe un correo cualquiera, por ejemplo `cliente@ejemplo.test`.
4. **Cliente:** abre Mailpit, copia el código de 6 números y escríbelo. La primera vez se piden nombre y celular. Después la sesión queda abierta en ese navegador hasta que toque salir.
5. **Negocio:** el pedido aparece solo, sin recargar. Toca **Confirmar**.
6. **Negocio:** cuando el cliente llegue al local, toca **Activar QR**.
7. **Cliente:** el QR y el total aparecen al instante en su pantalla.
8. **Negocio:** revisa en tu banco que el dinero llegó y toca **Marcar pagado**.

El sistema no comprueba el pago con el banco. Lo confirma la persona del negocio.

## 4. Promociones y cupones

1. Abre la landing de Tamal Lojano sin haber entrado. La promoción **Docena tamalera** muestra **Ver cupón**, no el código.
2. Entra con tu cuenta de cliente. Ahora se ve el código y se puede copiar.
3. En Administración, abre **Promociones** y crea una con su fecha de inicio y de fin. Aparece en la landing al recargarla.

## 5. Reservas

1. En la landing de El Fogón, elige un día, el número de personas y una hora. Los lunes está cerrado.
2. Toca **Reservar** y entra con tu correo.
3. En Administración, con la cuenta de El Fogón, abre **Reservas** y toca **Confirmar**. El cliente ve el cambio sin recargar.
4. En **Horario y cupos** cambia los días, las horas, las personas por turno o la anticipación mínima. Empieza en 1 hora y vale solo para los clientes.

## 6. Administrador de un negocio

Cada administrador ve solo su negocio. Prueba con la cuenta de Tamal Lojano:

- **Carta:** crea un producto, cámbiale el precio y márcalo como agotado. Agotado, deja de poder pedirse.
- **Clientes:** lista de quienes entraron al sitio, con un botón que abre WhatsApp. Bloquear impide a esa persona pedir, reservar y ver cupones solo en ese negocio; lo que ya tenía en curso sigue igual.
- **Datos y ubicación:** toca el mapa para mover el negocio y revisa el cambio en el portal.
- **Apariencia:** cambia título, colores, letras y animación. La vista previa responde al momento; el sitio cambia al guardar y recargar.

## 7. superAdmin

Entra a Administración con la cuenta del superAdmin.

1. Toca **Crear negocio**, llena los datos, ubícalo en el mapa y elige una plantilla.
2. Escribe el correo y la contraseña de su administrador. Con ellos esa persona ya puede entrar.
3. Abre **Ver sitio**: la landing existe con la apariencia de la plantilla y la carta vacía.
4. En **Estado y módulos**, apaga un módulo. Su sección desaparece de la landing al recargar.
5. Toca **Suspender**. En unos segundos el sitio deja de verse. Su administrador todavía entra, pero solo consulta: los botones para cambiar datos desaparecen. **Reactivar** lo devuelve.
6. **Dar de baja** lo saca de la plataforma y conserva sus datos. Su administrador sigue en modo de consulta.

El superAdmin también abre cualquier negocio y hace todo lo de la sección 6.

## 8. Monitoreo en vivo

Entra al monitoreo con la cuenta del superAdmin y deja la ventana abierta mientras navegas por una landing.

- **Estado por negocio:** verde es bien, amarillo es atención y rojo es falla. Un círculo vacío significa que nadie lo usó en los últimos 5 minutos.
- **Trazas:** toca una para ver el recorrido de la petición, del navegador al gateway y al servicio, con su `X-Trace-ID`.
- **Latencia y errores:** por módulo y en el tiempo.
- **Eventos recientes:** llegan al instante. **Solo problemas** filtra los avisos y errores.

Para ver una falla real, detén el servicio de promociones:

```powershell
docker compose stop promos-service
```

Abre la landing de El Fogón y toca **Reintentar** en Promociones unas 8 veces. El resto del sitio sigue funcionando, la celda pasa a rojo y se abre una alerta en unos 10 segundos. Para volver a la normalidad:

```powershell
docker compose start promos-service
```

Con `docker compose stop mfe-promos` pruebas lo mismo, pero con el microfrontend caído. La alerta se cierra sola cuando los errores salen de la ventana de 5 minutos.

## 9. Probar desde tu celular

El celular y la computadora deben estar en la misma red wifi. Busca la IP de tu computadora con `ipconfig` y cambia estas tres líneas de `.env`, con tu IP en lugar de la del ejemplo:

```text
BIND_ADDRESS=0.0.0.0
PUBLIC_HOST=192.168.1.23
PUBLIC_SITE_URL_TEMPLATE=http://192.168.1.23:4000/n/{tenant}
```

Vuelve a ejecutar el comando de encendido y abre en el celular `http://192.168.1.23:4005`. Si no carga, permite Docker en el Firewall de Windows para redes privadas.

Esto deja los puertos a la vista de toda la red, incluida la base de datos. Con DEMO_QUICK_LOGIN=true, cualquiera en esa red podría entrar como superAdmin; ponlo en false si hay otras personas. Hazlo solo en una red de confianza, con las contraseñas de `.env` ya cambiadas, y regresa a los valores originales al terminar.

## 10. Dominio propio de un negocio

1. Apunta el DNS del dominio al servidor donde publiques Ruta Lojana, con HTTPS.
2. En **Estado y módulos**, el superAdmin escribe el dominio, por ejemplo `mi-negocio.com`.
3. El portal enlaza a ese dominio y la landing se reconoce por él, sin más cambios.

Lo comprobé con un dominio simulado en esta computadora. Falta probarlo con un dominio real y su certificado.

## 11. Encender solo una parte

| Quiero                           | Comando                                                       |
| -------------------------------- | ------------------------------------------------------------- |
| La carta con su servicio         | `docker compose --profile catalog up -d --wait`               |
| El backend básico y el monitoreo | `docker compose --profile core --profile monitoring up -d`    |
| Un solo contenedor               | `docker compose --profile all up -d --no-deps orders-service` |

Los perfiles son `core`, `auth`, `catalog`, `promos`, `reservations`, `orders`, `frontends`, `admin`, `monitoring` y `all`.

## 12. Pruebas automáticas

```powershell
node tests/smoke.mjs
```

Recorre la API completa en 13 pasos y termina con “Todo correcto”. Deja clientes y pedidos de prueba en la base.

```powershell
docker compose --profile core run --rm db-migrate /database/tests/run.sh
```

Comprueba que un negocio no puede ver los datos de otro.

Para borrar **todos** los datos y empezar de cero con los dos negocios de demostración:

```powershell
docker compose --profile all down
docker volume rm localidad_postgres-data
docker compose --profile all up -d --wait
```

## Antes de abrirlo al público

- [ ] Cambiar todas las contraseñas de `.env` y `JWT_SECRET`. La del superAdmin y la de los administradores demo se fijan en el primer arranque.
- [ ] Poner `ENVIRONMENT=production, SEED_DEMO_DATA=false y DEMO_QUICK_LOGIN=false`.
- [ ] Conectar la cuenta de correo de Google. Los pasos están en .env.example; hoy los códigos llegan solo a Mailpit.
- [ ] Publicar detrás de un proxy con HTTPS.
- [ ] Tener en cuenta que el mapa usa OpenFreeMap: es gratis y sin clave, pero no garantiza el servicio. Se cambia con PUBLIC_MAP_STYLE_URL.

WhatsApp funciona con enlaces que abren el chat. El sistema no envía mensajes por su cuenta.

## Si algo falla

| Qué pasa                                | Qué hacer                                                                      |
| --------------------------------------- | ------------------------------------------------------------------------------ |
| Una pantalla no abre                    | `docker compose --profile all ps` y busca lo que no diga “healthy” o “Up”      |
| Quiero ver el error de un servicio      | `docker compose logs --tail 50 orders-service`                                 |
| “Demasiados intentos” al entrar         | Espera un minuto: hay un límite de 10 entradas por minuto                      |
| Las horas del monitoreo salen atrasadas | Reinicia Docker Desktop. Su reloj se retrasa cuando la computadora se suspende |
