import type {
  ExtensionAccountOption,
  ExtensionState,
} from '@flow-credit-tracker/shared';

interface PopupStateResponse {
  config: {
    installationId: string;
    profileLabel: string;
    backendUrl: string;
    appToken: string;
    associatedAccountId: string | null;
    associatedAccountEmail: string | null;
  };
  status: {
    flowTabOpen: boolean;
    flowTabActive: boolean;
    flowUrl: string | null;
    detectedEmail: string | null;
    detectionSource: 'chrome-profile' | 'flow-page' | null;
    extensionState: ExtensionState;
    backendConnected: boolean;
    backendError: string | null;
    lastHeartbeatAt: string | null;
  };
  accounts: ExtensionAccountOption[];
}

const profileIdLabel = document.getElementById('profile-id-label')!;
const flowBadge = document.getElementById('flow-status-badge')!;
const backendBadge = document.getElementById('backend-status-badge')!;
const detectedEmailText = document.getElementById('detected-email-text')!;
const accountCountLabel = document.getElementById('account-count-label')!;
const accountsListEl = document.getElementById('accounts-list')!;
const quickEmailInput = document.getElementById(
  'quick-email-input'
) as HTMLInputElement;
const providerSelect = document.getElementById(
  'provider-select'
) as HTMLSelectElement;
const quickConnectBtn = document.getElementById(
  'quick-connect-btn'
) as HTMLButtonElement;
const checkCreditsBtn = document.getElementById(
  'check-credits-btn'
) as HTMLButtonElement;
const openDashboardBtn = document.getElementById(
  'open-dashboard-btn'
) as HTMLButtonElement;
const alertBox = document.getElementById('alert-box')!;

function showAlert(message: string, kind: 'error' | 'info') {
  alertBox.textContent = message;
  alertBox.className = `alert ${kind === 'error' ? 'alert-error' : 'alert-info'}`;
  alertBox.style.display = 'block';
}

function clearAlert() {
  alertBox.style.display = 'none';
}

