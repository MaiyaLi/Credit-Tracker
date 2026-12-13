import crypto from 'node:crypto';
import type Database from 'better-sqlite3';
import {
  APP_TIMEZONE,
  type AccountRecord,
  type ConnectionStatus,
  type CreateAccountInput,
  type DashboardSummary,
  type MonitoringStatus,
  type ResetObservation,
  type ResetPeriod,
  type ServiceProvider,
  type UpdateAccountInput,
  type UsageHistoryEntry,
} from '@flow-credit-tracker/shared';
import { HEARTBEAT_STALE_MS } from './extensionRepo.js';

interface AccountRow {
  id: string;
  email: string;
  provider: ServiceProvider;
  reset_period: ResetPeriod;
  display_name: string | null;
  profile_name: string;
  connection_status: ConnectionStatus;
  monitoring_status: MonitoringStatus;
  next_reset_at: string | null;
  last_seen_at: string | null;
  created_at: string;
  updated_at: string;
  remaining_credits: number | null;
  daily_limit: number | null;
  observed_used_credits: number | null;
  last_observed_at: string | null;
  ext_last_heartbeat_at: string | null;
}

const VALID_PROVIDERS = new Set<ServiceProvider>([
  'google_flow',
  'elevenlabs',
]);

const VALID_RESET_PERIODS = new Set<ResetPeriod>(['daily', 'monthly']);

const VALID_CONNECTION_STATUSES = new Set<ConnectionStatus>([
  'connected',
  'disconnected',
  'unknown',
]);

const VALID_MONITORING_STATUSES = new Set<MonitoringStatus>([
  'active',
  'paused',
  'error',
  'uninitialized',
]);

function resolveNextResetAt(
  rawNextResetAt: string | null,
  resetPeriod: ResetPeriod,
  nowMs = Date.now()
): string | null {
  if (!rawNextResetAt) return null;
  const date = new Date(rawNextResetAt);
  if (Number.isNaN(date.getTime())) return null;

  while (date.getTime() <= nowMs) {
    if (resetPeriod === 'monthly') {
      date.setMonth(date.getMonth() + 1);
    } else {
      date.setTime(date.getTime() + 86_400_000);
    }
  }
  return date.toISOString();
}

function mapAccountRow(row: AccountRow): AccountRecord {
  const remainingCredits =
    typeof row.remaining_credits === 'number' ? row.remaining_credits : null;
  const dailyLimit =
    typeof row.daily_limit === 'number' ? row.daily_limit : null;
  const creditsUsed =
    remainingCredits !== null && dailyLimit !== null
      ? Math.max(0, dailyLimit - remainingCredits)
      : typeof row.observed_used_credits === 'number' &&
          row.observed_used_credits > 0
        ? row.observed_used_credits
        : null;

  let connectionStatus = row.connection_status;
  let monitoringStatus = row.monitoring_status;

  if (row.ext_last_heartbeat_at) {
    const heartbeatMs = new Date(row.ext_last_heartbeat_at).getTime();
    const isStale =
      Number.isNaN(heartbeatMs) || Date.now() - heartbeatMs > HEARTBEAT_STALE_MS;
    if (isStale && connectionStatus === 'connected') {
      connectionStatus = 'disconnected';
      if (monitoringStatus === 'active') {
        monitoringStatus = 'paused';
      }
    }
  }

  const provider = row.provider ?? 'google_flow';
  const resetPeriod = row.reset_period ?? (provider === 'elevenlabs' ? 'monthly' : 'daily');

  return {
    id: row.id,
    email: row.email,
    provider,
    resetPeriod,
    displayName: row.display_name,
    profileName: row.profile_name,
    connectionStatus,
    monitoringStatus,
    remainingCredits,
    dailyLimit,
    creditsUsed,
    nextResetAt: resolveNextResetAt(row.next_reset_at, resetPeriod),
    lastActivityAt: row.last_observed_at ?? row.last_seen_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class ValidationError extends Error {
  details: string[];
  constructor(message: string, details: string[] = []) {
    super(message);
    this.name = 'ValidationError';
    this.details = details;
  }
}

export class ConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConflictError';
  }
}

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NotFoundError';
  }
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEmail(email: unknown): string {
  if (typeof email !== 'string') {
    throw new ValidationError('Email is required.');
  }
  const normalized = email.trim().toLowerCase();
  if (!normalized || !EMAIL_REGEX.test(normalized)) {
    throw new ValidationError('Please provide a valid Google account email address.');
  }
  return normalized;
}

