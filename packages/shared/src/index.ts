export const APP_TIMEZONE = 'Asia/Manila';

export type ServiceProvider = 'google_flow' | 'elevenlabs';

export type ResetPeriod = 'daily' | 'monthly';

export type ConnectionStatus = 'connected' | 'disconnected' | 'unknown';

export type MonitoringStatus = 'active' | 'paused' | 'error' | 'uninitialized';

export type ExtensionState = 'active' | 'inactive' | 'disconnected' | 'offline';

export interface AccountRecord {
  id: string;
  email: string;
  provider: ServiceProvider;
  resetPeriod: ResetPeriod;
  displayName: string | null;
  profileName: string;
  connectionStatus: ConnectionStatus;
  monitoringStatus: MonitoringStatus;
  remainingCredits: number | null;
  dailyLimit: number | null;
  creditsUsed: number | null;
  nextResetAt: string | null;
  lastActivityAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateAccountInput {
  email: string;
  provider?: ServiceProvider;
  resetPeriod?: ResetPeriod;
  displayName?: string | null;
  profileName?: string;
  connectionStatus?: ConnectionStatus;
  monitoringStatus?: MonitoringStatus;
}

export interface UpdateAccountInput {
  email?: string;
  provider?: ServiceProvider;
  resetPeriod?: ResetPeriod;
  displayName?: string | null;
  profileName?: string;
  connectionStatus?: ConnectionStatus;
  monitoringStatus?: MonitoringStatus;
}

export interface DashboardSummary {
  totalAccounts: number;
  connectedAccounts: number;
  totalAvailableCredits: number | null;
  accountsApproachingReset: number;
  timezone: string;
  serverTime: string;
}

export interface ExtensionInstallationRecord {
  installationId: string;
  accountId: string | null;
  profileLabel: string;
  detectedEmail: string | null;
  flowTabOpen: boolean;
  flowTabActive: boolean;
  flowUrl: string | null;
  extensionState: ExtensionState;
  lastHeartbeatAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface ExtensionRegisterInput {
  installationId: string;
  profileLabel: string;
}

export interface ExtensionAssociateInput {
  installationId: string;
  accountId: string;
  detectedEmail?: string | null;
  force?: boolean;
}

export interface ExtensionHeartbeatInput {
  installationId: string;
  flowTabOpen: boolean;
  flowTabActive: boolean;
  flowUrl?: string | null;
  detectedEmail?: string | null;
  extensionState: ExtensionState;
}

export interface ExtensionAccountOption {
  id: string;
  email: string;
  provider: ServiceProvider;
  resetPeriod: ResetPeriod;
  displayName: string | null;
  profileName: string;
  remainingCredits: number | null;
  dailyLimit: number | null;
  creditsUsed: number | null;
  nextResetAt: string | null;
}

export interface CreditBalanceSnapshot {
  id: number;
  accountId: string;
  remainingCredits: number | null;
  dailyLimit: number | null;
  observedAt: string;
  source: string;
}

export interface UsageHistoryEntry {
  id: number;
  accountId: string;
  accountEmail?: string;
  creditsDelta: number;
  observedAt: string;
  note: string | null;
}

export interface ResetObservation {
  id: number;
  accountId: string;
  accountEmail?: string;
  observedResetAt: string;
  previousCredits: number | null;
  resetCredits: number | null;
}

export interface HealthResponse {
  status: 'ok';
  service: string;
  timezone: string;
  timestamp: string;
  databaseConnected: boolean;
}

export interface ApiErrorResponse {
  error: string;
  details?: string[];
}

/**
 * Formats an ISO timestamp in Philippine Time (Asia/Manila).
 */
export function formatManilaTime(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return isoTimestamp;
  }
  return new Intl.DateTimeFormat('en-PH', {
    timeZone: APP_TIMEZONE,
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(date);
}

/**
 * Formats a short date/time in Philippine Time (Asia/Manila).
 */
export function formatManilaShort(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return isoTimestamp;
  }
  return new Intl.DateTimeFormat('en-PH', {
    timeZone: APP_TIMEZONE,
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}
