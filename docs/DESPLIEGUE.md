# Poner Ruta Lojana en un servidor

Todo entra por una sola dirección. El cliente abre la app en `/`, cada negocio en `/n/su-nombre`, y el panel en
`/admin`, donde el superAdmin tiene el monitoreo.

```text
Internet ─ HTTPS ─ proxy del servidor ─ edge (127.0.0.1:4100) ─ portal, negocios, panel, api-gateway ─ servicios ─ PostgreSQL
```

Solo `edge` se publica, y solo dentro del servidor. La base, los servicios y las pantallas quedan en la red
privada de Docker.

## Qué hace falta

| Qué | Detalle |
| --- | --- |
| Servidor Linux | 2 núcleos, 4 GB de memoria y 20 GB de disco. Compilar pide más que atender |
| Docker | Con Compose 2.24 o posterior: `docker compose version` |
| Un dominio | Un registro DNS tipo A, por ejemplo `app`, hacia la dirección del servidor |
| Un correo que envíe | Los clientes aceptan su cuenta y recuperan su contraseña desde un correo. Con Gmail: verificación en dos pasos y una contraseña de aplicación |

## Primera vez

```sh
git clone https://github.com/patmic/rutaLojana.git && cd rutaLojana
bash herramientas/desplegar.sh            # el servidor ya tiene nginx o Caddy
bash herramientas/desplegar.sh --https    # no tiene: Caddy usa los puertos 80 y 443
```

Pregunta el dominio, el correo y la contraseña del superAdmin, y la cuenta que envía los correos. Crea las demás
claves al azar en `localidad-ecosystem/.env`, que solo lee quien lo corrió. No muestra ninguna. Para guardarlas
fuera del repositorio: `RUTA_ENV=/ruta/al/archivo`, siempre la misma al actualizar y al respaldar.

Con el proxy que ya tiene el servidor, apunta el dominio a `http://127.0.0.1:4100` y conserva el nombre original:

```nginx
location / {
  proxy_pass http://127.0.0.1:4100;
  proxy_http_version 1.1;
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto https;
  proxy_buffering off;        # los avisos en vivo llegan al instante
  proxy_read_timeout 1h;
  client_max_body_size 45m;   # fotos de 360 y modelos 3D
}
```

Con Caddy basta esto, que ya envía los encabezados y no retiene los avisos:

```caddy
app.ejemplo.com {
	encode zstd gzip
	reverse_proxy 127.0.0.1:4100
}
```

Si ese proxy es un contenedor, no ve `127.0.0.1`. La primera vez indica su red de Docker, y apúntalo a
`ruta-lojana:80`:

```sh
PROXY_NETWORK=red-del-proxy bash herramientas/desplegar.sh
```

Cada contenedor tiene un tope de memoria, para no afectar a lo demás que corra en el servidor.

## Actualizar

```sh
git pull && bash herramientas/desplegar.sh
```

Compila, aplica las migraciones nuevas y reemplaza los contenedores. Los datos quedan.

Para cambiar las cuentas o la dirección:

```sh
bash herramientas/desplegar.sh --cuentas                  # superAdmin y correo de la plataforma
bash herramientas/desplegar.sh --dominio app.ejemplo.com  # antes, crea su registro DNS y su sitio en el proxy
```

## Entrar con Google

