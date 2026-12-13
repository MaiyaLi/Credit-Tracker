import { Router, type NextFunction, type Request, type Response } from 'express';
import {
  ConflictError,
  NotFoundError,
  ValidationError,
  type AccountsRepository,
} from '../db/accountsRepo.js';
import { openFlowInChromeProfile } from '../lib/chromeLauncher.js';

function handleRouteError(err: unknown, res: Response, next: NextFunction) {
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

export function createAccountsRouter(repo: AccountsRepository): Router {
  const router = Router();

  router.get('/', (_req: Request, res: Response, next: NextFunction) => {
    try {
      const accounts = repo.listAccounts();
      res.json({ accounts });
    } catch (err) {
      handleRouteError(err, res, next);
    }
  });

  router.get('/:id', (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id ?? '');
      const account = repo.getAccountById(id);
      if (!account) {
        throw new NotFoundError(`Account "${id}" not found.`);
      }
      res.json({ account });
    } catch (err) {
      handleRouteError(err, res, next);
    }
  });

  router.post('/', (req: Request, res: Response, next: NextFunction) => {
    try {
      const account = repo.createAccount(req.body ?? {});
      res.status(201).json({ account });
    } catch (err) {
      handleRouteError(err, res, next);
    }
  });

  router.patch('/:id', (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id ?? '');
      const account = repo.updateAccount(id, req.body ?? {});
      res.json({ account });
    } catch (err) {
      handleRouteError(err, res, next);
    }
  });

  router.delete('/:id', (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id ?? '');
      repo.deleteAccount(id);
      res.json({ deleted: true, id });
    } catch (err) {
      handleRouteError(err, res, next);
    }
  });

  router.post('/:id/open-flow', (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id ?? '');
      const account = repo.getAccountById(id);
      if (!account) {
        throw new NotFoundError(`Account "${id}" not found.`);
      }
      const result = openFlowInChromeProfile(
        account.email,
        account.profileName,
        account.provider
      );
      res.json(result);
    } catch (err) {
      handleRouteError(err, res, next);
    }
  });

  return router;
}
