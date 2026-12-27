---
name: cerrar
description: "Trigger: cerrar, terminar por hoy, subir mi trabajo. Comprueba, actualiza el estado, sube la rama y abre el pull request."
license: Apache-2.0
metadata:
  author: "ruta-lojana"
  version: "1.0"
---

## Cuándo

Al terminar una sesión o una función. Escribir `/cerrar` autoriza a guardar, subir **esta rama** y abrir su pull
request. No autoriza a unirla a `main`.

## Reglas

- Nunca subas a `main`, fuerces una subida ni unas un pull request.
- No subas claves, `.env` ni lo que `AGENTS.md` prohíbe mientras el repositorio sea público.
- Si una prueba falla, súbelo como borrador y di cuál falló. No lo presentes como terminado.
- Agrega archivos por su nombre. Si aparece uno que no reconoces, pregunta.

## Pasos

1. `git status --short --branch`. Si estás en `main`, crea una rama antes de guardar.
2. Corre las comprobaciones de `AGENTS.md` que apliquen a lo que cambió.
3. Actualiza `docs/ESTADO.md`: fecha, en curso, siguiente, hecho y probado. Mantén una página.
4. Si se decidió algo, agrega una línea arriba en `docs/DECISIONES.md`.
5. Busca claves y datos privados en lo que vas a subir: `git diff origin/main`.
6. Confirma que no borras nada por error: `git diff --diff-filter=D --name-only origin/main...HEAD`.
7. Guarda con Conventional Commits, en inglés, y sube con `git push -u origin HEAD`.
8. Abre el pull request con `gh pr create`. Sin `gh`, da el enlace
   `https://github.com/patmic/rutaLojana/compare/main...RAMA?expand=1`.

El pull request dice qué cambia para el usuario, cómo probarlo, qué se probó y qué falta.

## Respuesta

- Enlace del pull request.
- Pruebas: cuáles pasaron, cuáles no y cuáles no se corrieron.
- Lo que la otra persona tiene que saber o revisar.