Sin configurar, el botón no aparece y los clientes entran con correo y contraseña. Para activarlo, una sola vez, con la cuenta
de Google de la plataforma en [console.cloud.google.com](https://console.cloud.google.com):

1. Crea un proyecto y abre **Google Auth Platform**. Completa la marca: nombre "Ruta Lojana", correo de contacto,
   y las direcciones de la app y de su privacidad (`https://app.ejemplo.com/#/privacidad`). Público: **Externo**.
2. En **Clientes**, crea uno de tipo **Aplicación web**. En **Orígenes autorizados de JavaScript** va
   `https://app.ejemplo.com`, sin barra final. No hace falta dirección de redirección.
3. En **Público**, publica la app. En modo de prueba solo entran los correos que agregues a mano.
4. Copia el ID de cliente. Es público; la clave secreta no se usa, no la copies a ningún lado.

```sh
bash herramientas/desplegar.sh --google 123-abc.apps.googleusercontent.com
```

Si la app cambia de dominio, agrega el nuevo en el paso 2. Los dominios propios de los negocios no hacen falta: desde
ahí se entra en la app. Para probar en tu PC, agrega `http://localhost` y `http://localhost:4100`.

## Dominio propio de un negocio

1. El negocio crea un registro A de su dominio hacia el servidor.
2. En el panel: el negocio, **Plataforma**, **Dominio propio**.

Su página se ve en su dominio. Pedir, reservar y ganar premios abre la app, donde vive la cuenta del cliente. Con
`--https`, Caddy pide el certificado en la primera visita, y solo para dominios asignados a un negocio.

## Respaldos

```sh
bash herramientas/respaldar.sh /respaldos/rutalojana
```

Guarda la base y las fotos, una carpeta por día, y conserva 14 días. Prográmalo con `crontab -e`, y copia esa
carpeta fuera del servidor: un respaldo en la misma máquina se pierde con ella.

Para restaurar, dentro de `localidad-ecosystem/`. **Reemplaza lo que haya:**

```sh
c="docker compose -f docker-compose.yml -f docker-compose.produccion.yml --profile produccion"
$c stop && $c up -d --wait postgres && $c run --rm db-migrate   # crea los roles si el servidor es nuevo
$c exec -T postgres sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists' < base.dump
$c up -d media-service && $c exec -T media-service sh -c 'tar -C /data -xzf -' < archivos.tar.gz
$c up -d
```

## Mostrarlo con datos

Seis negocios ficticios, uno por diseño, con fotos de licencia libre, un café en 3D y mesas en el 360:

```sh
RUTA_URL=https://app.ejemplo.com RUTA_CORREO=… RUTA_CLAVE=… node herramientas/importar-negocio.mjs herramientas/demo/*.json
```

`herramientas/demo/actividad.sql` les agrega un mes de pedidos, visitas y reservas inventados, para enseñar el panel.
No lo uses donde ya haya clientes reales.

## Variables

El script ya las escribe. Quien tenga un `.env` anterior debe agregar las dos primeras.

| Variable | Para qué | Si falta |
| --- | --- | --- |
| `DB_PASSWORD_LOYALTY`, `DB_PASSWORD_MEDIA` | Claves de los servicios de premios y de archivos | No arranca |
| `APP_URL`, `APP_HOST` | Dirección y dominio de la app. Los enlaces de los correos usan `APP_URL` | Obligatorias en producción |
| `SMTP_ADDR`, `SMTP_FROM`, `SMTP_USER`, `SMTP_PASSWORD` | Quién envía los correos de las cuentas | En desarrollo, el buzón de pruebas |
| `GOOGLE_CLIENT_ID` | Botón "Continuar con Google" | No aparece; se entra con correo y contraseña |
| `ACME_EMAIL` | Avisos sobre los certificados, con `--https` | Sin avisos |
| `TRUSTED_PROXIES` | Redes de los proxies propios, para contar bien a cada persona | Redes privadas de Docker |
| `MEDIA_QUOTA_MB` | Espacio para archivos de cada negocio | 500 |
| `CUSTOMER_SESSION_DAYS` | Cuánto dura la sesión del cliente. Se alarga con cada visita | 365 |
| `DEMO_QUICK_LOGIN` | Entrar con un toque a las cuentas de demostración. En producción no funciona aunque valga `true` | `false` |
| `EDGE_PORT` | Puerto de la dirección única | 4100 |
| `PROXY_NETWORK` | Red de Docker del proxy, si es un contenedor | `edge` queda solo en su red |

## Si algo falla

| Síntoma | Revisa |
| --- | --- |
| No llega el correo para aceptar la cuenta | `docker logs` de `tenant-auth-service`. Gmail rechaza la contraseña normal: pide la de aplicación |
| No aparece el botón de Google | Falta `GOOGLE_CLIENT_ID`, o la página se abrió dentro de Instagram o Facebook, donde Google no deja entrar |
| Google dice que el origen no está permitido | La dirección de la app no está en los orígenes autorizados del cliente |
| "Demasiadas peticiones" a todos a la vez | El proxy no envía `X-Forwarded-For` |
| Los pedidos nuevos tardan en aparecer | Al proxy le falta `proxy_buffering off` |
| Un módulo dice que no está activo | El panel, **Plataforma**, **Módulos** |