export function validateProfileName(profileName: unknown): string {
  if (profileName === undefined || profileName === null) {
    return 'Auto-detect';
  }
  if (typeof profileName !== 'string') {
    throw new ValidationError('Browser profile identifier must be a string.');
  }
  const trimmed = profileName.trim();
  if (!trimmed) {
    return 'Auto-detect';
  }
  if (trimmed.length > 100) {
    throw new ValidationError(
      'Browser profile identifier must be 100 characters or fewer.'
    );
  }
  return trimmed;
}

export function validateDisplayName(displayName: unknown): string | null {
  if (displayName === undefined || displayName === null) {
    return null;
  }
  if (typeof displayName !== 'string') {
    throw new ValidationError('Display name must be a string.');
  }
  const trimmed = displayName.trim();
  if (!trimmed) {
    return null;
  }
  if (trimmed.length > 80) {
    throw new ValidationError('Display name must be 80 characters or fewer.');
  }
  return trimmed;
}

export function validateProvider(
  provider: unknown,
  fallback: ServiceProvider = 'google_flow'
): ServiceProvider {
  if (provider === undefined) return fallback;
  if (
    typeof provider !== 'string' ||
    !VALID_PROVIDERS.has(provider as ServiceProvider)
  ) {
    throw new ValidationError(
      'Invalid provider. Expected google_flow or elevenlabs.'
    );
  }
  return provider as ServiceProvider;
}

export function validateResetPeriod(
  resetPeriod: unknown,
  provider: ServiceProvider
): ResetPeriod {
  if (resetPeriod === undefined) {
    return provider === 'elevenlabs' ? 'monthly' : 'daily';
  }
  if (
    typeof resetPeriod !== 'string' ||
    !VALID_RESET_PERIODS.has(resetPeriod as ResetPeriod)
  ) {
    throw new ValidationError(
      'Invalid resetPeriod. Expected daily or monthly.'
    );
  }
  return resetPeriod as ResetPeriod;
}

export function validateConnectionStatus(
  status: unknown,
  fallback: ConnectionStatus = 'disconnected'
): ConnectionStatus {
  if (status === undefined) return fallback;
  if (
    typeof status !== 'string' ||
    !VALID_CONNECTION_STATUSES.has(status as ConnectionStatus)
  ) {
    throw new ValidationError(
      'Invalid connection status. Expected connected, disconnected, or unknown.'
    );
  }
  return status as ConnectionStatus;
}

export function validateMonitoringStatus(
  status: unknown,
  fallback: MonitoringStatus = 'uninitialized'
): MonitoringStatus {
  if (status === undefined) return fallback;
  if (
    typeof status !== 'string' ||
    !VALID_MONITORING_STATUSES.has(status as MonitoringStatus)
  ) {
    throw new ValidationError(
      'Invalid monitoring status. Expected active, paused, error, or uninitialized.'
    );
  }
  return status as MonitoringStatus;
}

