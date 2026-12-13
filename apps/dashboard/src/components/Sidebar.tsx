import {
  Bell,
  LayoutDashboard,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { APP_TIMEZONE } from '@flow-credit-tracker/shared';

export type NavSection =
  | 'dashboard'
  | 'accounts'
  | 'notifications'
  | 'settings';

interface SidebarProps {
  activeSection: NavSection;
  onSelect: (section: NavSection) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  accountCount: number;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
  { id: 'accounts', label: 'Accounts', icon: Users },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function Sidebar({
  activeSection,
  onSelect,
  mobileOpen,
  onCloseMobile,
  accountCount,
}: SidebarProps) {
  const navContent = (
    <div className="flex h-full flex-col bg-[#09090b] border-r border-zinc-800/80">
      <div className="flex items-center justify-between px-4 py-4 border-b border-zinc-800/80">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-md border border-zinc-700 bg-zinc-900 text-emerald-400">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path d="M12 3a9 9 0 1 0 9 9" strokeLinecap="round" />
              <path d="M13 7l-3 5h4l-2 5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <div>
            <p className="text-sm font-semibold tracking-tight text-zinc-100">
              Credit Tracker
            </p>
            <p className="text-[11px] text-zinc-500">{APP_TIMEZONE}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="rounded-md p-1 text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100 lg:hidden"
          aria-label="Close navigation menu"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 space-y-0.5 px-2.5 py-3 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelect(item.id);
                onCloseMobile();
              }}
              className={`flex w-full items-center justify-between rounded-md px-2.5 py-2 text-[13px] font-medium transition-colors ${
                isActive
                  ? 'bg-zinc-900 text-zinc-100'
                  : 'text-zinc-400 hover:bg-zinc-900/60 hover:text-zinc-200'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </span>
              {item.id === 'accounts' && (
                <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[11px] tabular-nums text-zinc-300">
                  {accountCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="border-t border-zinc-800/80 p-3.5">
        <p className="text-[11px] font-medium text-zinc-400">
          Zero-Credential Mode
        </p>
        <p className="mt-1 text-[11px] leading-relaxed text-zinc-500">
          Google passwords and cookies are never stored or accessed.
        </p>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:flex lg:w-56 lg:flex-col">
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 flex w-56 max-w-[80vw] flex-col">
            {navContent}
          </div>
        </div>
      )}
    </>
  );
}
