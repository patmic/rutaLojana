# Base de datos

Una sola base PostgreSQL 16, con un esquema por servicio. Cada servicio entra con su propio
usuario y no puede leer los esquemas de los demás.

La base corre en un contenedor aparte, `postgres`, y sus datos viven en el volumen `postgres-data`. Bajar, reconstruir o
actualizar el sistema no los toca; solo los borra `docker compose down -v` o `docker volume rm`.

Este documento muestra las columnas principales. La definición exacta está en las
[migraciones](../webCore/backend/database/migrations/).

## Negocios y cuentas: esquema `tenancy`

```mermaid
erDiagram
  templates ||--o{ tenants : "da la apariencia inicial"
  tenants ||--|| tenant_configs : "tema y contenido"
  tenants ||--o{ tenant_modules : activa
  modules ||--o{ tenant_modules : ""
  tenants ||--o{ users : "administradores y equipo"
  tenants ||--o{ locations : "otros locales"
  tenants ||--o| subscriptions : "lo que paga"
  tenants ||--o{ subscription_payments : ""
  routes ||--o{ route_stops : "paradas en orden"
  tenants ||--o{ route_stops : "está en una o varias rutas"
  tenants ||--o{ featured : "puestos promocionados"
  tenants ||--o{ tenant_status_log : historial
  tenants ||--o{ tenant_customers : ""
  customers ||--o{ tenant_customers : ""

  tenants {
    text tenant_id PK "legible, como el-fogon"
    text display_name
    text domain "opcional"
    float latitude
    float longitude
    text status "active, suspended, closed"
    jsonb opening_hours
    text short_name "para lugares angostos"
    text category "rubro"
    text website_url "su web propia"
  }
  routes {
    text route_id PK
    text name
    int position
  }
  route_stops {
    text tenant_id PK
    text route_id FK
    int position
    jsonb path "camino a pie desde la parada anterior"
    int meters
  }
  tenant_configs {
    text tenant_id PK
    jsonb theme
    jsonb content
  }
  users {
    uuid user_id PK
    text tenant_id "vacío en el superAdmin"
    text email
    text role "superadmin, tenant_admin, tenant_staff"
    text job "puesto principal, solo en el equipo"
    text[] other_jobs "los demás que cubre"
    text[] places "sus locales; vacío, todos"
    timestamptz sessions_since "corta las sesiones anteriores"
    bool is_active
  }
  customers {
    uuid customer_id PK
    text email "una cuenta para toda la plataforma"
    text name
    text phone
  }
  tenant_customers {
    text tenant_id PK
    uuid customer_id PK
    timestamptz last_seen
    timestamptz blocked_at "bloqueo solo en este negocio"
  }
```

`customers` guarda la contraseña cifrada con bcrypt; queda vacía si la persona entra con Google. `customer_links`
guarda el hash de los enlaces enviados por correo para aceptar una cuenta o elegir otra contraseña; vencen en 24 horas
y se borran al usarse. `journeys` guarda la ruta que una persona está siguiendo y en qué parada va, para continuarla en
otro equipo; nunca su ubicación. Pasadas 12 horas ya no se ofrece.

## Datos de cada módulo

