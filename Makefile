# Food Tracker Frontend - Makefile
# Simplifies common development commands

.PHONY: help install dev build preview clean lint check reinstall e2e e2e-fake e2e-real e2e-ui e2e-install

# Default target - show help
help:
	@echo "Food Tracker Frontend - Available Commands:"
	@echo ""
	@echo "  make install    - Install dependencies"
	@echo "  make dev        - Start development server"
	@echo "  make build      - Build for production"
	@echo "  make preview    - Preview production build"
	@echo "  make clean      - Remove node_modules and build files"
	@echo "  make lint       - Type check and run ESLint"
	@echo "  make check      - Lint, then production build"
	@echo ""
	@echo "  make e2e        - Playwright, mocked API (required for every change)"
	@echo "  make e2e-fake   - Playwright + real backend, fake LLM (needs ../food_app)"
	@echo "  make e2e-real   - Playwright + real backend + real OpenAI (COSTS MONEY)"
	@echo "  make e2e-ui     - Playwright UI mode for debugging (mocked API)"
	@echo "  make e2e-install - Download Playwright's Chromium (first run only)"
	@echo ""

# Install dependencies
install:
	npm install

# Start development server
dev:
	npm run dev

# Build for production
build:
	npm run build

# Preview production build locally
preview:
	npm run preview

# Clean build artifacts and dependencies
clean:
	rm -rf node_modules
	rm -rf dist
	rm -rf .vite

# Type check and lint
lint:
	npx tsc -b
	npm run lint

# Full validation: lint, then production build
check: lint build

# Reinstall dependencies (clean + install)
reinstall: clean install

# ===== Playwright E2E (see e2e/README.md) =====

# Mocked API: every flow, desktop + phone. No backend needed.
e2e:
	npx playwright test

# Real Django backend (../food_app) on an isolated SQLite DB, fake LLM.
e2e-fake:
	E2E_MODE=fake npx playwright test

# Real backend + real OpenAI calls. Costs money: run only when LLM-facing
# logic changed. Monthly reports are opt-in: E2E_REPORTS_INCLUDE_MONTHLY=true
e2e-real:
	@echo "⚠️  Real mode calls OpenAI (Whisper + GPT) and costs money."
	E2E_MODE=real npx playwright test

e2e-ui:
	npx playwright test --ui

e2e-install:
	npx playwright install chromium
