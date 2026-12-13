import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Bell,
  Check,
  Copy,
  KeyRound,
  Menu,
  Plus,
  RefreshCw,
  Search,
  Server,
  Shield,
} from 'lucide-react';
import {
  APP_TIMEZONE,
  formatManilaTime,
  type AccountRecord,
  type CreateAccountInput,
  type DashboardSummary,
  type HealthResponse,
  type ServiceProvider,
} from '@flow-credit-tracker/shared';
import { AccountModal } from './components/AccountModal';
import { AccountsTable } from './components/AccountsTable';
import { Sidebar, type NavSection } from './components/Sidebar';
import { SummaryCards } from './components/SummaryCards';
import { api, ApiRequestError } from './lib/api';

type ProviderFilter = 'all' | ServiceProvider;

export function App() {
  const [section, setSection] = useState<NavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [accounts, setAccounts] = useState<AccountRecord[]>([]);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [extensionToken, setExtensionToken] = useState<string | null>(null);
  const [tokenCopied, setTokenCopied] = useState(false);

  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [providerFilter, setProviderFilter] = useState<ProviderFilter>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<AccountRecord | null>(
    null
  );

  const [manilaClock, setManilaClock] = useState(() =>
    formatManilaTime(new Date().toISOString())
  );

  useEffect(() => {
    const timer = setInterval(() => {
      setManilaClock(formatManilaTime(new Date().toISOString()));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const [accountsData, summaryData, healthData, tokenData] =
        await Promise.all([
          api.listAccounts(),
          api.getSummary(),
          api.getHealth(),
          api.getExtensionToken(),
        ]);
      setAccounts(accountsData);
      setSummary(summaryData);
      setHealth(healthData);
      setExtensionToken(tokenData);
    } catch (err) {
      setApiError(
        err instanceof Error
          ? err.message
          : 'Unable to reach the monitoring server.'
      );
      setHealth(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredAccounts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return accounts.filter((acc) => {
      if (providerFilter !== 'all' && acc.provider !== providerFilter) {
        return false;
      }
      if (!q) return true;
      return (
        acc.email.toLowerCase().includes(q) ||
        (acc.displayName?.toLowerCase().includes(q) ?? false) ||
        acc.profileName.toLowerCase().includes(q)
      );
    });
  }, [accounts, searchQuery, providerFilter]);

  async function handleSaveAccount(
    input: CreateAccountInput,
    editingId?: string,
    createBoth?: boolean
  ) {
    if (editingId) {
      await api.updateAccount(editingId, input);
    } else if (createBoth) {
      const targets: Array<{ provider: ServiceProvider; resetPeriod: 'daily' | 'monthly' }> = [
        { provider: 'google_flow', resetPeriod: 'daily' },
        { provider: 'elevenlabs', resetPeriod: 'monthly' },
      ];
      let createdAny = false;
      for (const target of targets) {
        try {
          await api.createAccount({
            ...input,
            provider: target.provider,
            resetPeriod: target.resetPeriod,
          });
          createdAny = true;
        } catch (err) {
          if (err instanceof ApiRequestError && err.status === 409) {
            continue;
          }
          throw err;
        }
      }
      if (!createdAny) {
        throw new ApiRequestError(
          `Both Google Flow and ElevenLabs are already registered for "${input.email}".`,
          409
        );
      }
    } else {
      await api.createAccount(input);
    }
    await loadData();
  }

  async function handleDeleteAccount(account: AccountRecord) {
    await api.deleteAccount(account.id);
    await loadData();
  }

  function openAddModal() {
    setEditingAccount(null);
    setModalOpen(true);
  }

  function openEditModal(account: AccountRecord) {
    setEditingAccount(account);
    setModalOpen(true);
  }

  const sectionTitle: Record<NavSection, string> = {
    dashboard: 'Overview',
    accounts: 'Accounts',
    notifications: 'Notifications',
    settings: 'Settings',
  };

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100">
      <Sidebar
        activeSection={section}
        onSelect={setSection}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        accountCount={accounts.length}
      />

      <div className="lg:pl-56 flex min-h-screen flex-col">
        <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-[#09090b]/90 backdrop-blur">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="rounded-md border border-zinc-800 p-1.5 text-zinc-300 hover:bg-zinc-900 lg:hidden"
                aria-label="Open navigation menu"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div>
                <h1 className="text-base font-semibold tracking-tight text-zinc-100">
                  {sectionTitle[section]}
                </h1>
                <p className="hidden text-[11px] tabular-nums text-zinc-500 sm:block">
                  {APP_TIMEZONE} · {manilaClock}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span
                className={`hidden sm:inline-flex items-center gap-1.5 rounded border px-2 py-1 text-[11px] font-medium ${
                  health?.databaseConnected
                    ? 'border-emerald-900/70 bg-emerald-950/50 text-emerald-400'
                    : 'border-rose-900/70 bg-rose-950/50 text-rose-400'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    health?.databaseConnected ? 'bg-emerald-400' : 'bg-rose-400'
                  }`}
                />
                {health?.databaseConnected ? 'Connected' : 'Offline'}
              </span>

              <button
                type="button"
                onClick={() => void loadData()}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800 disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
                />
                <span className="hidden sm:inline">Refresh</span>
              </button>

              <button
                type="button"
                onClick={openAddModal}
                className="inline-flex items-center gap-1.5 rounded-md bg-zinc-100 px-3 py-1.5 text-xs font-medium text-zinc-950 hover:bg-zinc-200"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Account</span>
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:px-6 space-y-5">
          {apiError && (
            <div className="flex items-start gap-2.5 rounded-lg border border-rose-900 bg-rose-950/50 px-4 py-3 text-xs text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <div>
                <p className="font-medium">Monitoring server unavailable</p>
                <p className="mt-0.5 text-rose-300/80">
                  {apiError} — Ensure the backend is running on port 4000.
                </p>
              </div>
            </div>
          )}

          {section === 'dashboard' && (
            <>
              <SummaryCards summary={summary} loading={loading} />

              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {(
                      [
                        { id: 'all', label: 'All Services' },
                        { id: 'google_flow', label: 'Google Flow' },
                        { id: 'elevenlabs', label: 'ElevenLabs' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setProviderFilter(tab.id)}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                          providerFilter === tab.id
                            ? 'bg-zinc-800 text-zinc-100'
                            : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                  {accounts.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSection('accounts')}
                      className="text-xs font-medium text-zinc-400 hover:text-zinc-200"
                    >
                      Manage accounts →
                    </button>
                  )}
                </div>

                <AccountsTable
                  accounts={filteredAccounts}
                  loading={loading}
                  onAdd={openAddModal}
                  onEdit={openEditModal}
                  onDelete={handleDeleteAccount}
                />
              </section>
            </>
          )}

          {section === 'accounts' && (
            <section className="space-y-3">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative w-full sm:w-64">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter by email or profile..."
                      className="w-full rounded-md border border-zinc-800 bg-[#111114] py-1.5 pl-8 pr-3 text-xs text-zinc-100 placeholder-zinc-500 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-1">
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'google_flow', label: 'Flow' },
                        { id: 'elevenlabs', label: 'ElevenLabs' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setProviderFilter(tab.id)}
                        className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                          providerFilter === tab.id
                            ? 'bg-zinc-800 text-zinc-100'
                            : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="text-xs text-zinc-500">
                  {filteredAccounts.length} of {accounts.length} accounts
                </p>
              </div>

              <AccountsTable
                accounts={filteredAccounts}
                loading={loading}
                onAdd={openAddModal}
                onEdit={openEditModal}
                onDelete={handleDeleteAccount}
              />
            </section>
          )}

          {section === 'notifications' && (
            <section className="rounded-lg border border-zinc-800 bg-[#111114] p-8 text-center">
              <Bell className="mx-auto h-6 w-6 text-zinc-500" />
              <h3 className="mt-2.5 text-sm font-medium text-zinc-100">
                No notifications
              </h3>
              <p className="mx-auto mt-1 max-w-md text-xs text-zinc-500">
                Alerts for low balances and observed resets will appear here.
              </p>
            </section>
          )}

          {section === 'settings' && (
            <section className="grid gap-4 md:grid-cols-2">
              <div className="rounded-lg border border-zinc-800 bg-[#111114] p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
                  <Server className="h-4 w-4 text-zinc-400" />
                  <span>Monitoring Service</span>
                </div>
                <dl className="space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <dt className="text-zinc-500">Backend Status</dt>
                    <dd className="text-zinc-200">
                      {health?.databaseConnected ? 'Healthy (SQLite OK)' : 'Offline'}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-zinc-500">Display Timezone</dt>
                    <dd className="text-zinc-200">{APP_TIMEZONE}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-zinc-500">Current PHT</dt>
                    <dd className="tabular-nums text-zinc-200">{manilaClock}</dd>
                  </div>
                </dl>
              </div>

              <div className="rounded-lg border border-zinc-800 bg-[#111114] p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
                  <Shield className="h-4 w-4 text-emerald-400" />
                  <span>Security & Data Integrity</span>
                </div>
                <ul className="space-y-1 text-xs text-zinc-400 list-disc pl-4">
                  <li>Never collects or stores Google account passwords.</li>
                  <li>Never fabricates credit balances or reset schedules.</li>
                  <li>
                    Supports unlimited registered accounts via local SQLite.
                  </li>
                </ul>
              </div>

              <div className="rounded-lg border border-zinc-800 bg-[#111114] p-4 space-y-2.5 md:col-span-2">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
                    <KeyRound className="h-4 w-4 text-zinc-400" />
                    <span>Local Extension App Token</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={!extensionToken}
                      onClick={() => {
                        if (!extensionToken) return;
                        void navigator.clipboard.writeText(extensionToken);
                        setTokenCopied(true);
                        setTimeout(() => setTokenCopied(false), 2000);
                      }}
                      className="inline-flex items-center gap-1.5 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs font-medium text-zinc-200 hover:bg-zinc-800 disabled:opacity-50"
                    >
                      {tokenCopied ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{tokenCopied ? 'Copied' : 'Copy'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const next = await api.regenerateExtensionToken();
                        setExtensionToken(next);
                      }}
                      className="inline-flex items-center gap-1.5 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Regenerate</span>
                    </button>
                  </div>
                </div>
                <div className="rounded border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-300 break-all">
                  {extensionToken ?? 'Unavailable (start backend server)'}
                </div>
              </div>
            </section>
          )}
        </main>
      </div>

      <AccountModal
        open={modalOpen}
        editingAccount={editingAccount}
        onClose={() => setModalOpen(false)}
        onSubmit={handleSaveAccount}
      />
    </div>
  );
}
