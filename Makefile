.PHONY: up down logs dev-api dev-web test

up:
	docker compose up --build --wait

down:
	docker compose down

logs:
	docker compose logs --follow

dev-api:
	npm ci --prefix apps/api
	npm run build --prefix apps/api
	npm run migration:run --prefix apps/api
	npm start --prefix apps/api

dev-web:
	npm ci --prefix apps/web
	npm run dev --prefix apps/web

test:
	npm ci --prefix apps/api
	npm test
