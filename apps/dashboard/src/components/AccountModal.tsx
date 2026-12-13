import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type {
  AccountRecord,
  ConnectionStatus,
  CreateAccountInput,
  MonitoringStatus,
  ResetPeriod,
  ServiceProvider,
} from '@flow-credit-tracker/shared';

type ServiceSelection = ServiceProvider | 'both';

interface AccountModalProps {
  open: boolean;
  editingAccount: AccountRecord | null;
  onClose: () => void;
  onSubmit: (
    input: CreateAccountInput,
    editingId?: string,
    createBoth?: boolean
  ) => Promise<void>;
}

export function AccountModal({
  open,
  editingAccount,
  onClose,
  onSubmit,
}: AccountModalProps) {
  const [email, setEmail] = useState('');
  const [serviceChoice, setServiceChoice] = useState<ServiceSelection>('both');
  const [resetPeriod, setResetPeriod] = useState<ResetPeriod>('daily');
  const [displayName, setDisplayName] = useState('');
  const [profileName, setProfileName] = useState('');
  const [connectionStatus, setConnectionStatus] =
    useState<ConnectionStatus>('disconnected');
  const [monitoringStatus, setMonitoringStatus] =
    useState<MonitoringStatus>('uninitialized');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editingAccount) {
      setEmail(editingAccount.email);
      setServiceChoice(editingAccount.provider);
      setResetPeriod(editingAccount.resetPeriod);
      setDisplayName(editingAccount.displayName ?? '');
      setProfileName(editingAccount.profileName);
      setConnectionStatus(editingAccount.connectionStatus);
      setMonitoringStatus(editingAccount.monitoringStatus);
    } else {
      setEmail('');
      setServiceChoice('both');
      setResetPeriod('daily');
      setDisplayName('');
      setProfileName('');
      setConnectionStatus('disconnected');
      setMonitoringStatus('uninitialized');
    }
    setError(null);
  }, [open, editingAccount]);

  if (!open) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    const trimmedProfile = profileName.trim() || 'Auto-detect';
    if (!trimmedEmail) {
      setError('Google account email is required.');
      return;
    }

    setSubmitting(true);
    try {
      const createBoth = !editingAccount && serviceChoice === 'both';
      const resolvedProvider: ServiceProvider =
        serviceChoice === 'elevenlabs' ? 'elevenlabs' : 'google_flow';
      await onSubmit(
        {
          email: trimmedEmail,
          provider: resolvedProvider,
          resetPeriod:
            serviceChoice === 'both'
              ? 'daily'
              : resetPeriod,
          displayName: displayName.trim() || null,
          profileName: trimmedProfile,
          connectionStatus,
          monitoringStatus,
        },
        editingAccount?.id,
        createBoth
      );
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to save account.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-black/75"
        onClick={onClose}
      />
      <div className="relative z-10 w-full max-w-md rounded-lg border border-zinc-800 bg-[#111114] shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-zinc-100">
            {editingAccount ? 'Edit Account' : 'Add Google Account'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 px-5 py-4">
          {error && (
            <div className="rounded-md border border-rose-900 bg-rose-950/60 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="account-provider"
                className="block text-xs font-medium text-zinc-300"
              >
                Service
              </label>
              <select
                id="account-provider"
                value={serviceChoice}
                onChange={(e) => {
                  const next = e.target.value as ServiceSelection;
                  setServiceChoice(next);
                  setResetPeriod(next === 'elevenlabs' ? 'monthly' : 'daily');
                }}
                className="mt-1 w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:border-blue-500 focus:outline-none"
              >
                {!editingAccount && (
                  <option value="both">Both (Flow + ElevenLabs)</option>
                )}
                <option value="google_flow">Google Flow (Daily)</option>
                <option value="elevenlabs">ElevenLabs (Monthly)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="account-reset-period"
                className="block text-xs font-medium text-zinc-300"
              >
                Reset Schedule
              </label>
              <select
                id="account-reset-period"
                disabled={serviceChoice === 'both'}
                value={serviceChoice === 'both' ? 'daily' : resetPeriod}
                onChange={(e) => setResetPeriod(e.target.value as ResetPeriod)}
                className="mt-1 w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:border-blue-500 focus:outline-none disabled:opacity-60"
              >
                <option value="daily">
                  {serviceChoice === 'both' ? 'Auto (Daily / Monthly)' : 'Daily'}
                </option>
                <option value="monthly">Monthly</option>
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="account-email"
              className="block text-xs font-medium text-zinc-300"
            >
              Account Email
            </label>
            <input
              id="account-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@gmail.com"
              className="mt-1 w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 placeholder-zinc-600 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="account-display-name"
                className="block text-xs font-medium text-zinc-300"
              >
                Label <span className="text-zinc-500">(optional)</span>
              </label>
              <input
                id="account-display-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Primary"
                className="mt-1 w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 placeholder-zinc-600 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="account-profile"
                className="block text-xs font-medium text-zinc-300"
              >
                Profile ID <span className="text-zinc-500">(optional)</span>
              </label>
              <input
                id="account-profile"
                type="text"
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                placeholder="Auto-detect"
                className="mt-1 w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 placeholder-zinc-600 focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="account-connection-status"
              className="block text-xs font-medium text-zinc-300"
            >
              Connection Status
            </label>
            <select
              id="account-connection-status"
              value={connectionStatus}
              onChange={(e) =>
                setConnectionStatus(e.target.value as ConnectionStatus)
              }
              className="mt-1 w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:border-blue-500 focus:outline-none"
            >
              <option value="disconnected">Disconnected</option>
              <option value="unknown">Unknown</option>
              <option value="connected">Connected</option>
            </select>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-zinc-800 pt-3.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-900"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-zinc-100 px-3.5 py-1.5 text-xs font-medium text-zinc-950 hover:bg-zinc-200 disabled:opacity-50"
            >
              {submitting
                ? 'Saving...'
                : editingAccount
                  ? 'Save'
                  : 'Add Account'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
