import type {
  ExtensionAccountOption,
  ExtensionState,
  ServiceProvider,
} from '@flow-credit-tracker/shared';

interface StoredConfig {
  installationId: string;
  profileLabel: string;
  backendUrl: string;
  appToken: string;
  associatedAccountId: string | null;
  associatedAccountEmail: string | null;
  autoCheckEnabled: boolean;
}

type DetectionSource = 'chrome-profile' | 'flow-page' | null;

interface RuntimeStatus {
  flowTabOpen: boolean;
  flowTabActive: boolean;
  flowUrl: string | null;
  detectedEmail: string | null;
  detectionSource: DetectionSource;
  extensionState: ExtensionState;
  backendConnected: boolean;
  backendError: string | null;
  lastHeartbeatAt: string | null;
  lastCreditsObserved: number | null;
  lastDailyLimit: number | null;
  lastNextResetAt: string | null;
}

const DEFAULT_BACKEND_URL = 'http://127.0.0.1:4000';
const HEARTBEAT_ALARM = 'flow-credit-tracker-heartbeat';

let flowPageEmail: string | null = null;

let runtimeStatus: RuntimeStatus = {
  flowTabOpen: false,
  flowTabActive: false,
  flowUrl: null,
  detectedEmail: null,
  detectionSource: null,
  extensionState: 'disconnected',
  backendConnected: false,
  backendError: null,
  lastHeartbeatAt: null,
  lastCreditsObserved: null,
  lastDailyLimit: null,
  lastNextResetAt: null,
};

async function getConfig(): Promise<StoredConfig> {
  const stored = await chrome.storage.local.get([
    'installationId',
    'profileLabel',
    'backendUrl',
    'appToken',
    'associatedAccountId',
    'associatedAccountEmail',
    'autoCheckEnabled',
  ]);

  let installationId = stored.installationId as string | undefined;
  if (!installationId) {
    installationId = crypto.randomUUID();
    await chrome.storage.local.set({ installationId });
  }

  const profileLabel =
    (stored.profileLabel as string | undefined) ||
    `Chrome Profile (${installationId.slice(0, 6)})`;

  return {
    installationId,
    profileLabel,
    backendUrl: (stored.backendUrl as string | undefined) || DEFAULT_BACKEND_URL,
    appToken: (stored.appToken as string | undefined) || '',
    associatedAccountId:
      (stored.associatedAccountId as string | undefined) || null,
    associatedAccountEmail:
      (stored.associatedAccountEmail as string | undefined) || null,
    autoCheckEnabled:
      typeof stored.autoCheckEnabled === 'boolean'
        ? stored.autoCheckEnabled
        : true,
  };
}

async function getChromeProfileEmail(): Promise<string | null> {
  try {
    const info = await chrome.identity.getProfileUserInfo({
      accountStatus: chrome.identity.AccountStatus.ANY,
    });
    const email = info?.email?.trim().toLowerCase();
    return email || null;
  } catch {
    return null;
  }
}

function isFlowUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return (
      parsed.hostname === 'flow.google.com' ||
      parsed.hostname === 'elevenlabs.io' ||
      parsed.hostname.endsWith('.elevenlabs.io') ||
      (parsed.hostname === 'labs.google' && parsed.pathname.startsWith('/fx'))
    );
  } catch {
    return false;
  }
}

