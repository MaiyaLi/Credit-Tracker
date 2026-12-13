import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { Router } from 'express';
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../db/accountsRepo.js';
import type { ExtensionRepository } from '../db/extensionRepo.js';
import { openFlowInChromeProfile } from '../lib/chromeLauncher.js';

function timingSafeMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function createExtensionRouter(repo: ExtensionRepository): Router {
  const router = Router();

  router.use((req: Request, res: Response, next: NextFunction) => {
    const authHeader = req.header('authorization');
    const bearerToken = authHeader?.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : undefined;
    const headerToken = req.header('x-extension-token')?.trim();
    const providedToken = bearerToken || headerToken;

    if (!providedToken) {
      res.status(401).json({
        error: 'Missing local extension authentication token.',
      });
      return;
    }

    const expectedToken = repo.getExtensionToken();
    if (!timingSafeMatch(providedToken, expectedToken)) {
      res.status(403).json({
        error: 'Invalid local extension authentication token.',
      });
      return;
    }

    next();
  });

  router.post('/register', (req: Request, res: Response, next: NextFunction) => {
    try {
      const installation = repo.registerInstallation(req.body ?? {});
      res.status(200).json({ installation });
    } catch (err) {
      handleError(err, res, next);
    }
  });

  router.get('/accounts', (_req: Request, res: Response, next: NextFunction) => {
    try {
      const accounts = repo.listAccountOptions();
      res.json({ accounts });
    } catch (err) {
      handleError(err, res, next);
    }
  });

  router.post('/associate', (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = repo.associateAccount(req.body ?? {});
      res.json(result);
    } catch (err) {
      handleError(err, res, next);
    }
  });

  router.post('/auto-associate', (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = repo.autoAssociateByEmail(req.body ?? {});
      res.json(result);
    } catch (err) {
      handleError(err, res, next);
    }
  });

  router.post('/heartbeat', (req: Request, res: Response, next: NextFunction) => {
    try {
      const installation = repo.recordHeartbeat(req.body ?? {});
      res.json({ installation });
    } catch (err) {
      handleError(err, res, next);
    }
  });

  router.post('/observations', (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = repo.recordObservation(req.body ?? {});
      res.json(result);
    } catch (err) {
      handleError(err, res, next);
    }
  });

  router.delete('/accounts/:id', (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id ?? '');
      repo.deleteAccountById(id);
      res.json({ deleted: true, id });
    } catch (err) {
      handleError(err, res, next);
    }
  });

  router.post('/open-flow', (req: Request, res: Response, next: NextFunction) => {
    try {
      const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
      const profileName =
        typeof req.body?.profileName === 'string' ? req.body.profileName : null;
      const provider =
        req.body?.provider === 'elevenlabs' ? 'elevenlabs' : 'google_flow';
      if (!email) {
        throw new ValidationError('email is required.');
      }
      const result = openFlowInChromeProfile(email, profileName, provider);
      res.json(result);
    } catch (err) {
      handleError(err, res, next);
    }
  });

  return router;
}

function handleError(err: unknown, res: Response, next: NextFunction) {
  if (err instanceof ValidationError) {
    res.status(400).json({ error: err.message, details: err.details });
    return;
  }
  if (err instanceof ConflictError) {
    res.status(409).json({ error: err.message });
    return;
  }
  if (err instanceof NotFoundError) {
    res.status(404).json({ error: err.message });
    return;
  }
  next(err);
}
