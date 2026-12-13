import crypto from 'node:crypto';
import type Database from 'better-sqlite3';
import type {
  ExtensionAccountOption,
  ExtensionAssociateInput,
  ExtensionHeartbeatInput,
  ExtensionInstallationRecord,
  ExtensionRegisterInput,
  ExtensionState,
  ResetPeriod,
  ServiceProvider,
} from '@flow-credit-tracker/shared';
import { ConflictError, NotFoundError, ValidationError } from './accountsRepo.js';

const EXTENSION_TOKEN_KEY = 'extension_api_token';
export const HEARTBEAT_STALE_MS = 90_000;

const VALID_EXTENSION_STATES = new Set<ExtensionState>([
  'active',
  'inactive',
  'disconnected',
  'offline',
]);

interface InstallationRow {
  installation_id: string;
  account_id: string | null;
  profile_label: string;
  detected_email: string | null;
  flow_tab_open: number;
  flow_tab_active: number;
  flow_url: string | null;
  extension_state: ExtensionState;
  last_heartbeat_at: string;
  created_at: string;
  updated_at: string;
}

function mapInstallationRow(row: InstallationRow): ExtensionInstallationRecord {
  return {
    installationId: row.installation_id,
    accountId: row.account_id,
    profileLabel: row.profile_label,
    detectedEmail: row.detected_email,
    flowTabOpen: row.flow_tab_open === 1,
    flowTabActive: row.flow_tab_active === 1,
    flowUrl: row.flow_url,
    extensionState: row.extension_state,
    lastHeartbeatAt: row.last_heartbeat_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function validateNonEmptyString(value: unknown, field: string, maxLen = 120): string {
  if (typeof value !== 'string') {
    throw new ValidationError(`${field} is required.`);
  }
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maxLen) {
    throw new ValidationError(`${field} must be between 1 and ${maxLen} characters.`);
  }
  return trimmed;
}

function normalizeOptionalEmail(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') {
    throw new ValidationError('detectedEmail must be a string.');
  }
  const trimmed = value.trim().toLowerCase();
  return trimmed || null;
}

