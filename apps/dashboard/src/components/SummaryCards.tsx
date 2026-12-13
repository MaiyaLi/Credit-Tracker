import type { DashboardSummary } from '@flow-credit-tracker/shared';

interface SummaryCardsProps {
  summary: DashboardSummary | null;
  loading: boolean;
}

export function SummaryCards({ summary, loading }: SummaryCardsProps) {
  const cards = [
    {
      label: 'Registered Accounts',
      value: loading ? '...' : String(summary?.totalAccounts ?? 0),
      subtext:
        summary && summary.totalAccounts > 0
          ? 'Tracked in local SQLite'
          : 'No accounts registered',
    },
    {
      label: 'Connected Profiles',
      value: loading ? '...' : String(summary?.connectedAccounts ?? 0),
      subtext:
        summary && summary.connectedAccounts > 0
          ? 'Active extension heartbeats'
          : 'No active connections',
    },
    {
      label: 'Available Credits',
      value: loading
        ? '...'
        : summary?.totalAvailableCredits !== null &&
            summary?.totalAvailableCredits !== undefined
          ? summary.totalAvailableCredits.toLocaleString()
          : '—',
      subtext:
        summary?.totalAvailableCredits !== null &&
        summary?.totalAvailableCredits !== undefined
          ? 'Sum of latest observed balances'
          : 'Open Flow in a profile to observe',
    },
    {
      label: 'Approaching Reset',
      value: loading ? '...' : String(summary?.accountsApproachingReset ?? 0),
      subtext: 'Observed resets within 2 hours',
    },
  ];

  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map((card) => (
        <div
          key={card.label}
          className="rounded-lg border border-zinc-800/90 bg-[#111114] px-4 py-3.5"
        >
          <p className="text-xs font-medium text-zinc-400">{card.label}</p>
          <p className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums text-zinc-100">
            {card.value}
          </p>
          <p className="mt-1 text-[11px] text-zinc-500">{card.subtext}</p>
        </div>
      ))}
    </div>
  );
}