async function scanFlowTabs(): Promise<chrome.tabs.Tab[]> {
  let flowTabs: chrome.tabs.Tab[] = [];
  try {
    const tabs = await chrome.tabs.query({});
    flowTabs = tabs.filter((t) => isFlowUrl(t.url));
    const flowTabOpen = flowTabs.length > 0;
    const activeFlowTab = flowTabs.find((t) => t.active);

    let windowFocused = false;
    if (activeFlowTab && activeFlowTab.windowId !== undefined) {
      try {
        const win = await chrome.windows.get(activeFlowTab.windowId);
        windowFocused = Boolean(win.focused);
      } catch {
        windowFocused = false;
      }
    }

    runtimeStatus.flowTabOpen = flowTabOpen;
    runtimeStatus.flowTabActive = Boolean(activeFlowTab && windowFocused);
    runtimeStatus.flowUrl = activeFlowTab?.url ?? flowTabs[0]?.url ?? null;

    if (!flowTabOpen) {
      flowPageEmail = null;
    }
  } catch {
    // Ignore tab query failures
  }

  const profileEmail = await getChromeProfileEmail();
  if (profileEmail) {
    runtimeStatus.detectedEmail = profileEmail;
    runtimeStatus.detectionSource = 'chrome-profile';
  } else if (flowPageEmail) {
    runtimeStatus.detectedEmail = flowPageEmail;
    runtimeStatus.detectionSource = 'flow-page';
  } else {
    runtimeStatus.detectedEmail = null;
    runtimeStatus.detectionSource = null;
  }

  return flowTabs;
}

async function backendFetch<T>(
  config: StoredConfig,
  path: string,
  init?: RequestInit
): Promise<T> {
  const url = `${config.backendUrl.replace(/\/$/, '')}${path}`;
  const response = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.appToken}`,
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    let message = `HTTP ${response.status}`;
    try {
      const data = (await response.json()) as { error?: string };
      if (data.error) message = data.error;
    } catch {
      // Ignore JSON parse error
    }
    throw new Error(message);
  }

  return (await response.json()) as T;
}

async function ensureLocalToken(config: StoredConfig): Promise<string> {
  if (config.appToken) return config.appToken;

  const url = `${config.backendUrl.replace(/\/$/, '')}/api/settings/extension-token`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Unable to pair with local server (HTTP ${response.status}).`);
  }
  const data = (await response.json()) as { token?: string };
  if (!data.token) {
    throw new Error('Local server did not return an extension token.');
  }
  await chrome.storage.local.set({ appToken: data.token });
  config.appToken = data.token;
  return data.token;
}

async function syncWithBackend(): Promise<void> {
  await scanFlowTabs();
  const config = await getConfig();

  if (!config.appToken) {
    try {
      await ensureLocalToken(config);
    } catch (err) {
      runtimeStatus.backendConnected = false;
      runtimeStatus.backendError =
        err instanceof Error ? err.message : 'Backend unreachable.';
      runtimeStatus.extensionState = 'offline';
      return;
    }
  }

  const nextState: ExtensionState = runtimeStatus.flowTabActive
    ? 'active'
    : 'inactive';

  try {
    await backendFetch(config, '/api/extension/register', {
      method: 'POST',
      body: JSON.stringify({
        installationId: config.installationId,
        profileLabel: config.profileLabel,
      }),
    });

    if (runtimeStatus.detectedEmail && !config.associatedAccountId) {
      try {
        const autoRes = await backendFetch<{
          accountId: string;
          accountEmail: string;
        }>(config, '/api/extension/auto-associate', {
          method: 'POST',
          body: JSON.stringify({
            installationId: config.installationId,
            detectedEmail: runtimeStatus.detectedEmail,
            profileLabel: config.profileLabel,
          }),
        });
        await chrome.storage.local.set({
          associatedAccountId: autoRes.accountId,
          associatedAccountEmail: autoRes.accountEmail,
        });
      } catch {
        // Non-fatal
      }
    }

    await backendFetch(config, '/api/extension/heartbeat', {
      method: 'POST',
      body: JSON.stringify({
        installationId: config.installationId,
        flowTabOpen: runtimeStatus.flowTabOpen,
        flowTabActive: runtimeStatus.flowTabActive,
        flowUrl: runtimeStatus.flowUrl,
        detectedEmail: runtimeStatus.detectedEmail,
        extensionState: nextState,
      }),
    });

    runtimeStatus.backendConnected = true;
    runtimeStatus.backendError = null;
    runtimeStatus.extensionState = nextState;
    runtimeStatus.lastHeartbeatAt = new Date().toISOString();
  } catch (err) {
    runtimeStatus.backendConnected = false;
    runtimeStatus.backendError =
      err instanceof Error ? err.message : 'Backend unreachable.';
    runtimeStatus.extensionState = 'offline';
  }
}

