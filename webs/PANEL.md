# Panel y consola

| Quién | Dónde | Qué hace |
| --- | --- | --- |
| Dueño | `/panel/` | Todo lo de la lista de abajo, solo en **su** negocio |
| Agencia | `/agencia/` | Estado y plan de cada negocio, cobros, accesos, y editar cualquier página |

## Qué cambia el dueño y qué cambias tú

| Pestaña | El dueño puede |
| --- | --- |
| Menú | Agregar, quitar y pasar de categoría; nombre, precio, descripción, foto, destacado, agotado |
| Menú → un plato | **Historia, cómo se prepara y lo que lleva** (en servicios: en qué consiste, pasos, qué incluye y qué no) |
| Menú → un plato | **Subir su modelo 3D** (GLB, o el ZIP que lo trae), con guía |
| Horario | Horario, teléfonos y WhatsApp de cada local (la dirección y el mapa los cambias tú) |
| Fotos | Portada y galería |
| Recorrido | **Armar su recorrido 360°**: foto, nombre del lugar, qué parte del local es, vista inicial y orden, con guía |
| Historial | Volver a cualquier versión anterior |

Todo lo demás te lo piden a ti: diseño, colores, letra, textos de la portada, eventos, secciones, opciones de un plato (término, acompañado) y etiquetas. Eso sigue en `plataforma/src/data/tenants/`. El panel les muestra el enlace a tu WhatsApp; el número está en `plataforma/src/server/saas/contact.ts` y la variable `AGENCY_WHATSAPP=593…` lo reemplaza.

El 3D y el recorrido de ejemplo son para vender: en un negocio **activo** no se ven. Aparecen cuando el dueño sube los suyos y su plan los incluye.

Lo que edita un dueño se guarda aparte y se pone encima. Cuando un negocio ya se editó en el panel, los cambios de catálogo, horario, teléfonos o fotos en su archivo **ya no se ven**: hazlos desde el panel.

## Entrar por primera vez

En tu PC, desde `plataforma/`:

```powershell
npm run build
```

```powershell
npm run panel
```

Levanta todo en `http://localhost:4400` e imprime dos enlaces de un solo uso para elegir contraseña: uno de agencia y otro de un dueño de prueba. Los datos quedan en `plataforma/data/`. Ábrelos en ventanas distintas (una de incógnito), porque comparten sesión. En el servidor, tu cuenta se crea con `sudo docker exec webs-app-1 node deploy/agency-user.mjs tu@correo.com "Tu nombre"`.

## Cuando vendes una web

1. En `/agencia/`, abre el negocio. Cambia el estado a **Activo**, elige el plan y guarda. Desaparece la nota de demo y Google ya puede mostrarla.
2. Registra el pago inicial y el primer mes.
3. En "Acceso al panel", escribe el nombre y correo del dueño y mándale el enlace por WhatsApp.

Lo que cambia según el estado:

- **Demo:** muestra todo. Con fecha límite, deja de verse al día siguiente.
- **Activo:** Básico sin 3D ni recorrido, Visual con 3D, Premium con los dos.
- **Suspendido:** nadie ve la web y el dueño no puede editar. Nunca pasa solo; lo decides tú.

## Publicarlo

1. DNS: un CNAME `panel` hacia `example.com`.
2. `bash plataforma/deploy/deploy.sh` y copiar `webs.caddy`, como en [`DEMOS.md`](DEMOS.md).
3. Crear tu cuenta con el comando de arriba.
4. Opcional, para que los enlaces lleguen por correo: `/opt/webs/deploy/mail.env` con `SMTP_URL=smtps://usuario:clave@servidor:465` y `MAIL_FROM=Webs <hola@tudominio>`. Sin eso, los enlaces se copian desde la consola.

Antes del primer cliente faltan las **copias de seguridad**: todo vive en el volumen `/data` del servidor.

## Pruebas

```powershell
npm --prefix plataforma test
```

```powershell
npm --prefix plataforma run build
```

```powershell
npm --prefix plataforma run test:http
```

La última levanta el servidor construido y comprueba, entre otras cosas, que un dueño no pueda ver ni tocar otro negocio.

Recorrido completo con Playwright, en celular y computadora (usa tu Chrome; necesita el build y internet):

```powershell
npm --prefix plataforma run test:e2e
```

Abre las 18 webs y todas sus fichas, y usa el panel y la consola como lo haría una persona. Deja capturas en `plataforma/test-results/`.
