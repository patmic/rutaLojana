# Webs de los negocios

La segunda vista de Ruta Lojana: una web propia para cada negocio, con su diseño. La app que los reúne a
todos está en [`localidad-ecosystem/`](../localidad-ecosystem/README.md).

| Carpeta | Qué es |
| --- | --- |
| `plataforma/` | Las webs con panel del dueño y consola de la agencia. Cada negocio es un archivo en `src/data/tenants/` |
| `centro/` | La colección de 30 webs del centro, el tablero de visitas y el tráfico |
| `guardia/` | Lo que limita, cuenta, respalda y baja las webs publicadas |
| [`PANEL.md`](PANEL.md) | Cómo se usa el panel y la consola |

## Arranque

Hace falta Node 22.12 o posterior. Cada carpeta instala lo suyo con `npm`; no comparten paquetes con la app.
Desde la raíz del repositorio:

```sh
npm --prefix webs/plataforma ci
npm --prefix webs/plataforma run dev -- --port 4321
```

```sh
npm --prefix webs/centro ci
npm --prefix webs/centro run dev -- --port 4330
```

## Llevar los negocios a la app

`centro/scripts/ruta-lojana.mjs` convierte los 46 negocios de la bitácora en archivos para
[`importar-negocio.mjs`](../herramientas/README.md). Los deja en `webs/ruta-lojana-datos/`, que Git ignora porque
llevan teléfonos y direcciones. Desde `webs/centro/`:

```sh
node --experimental-strip-types scripts/ruta-lojana.mjs
```

La variable `WEBS_DOMINIO` pone el dominio real en los enlaces; sin ella, los negocios quedan sin enlace a su web.
En una PC, `herramientas/ver-en-mi-pc.ps1` hace este paso y la carga cuando faltan las rutas.

## Pruebas

```sh
npm --prefix webs/plataforma test
npm --prefix webs/plataforma run build
npm --prefix webs/centro run build
```

## Publicar

**Todavía no se publica desde aquí.** Mientras el repositorio sea público, el dominio, la dirección del
servidor y las notas de las visitas llevan valores de ejemplo (`example.com`). Publicar así reemplazaría la
configuración real de las webs que están en línea. Los valores reales los tiene Micha en su PC, en `privado/`,
que Git ignora.