async function submitObservation(payload: {
  provider?: ServiceProvider | null;
  email?: string | null;
  remainingCredits?: number | null;
  dailyLimit?: number | null;
  nextResetAt?: string | null;
  source?: string;
}): Promise<void> {
  const config = await getConfig();
  try {
    await ensureLocalToken(config);
    const res = await backendFetch<{
      remainingCredits: number | null;
      dailyLimit: number | null;
      nextResetAt: string | null;
    }>(config, '/api/extension/observations', {
      method: 'POST',
      body: JSON.stringify({
        installationId: config.installationId,
        provider: payload.provider ?? 'google_flow',
        email: payload.email ?? runtimeStatus.detectedEmail,
        remainingCredits: payload.remainingCredits ?? null,
        dailyLimit: payload.dailyLimit ?? null,
        nextResetAt: payload.nextResetAt ?? null,
        source: payload.source ?? 'extension-dom',
      }),
    });
    if (res.remainingCredits !== null) {
      runtimeStatus.lastCreditsObserved = res.remainingCredits;
      runtimeStatus.lastDailyLimit = res.dailyLimit;
      runtimeStatus.lastNextResetAt = res.nextResetAt;
      await chrome.storage.local.set({
        lastCreditsObserved: res.remainingCredits,
        lastDailyLimit: res.dailyLimit,
        lastNextResetAt: res.nextResetAt,
      });
    }
  } catch {
    // Ignore transient backend errors
  }
}

async function fetchCreditsSilently(): Promise<{
  remainingCredits: number | null;
  dailyLimit: number | null;
  nextResetAt: string | null;
}> {
  try {
    const res = await fetch('https://flow.google.com/', {
      credentials: 'include',
    });
    if (!res.ok) {
      return { remainingCredits: null, dailyLimit: null, nextResetAt: null };
    }
    const html = await res.text();
    let remainingCredits: number | null = null;
    let dailyLimit: number | null = null;
    let nextResetAt: string | null = null;

    const fractionMatch = html.match(
      /(\d[\d,]*)\s*\/\s*(\d[\d,]*)\s*(?:ai\s*)?credits?/i
    );
    if (fractionMatch) {
      remainingCredits = Number(fractionMatch[1].replace(/,/g, ''));
      dailyLimit = Number(fractionMatch[2].replace(/,/g, ''));
    } else {
      const countMatch = html.match(
        /(\d[\d,]*)\s*(?:ai\s*)?credits?(?:\s*(?:remaining|left|available))?/i
      );
      if (countMatch) {
        const val = Number(countMatch[1].replace(/,/g, ''));
        if (Number.isFinite(val)) remainingCredits = val;
      }
    }

    const countdownMatch = html.match(
      /resets?\s+in\s+(?:(\d+)\s*h(?:ours?)?\s*)?(?:(\d+)\s*m(?:in(?:utes?)?)?)?/i
    );
    if (countdownMatch && (countdownMatch[1] || countdownMatch[2])) {
      const hours = Number(countdownMatch[1] ?? 0);
      const mins = Number(countdownMatch[2] ?? 0);
      const totalMs = (hours * 60 + mins) * 60_000;
      if (totalMs > 0) {
        nextResetAt = new Date(Date.now() + totalMs).toISOString();
      }
    }

    return { remainingCredits, dailyLimit, nextResetAt };
  } catch {
    return { remainingCredits: null, dailyLimit: null, nextResetAt: null };
  }
}

