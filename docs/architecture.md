# Flow Credit Tracker Architecture (Initial Scaffold)

## Components

1. **Dashboard (`apps/dashboard`)**: React + TypeScript + Vite + Tailwind CSS UI for viewing registered accounts, connection/monitoring status, credit balances, usage history, and reset observations in Philippine time (`Asia/Manila`).
2. **Monitoring Service (`apps/server`)**: Node.js + TypeScript + Express API backed by SQLite (`better-sqlite3`) in `data/`.
3. **Chrome Extension (`apps/extension`)**: Manifest V3 + TypeScript extension installed across separate Chrome browser profiles for independently authenticated Google accounts.
4. **Shared Package (`packages/shared`)**: Common TypeScript interfaces, status enums, and timezone constants shared across dashboard, server, and extension.

## Security & Integrity Principles

- Never collect or store Google passwords.
- Never fabricate credit balances or reset times.
- Display all timestamps in Philippine time (`Asia/Manila`).
