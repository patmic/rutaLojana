# Cómo se agrega un módulo

La carta, las promociones, las reservas y los pedidos se hicieron con estos pasos. Un módulo nuevo
sigue los mismos y en este orden. Rutas dentro de `localidad-ecosystem/`; `x` es el nombre del módulo.

| Paso | Dónde | Qué |
| --- | --- | --- |
| 1. Datos | `backend/database/migrations/00N_x.sql` | Esquema propio, `tenant_id` en cada tabla, llaves compuestas `(tenant_id, id)`, RLS activado y forzado, permisos para el rol `svc_x` |
| 2. Rol | `backend/database/roles.sql` | `svc_x` con su clave `DB_PASSWORD_X` |
| 3. Prueba de aislamiento | `backend/database/tests/x.sql` y `run.sh` | Un negocio no ve ni cambia lo de otro |
| 4. Registro | Fila en `tenancy.modules` y en `modules` de las plantillas | Con esto se activa o apaga por negocio |
| 5. Contrato | `backend/openapi/openapi.yaml` | Primero el contrato, luego el código. Después: `pnpm --filter @localidad/api-sdk generate` |
| 6. Servicio | `backend/services/x-service/` | `main.go`, `api/api.go` y `Dockerfile`, con las piezas de `backend/shared/` |
| 7. Entrada | `backend/api-gateway/api/api.go` y su configuración | Ruta `/api/x` ligada al módulo |
| 8. Pantalla del cliente | `apps/mfe-x/` | `App({ session })`, estilos dentro de `[data-mfe="x"]` |
| 9. Conexión | `packages/api-sdk/src/runtime.ts`, `docker/nginx/40-runtime-config.sh`, `docker/nginx/edge.conf`, `apps/shell-host/src/{view.ts,SitePage.tsx}` | Dirección del microfrontend y dónde aparece. Las tres pestañas no cambian: carta, reservar y premios |
| 10. Pantalla del negocio | `apps/admin-onboarding/src/sections/` y `Business.tsx` | Una sección ligada al módulo |
| 11. Arranque | `docker-compose.yml` y `docker-compose.produccion.yml` | Servicio y microfrontend con su perfil |
| 12. Prueba completa | `tests/smoke.mjs` | Un paso que recorra el módulo como cliente y como negocio |

## Copia de un módulo que ya funciona

`promos` es el más corto. `orders` sirve de ejemplo cuando hay estados, avisos en vivo y dinero. `loyalty` se hizo
con esta receta y muestra cómo un servicio usa datos de otro sin leer su base.

## Listo cuando

- [ ] Las pruebas de tipos, unidad, aislamiento y recorrido completo pasan.
- [ ] Con el módulo apagado, el negocio funciona igual y la ruta de la API responde que no está activo.
- [ ] Si su microfrontend falla, el resto de la página sigue en pie.
- [ ] La pantalla se revisó a 390 px.
