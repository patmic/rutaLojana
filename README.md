# Ruta Lojana

Un solo proyecto con dos vistas para varios negocios de Loja.

| Carpeta | Qué hay |
| --- | --- |
| [`localidad-ecosystem/`](localidad-ecosystem/README.md) | La app: mapa, carta, pedidos, reservas y premios, con sus paneles |
| [`webs/`](webs/README.md) | La web propia de cada negocio |
| [`design/`](design/README.md) | Cómo es el sistema. Empieza por la [guía de uso y pruebas](design/02-guia-de-uso-y-pruebas.md) |
| [`docs/`](docs/ESTADO.md) | Estado, decisiones, despliegue y recetas |
| [`herramientas/`](herramientas/README.md) | Programas para preparar una PC, publicar, respaldar y cargar negocios |

Antes de cambiar algo, lee las [reglas comunes](AGENTS.md).


# Accesos a sitios
Accesos (solo desde pat_leno)

|Perfil	    |Dirección	|Cómo entrar|
| --- | --- | --- |
| Cliente   | 	http://localhost:4100	        | Tu correo; el código llega a http://localhost:8025
| Admin     | 	http://localhost:4100/panel	    | Acceso rápido: Tamal Lojano o El Fogón
| superAdmin| 	http://localhost:4100/panel	    | Acceso rápido: superAdmin
| Monitoreo | 	http://localhost:4100/monitoreo	| Cuenta superAdmin


Con Docker Desktop abierto, ejecuta en PowerShell:

cd C:\pat_mic\pat_dev\webAppRutaLojana\localidad-ecosystem
git pull
docker compose --profile all up --build -d --wait
docker compose restart edge

No borra datos. Si apagas con down, no agregues -v, porque borra la base.

| Pantalla	| Dirección|
| --- | --- |
| Portal        |	http://localhost:4100
| Negocios      |	http://localhost:4100/n/tamal-lojano y /n/el-fogon
| Panel         |	http://localhost:4100/admin
| Monitoreo     |	http://localhost:4100/monitoreo
| Correo        |   http://localhost:8025
| Grafana       |	http://localhost:3030