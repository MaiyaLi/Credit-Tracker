import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { APP_TIMEZONE, type HealthResponse } from '@flow-credit-tracker/shared';
import { createAccountsRepository } from './db/accountsRepo.js';
import { initDatabase } from './db/database.js';
import { createExtensionRepository } from './db/extensionRepo.js';
import { createAccountsRouter } from './routes/accounts.js';
import { createDashboardRouter } from './routes/dashboard.js';
import { createExtensionRouter } from './routes/extension.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT ?? 4000);
const host = process.env.HOST ?? '127.0.0.1';
const corsOrigin = process.env.CORS_ORIGIN ?? 'http://localhost:5173';
const dbPath =
  process.env.DATABASE_PATH ??
  path.resolve(__dirname, '../../../data/flow-credit-tracker.db');

export function createServer(overrideDbPath?: string) {
  const db = initDatabase(overrideDbPath ?? dbPath);
  const accountsRepo = createAccountsRepository(db);
  const extensionRepo = createExtensionRepository(db);
  const app = express();

  const allowedOrigins = new Set([
    corsOrigin,
    'http://127.0.0.1:4000',
    'http://localhost:4000',
    'http://127.0.0.1:5173',
    'http://localhost:5173',
  ]);

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        if (
          allowedOrigins.has(origin) ||
          origin.startsWith('chrome-extension://')
        ) {
          callback(null, true);
          return;
        }
        callback(new Error('Not allowed by CORS'));
      },
    })
  );
  app.use(express.json());

  app.get(['/health', '/api/health'], (_req, res) => {
    const row = db.prepare('SELECT 1 AS ok').get() as { ok: number } | undefined;
    const payload: HealthResponse = {
      status: 'ok',
      service: 'flow-credit-tracker-server',
      timezone: APP_TIMEZONE,
      timestamp: new Date().toISOString(),
      databaseConnected: row?.ok === 1,
    };
    res.json(payload);
  });

  app.use('/api/accounts', createAccountsRouter(accountsRepo));
  app.use('/api/extension', createExtensionRouter(extensionRepo));
  app.use('/api', createDashboardRouter(accountsRepo, extensionRepo));

  // Serve built React dashboard so http://127.0.0.1:4000 is always available
  const dashboardDistDir = path.resolve(__dirname, '../../dashboard/dist');
  if (fs.existsSync(dashboardDistDir)) {
    app.use(express.static(dashboardDistDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path === '/health') {
        next();
        return;
      }
      res.sendFile(path.join(dashboardDistDir, 'index.html'));
    });
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled server error:', err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return { app, db };
}

const isEntryPoint =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntryPoint) {
  const { app } = createServer();
  app.listen(port, host, () => {
    console.log(
      `Credit Tracker server listening on http://${host}:${port} (${APP_TIMEZONE})`
    );
  });
}
