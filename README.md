# Credit Tracker

Multi-account daily credit monitoring dashboard, local Express/SQLite server, and Manifest V3 Chrome extension.

## Features

- **Multi-Account Dashboard** — Monitor daily credits, account status, and reset schedules in a clean dark-mode React dashboard (`apps/dashboard`).
- **Profile-Isolated Chrome Extension** — Manifest V3 companion extension (`apps/extension`) that tracks credit balances per isolated browser profile and syncs directly with the local backend.
- **Local SQLite Persistence** — Express + TypeScript backend (`apps/server`) using `better-sqlite3` (`data/`, gitignored) with account management, notifications, and Chrome profile launcher helpers.
- **Shared Types & Timezone Utilities** — Consistent TypeScript models and `Asia/Manila` reset-window helpers in `packages/shared`.

## Monorepo Structure

- `apps/dashboard` — React + TypeScript + Vite + Tailwind CSS frontend dashboard
- `apps/server` — Node.js + TypeScript + Express + SQLite (`better-sqlite3`) monitoring service
- `apps/extension` — Chrome Extension (Manifest V3 + TypeScript)
- `packages/shared` — Shared TypeScript types and constants
- `data/` — Local SQLite database storage (gitignored)
- `docs/` — Architecture and setup documentation

## Getting Started

```bash
npm install
npm run typecheck
npm run build
```

## Development Scripts

- `npm run dev:server` — Start the Express monitoring server in watch mode
- `npm run dev:dashboard` — Start the Vite React dashboard dev server
- `npm run dev:extension` — Build the Chrome extension in watch mode
- `npm run typecheck` — Type-check all workspaces
- `npm run build` — Build all workspaces
