# Preparar una PC para trabajar en Ruta Lojana

Al terminar, tu IA y la del otro leen las mismas reglas y el mismo estado.

## 1. Traer el proyecto

En PowerShell, dentro de la carpeta donde guardas tus proyectos:

```powershell
git clone -b develop https://github.com/patmic/rutaLojana.git
```

Si ya lo tienes, no lo clones otra vez: entra a esa carpeta y pásate a la rama de trabajo.

```powershell
git fetch origin; git switch develop; git pull
```

## 2. Revisar e instalar lo que falta

```powershell
powershell -ExecutionPolicy Bypass -File herramientas\preparar-pc.ps1 -SoloRevisar
```

Muestra qué hay y qué falta, sin cambiar nada. Para instalar, córrelo sin `-SoloRevisar`: pregunta antes de
cada programa.

## 3. Activar Gentle AI

Da a la IA un método común: explorar, probar y dejar anotado. Primero mira qué va a cambiar:

```powershell
gentle-ai install --dry-run
```

Si estás de acuerdo, instala y comprueba:

```powershell
gentle-ai install
```

```powershell
gentle-ai doctor
```

En macOS se instala con `brew install gentleman-programming/tap/gentle-ai`.

## 4. Levantar el proyecto

Con Docker Desktop encendido, desde la raíz del repositorio:

```powershell
powershell -ExecutionPolicy Bypass -File herramientas\ver-en-mi-pc.ps1
```

Repítelo después de traer cambios: `git pull` trae el código, pero la app sigue mostrando la versión anterior hasta
que se vuelve a compilar. También carga las fotos de 360; sin ellas, la mesa se elige solo en una lista.

Abre http://localhost:4100 con seis negocios de ejemplo. Otras formas de arrancar están en el [README](../../localidad-ecosystem/README.md#arranque). El archivo `.env` lo crea cada
persona en su PC y nunca se sube.

## 5. Trabajar con la IA

| Para | Usa |
| --- | --- |
| Programar | La pestaña **Code** de la app de Claude, con la carpeta `rutaLojana` abierta |
| Pensar, escribir o preguntar | Tu **Proyecto** de Claude, conectado a este repositorio |

**En Code:** escribe `/empezar` al abrir y `/cerrar` al terminar.

**En el Proyecto:** agrega el repositorio desde GitHub y elige `AGENTS.md`, `docs/` y las partes del código que
necesites. Pulsa **Sync now** antes de conversar: no se actualiza solo. Desde ahí la IA lee archivos, pero no puede
subir cambios ni ver el historial. Lo que se decida en esa conversación se pasa a `docs/DECISIONES.md` desde Code.

## Comprobar que funciona

- [ ] `/empezar` cuenta qué hizo la otra persona.
- [ ] En tu Proyecto, la pregunta "¿qué está en curso según `docs/ESTADO.md`?" responde lo mismo.
