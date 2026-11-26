.PHONY: dev test migrate seed

PYTHON ?= backend/.venv/bin/python
PYTEST ?= backend/.venv/bin/pytest

dev:
	@echo "Starting Flask backend (:5050) and Vite frontend (:5173)..."
	@trap 'kill 0' EXIT; \
	$(PYTHON) -m backend.app & \
	(cd frontend && npm run dev) & \
	wait

test:
	cd backend && $(shell pwd)/$(PYTEST) -q
	cd frontend && npm run lint && npm test && npm run build

migrate:
	@if [ -z "$(DB)" ] && [ -z "$(DATABASE_URL)" ]; then \
		echo "Usage: make migrate DB=path/to/copy.db  OR  DATABASE_URL=postgresql://... make migrate"; \
		exit 2; \
	fi
	@if [ -n "$(DB)" ]; then \
		$(PYTHON) -m backend.migrate --db "$(DB)" upgrade; \
	else \
		$(PYTHON) -m backend.migrate upgrade; \
	fi

seed:
	$(PYTHON) -m backend.seed_demo
