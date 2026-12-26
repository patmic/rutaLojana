COMPOSE := docker compose
ALL     := $(COMPOSE) --profile all

.DEFAULT_GOAL := help
.PHONY: help env up-all up-core up-monitoring up-profile up-service up-db migrate test-rls ps logs config down

help: ## Muestra los atajos disponibles
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk -F ':.*## ' '{printf "  %-15s %s\n", $$1, $$2}'

env: ## Crea .env a partir de .env.example si no existe
	@test -f .env || cp .env.example .env

up-all: env ## Levanta todo el ecosistema
	$(ALL) up --build -d

up-core: env ## Levanta solo el núcleo
	$(COMPOSE) --profile core up --build -d

up-monitoring: env ## Levanta solo la observabilidad
	$(COMPOSE) --profile monitoring up --build -d

up-profile: env ## Levanta un profile: make up-profile NAME=catalog
	@test -n "$(NAME)" || { echo "Uso: make up-profile NAME=catalog"; exit 1; }
	$(COMPOSE) --profile $(NAME) up --build -d

up-service: env ## Levanta un servicio aislado: make up-service NAME=catalog-service
	@test -n "$(NAME)" || { echo "Uso: make up-service NAME=catalog-service"; exit 1; }
	$(ALL) up --build -d --no-deps $(NAME)

up-db: env ## Levanta PostgreSQL y aplica las migraciones
	$(COMPOSE) --profile core up -d postgres db-migrate

migrate: env ## Aplica las migraciones pendientes
	$(COMPOSE) --profile core run --rm db-migrate

test-rls: env ## Comprueba el aislamiento entre negocios
	$(COMPOSE) --profile core run --rm db-migrate /database/tests/run.sh

ps: ## Muestra el estado de los contenedores
	$(ALL) ps

logs: ## Sigue los logs: make logs NAME=api-gateway
	$(ALL) logs -f --tail=100 $(NAME)

config: env ## Valida docker-compose.yml
	$(ALL) config --quiet

down: ## Detiene todo y conserva los datos
	$(ALL) down --remove-orphans
