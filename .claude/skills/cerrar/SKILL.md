---
name: cerrar
description: "Trigger: cerrar, terminar por hoy, subir mi trabajo. Comprueba, actualiza el estado y sube a main."
license: Apache-2.0
metadata:
  author: "ruta-lojana"
  version: "1.0"
---

## Cuándo

Al terminar una sesión o una función. Escribir `/cerrar` autoriza a guardar y subir a **`main`**, la única
rama.

## Reglas

- No crees ramas ni fuerces una subida.
- No subas claves, `.env` ni lo que `AGENTS.md` prohíbe mientras el repositorio sea público.
- Si una prueba falla, no lo subas: dilo. No lo presentes como terminado.
- Agrega archivos por su nombre. Si aparece uno que no reconoces, pregunta.

## Pasos

1. `git status --short --branch`. Si no estás en `main`, dilo antes de guardar.
2. Corre las comprobaciones de `AGENTS.md` que apliquen a lo que cambió.
3. Actualiza `docs/ESTADO.md`: fecha, en curso, siguiente, hecho y probado. Mantén una página.
4. Si se decidió algo, agrega una línea arriba en `docs/DECISIONES.md`.
5. Busca claves y datos privados en lo que vas a subir: `git diff origin/main`.
6. Confirma que no borras nada por error: `git diff --diff-filter=D --name-only origin/main...HEAD`.
7. Guarda con Conventional Commits, en inglés.
8. Trae lo del otro con `git pull --no-rebase origin main`. Si hay conflictos, explícalos antes de resolverlos.
9. Sube con `git push origin main` y comprueba que `git status -sb` no diga `ahead`.

## Respuesta

- Qué se subió, con el código del último commit.
- Pruebas: cuáles pasaron, cuáles no y cuáles no se corrieron.
- Lo que la otra persona tiene que saber o revisar.
