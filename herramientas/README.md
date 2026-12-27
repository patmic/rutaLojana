# Herramientas

| Archivo | Para qué | Dónde se corre |
| --- | --- | --- |
| [`preparar-pc.ps1`](preparar-pc.ps1) | Revisa qué falta para trabajar en el proyecto y pregunta antes de instalar | Tu PC, PowerShell |
| [`importar-negocio.mjs`](importar-negocio.mjs) | Crea o completa un negocio desde un archivo: carta con fotos, mesas, premios y promociones | Cualquiera, Node 22.12 o posterior |
| [`demo/`](demo/) | Seis negocios ficticios para mostrar el sistema, con los créditos de sus fotos | |
| [`demo/actividad.sql`](demo/actividad.sql) | Un mes de pedidos, visitas y reservas inventados. No lo uses donde haya clientes reales | |
| [`desplegar.sh`](desplegar.sh) | Publica, actualiza y cambia cuentas o dominio | El servidor |
| [`respaldar.sh`](respaldar.sh) | Copia la base y las fotos, y conserva 14 días | El servidor |

## Cargar los negocios de demostración en tu PC

Con el entorno encendido, desde la raíz del repositorio y en PowerShell. La clave es la de
`SUPERADMIN_PASSWORD` en `localidad-ecosystem/.env`:

```powershell
$env:RUTA_CORREO = "superadmin@rutalojana.test"
$env:RUTA_CLAVE = Read-Host "Clave del superAdmin"
node herramientas/importar-negocio.mjs herramientas/demo/*.json
```

Actualiza Tamal Lojano y El Fogón con los datos de los archivos, y crea los otros cuatro. Muestra una sola
vez la clave del administrador de cada negocio nuevo. Para elegirla tú, define antes `CLAVE_NEGOCIO`.

El acceso rápido del panel solo incluye a Tamal Lojano y El Fogón. A los otros se entra con su correo y
clave, o como superAdmin.

Publicar y respaldar se explican en [DESPLIEGUE.md](../docs/DESPLIEGUE.md), y preparar una PC, en
[instalar.md](../docs/equipo/instalar.md).