function formatResetShort(nextResetAt: string | null, resetPeriod: string): string {
  if (!nextResetAt) return `${resetPeriod === 'monthly' ? 'Monthly' : 'Daily'} reset: —`;
  const target = new Date(nextResetAt);
  if (Number.isNaN(target.getTime())) return 'Reset: —';
  const nowMs = Date.now();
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
  const mins = Math.floor((diffMs % 3600000) / 60000);
  const countdown = days > 0 ? `${days}d ${hours}h` : `${hours}h ${mins}m`;
  const pht = new Intl.DateTimeFormat('en-PH', {
    timeZone: 'Asia/Manila',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(target);
  return `Resets in ${countdown} (${pht})`;
}

function renderAccounts(accounts: ExtensionAccountOption[]) {
  accountCountLabel.textContent = String(accounts.length);
  accountsListEl.innerHTML = '';

  if (accounts.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-text';
    empty.textContent = 'No accounts added yet.';
    accountsListEl.appendChild(empty);
    return;
  }

  for (const acc of accounts) {
    const item = document.createElement('div');
    item.className = 'account-item';

    const main = document.createElement('div');
    main.className = 'account-main';

    const emailEl = document.createElement('div');
    emailEl.className = 'account-email';
    const svcTag = acc.provider === 'elevenlabs' ? '[11L] ' : '[Flow] ';
    emailEl.textContent = `${svcTag}${acc.email}`;

    const metaEl = document.createElement('div');
    metaEl.className = 'account-meta';
    metaEl.textContent = formatResetShort(acc.nextResetAt, acc.resetPeriod);

    main.appendChild(emailEl);
    main.appendChild(metaEl);

    const right = document.createElement('div');
    right.className = 'account-right';

    const pill = document.createElement('span');
    pill.className = 'credit-pill';
    if (acc.remainingCredits !== null) {
      pill.textContent =
        acc.dailyLimit !== null
          ? `${acc.remainingCredits}/${acc.dailyLimit}`
          : String(acc.remainingCredits);
    } else {
      pill.textContent = '—';
    }

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn-remove';
    delBtn.title = `Remove ${acc.email}`;
    delBtn.textContent = '×';
    delBtn.addEventListener('click', async () => {
      delBtn.disabled = true;
      const res = (await chrome.runtime.sendMessage({
        type: 'DELETE_ACCOUNT',
        accountId: acc.id,
      })) as { ok: boolean; error?: string };
      if (!res.ok) {
        showAlert(res.error ?? 'Failed to remove account.', 'error');
        delBtn.disabled = false;
      } else {
        await loadState();
      }
    });

    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'btn-open-flow';
    openBtn.title = `Open ${acc.provider === 'elevenlabs' ? 'ElevenLabs' : 'Google Flow'} as ${acc.email}`;
    openBtn.textContent = '↗';
    openBtn.addEventListener('click', async () => {
      openBtn.disabled = true;
      try {
        const res = (await chrome.runtime.sendMessage({
          type: 'OPEN_FLOW_FOR_ACCOUNT',
          email: acc.email,
          provider: acc.provider,
          profileName: acc.profileName,
        })) as { ok: boolean; openedInProfile?: boolean; profileDir?: string | null };
        if (res.openedInProfile && res.profileDir) {
          showAlert(`Opened in Chrome profile (${res.profileDir}).`, 'info');
        }
      } finally {
        openBtn.disabled = false;
      }
    });

    right.appendChild(pill);
    right.appendChild(openBtn);
    right.appendChild(delBtn);

    item.appendChild(main);
    item.appendChild(right);
    accountsListEl.appendChild(item);
  }
}

function render(state: PopupStateResponse) {
  const { config, status, accounts } = state;

  profileIdLabel.textContent = config.profileLabel;

  if (!quickEmailInput.value && status.detectedEmail) {
    quickEmailInput.value = status.detectedEmail;
  }

  if (status.flowTabActive) {
    flowBadge.textContent = 'Active';
    flowBadge.className = 'tag tag-ok';
  } else if (status.flowTabOpen) {
    flowBadge.textContent = 'Open';
    flowBadge.className = 'tag tag-ok';
  } else {
    flowBadge.textContent = 'Not Open';
    flowBadge.className = 'tag tag-warn';
  }

  if (status.backendConnected) {
    backendBadge.textContent = 'Connected';
    backendBadge.className = 'tag tag-ok';
  } else {
    backendBadge.textContent = 'Offline';
    backendBadge.className = 'tag tag-off';
    if (status.backendError) {
      showAlert(`Backend: ${status.backendError}`, 'error');
    }
  }

  detectedEmailText.textContent = status.detectedEmail ?? 'Not detected';
  renderAccounts(accounts);
}

async function loadState() {
  const response = (await chrome.runtime.sendMessage({
    type: 'GET_POPUP_STATE',
  })) as PopupStateResponse;
  render(response);
}

quickConnectBtn.addEventListener('click', async () => {
  clearAlert();
  const email = quickEmailInput.value.trim();
  if (!email) {
    showAlert('Enter a Google email address.', 'error');
    return;
  }

  quickConnectBtn.disabled = true;
  quickConnectBtn.textContent = 'Adding...';
  try {
    const res = (await chrome.runtime.sendMessage({
      type: 'QUICK_CONNECT_EMAIL',
      email,
      provider: providerSelect.value,
    })) as { ok: boolean; accountEmail?: string; error?: string };

    if (!res.ok) {
      showAlert(res.error ?? 'Failed to add account.', 'error');
    } else {
      quickEmailInput.value = '';
      showAlert(`Added ${res.accountEmail}.`, 'info');
      await loadState();
    }
  } finally {
    quickConnectBtn.disabled = false;
    quickConnectBtn.textContent = 'Add';
  }
});

checkCreditsBtn.addEventListener('click', async () => {
  clearAlert();
  checkCreditsBtn.disabled = true;
  checkCreditsBtn.textContent = '...';
  try {
    const res = (await chrome.runtime.sendMessage({
      type: 'CHECK_CREDITS_NOW',
    })) as { ok: boolean; message: string };
    showAlert(res.message, res.ok ? 'info' : 'error');
    await loadState();
  } finally {
    checkCreditsBtn.disabled = false;
    checkCreditsBtn.textContent = 'Sync';
  }
});

openDashboardBtn.addEventListener('click', () => {
  void chrome.tabs.create({ url: 'http://127.0.0.1:4000' });
});

void loadState();
