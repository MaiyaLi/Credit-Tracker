import type {
  AccountRecord,
  ApiErrorResponse,
  CreateAccountInput,
  DashboardSummary,
  HealthResponse,
  ResetObservation,
  UpdateAccountInput,
  UsageHistoryEntry,
} from '@flow-credit-tracker/shared';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

export class ApiRequestError extends Error {
  status: number;
  details?: string[];

  constructor(message: string, status: number, details?: string[]) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.details = details;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const url = `${API_BASE}${path}`;
  const response = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    let errorMessage = `Request failed (${response.status})`;
    let details: string[] | undefined;
    try {
      const data = (await response.json()) as Partial<ApiErrorResponse>;
      if (data.error) errorMessage = data.error;
      if (Array.isArray(data.details)) details = data.details;
    } catch {
      // Ignore JSON parse errors on non-JSON error responses
    }
    throw new ApiRequestError(errorMessage, response.status, details);
  }

  return (await response.json()) as T;
}

export const api = {
  getHealth: () => request<HealthResponse>('/api/health'),
  getSummary: () =>
    request<{ summary: DashboardSummary }>('/api/dashboard/summary').then(
      (r) => r.summary
    ),
  listAccounts: () =>
    request<{ accounts: AccountRecord[] }>('/api/accounts').then(
      (r) => r.accounts
    ),
  createAccount: (input: CreateAccountInput) =>
    request<{ account: AccountRecord }>('/api/accounts', {
      method: 'POST',
      body: JSON.stringify(input),
    }).then((r) => r.account),
  updateAccount: (id: string, input: UpdateAccountInput) =>
    request<{ account: AccountRecord }>(`/api/accounts/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }).then((r) => r.account),
  deleteAccount: (id: string) =>
    request<{ deleted: boolean; id: string }>(`/api/accounts/${id}`, {
      method: 'DELETE',
    }),
  openAccountFlow: (id: string) =>
    request<{
      openedInProfile: boolean;
      profileDir: string | null;
      fallbackUrl: string;
    }>(`/api/accounts/${id}/open-flow`, {
      method: 'POST',
    }),
  listUsageHistory: () =>
    request<{ history: UsageHistoryEntry[] }>('/api/history').then(
      (r) => r.history
    ),
  listResetObservations: () =>
    request<{ resets: ResetObservation[] }>('/api/resets').then(
      (r) => r.resets
    ),
  getExtensionToken: () =>
    request<{ token: string }>('/api/settings/extension-token').then(
      (r) => r.token
    ),
  regenerateExtensionToken: () =>
    request<{ token: string }>('/api/settings/extension-token/regenerate', {
      method: 'POST',
    }).then((r) => r.token),
};