async function checkCreditsInBackground(): Promise<{
  ok: boolean;
  remainingCredits?: number | null;
  message: string;
}> {
  const flowTabs = await scanFlowTabs();
  if (flowTabs.length > 0 && flowTabs[0].id !== undefined) {
    try {
      const obs = (await chrome.tabs.sendMessage(flowTabs[0].id, {
        type: 'REQUEST_OBSERVATION',
      })) as {
        provider?: ServiceProvider | null;
        detectedEmail?: string | null;
        remainingCredits?: number | null;
        dailyLimit?: number | null;
        nextResetAt?: string | null;
      };
      if (obs && ((obs.remainingCredits !== null && obs.remainingCredits !== undefined) || obs.nextResetAt)) {
        await submitObservation({
          provider: obs.provider ?? 'google_flow',
          email: obs.detectedEmail ?? runtimeStatus.detectedEmail,
          remainingCredits: obs.remainingCredits ?? null,
          dailyLimit: obs.dailyLimit ?? null,
          nextResetAt: obs.nextResetAt ?? null,
          source: 'extension-bg-tab',
        });
        return {
          ok: true,
          remainingCredits: obs.remainingCredits ?? null,
          message:
            obs.remainingCredits !== null && obs.remainingCredits !== undefined
              ? `Observed ${obs.remainingCredits} credits from open Flow tab.`
              : 'Updated reset observation from open Flow tab.',
        };
      }
      return {
        ok: true,
        remainingCredits: null,
        message: 'Flow tab is open, but credits were not visible in the DOM yet.',
      };
    } catch {
      return {
        ok: false,
        message: 'Flow tab is loading; refresh the Flow tab if needed.',
      };
    }
  }

  // Fallback when no Flow tab is open: silent background fetch (no tab opened)
  const silentObs = await fetchCreditsSilently();
  if (silentObs.remainingCredits !== null || silentObs.nextResetAt !== null) {
    await submitObservation({
      email: runtimeStatus.detectedEmail,
      remainingCredits: silentObs.remainingCredits,
      dailyLimit: silentObs.dailyLimit,
      nextResetAt: silentObs.nextResetAt,
      source: 'extension-bg-fetch',
    });
    return {
      ok: true,
      remainingCredits: silentObs.remainingCredits,
      message:
        silentObs.remainingCredits !== null
          ? `Observed ${silentObs.remainingCredits} credits in background.`
          : 'Updated reset observation in background.',
    };
  }

  return {
    ok: true,
    remainingCredits: runtimeStatus.lastCreditsObserved,
    message:
      runtimeStatus.lastCreditsObserved !== null
        ? 'Showing last saved credits. Open Flow in this profile if a live refresh is needed.'
        : 'Flow is client-rendered; open labs.google/fx/tools/flow once in this profile to capture initial credits.',
  };
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create(HEARTBEAT_ALARM, { periodInMinutes: 0.5 });
  void syncWithBackend();
});

chrome.runtime.onStartup.addListener(() => {
  chrome.alarms.create(HEARTBEAT_ALARM, { periodInMinutes: 0.5 });
  void syncWithBackend();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === HEARTBEAT_ALARM) {
    void (async () => {
      await syncWithBackend();
      if (runtimeStatus.flowTabOpen) {
        await checkCreditsInBackground();
      }
    })();
  }
});

chrome.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
  if (changeInfo.url || changeInfo.status === 'complete') {
    if (isFlowUrl(tab.url) || runtimeStatus.flowTabOpen) {
      void syncWithBackend();
    }
  }
});

chrome.tabs.onActivated.addListener(() => {
  void syncWithBackend();
});

chrome.tabs.onRemoved.addListener(() => {
  void syncWithBackend();
});

