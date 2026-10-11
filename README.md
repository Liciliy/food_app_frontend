# 🍽️ Food Tracker Frontend

A modern, mobile-first web application for tracking meals using voice recordings. Powered by AI for automatic food analysis and nutritional information extraction.

## ✨ Features

- **Voice-Based Meal Logging** - Record what you ate and let AI analyze the nutritional content
- **Smart Time Detection** - Say "I had pizza for dinner yesterday" and the app understands when you ate
- **Comprehensive Statistics** - Daily, weekly, and monthly breakdowns with charts
- **Real-Time Dashboard** - Track calories, macros, and meal patterns at a glance
- **Multi-Language Support** - Speak in any language, get standardized English food names

## 🛠️ Tech Stack

| Category | Technology |
|----------|------------|
| Framework | React 19 + TypeScript |
| Build Tool | Vite |
| Styling | Tailwind CSS |
| State Management | Zustand |
| Forms | React Hook Form + Zod |
| HTTP Client | Axios |
| Charts | Recharts |
| Icons | Lucide React |

## 📋 Prerequisites

- Node.js 18+ 
- npm or yarn
- Backend API running (see [frontend_development_guide.md](../food_app/docs/frontend_development_guide.md))

## 🚀 Quick Start

### 1. Clone and Install

Clone this repo **next to** the backend repo (`food_app`), in the same parent
directory. Docs links, agent instructions (`AGENTS.md`), and the backend's
`make dev-all` all reach the other repo by the relative path `../food_app`:

```
Projects/
├── food_app/         # Django backend (API contract + frontend guides)
└── food_app_front/   # this repo
```

```bash
git clone <repository-url>
cd food_app_front
npm install
```

### 2. Configure Environment

```bash
cp .env.example .env
```

Edit `.env` with your settings:
```env
VITE_API_BASE_URL=http://localhost:8000/api
VITE_DEBUG=true
```

### 3. Start Development Server

```bash
npm run dev
# or
make dev
```

The app will be available at `http://localhost:5173`

## 📁 Project Structure

```
src/
├── components/          # Reusable UI components
│   ├── auth/           # Authentication components
│   ├── charts/         # Data visualization components
│   ├── common/         # Shared components (Button, Input, etc.)
│   ├── meals/          # Meal-related components
│   └── stats/          # Statistics components
├── hooks/              # Custom React hooks
├── pages/              # Page components (routes)
├── services/           # API service layer
├── stores/             # Zustand state stores
├── types/              # TypeScript type definitions
└── utils/              # Utility functions
```

## 🔧 Available Commands

| Command | Description |
|---------|-------------|
| `make dev` | Start development server |
| `make build` | Build for production |
| `make preview` | Preview production build |
| `make lint` | Run TypeScript type checking and ESLint |
| `make check` | Lint, then production build (run before committing) |
| `make e2e` | Playwright E2E tests, mocked API, desktop + phone (see [e2e/README.md](e2e/README.md)) |
| `make e2e-fake` | E2E against the real backend (`../food_app`) with a fake LLM |
| `make e2e-real` | E2E with real OpenAI calls (costs money; run rarely) |
| `make clean` | Remove node_modules and build files |
| `make install` | Install dependencies |

## 📖 Documentation

API contracts and feature guides live in the backend repo, cloned as a sibling
directory (`../food_app`). They are not copied here, so they never go stale:

- **[Frontend Development Guide](../food_app/docs/frontend_development_guide.md)** - Complete API reference and implementation details
- **[Latest Updates Handoff](../food_app/docs/frontend_latest_updates_handoff.md)** - What changed in the backend recently
- **[All frontend guides](../food_app/docs/README.md)** - Index of every `frontend_*_guide.md`
- **[API Specification](../food_app/docs/api/openapi.yaml)** - Generated OpenAPI 3.0 spec
- **[Strategic Goals](STRATEGIC_GOALS.md)** - Long-term feature roadmap
- **[TODO List](TODO.md)** - Current development status and planned features

## 🧪 Testing

Playwright browser tests cover every flow on desktop and a phone viewport:

```bash
make e2e-install   # first time only: downloads Playwright's Chromium
make e2e           # mocked API, no backend needed (~45 s)
make e2e-fake      # real backend from ../food_app, fake LLM (~2 min)
make e2e-real      # real OpenAI calls: costs money, run rarely
```

Setup, run options, debugging and how to write tests:
[e2e/README.md](e2e/README.md).

## ☁️ Deployment

This frontend is deployed on Cloudflare Pages.

- **Pages project:** `food-app-frontend`
- **Production domain:** `https://meal-hunter.uk`
- **Deploy trigger:** push to the connected Git branch on Cloudflare Pages
- **Build command:** `npm run build`
- **Build output directory:** `dist`

### Routing

The app uses React Router with `BrowserRouter`, so Cloudflare Pages must serve `index.html` for non-file routes. This is handled by [`public/_redirects`](public/_redirects).

### Production DNS

- **Frontend:** `meal-hunter.uk`
- **Backend:** `backend.meal-hunter.uk`

### Production Environment Variables

Set these in Cloudflare Pages under `Settings -> Variables and Secrets`:

```env
VITE_API_BASE_URL=https://backend.meal-hunter.uk/api
VITE_DEBUG=false
```

If the backend is hosted somewhere else temporarily, point `VITE_API_BASE_URL` at that API instead and redeploy.

## 🔐 Authentication Flow

1. **Register** → User receives verification email
2. **Verify Email** → Click link in email to activate account
3. **Login** → Receive Knox token for API access
4. **Use App** → Token automatically included in all requests

## 🎤 Voice Recording Flow

1. User presses record button
2. Audio captured via Web Audio API
3. Recording auto-submits when stopped
4. Backend transcribes audio (Whisper)
5. AI analyzes food content (GPT-4)
6. Meal saved with nutritional data

## 🧪 Development Notes

### Debug Logging

Set `VITE_DEBUG=true` in `.env` to enable console logging for API calls and state changes.

### API Configuration

The API base URL is configured in `src/services/api.ts`. For production, set it in Cloudflare Pages or in `.env.production` for local production builds:

```env
VITE_API_BASE_URL=https://backend.meal-hunter.uk/api
```

## 📄 License

Private project - All rights reserved