```mermaid
erDiagram
  categories ||--o{ products : ""
  orders ||--|{ order_items : ""
  orders ||--|{ order_log : "bitácora"
  orders ||--o{ ratings : "habilita el voto"
  cash_shifts ||--o{ cash_movements : "entra o sale"
  areas ||--o{ tables : ""
  tables ||--o{ reservations : "mesa elegida"
  members ||--o{ movements : "suma y canjea"

  categories {
    uuid category_id PK
    text tenant_id
    uuid location_id "cada local tiene su menú"
    text name
    bool is_active
  }
  products {
    uuid product_id PK
    text tenant_id
    numeric price "opcional"
    jsonb options "preguntas al cliente"
    text model_url "3D"
    bool is_available
    uuid location_id "vacío: local principal"
    timestamptz ask_again_at "cuándo preguntar si ya hay"
  }
  promotions {
    uuid promotion_id PK
    text tenant_id
    text kind "percentage, fixed_amount, two_for_one, announcement"
    text coupon_code
    timestamptz starts_at
    timestamptz ends_at
  }
  reservations {
    uuid reservation_id PK
    text tenant_id
    uuid customer_id "vacío si la anotó el negocio"
    int party_size
    timestamptz reserved_for
    uuid table_id "opcional"
    uuid location_id "vacío: local principal"
    text status
  }
  areas {
    uuid area_id PK
    text tenant_id
    text panorama_url "foto de 360"
    uuid location_id "vacío: local principal"
  }
  tables {
    uuid table_id PK
    text tenant_id
    text label
    int seats
  }
  settings {
    text tenant_id PK
    int capacity_per_slot
    int max_party_size
    int slot_minutes
    int min_notice_minutes
    jsonb opening_hours
  }
  orders {
    uuid order_id PK
    text tenant_id
    int order_number "propio de cada negocio"
    uuid customer_id "vacío si lo anotó el negocio"
    text status "camino del cobro"
    text kitchen_status "camino de la cocina"
    text mode "dine_in, pickup"
    text table_label
    uuid location_id "vacío: local principal"
    uuid reservation_id "si es para una reserva"
    timestamptz scheduled_for "hora de esa reserva"
    text payment_method "qr, cash, card, transfer, mixed"
    jsonb pay_split "cuánto por cada forma, si fue mixed"
    uuid request_key "repetir el envío no lo duplica"
    numeric total
  }
  order_items {
    uuid order_id FK
    uuid product_id
    text name "copia del momento del pedido"
    numeric unit_price
    int quantity
  }
  order_log {
    bigint log_id PK
    uuid order_id FK
    text step "paso del cobro o de la cocina"
    text actor "nombre y perfil de quien lo dio"
    timestamptz logged_at
  }
  ratings {
    text tenant_id
    uuid customer_id "un voto por negocio y por plato"
    uuid product_id "vacío: califica al negocio"
    int stars "1 a 5"
  }
  members {
    text tenant_id PK
    uuid customer_id PK
  }
  movements {
    bigint movement_id PK
    text tenant_id
    int delta "estrellas"
    text reason "order, visit, redeem, adjust"
  }
  payment_settings {
    text tenant_id PK
    bytea qr_image
  }
```

| Esquema | Tablas |
| --- | --- |
| `catalog` | `categories`, `products` |
| `promos` | `promotions` |
| `reservations` | `reservations`, `settings`, `areas`, `tables` |
| `orders` | `orders`, `order_items`, `order_log`, `ratings`, `payment_settings`, `settings`, `cash_shifts`, `cash_movements` |
| `loyalty` | `programs`, `rewards`, `members`, `movements`, `codes` |
| `media` | `files` (los archivos van en un volumen de Docker) |
| `observability` | `events`, `alerts`, `demand` |

La bitácora `order_log` la escribe un trigger en cada cambio de estado, y el servicio no puede corregirla ni borrarla.
De un cliente solo se anota "Cliente".

Las calificaciones (`ratings`) no son las estrellas de los premios. Hay un voto por cliente para cada negocio y para
cada plato; votar otra vez cambia el anterior. Se borran con la cuenta, y hacia afuera solo salen promedios.

Los niveles de premios están en `programs.levels`. Cuentan las estrellas ganadas en total.

`orders` y `reservations` guardan `customer_id` sin llave foránea, porque la cuenta pertenece a
otro servicio.

## Aislamiento entre negocios

- Toda tabla con `tenant_id` tiene Row-Level Security forzado: solo se ven las filas del negocio
  fijado en la transacción. Sin negocio fijado, no se ve ninguna.
- Solo `tenant-auth-service` y `observability-service` pueden operar como superAdmin sobre varios
  negocios. `orders-service` lo usa solo para leer el promedio de calificación de todos.
- El cliente ve lo suyo en todos los negocios con `app.current_customer_id()`, sin ver lo de otras
  personas.
- El bloqueo de un cliente lo aplica el gateway antes de llegar al servicio.
- La base impide que dos reservas tomen la misma mesa a la misma hora, y los cambios de estado que no
  existen.

La prueba está en [tests](../webCore/backend/database/tests/) y se ejecuta con:

```powershell
docker compose --profile core run --rm db-migrate /database/tests/run.sh
```

## Cómo cambiar la estructura

Se crea una migración nueva con el número siguiente. Una migración ya aplicada no se edita.