chrome.windows.onFocusChanged.addListener(() => {
  void syncWithBackend();
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message !== 'object') return false;

  if (message.type === 'FLOW_PAGE_STATUS') {
    runtimeStatus.flowTabOpen = Boolean(message.isFlowPage);
    runtimeStatus.flowTabActive = Boolean(message.active);
    runtimeStatus.flowUrl =
      typeof message.url === 'string' ? message.url : null;
    if (typeof message.detectedEmail === 'string') {
      flowPageEmail = message.detectedEmail;
    } else if (!message.isFlowPage) {
      flowPageEmail = null;
    }
    void syncWithBackend();
    return false;
  }

  if (message.type === 'FLOW_CREDIT_OBSERVATION') {
    void submitObservation({
      provider:
        message.provider === 'elevenlabs' ? 'elevenlabs' : 'google_flow',
      email: typeof message.email === 'string' ? message.email : null,
      remainingCredits:
        typeof message.remainingCredits === 'number'
          ? message.remainingCredits
          : null,
      dailyLimit:
        typeof message.dailyLimit === 'number' ? message.dailyLimit : null,
      nextResetAt:
        typeof message.nextResetAt === 'string' ? message.nextResetAt : null,
      source: typeof message.source === 'string' ? message.source : 'extension-dom',
    });
    return false;
  }

  if (message.type === 'GET_POPUP_STATE') {
    void (async () => {
      await syncWithBackend();
      if (runtimeStatus.flowTabOpen) {
        await checkCreditsInBackground();
      }
      const config = await getConfig();
      const cached = await chrome.storage.local.get([
        'lastCreditsObserved',
        'lastDailyLimit',
        'lastNextResetAt',
      ]);
      if (typeof cached.lastCreditsObserved === 'number') {
        runtimeStatus.lastCreditsObserved = cached.lastCreditsObserved;
      }
      if (typeof cached.lastDailyLimit === 'number') {
        runtimeStatus.lastDailyLimit = cached.lastDailyLimit;
      }
      if (typeof cached.lastNextResetAt === 'string') {
        runtimeStatus.lastNextResetAt = cached.lastNextResetAt;
      }

      let accounts: ExtensionAccountOption[] = [];
      if (config.appToken && runtimeStatus.backendConnected) {
        try {
          const res = await backendFetch<{ accounts: ExtensionAccountOption[] }>(
            config,
            '/api/extension/accounts'
          );
          accounts = res.accounts;
          const linked = accounts.find(
            (a) => a.id === config.associatedAccountId
          );
          if (linked) {
            if (linked.remainingCredits !== null) {
              runtimeStatus.lastCreditsObserved = linked.remainingCredits;
            }
            if (linked.dailyLimit !== null) {
              runtimeStatus.lastDailyLimit = linked.dailyLimit;
            }
            if (linked.nextResetAt !== null) {
              runtimeStatus.lastNextResetAt = linked.nextResetAt;
            }
          }
        } catch {
          accounts = [];
        }
      }
      sendResponse({ config, status: runtimeStatus, accounts });
    })();
    return true;
  }

  if (message.type === 'QUICK_CONNECT_EMAIL') {
    void (async () => {
      const email =
        typeof message.email === 'string' ? message.email.trim().toLowerCase() : '';
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        sendResponse({ ok: false, error: 'Please enter a valid Google email.' });
        return;
      }

      const config = await getConfig();
      try {
        await ensureLocalToken(config);

        await backendFetch(config, '/api/extension/register', {
          method: 'POST',
          body: JSON.stringify({
            installationId: config.installationId,
            profileLabel: config.profileLabel,
          }),
        });

        const providers: ServiceProvider[] =
          message.provider === 'both'
            ? ['google_flow', 'elevenlabs']
            : [message.provider === 'elevenlabs' ? 'elevenlabs' : 'google_flow'];

        let lastRes: { accountId: string; accountEmail: string } | null = null;
        for (const p of providers) {
          const autoRes = await backendFetch<{
            accountId: string;
            accountEmail: string;
          }>(config, '/api/extension/auto-associate', {
            method: 'POST',
            body: JSON.stringify({
              installationId: config.installationId,
              detectedEmail: email,
              provider: p,
              profileLabel: config.profileLabel,
              replaceExisting: p === providers[0],
            }),
          });
          lastRes = autoRes;
        }

        if (lastRes) {
          await chrome.storage.local.set({
            associatedAccountId: lastRes.accountId,
            associatedAccountEmail: lastRes.accountEmail,
          });
        }

        await syncWithBackend();
        sendResponse({ ok: true, accountEmail: lastRes?.accountEmail ?? email });
      } catch (err) {
        sendResponse({
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Failed to connect. Make sure the local server is running.',
        });
      }
    })();
    return true;
  }

  if (message.type === 'CHECK_CREDITS_NOW') {
    void (async () => {
      const result = await checkCreditsInBackground();
      sendResponse(result);
    })();
    return true;
  }

  if (message.type === 'SAVE_CONFIG') {
    void (async () => {
      const updates: Record<string, string | boolean> = {};
      if (typeof message.profileLabel === 'string' && message.profileLabel.trim()) {
        updates.profileLabel = message.profileLabel.trim();
      }
      if (typeof message.backendUrl === 'string' && message.backendUrl.trim()) {
        updates.backendUrl = message.backendUrl.trim();
      }
      if (typeof message.appToken === 'string') {
        updates.appToken = message.appToken.trim();
      }
      if (typeof message.autoCheckEnabled === 'boolean') {
        updates.autoCheckEnabled = message.autoCheckEnabled;
      }
      await chrome.storage.local.set(updates);
      await syncWithBackend();
      const config = await getConfig();
      let accounts: ExtensionAccountOption[] = [];
      if (config.appToken && runtimeStatus.backendConnected) {
        try {
          const res = await backendFetch<{ accounts: ExtensionAccountOption[] }>(
            config,
            '/api/extension/accounts'
          );
          accounts = res.accounts;
        } catch {
          accounts = [];
        }
      }
      sendResponse({ config, status: runtimeStatus, accounts });
    })();
    return true;
  }

  if (message.type === 'OPEN_FLOW_FOR_ACCOUNT') {
    void (async () => {
      const config = await getConfig();
      const email = typeof message.email === 'string' ? message.email : '';
      const provider =
        message.provider === 'elevenlabs' ? 'elevenlabs' : 'google_flow';
      const profileName =
        typeof message.profileName === 'string' ? message.profileName : null;
      const fallbackUrl =
        provider === 'elevenlabs'
          ? 'https://elevenlabs.io/app/subscription'
          : `https://accounts.google.com/AccountChooser?Email=${encodeURIComponent(
              email
            )}&continue=${encodeURIComponent('https://flow.google.com/')}`;

      try {
        await ensureLocalToken(config);
        const res = await backendFetch<{
          openedInProfile: boolean;
          profileDir: string | null;
          fallbackUrl: string;
        }>(config, '/api/extension/open-flow', {
          method: 'POST',
          body: JSON.stringify({ email, profileName, provider }),
        });
        if (!res.openedInProfile) {
          await chrome.tabs.create({ url: res.fallbackUrl });
        }
        sendResponse({ ok: true, openedInProfile: res.openedInProfile, profileDir: res.profileDir });
      } catch {
        await chrome.tabs.create({ url: fallbackUrl });
        sendResponse({ ok: true, openedInProfile: false });
      }
    })();
    return true;
  }

  if (message.type === 'DELETE_ACCOUNT') {
    void (async () => {
      const config = await getConfig();
      try {
        await ensureLocalToken(config);
        await backendFetch(config, `/api/extension/accounts/${message.accountId}`, {
          method: 'DELETE',
        });
        if (config.associatedAccountId === message.accountId) {
          await chrome.storage.local.remove([
            'associatedAccountId',
            'associatedAccountEmail',
            'lastCreditsObserved',
            'lastDailyLimit',
            'lastNextResetAt',
          ]);
        }
        sendResponse({ ok: true });
      } catch (err) {
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to delete account.',
        });
      }
    })();
    return true;
  }

  if (message.type === 'ASSOCIATE_ACCOUNT') {
    void (async () => {
      const config = await getConfig();
      try {
        const res = await backendFetch<{ accountEmail: string }>(
          config,
          '/api/extension/associate',
          {
            method: 'POST',
            body: JSON.stringify({
              installationId: config.installationId,
              accountId: message.accountId,
              detectedEmail: runtimeStatus.detectedEmail,
              force: Boolean(message.force),
            }),
          }
        );
        await chrome.storage.local.set({
          associatedAccountId: message.accountId,
          associatedAccountEmail: res.accountEmail,
        });
        await syncWithBackend();
        sendResponse({ ok: true, accountEmail: res.accountEmail });
      } catch (err) {
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : 'Association failed.',
        });
      }
    })();
    return true;
  }

  return false;
});