const ACCOUNT_SELECT_SQL = `
  SELECT
    a.id,
    a.email,
    a.provider,
    a.reset_period,
    a.display_name,
    a.profile_name,
    a.connection_status,
    a.monitoring_status,
    a.next_reset_at,
    a.last_seen_at,
    a.created_at,
    a.updated_at,
    cb.remaining_credits,
    cb.daily_limit,
    (
      SELECT ABS(COALESCE(SUM(uh.credits_delta), 0))
      FROM usage_history uh
      WHERE uh.account_id = a.id
        AND uh.credits_delta < 0
    ) AS observed_used_credits,
    cb.observed_at AS last_observed_at,
    ei.last_heartbeat_at AS ext_last_heartbeat_at
  FROM accounts a
  LEFT JOIN credit_balances cb
    ON cb.id = (
      SELECT cb2.id
      FROM credit_balances cb2
      WHERE cb2.account_id = a.id
      ORDER BY cb2.observed_at DESC, cb2.id DESC
      LIMIT 1
    )
  LEFT JOIN extension_installations ei
    ON ei.installation_id = (
      SELECT ei2.installation_id
      FROM extension_installations ei2
      WHERE ei2.account_id = a.id
      ORDER BY ei2.last_heartbeat_at DESC
      LIMIT 1
    )
`;

