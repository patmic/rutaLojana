# Ruta Lojana

Un solo proyecto con dos vistas para varios negocios de Loja.

| Carpeta | Qué hay |
| --- | --- |
| [`webCore/`](webCore/README.md)   | La app: mapa, carta, pedidos, reservas y premios, con sus paneles |
| [`webs/`](webs/README.md)         | La web propia de cada negocio |
| [`design/`](design/README.md)     | Cómo es el sistema. Empieza por la [guía de uso y pruebas](design/02-guia-de-uso-y-pruebas.md) |
| [`docs/`](docs/ESTADO.md)         | Estado, decisiones, despliegue y recetas |
| [`herramientas/`](herramientas/README.md) | Programas para preparar una PC, publicar, respaldar y cargar negocios |

Antes de cambiar algo, lee las [reglas comunes](AGENTS.md).

# Accesos a sitios
Accesos desde el PC

|Perfil	    |Dirección	|Cómo entrar|
| --- | --- | --- |
| Cliente   | 	http://localhost:4100	        | Correo y contraseña, o Google; la cuenta se acepta una vez desde el correo en http://localhost:8025
| Admin     | 	http://localhost:4100/admin	    | Acceso rápido: Tamal Lojano o El Fogón
| superAdmin| 	http://localhost:4100/admin	    | Acceso rápido: superAdmin
| Monitoreo | 	http://localhost:4100/monitoreo	| Cuenta superAdmin
| Monitoreo |   http://localhost:8025/          | Dar de alta a los usarios registrado

Con Docker Desktop abierto, ejecuta en PowerShell:

cd C:\pat_mic\pat_dev\webAppRutaLojana\webCore
git pull
docker compose --profile all up --build -d --wait
docker compose restart edge

No borra datos. Si apagas con down, y no agregues -v, porque borra la base.

| Pantalla	| Dirección|
| --- | --- |
| Portal        |	http://localhost:4100
| Negocios      |	http://localhost:4100/n/tamal-lojano y /n/el-fogon
| Panel         |	http://localhost:4100/admin
| Monitoreo     |	http://localhost:4100/monitoreo
| Correo        |   http://localhost:8025
| Grafana       |	http://localhost:3030


levantar la app local desde los docker:

docker compose --profile all up --build -d

