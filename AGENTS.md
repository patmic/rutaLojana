# Ruta Lojana: reglas comunes

Un solo proyecto con dos vistas:

| Vista | Qué es | Dónde está |
| --- | --- | --- |
| Ruta Lojana | Una app que reúne a todos los negocios: mapa, carta, pedidos, reservas y premios | [`localidad-ecosystem/`](localidad-ecosystem/README.md) |
| Webs | Una web propia para cada negocio, con su diseño | [`webs/`](webs/README.md) |

La desarrollan dos personas en dos computadoras, cada una con su IA. Ninguna IA ve los chats de la otra:
**lo que no está en este repositorio no existe.**

## Antes de cambiar algo

1. Ponte en `develop`, trae lo último y lee [`docs/ESTADO.md`](docs/ESTADO.md) y [`docs/DECISIONES.md`](docs/DECISIONES.md).
2. Trabaja en `develop`. Es la rama de los dos.
3. Al terminar, actualiza esos dos archivos, trae otra vez lo último y sube a `develop` el mismo día.

| Rama | Para qué | Quién la cambia |
| --- | --- | --- |
| `develop` | El trabajo de cada día | Los dos, directo |
| `main` | Solo versiones estables | Un pull request de `develop` a `main`, cuando los dos la probaron |

Nunca subas cambios directo a `main` ni fuerces una subida. Si algo grande va a dejar `develop` sin funcionar
varios días, usa una rama corta que salga de `develop` y vuelva a ella.

En Claude Code, `/empezar` y `/cerrar` hacen esos pasos.

## La arquitectura se respeta

El repositorio define la arquitectura. Una función nueva se adapta a ella; no se reescribe ni se rodea.

Esta tabla es de la app:

| Pieza | Se mantiene |
| --- | --- |
| Backend | Microservicios en Go con Chi y pgx, detrás de `api-gateway` |
| Datos | PostgreSQL, un esquema y un rol por servicio, aislamiento forzado por `tenant_id` |
| Contrato | `backend/openapi/openapi.yaml` es la fuente; los tipos se generan de ahí |
| Frontend | React y Vite: `shell-host` carga un `mfe-*` por módulo con Module Federation |
| Compartido | `packages/`: diseño, temas, movimiento, sesión, API y telemetría |
| Arranque | Docker Compose, con un perfil por módulo |

- No muevas, renombres ni borres carpetas de `localidad-ecosystem/`.
- No agregues otro framework, otra base de datos ni otro lenguaje sin anotarlo antes en las decisiones.
- Un módulo nuevo sigue la receta de [`docs/NUEVO-MODULO.md`](docs/NUEVO-MODULO.md).
- Una migración aplicada no se edita: se crea la siguiente.
- El precio y el total de un pedido los calcula el servidor, nunca el navegador.
- `webs/` conserva sus herramientas: Astro y `npm`. No comparte paquetes con la app ni entra en su Docker Compose.

## Quién toca qué

Cada cambio lleva la marca de quien lo hizo: `Micha` o `patmic`. Va en `ESTADO.md`, en `DECISIONES.md`, en los
pull requests y como nombre de autor en git (`git config user.name Micha`, sin `--global`).

| Zona | Responsable |
| --- | --- |
| `backend/`, `docker/`, `docker-compose.yml` | patmic |
| `apps/`, `packages/` | Micha |
| `webs/` | Micha |
| `backend/openapi/openapi.yaml` | Los dos: primero se acuerda, después se programa |

Se puede tocar la zona del otro. Avísalo en `ESTADO.md` y en el pull request.

## Pantallas

- Primero el celular (390 px). También sirven en tableta y computadora.
- Pensadas para personas mayores: textos de 18 px en lo que se lee, botones principales de 56 px, íconos
  siempre con su palabra y tres toques como máximo para llegar a lo importante.
- Todos los negocios tienen la misma estructura. Cambian colores, fotos y letra.
- Con "reducir movimiento" activado, la app funciona igual y sin animaciones.
- Lo pesado (3D, 360, mapa) se descarga cuando hace falta, no al abrir.

## Comprobar antes de subir

Desde `localidad-ecosystem/`:

```sh
pnpm typecheck && pnpm test
```

```sh
node tests/smoke.mjs
```

La segunda necesita el entorno levantado. Si cambiaste Go, corre también las pruebas de Go; si cambiaste
SQL, las de aislamiento. Los comandos están en el [README](localidad-ecosystem/README.md#pruebas).
Si cambiaste las webs, corre las de [`webs/`](webs/README.md#pruebas).
Si algo no se pudo probar, dilo en `ESTADO.md`.

## Nunca

- Claves, contraseñas o `.env` en el repositorio.
- Mientras el repositorio sea público: precios, teléfonos, fotos de negocios reales, datos del servidor o
  conversaciones. Las webs ya traen el contacto que cada negocio publica; no agregues nada más.
  Lo que sea privado va en `privado/`, que Git ignora.
- Reseñas, premios, cifras o precios inventados.

## Estilo

Textos de pantalla, documentos y comentarios en español. Commits en inglés y con formato
[Conventional Commits](https://www.conventionalcommits.org/), por ejemplo `feat(portal): add the city map`.
