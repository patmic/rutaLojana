-- Un rol por microservicio. Se ejecuta en cada arranque para que un cambio de
-- contraseña en .env se aplique sin crear una migración.
\getenv pw_auth DB_PASSWORD_TENANT_AUTH
\getenv pw_catalog DB_PASSWORD_CATALOG
\getenv pw_promos DB_PASSWORD_PROMOS
\getenv pw_reservations DB_PASSWORD_RESERVATIONS
\getenv pw_orders DB_PASSWORD_ORDERS
\getenv pw_observability DB_PASSWORD_OBSERVABILITY
\getenv pw_loyalty DB_PASSWORD_LOYALTY
\getenv pw_media DB_PASSWORD_MEDIA

SELECT format('CREATE ROLE %I', r)
FROM unnest(ARRAY['svc_tenant_auth', 'svc_catalog', 'svc_promos',
                  'svc_reservations', 'svc_orders', 'svc_observability',
                  'svc_loyalty', 'svc_media']) AS r
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r)
\gexec

-- NOBYPASSRLS y NOSUPERUSER son lo que hace efectivo el aislamiento.
ALTER ROLE svc_tenant_auth   LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD :'pw_auth';
ALTER ROLE svc_catalog       LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD :'pw_catalog';
ALTER ROLE svc_promos        LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD :'pw_promos';
ALTER ROLE svc_reservations  LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD :'pw_reservations';
ALTER ROLE svc_orders        LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD :'pw_orders';
ALTER ROLE svc_observability LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD :'pw_observability';
ALTER ROLE svc_loyalty       LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD :'pw_loyalty';
ALTER ROLE svc_media         LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD :'pw_media';
