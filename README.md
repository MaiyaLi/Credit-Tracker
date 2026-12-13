# Credit Tracker

> *Multi-account daily and monthly credit monitoring dashboard, local SQLite backend, and profile-isolated Chrome extension.*

Credit Tracker helps you monitor credit balances, connection status, and upcoming reset times across multiple **Google Flow** and **ElevenLabs** accounts—all persisted locally with no cloud dependency.

---

## Features

- **Multi-Provider Tracking (`Google Flow` & `ElevenLabs`)**
  - Track daily-resetting **Google Flow** credits and monthly-resetting **ElevenLabs** credits from one unified dashboard.
  - Register a single provider or create both provider entries for an account in one step, and filter accounts by provider or search by email, display name, or Chrome profile.

- **Live Summary Telemetry**
  - **Registered Accounts** — Total accounts stored in local SQLite.
  - **Connected Profiles** — Active Chrome extension heartbeats (`connected`, `disconnected`, `unknown`).
  - **Available Credits** — Combined sum of the latest observed credit balances.
  - **Approaching Reset** — Highlights accounts whose observed reset window is within 2 hours.

- **Real-Time Reset Countdowns (`Asia/Manila` / PHT)**
  - Live `Asia/Manila` clock in the dashboard header.
  - Per-account live countdowns (e.g. `1d 4h`, `3h 25m`) and exact formatted reset timestamps.

- **Profile-Isolated Chrome Extension (Manifest V3)**
  - Runs inside separate Chrome browser profiles on `flow.google.com`, `labs.google`, and `elevenlabs.io`.
  - Authenticates against the local backend with a scoped extension token (copyable from the dashboard) and reports observed credit balances and heartbeats.
  - Includes a compact extension popup with **Sync** and **Dashboard** quick actions.

- **One-Click Chrome Profile Launcher**
  - Open any account directly in its mapped local Chrome profile from the accounts table (with automatic Google AccountChooser fallback if the profile isn't launched locally).

- **Local-First SQLite Storage & Windows Autostart**
  - Persists accounts and extension state locally in `data/` using `better-sqlite3`.
  - Includes PowerShell scripts (`backend:autostart` / `backend:stop-autostart`) to run the Express monitoring server in the background on Windows.

---

## Monorepo Structure

| Package / App | Description |
| :--- | :--- |
| `apps/dashboard` | React + TypeScript + Vite + Tailwind CSS dark-mode monitoring dashboard |
| `apps/server` | Node.js + Express + SQLite (`better-sqlite3`) local API & Chrome profile launcher |
| `apps/extension` | Manifest V3 Chrome extension (`background`, `content`, `popup`) |
| `packages/shared` | Shared TypeScript types, provider configs, and `Asia/Manila` time helpers |
| `scripts/` | Windows background autostart PowerShell/VBS helpers |
| `docs/` | Architecture documentation ([docs/architecture.md](docs/architecture.md)) |

---

## Tech Stack

- **Frontend:** React, TypeScript, Vite, Tailwind CSS, Lucide React
- **Backend:** Node.js (`>=24`), Express, SQLite (`better-sqlite3`)
- **Extension:** Chrome Manifest V3, TypeScript

---

## Getting Started

### Prerequisites

- Node.js `>=24.0.0` and npm `>=11.0.0`

### Install & Build

```bash
npm install
npm run typecheck
npm run build
```

### Run Locally

1. Start the local backend server:
   ```bash
   npm run dev:server
   ```
2. Start the dashboard dev server:
   ```bash
   npm run dev:dashboard
   ```
3. *(Optional)* Build the Chrome extension in watch mode and load `apps/extension/dist` as an unpacked extension in `chrome://extensions`:
   ```bash
   npm run dev:extension
   ```

### Windows Background Autostart

```bash
npm run backend:autostart
npm run backend:stop-autostart
```
