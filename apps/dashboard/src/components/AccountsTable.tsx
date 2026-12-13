import { useEffect, useState } from 'react';
import { Edit2, ExternalLink, Plus, Trash2, Users } from 'lucide-react';
import {
  formatManilaShort,
  type AccountRecord,
  type ConnectionStatus,
  type ResetPeriod,
} from '@flow-credit-tracker/shared';
import { api } from '../lib/api';

async function handleOpenFlow(account: AccountRecord) {
  try {
    const res = await api.openAccountFlow(account.id);
    if (!res.openedInProfile) {
      window.open(res.fallbackUrl, '_blank', 'noreferrer');
    }
  } catch {
    const fallback = `https://accounts.google.com/AccountChooser?Email=${encodeURIComponent(
      account.email
    )}&continue=${encodeURIComponent('https://flow.google.com/')}`;
    window.open(fallback, '_blank', 'noreferrer');
  }
}

interface AccountsTableProps {
  accounts: AccountRecord[];
  loading: boolean;
  onAdd: () => void;
  onEdit: (account: AccountRecord) => void;
  onDelete: (account: AccountRecord) => Promise<void>;
}

function ConnectionBadge({ status }: { status: ConnectionStatus }) {
  const styles: Record<ConnectionStatus, string> = {
    connected: 'border-emerald-900/70 bg-emerald-950/60 text-emerald-400',
    disconnected: 'border-zinc-800 bg-zinc-900 text-zinc-400',
    unknown: 'border-amber-900/70 bg-amber-950/50 text-amber-400',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] font-medium capitalize ${styles[status]}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          status === 'connected'
            ? 'bg-emerald-400'
            : status === 'unknown'
              ? 'bg-amber-400'
              : 'bg-zinc-500'
        }`}
      />
      {status}
    </span>
  );
}

function resolveResetDisplay(
  nextResetAt: string | null,
  resetPeriod: ResetPeriod,
  nowMs: number
): { countdown: string; exactPht: string | null } {
  if (!nextResetAt) {
    return {
      countdown: resetPeriod === 'monthly' ? 'Monthly (awaiting sync)' : 'Daily (awaiting sync)',
      exactPht: null,
    };
  }
  const target = new Date(nextResetAt);
  if (Number.isNaN(target.getTime())) {
    return { countdown: '—', exactPht: null };
  }

  while (target.getTime() <= nowMs) {
    if (resetPeriod === 'monthly') {
      target.setMonth(target.getMonth() + 1);
    } else {
      target.setTime(target.getTime() + 86_400_000);
    }
  }

  const diffMs = target.getTime() - nowMs;
  const totalHours = Math.floor(diffMs / 3600000);
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  const minutes = Math.floor((diffMs % 3600000) / 60000);
  const countdown = days > 0 ? `${days}d ${hours}h` : `${hours}h ${minutes}m`;

  return {
    countdown,
    exactPht: formatManilaShort(target.toISOString()),
  };
}

export function AccountsTable({
  accounts,
  loading,
  onAdd,
  onEdit,
  onDelete,
}: AccountsTableProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);

  async function handleDelete(account: AccountRecord) {
    setBusyId(account.id);
    try {
      await onDelete(account);
      setConfirmDeleteId(null);
    } finally {
      setBusyId(null);
    }
  }

  if (loading && accounts.length === 0) {
    return (
      <div className="rounded-lg border border-zinc-800 bg-[#111114] p-8 text-center text-xs text-zinc-400">
        Loading registered accounts...
      </div>
    );
  }

  if (accounts.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-zinc-800 bg-[#111114] px-6 py-12 text-center">
        <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-md border border-zinc-800 bg-zinc-900 text-zinc-400">
          <Users className="h-4 w-4" />
        </div>
        <h3 className="mt-3 text-sm font-medium text-zinc-100">
          No Google accounts registered
        </h3>
        <p className="mx-auto mt-1 max-w-sm text-xs text-zinc-500">
          Add a Google account email here or from the Chrome extension popup to
          track balances and reset schedules.
        </p>
        <button
          type="button"
          onClick={onAdd}
          className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-zinc-100 px-3 py-1.5 text-xs font-medium text-zinc-950 hover:bg-zinc-200"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Account
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-zinc-800/90 bg-[#111114] overflow-hidden">
      {/* Desktop Table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-zinc-800 bg-zinc-950/60 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
              <th className="px-4 py-3">Account</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Remaining</th>
              <th className="px-4 py-3">Used</th>
              <th className="px-4 py-3">Next Reset (PHT)</th>
              <th className="px-4 py-3">Last Activity (PHT)</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70 text-[13px]">
            {accounts.map((account) => {
              const isBusy = busyId === account.id;
              const isConfirming = confirmDeleteId === account.id;
              const resetInfo = resolveResetDisplay(
                account.nextResetAt,
                account.resetPeriod,
                nowMs
              );
              return (
                <tr
                  key={account.id}
                  className="hover:bg-zinc-900/40 transition-colors"
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-zinc-100">
                        {account.displayName || account.email}
                      </span>
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                          account.provider === 'elevenlabs'
                            ? 'border-violet-800/70 bg-violet-950/50 text-violet-300'
                            : 'border-zinc-700 bg-zinc-800/80 text-zinc-300'
                        }`}
                      >
                        {account.provider === 'elevenlabs' ? 'ElevenLabs' : 'Flow'}
                      </span>
                    </div>
                    {account.displayName && (
                      <div className="text-xs text-zinc-400">
                        {account.email}
                      </div>
                    )}
                    <div className="mt-0.5 text-[11px] text-zinc-500">
                      {account.profileName} · {account.resetPeriod === 'monthly' ? 'Monthly' : 'Daily'} reset
                    </div>
                  </td>

                  <td className="px-4 py-3">
                    <ConnectionBadge status={account.connectionStatus} />
                  </td>

                  <td className="px-4 py-3 font-mono text-xs tabular-nums text-zinc-100">
                    {account.remainingCredits !== null
                      ? account.dailyLimit !== null
                        ? `${account.remainingCredits.toLocaleString()} / ${account.dailyLimit.toLocaleString()}`
                        : account.remainingCredits.toLocaleString()
                      : '—'}
                  </td>

                  <td className="px-4 py-3 font-mono text-xs tabular-nums text-zinc-300">
                    {account.creditsUsed !== null
                      ? account.creditsUsed.toLocaleString()
                      : '—'}
                  </td>

                  <td className="px-4 py-3 text-xs tabular-nums text-zinc-300">
                    <div>{resetInfo.countdown}</div>
                    {resetInfo.exactPht && (
                      <div className="text-[11px] text-zinc-500">
                        {resetInfo.exactPht}
                      </div>
                    )}
                  </td>

                  <td className="px-4 py-3 text-xs tabular-nums text-zinc-400">
                    {account.lastActivityAt
                      ? formatManilaShort(account.lastActivityAt)
                      : 'No activity'}
                  </td>

                  <td className="px-4 py-3 text-right">
                    {isConfirming ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDelete(account)}
                          className="rounded bg-rose-600 px-2 py-1 text-xs font-medium text-white hover:bg-rose-500 disabled:opacity-50"
                        >
                          Remove
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded border border-zinc-700 px-2 py-1 text-xs text-zinc-300 hover:bg-zinc-800"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleOpenFlow(account)}
                          title={`Open ${account.provider === 'elevenlabs' ? 'ElevenLabs' : 'Google Flow'} in ${account.email}'s Chrome profile`}
                          className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100"
                        >
                          <span>{account.provider === 'elevenlabs' ? 'Open 11L' : 'Open Flow'}</span>
                          <ExternalLink className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onEdit(account)}
                          title="Edit account"
                          className="rounded p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-50"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteId(account.id)}
                          title="Delete account"
                          className="rounded p-1.5 text-zinc-400 hover:bg-rose-950/60 hover:text-rose-400 disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Cards */}
      <div className="divide-y divide-zinc-800/80 md:hidden">
        {accounts.map((account) => {
          const isBusy = busyId === account.id;
          const isConfirming = confirmDeleteId === account.id;
          const resetInfo = resolveResetDisplay(
            account.nextResetAt,
            account.resetPeriod,
            nowMs
          );
          return (
            <div key={account.id} className="p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-zinc-100">
                    {account.displayName || account.email}
                  </p>
                  {account.displayName && (
                    <p className="truncate text-xs text-zinc-400">
                      {account.email}
                    </p>
                  )}
                  <p className="mt-0.5 text-[11px] text-zinc-500">
                    {account.profileName}
                  </p>
                </div>
                <ConnectionBadge status={account.connectionStatus} />
              </div>

              <div className="grid grid-cols-2 gap-2 rounded-md border border-zinc-800 bg-zinc-950/60 p-2.5 text-xs">
                <div>
                  <span className="text-zinc-500">Remaining</span>
                  <p className="mt-0.5 font-mono tabular-nums text-zinc-200">
                    {account.remainingCredits !== null
                      ? account.remainingCredits.toLocaleString()
                      : '—'}
                  </p>
                </div>
                <div>
                  <span className="text-zinc-500">Used</span>
                  <p className="mt-0.5 font-mono tabular-nums text-zinc-200">
                    {account.creditsUsed !== null
                      ? account.creditsUsed.toLocaleString()
                      : '—'}
                  </p>
                </div>
                <div>
                  <span className="text-zinc-500">Next Reset</span>
                  <p className="mt-0.5 tabular-nums text-zinc-300">
                    {resetInfo.countdown}
                  </p>
                </div>
                <div>
                  <span className="text-zinc-500">Last Activity</span>
                  <p className="mt-0.5 tabular-nums text-zinc-300">
                    {account.lastActivityAt
                      ? formatManilaShort(account.lastActivityAt)
                      : 'No activity'}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end pt-1">
                {isConfirming ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDelete(account)}
                      className="rounded bg-rose-600 px-2 py-1 text-xs font-medium text-white"
                    >
                      Remove
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setConfirmDeleteId(null)}
                      className="rounded border border-zinc-700 px-2 py-1 text-xs text-zinc-300"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void handleOpenFlow(account)}
                      className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100"
                    >
                      <span>Open Flow</span>
                      <ExternalLink className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onEdit(account)}
                      className="rounded p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                      aria-label="Edit account"
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setConfirmDeleteId(account.id)}
                      className="rounded p-1.5 text-zinc-400 hover:bg-rose-950/60 hover:text-rose-400"
                      aria-label="Delete account"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