export function createExtensionRepository(db: Database.Database) {
  function ensureToken(): string {
    const envToken = process.env.EXTENSION_API_TOKEN?.trim();
    if (envToken) {
      return envToken;
    }

    const row = db
      .prepare('SELECT value FROM app_config WHERE key = ?')
      .get(EXTENSION_TOKEN_KEY) as { value: string } | undefined;
    if (row?.value) {
      return row.value;
    }

    const generated = `fct_dev_${crypto.randomBytes(24).toString('hex')}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO app_config (key, value, updated_at) VALUES (?, ?, ?)`
    ).run(EXTENSION_TOKEN_KEY, generated, now);
    return generated;
  }

  return {
    getExtensionToken(): string {
      return ensureToken();
    },

    regenerateExtensionToken(): string {
      const generated = `fct_dev_${crypto.randomBytes(24).toString('hex')}`;
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO app_config (key, value, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
      ).run(EXTENSION_TOKEN_KEY, generated, now);
      return generated;
    },

    registerInstallation(input: ExtensionRegisterInput): ExtensionInstallationRecord {
      const installationId = validateNonEmptyString(
        input.installationId,
        'installationId',
        120
      );
      const profileLabel = validateNonEmptyString(
        input.profileLabel,
        'profileLabel',
        100
      );
      const now = new Date().toISOString();

      db.prepare(
        `INSERT INTO extension_installations (
          installation_id, account_id, profile_label, detected_email,
          flow_tab_open, flow_tab_active, flow_url, extension_state,
          last_heartbeat_at, created_at, updated_at
        ) VALUES (?, NULL, ?, NULL, 0, 0, NULL, 'inactive', ?, ?, ?)
        ON CONFLICT(installation_id) DO UPDATE SET
          profile_label = excluded.profile_label,
          last_heartbeat_at = excluded.last_heartbeat_at,
          updated_at = excluded.updated_at`
      ).run(installationId, profileLabel, now, now, now);

      const row = db
        .prepare('SELECT * FROM extension_installations WHERE installation_id = ?')
        .get(installationId) as InstallationRow;
      return mapInstallationRow(row);
    },

    listAccountOptions(): ExtensionAccountOption[] {
      const rows = db
        .prepare(
          `SELECT
            a.id,
            a.email,
            a.provider,
            a.reset_period,
            a.display_name,
            a.profile_name,
            a.next_reset_at,
            cb.remaining_credits,
            cb.daily_limit
           FROM accounts a
           LEFT JOIN credit_balances cb
             ON cb.id = (
               SELECT cb2.id
               FROM credit_balances cb2
               WHERE cb2.account_id = a.id
               ORDER BY cb2.observed_at DESC, cb2.id DESC
               LIMIT 1
             )
           ORDER BY a.email ASC`
        )
        .all() as Array<{
        id: string;
        email: string;
        provider: ServiceProvider;
        reset_period: ResetPeriod;
        display_name: string | null;
        profile_name: string;
        next_reset_at: string | null;
        remaining_credits: number | null;
        daily_limit: number | null;
      }>;
      return rows.map((r) => {
        const remainingCredits =
          typeof r.remaining_credits === 'number' ? r.remaining_credits : null;
        const dailyLimit =
          typeof r.daily_limit === 'number' ? r.daily_limit : null;
        const creditsUsed =
          remainingCredits !== null && dailyLimit !== null
            ? Math.max(0, dailyLimit - remainingCredits)
            : null;
        return {
          id: r.id,
          email: r.email,
          provider: r.provider ?? 'google_flow',
          resetPeriod: r.reset_period ?? 'daily',
          displayName: r.display_name,
          profileName: r.profile_name,
          remainingCredits,
          dailyLimit,
          creditsUsed,
          nextResetAt: r.next_reset_at,
        };
      });
    },

    associateAccount(input: ExtensionAssociateInput): {
      installation: ExtensionInstallationRecord;
      accountEmail: string;
    } {
      const installationId = validateNonEmptyString(
        input.installationId,
        'installationId',
        120
      );
      const accountId = validateNonEmptyString(input.accountId, 'accountId', 120);
      const detectedEmail = normalizeOptionalEmail(input.detectedEmail);

      const installation = db
        .prepare('SELECT * FROM extension_installations WHERE installation_id = ?')
        .get(installationId) as InstallationRow | undefined;
      if (!installation) {
        throw new NotFoundError(
          'Extension installation is not registered yet. Call /register first.'
        );
      }

      const account = db
        .prepare('SELECT id, email FROM accounts WHERE id = ?')
        .get(accountId) as { id: string; email: string } | undefined;
      if (!account) {
        throw new NotFoundError(`Account "${accountId}" not found.`);
      }

      if (
        detectedEmail &&
        detectedEmail !== account.email.toLowerCase() &&
        !input.force
      ) {
        throw new ConflictError(
          `Detected Google account (${detectedEmail}) does not match selected account (${account.email}). Pass force=true only if intentional.`
        );
      }

      const now = new Date().toISOString();
      db.prepare(
        `UPDATE extension_installations
         SET account_id = ?,
             detected_email = COALESCE(?, detected_email),
             last_heartbeat_at = ?,
             updated_at = ?
         WHERE installation_id = ?`
      ).run(accountId, detectedEmail, now, now, installationId);

      db.prepare(
        `UPDATE accounts
         SET last_seen_at = ?,
             updated_at = ?
         WHERE id = ?`
      ).run(now, now, accountId);

      const updated = db
        .prepare('SELECT * FROM extension_installations WHERE installation_id = ?')
        .get(installationId) as InstallationRow;

      return {
        installation: mapInstallationRow(updated),
        accountEmail: account.email,
      };
    },

    autoAssociateByEmail(input: {
      installationId: string;
      detectedEmail: string;
      provider?: ServiceProvider;
      profileLabel?: string;
      replaceExisting?: boolean;
    }): {
      installation: ExtensionInstallationRecord;
      accountId: string;
      accountEmail: string;
      created: boolean;
    } {
      const installationId = validateNonEmptyString(
        input.installationId,
        'installationId',
        120
      );
      const detectedEmail = normalizeOptionalEmail(input.detectedEmail);
      if (!detectedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(detectedEmail)) {
        throw new ValidationError('A valid detectedEmail is required.');
      }

      const provider: ServiceProvider =
        input.provider === 'elevenlabs' ? 'elevenlabs' : 'google_flow';
      const resetPeriod: ResetPeriod =
        provider === 'elevenlabs' ? 'monthly' : 'daily';

      const installation = db
        .prepare('SELECT * FROM extension_installations WHERE installation_id = ?')
        .get(installationId) as InstallationRow | undefined;
      if (!installation) {
        throw new NotFoundError(
          'Extension installation is not registered yet. Call /register first.'
        );
      }

      const now = new Date().toISOString();
      let account = db
        .prepare('SELECT id, email FROM accounts WHERE email = ? AND provider = ?')
        .get(detectedEmail, provider) as { id: string; email: string } | undefined;

      let created = false;
      if (!account) {
        const accountId = crypto.randomUUID();
        const profileName =
          (typeof input.profileLabel === 'string' && input.profileLabel.trim()) ||
          installation.profile_label ||
          'Chrome Profile';
        db.prepare(
          `INSERT INTO accounts (
            id, email, provider, reset_period, display_name, profile_name,
            connection_status, monitoring_status,
            next_reset_at, last_seen_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, NULL, ?, 'connected', 'uninitialized', NULL, ?, ?, ?)`
        ).run(accountId, detectedEmail, provider, resetPeriod, profileName, now, now, now);
        account = { id: accountId, email: detectedEmail };
        created = true;
      }

      // Link if not already associated, or if user explicitly requested replacement
      if (!installation.account_id || input.replaceExisting) {
        db.prepare(
          `UPDATE extension_installations
           SET account_id = ?,
               detected_email = ?,
               last_heartbeat_at = ?,
               updated_at = ?
           WHERE installation_id = ?`
        ).run(account.id, detectedEmail, now, now, installationId);
      }

      const updated = db
        .prepare('SELECT * FROM extension_installations WHERE installation_id = ?')
        .get(installationId) as InstallationRow;

      return {
        installation: mapInstallationRow(updated),
        accountId: updated.account_id ?? account.id,
        accountEmail: account.email,
        created,
      };
    },

    recordHeartbeat(input: ExtensionHeartbeatInput): ExtensionInstallationRecord {
      const installationId = validateNonEmptyString(
        input.installationId,
        'installationId',
        120
      );
      if (typeof input.flowTabOpen !== 'boolean') {
        throw new ValidationError('flowTabOpen must be a boolean.');
      }
      if (typeof input.flowTabActive !== 'boolean') {
        throw new ValidationError('flowTabActive must be a boolean.');
      }
      if (!VALID_EXTENSION_STATES.has(input.extensionState)) {
        throw new ValidationError(
          'Invalid extensionState. Expected active, inactive, disconnected, or offline.'
        );
      }

      const detectedEmail = normalizeOptionalEmail(input.detectedEmail);
      const flowUrl =
        typeof input.flowUrl === 'string' && input.flowUrl.trim()
          ? input.flowUrl.trim().slice(0, 500)
          : null;

      const existing = db
        .prepare('SELECT * FROM extension_installations WHERE installation_id = ?')
        .get(installationId) as InstallationRow | undefined;
      if (!existing) {
        throw new NotFoundError(
          'Extension installation is not registered yet. Call /register first.'
        );
      }

      const now = new Date().toISOString();
      db.prepare(
        `UPDATE extension_installations
         SET flow_tab_open = ?,
             flow_tab_active = ?,
             flow_url = ?,
             detected_email = ?,
             extension_state = ?,
             last_heartbeat_at = ?,
             updated_at = ?
         WHERE installation_id = ?`
      ).run(
        input.flowTabOpen ? 1 : 0,
        input.flowTabActive ? 1 : 0,
        flowUrl,
        detectedEmail,
        input.extensionState,
        now,
        now,
        installationId
      );

      if (existing.account_id) {
        const nextConnectionStatus =
          input.extensionState === 'active' || input.extensionState === 'inactive'
            ? 'connected'
            : 'disconnected';
        const nextMonitoringStatus =
          input.extensionState === 'active'
            ? 'active'
            : input.extensionState === 'inactive'
              ? 'paused'
              : 'uninitialized';

        db.prepare(
          `UPDATE accounts
           SET connection_status = ?,
               monitoring_status = ?,
               last_seen_at = ?,
               updated_at = ?
           WHERE id = ?`
        ).run(nextConnectionStatus, nextMonitoringStatus, now, now, existing.account_id);
      }

      const updated = db
        .prepare('SELECT * FROM extension_installations WHERE installation_id = ?')
        .get(installationId) as InstallationRow;
      return mapInstallationRow(updated);
    },

    recordObservation(input: {
      installationId: string;
      email?: string | null;
      provider?: ServiceProvider;
      remainingCredits?: number | null;
      dailyLimit?: number | null;
      nextResetAt?: string | null;
      source?: string;
    }): {
      accountId: string;
      accountEmail: string;
      provider: ServiceProvider;
      remainingCredits: number | null;
      dailyLimit: number | null;
      nextResetAt: string | null;
    } {
      const installationId = validateNonEmptyString(
        input.installationId,
        'installationId',
        120
      );
      const installation = db
        .prepare('SELECT * FROM extension_installations WHERE installation_id = ?')
        .get(installationId) as InstallationRow | undefined;
      if (!installation) {
        throw new NotFoundError(
          'Extension installation is not registered yet. Call /register first.'
        );
      }

      const provider: ServiceProvider =
        input.provider === 'elevenlabs' ? 'elevenlabs' : 'google_flow';
      const resetPeriod: ResetPeriod =
        provider === 'elevenlabs' ? 'monthly' : 'daily';

      const normalizedEmail = normalizeOptionalEmail(input.email);
      const now = new Date().toISOString();

      let account: { id: string; email: string } | undefined;
      if (normalizedEmail) {
        account = db
          .prepare('SELECT id, email FROM accounts WHERE email = ? AND provider = ?')
          .get(normalizedEmail, provider) as { id: string; email: string } | undefined;
        if (!account) {
          const newId = crypto.randomUUID();
          db.prepare(
            `INSERT INTO accounts (
              id, email, provider, reset_period, display_name, profile_name,
              connection_status, monitoring_status,
              next_reset_at, last_seen_at, created_at, updated_at
            ) VALUES (?, ?, ?, ?, NULL, ?, 'connected', 'active', NULL, ?, ?, ?)`
          ).run(newId, normalizedEmail, provider, resetPeriod, installation.profile_label, now, now, now);
          account = { id: newId, email: normalizedEmail };
        }
      } else if (installation.account_id) {
        account = db
          .prepare('SELECT id, email FROM accounts WHERE id = ? AND provider = ?')
          .get(installation.account_id, provider) as { id: string; email: string } | undefined;
        if (!account && provider === 'google_flow') {
          account = db
            .prepare('SELECT id, email FROM accounts WHERE id = ?')
            .get(installation.account_id) as { id: string; email: string } | undefined;
        }
      }

      if (!account) {
        throw new ValidationError(
          `No ${provider} account found for this observation.`
        );
      }

      const remainingCredits =
        typeof input.remainingCredits === 'number' &&
        Number.isFinite(input.remainingCredits) &&
        input.remainingCredits >= 0
          ? Math.round(input.remainingCredits)
          : null;

      const dailyLimit =
        typeof input.dailyLimit === 'number' &&
        Number.isFinite(input.dailyLimit) &&
        input.dailyLimit >= 0
          ? Math.round(input.dailyLimit)
          : null;

      let nextResetAt: string | null = null;
      if (typeof input.nextResetAt === 'string' && input.nextResetAt.trim()) {
        const parsed = new Date(input.nextResetAt);
        if (!Number.isNaN(parsed.getTime())) {
          nextResetAt = parsed.toISOString();
        }
      }

      const source =
        typeof input.source === 'string' && input.source.trim()
          ? input.source.trim().slice(0, 60)
          : 'extension-dom';

      // Compare with previous observation for real usage & reset tracking
      const prev = db
        .prepare(
          `SELECT remaining_credits, daily_limit
           FROM credit_balances
           WHERE account_id = ?
           ORDER BY observed_at DESC, id DESC
           LIMIT 1`
        )
        .get(account.id) as
        | { remaining_credits: number | null; daily_limit: number | null }
        | undefined;

      if (remainingCredits !== null) {
        if (
          prev &&
          typeof prev.remaining_credits === 'number' &&
          prev.remaining_credits !== remainingCredits
        ) {
          const delta = remainingCredits - prev.remaining_credits;
          db.prepare(
            `INSERT INTO usage_history (account_id, credits_delta, observed_at, note)
             VALUES (?, ?, ?, ?)`
          ).run(
            account.id,
            delta,
            now,
            delta > 0 ? 'Observed credit increase / reset' : 'Observed credit usage'
          );

          if (delta > 0) {
            db.prepare(
              `INSERT INTO reset_observations (account_id, observed_reset_at, previous_credits, reset_credits)
               VALUES (?, ?, ?, ?)`
            ).run(account.id, now, prev.remaining_credits, remainingCredits);
          }
        }

        const effectiveLimit = dailyLimit ?? prev?.daily_limit ?? null;
        db.prepare(
          `INSERT INTO credit_balances (account_id, remaining_credits, daily_limit, observed_at, source)
           VALUES (?, ?, ?, ?, ?)`
        ).run(account.id, remainingCredits, effectiveLimit, now, source);
      }

      db.prepare(
        `UPDATE accounts
         SET connection_status = 'connected',
             monitoring_status = 'active',
             next_reset_at = COALESCE(?, next_reset_at),
             last_seen_at = ?,
             updated_at = ?
         WHERE id = ?`
      ).run(nextResetAt, now, now, account.id);

      return {
        accountId: account.id,
        accountEmail: account.email,
        provider,
        remainingCredits,
        dailyLimit,
        nextResetAt,
      };
    },

    deleteAccountById(accountId: string): void {
      const id = validateNonEmptyString(accountId, 'accountId', 120);
      const res = db.prepare('DELETE FROM accounts WHERE id = ?').run(id);
      if (res.changes === 0) {
        throw new NotFoundError(`Account "${id}" not found.`);
      }
    },
  };
}

export type ExtensionRepository = ReturnType<typeof createExtensionRepository>;
