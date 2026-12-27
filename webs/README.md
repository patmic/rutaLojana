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

## Pruebas

```sh
npm --prefix webs/plataforma test
npm --prefix webs/plataforma run build
npm --prefix webs/centro run build
```

## Publicar

**Todavía no se publica desde aquí.** Mientras el repositorio sea público, el dominio, la dirección del
servidor y las notas de las visitas llevan valores de ejemplo (`example.com`). Publicar así reemplazaría la
configuración real de las webs que están en línea. Los valores reales los tiene Michael en su PC.