export function createAccountsRepository(db: Database.Database) {
  return {
    listAccounts(): AccountRecord[] {
      const rows = db
        .prepare(`${ACCOUNT_SELECT_SQL} ORDER BY a.created_at DESC`)
        .all() as AccountRow[];
      return rows.map(mapAccountRow);
    },

    getAccountById(id: string): AccountRecord | null {
      const row = db
        .prepare(`${ACCOUNT_SELECT_SQL} WHERE a.id = ?`)
        .get(id) as AccountRow | undefined;
      return row ? mapAccountRow(row) : null;
    },

    createAccount(input: CreateAccountInput): AccountRecord {
      const email = validateEmail(input.email);
      const provider = validateProvider(input.provider, 'google_flow');
      const resetPeriod = validateResetPeriod(input.resetPeriod, provider);
      const profileName = validateProfileName(input.profileName);
      const displayName = validateDisplayName(input.displayName);
      const connectionStatus = validateConnectionStatus(
        input.connectionStatus,
        'disconnected'
      );
      const monitoringStatus = validateMonitoringStatus(
        input.monitoringStatus,
        'uninitialized'
      );

      const existing = db
        .prepare('SELECT id FROM accounts WHERE email = ? AND provider = ?')
        .get(email, provider) as { id: string } | undefined;
      if (existing) {
        throw new ConflictError(
          `An account with email "${email}" for ${provider} is already registered.`
        );
      }

      const id = crypto.randomUUID();
      const now = new Date().toISOString();

      db.prepare(
        `INSERT INTO accounts (
          id, email, provider, reset_period, display_name, profile_name,
          connection_status, monitoring_status,
          next_reset_at, last_seen_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?)`
      ).run(
        id,
        email,
        provider,
        resetPeriod,
        displayName,
        profileName,
        connectionStatus,
        monitoringStatus,
        now,
        now
      );

      return this.getAccountById(id)!;
    },

    updateAccount(id: string, input: UpdateAccountInput): AccountRecord {
      const current = this.getAccountById(id);
      if (!current) {
        throw new NotFoundError(`Account "${id}" not found.`);
      }

      const email =
        input.email !== undefined ? validateEmail(input.email) : current.email;
      const provider =
        input.provider !== undefined
          ? validateProvider(input.provider)
          : current.provider;
      const resetPeriod =
        input.resetPeriod !== undefined
          ? validateResetPeriod(input.resetPeriod, provider)
          : current.resetPeriod;
      const profileName =
        input.profileName !== undefined
          ? validateProfileName(input.profileName)
          : current.profileName;
      const displayName =
        input.displayName !== undefined
          ? validateDisplayName(input.displayName)
          : current.displayName;
      const connectionStatus =
        input.connectionStatus !== undefined
          ? validateConnectionStatus(input.connectionStatus)
          : current.connectionStatus;
      const monitoringStatus =
        input.monitoringStatus !== undefined
          ? validateMonitoringStatus(input.monitoringStatus)
          : current.monitoringStatus;

      if (email !== current.email || provider !== current.provider) {
        const conflict = db
          .prepare('SELECT id FROM accounts WHERE email = ? AND provider = ? AND id != ?')
          .get(email, provider, id) as { id: string } | undefined;
        if (conflict) {
          throw new ConflictError(
            `Another account with email "${email}" for ${provider} is already registered.`
          );
        }
      }

      const now = new Date().toISOString();
      db.prepare(
        `UPDATE accounts
         SET email = ?,
             provider = ?,
             reset_period = ?,
             display_name = ?,
             profile_name = ?,
             connection_status = ?,
             monitoring_status = ?,
             updated_at = ?
         WHERE id = ?`
      ).run(
        email,
        provider,
        resetPeriod,
        displayName,
        profileName,
        connectionStatus,
        monitoringStatus,
        now,
        id
      );

      return this.getAccountById(id)!;
    },

    deleteAccount(id: string): void {
      const result = db.prepare('DELETE FROM accounts WHERE id = ?').run(id);
      if (result.changes === 0) {
        throw new NotFoundError(`Account "${id}" not found.`);
      }
    },

    getDashboardSummary(): DashboardSummary {
      const accounts = this.listAccounts();
      const totalAccounts = accounts.length;
      const connectedAccounts = accounts.filter(
        (acc) => acc.connectionStatus === 'connected'
      ).length;

      const observedCredits = accounts
        .map((acc) => acc.remainingCredits)
        .filter((val): val is number => val !== null);

      const totalAvailableCredits =
        observedCredits.length > 0
          ? observedCredits.reduce((sum, val) => sum + val, 0)
          : null;

      const nowMs = Date.now();
      const twoHoursMs = 2 * 60 * 60 * 1000;
      const accountsApproachingReset = accounts.filter((acc) => {
        if (!acc.nextResetAt) return false;
        const resetMs = new Date(acc.nextResetAt).getTime();
        return !Number.isNaN(resetMs) && resetMs > nowMs && resetMs - nowMs <= twoHoursMs;
      }).length;

      return {
        totalAccounts,
        connectedAccounts,
        totalAvailableCredits,
        accountsApproachingReset,
        timezone: APP_TIMEZONE,
        serverTime: new Date().toISOString(),
      };
    },

    listUsageHistory(limit = 50): UsageHistoryEntry[] {
      const rows = db
        .prepare(
          `SELECT uh.id, uh.account_id, a.email AS account_email, uh.credits_delta, uh.observed_at, uh.note
           FROM usage_history uh
           JOIN accounts a ON a.id = uh.account_id
           ORDER BY uh.observed_at DESC, uh.id DESC
           LIMIT ?`
        )
        .all(limit) as Array<{
        id: number;
        account_id: string;
        account_email: string;
        credits_delta: number;
        observed_at: string;
        note: string | null;
      }>;

      return rows.map((row) => ({
        id: row.id,
        accountId: row.account_id,
        accountEmail: row.account_email,
        creditsDelta: row.credits_delta,
        observedAt: row.observed_at,
        note: row.note,
      }));
    },

    listResetObservations(limit = 50): ResetObservation[] {
      const rows = db
        .prepare(
          `SELECT ro.id, ro.account_id, a.email AS account_email, ro.observed_reset_at, ro.previous_credits, ro.reset_credits
           FROM reset_observations ro
           JOIN accounts a ON a.id = ro.account_id
           ORDER BY ro.observed_reset_at DESC, ro.id DESC
           LIMIT ?`
        )
        .all(limit) as Array<{
        id: number;
        account_id: string;
        account_email: string;
        observed_reset_at: string;
        previous_credits: number | null;
        reset_credits: number | null;
      }>;

      return rows.map((row) => ({
        id: row.id,
        accountId: row.account_id,
        accountEmail: row.account_email,
        observedResetAt: row.observed_reset_at,
        previousCredits: row.previous_credits,
        resetCredits: row.reset_credits,
      }));
    },
  };
}

export type AccountsRepository = ReturnType<typeof createAccountsRepository>;
