import { Router } from 'express';
import type { AccountsRepository } from '../db/accountsRepo.js';
import type { ExtensionRepository } from '../db/extensionRepo.js';

export function createDashboardRouter(
  repo: AccountsRepository,
  extensionRepo: ExtensionRepository
): Router {
  const router = Router();

  router.get('/dashboard/summary', (_req, res) => {
    const summary = repo.getDashboardSummary();
    res.json({ summary });
  });

  router.get('/history', (_req, res) => {
    const history = repo.listUsageHistory();
    res.json({ history });
  });

  router.get('/resets', (_req, res) => {
    const resets = repo.listResetObservations();
    res.json({ resets });
  });

  router.get('/settings/extension-token', (_req, res) => {
    const token = extensionRepo.getExtensionToken();
    res.json({ token });
  });

  router.post('/settings/extension-token/regenerate', (_req, res) => {
    const token = extensionRepo.regenerateExtensionToken();
    res.json({ token });
  });

  return router;
}
