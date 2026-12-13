import type { ServiceProvider } from '@flow-credit-tracker/shared';

const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;

function detectServiceProvider(): ServiceProvider | null {
  const host = window.location.hostname;
  if (host === 'elevenlabs.io' || host.endsWith('.elevenlabs.io')) {
    return 'elevenlabs';
  }
  if (
    host === 'flow.google.com' ||
    (host === 'labs.google' && window.location.pathname.startsWith('/fx'))
  ) {
    return 'google_flow';
  }
  return null;
}

/**
 * Collects elements across light DOM and open Shadow DOMs.
 */
function queryAllDeep(root: Document | ShadowRoot | Element, selector: string): HTMLElement[] {
  const results: HTMLElement[] = [];
  const walk = (node: Document | ShadowRoot | Element) => {
    try {
      results.push(...Array.from(node.querySelectorAll<HTMLElement>(selector)));
    } catch {
      // Ignore invalid selector on node
    }
    const children = node.querySelectorAll('*');
    for (const child of children) {
      if (child.shadowRoot) {
        walk(child.shadowRoot);
      }
    }
  };
  walk(root);
  return results;
}

/**
 * Safely inspects visible account UI attributes on the authenticated page.
 * Never accesses cookies, session tokens, or authorization headers.
 */
function detectVisibleAccountEmail(): string | null {
  const candidates = queryAllDeep(
    document,
    '[aria-label*="@"], [title*="@"], [data-email], img[alt*="@"]'
  );

  for (const el of candidates) {
    const attrs = [
      el.getAttribute('data-email'),
      el.getAttribute('aria-label'),
      el.getAttribute('title'),
      el.getAttribute('alt'),
    ];
    for (const attr of attrs) {
      if (attr) {
        const match = attr.match(EMAIL_REGEX);
        if (match) return match[0].toLowerCase();
      }
    }
  }

  const headerEls = queryAllDeep(
    document,
    'header, nav, [role="banner"], [role="dialog"], [role="menu"]'
  );
  for (const container of headerEls) {
    const text = container.textContent ?? '';
    if (text.includes('@')) {
      const match = text.match(EMAIL_REGEX);
      if (match) return match[0].toLowerCase();
    }
  }

  return null;
}

const MONTHS: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

/**
 * Parses relative countdowns, calendar reset dates, or daily reset times.
 * Never fabricates timestamps when none are present in the UI.
 */
function parseResetTimestamp(text: string): string | null {
  // 1. Relative countdown: "Resets in 5h 20m", "Refreshes in 14 days", "Next reset in 45m"
  const countdownMatch = text.match(
    /(?:resets?|refreshes?|renews?|next\s+reset)\s+in\s+(?:(\d+)\s*d(?:ays?)?\s*)?(?:(\d+)\s*h(?:ours?|r)?\s*)?(?:(\d+)\s*m(?:in(?:utes?)?)?)?/i
  );
  if (
    countdownMatch &&
    (countdownMatch[1] || countdownMatch[2] || countdownMatch[3])
  ) {
    const days = Number(countdownMatch[1] ?? 0);
    const hours = Number(countdownMatch[2] ?? 0);
    const mins = Number(countdownMatch[3] ?? 0);
    const totalMs = ((days * 24 + hours) * 60 + mins) * 60_000;
    if (totalMs > 0) {
      return new Date(Date.now() + totalMs).toISOString();
    }
  }

  // 2. Month-day date: "Resets on Jan 15, 2027", "Next reset: Dec 20", "Renews on Dec 31"
  const dateMatch = text.match(
    /(?:resets?|refreshes?|renews?|next\s+reset|next\s+billing|reset\s+date|billing\s+date)[^.\n]{0,30}?\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(\d{4}))?/i
  );
  if (dateMatch) {
    const month = MONTHS[dateMatch[1].toLowerCase()];
    const day = Number(dateMatch[2]);
    const now = new Date();
    let year = dateMatch[3] ? Number(dateMatch[3]) : now.getFullYear();
    if (month !== undefined && day >= 1 && day <= 31) {
      const candidate = new Date(year, month, day, 0, 0, 0);
      if (!dateMatch[3] && candidate.getTime() < now.getTime() - 86_400_000) {
        year += 1;
      }
      const resolved = new Date(year, month, day, 0, 0, 0);
      if (!Number.isNaN(resolved.getTime())) {
        return resolved.toISOString();
      }
    }
  }

  // 3. ISO date: "Reset date: 2026-12-31"
  const isoMatch = text.match(
    /(?:resets?|refreshes?|renews?|next\s+reset|reset\s+date)[^.\n]{0,20}?(\d{4}-\d{2}-\d{2})/i
  );
  if (isoMatch) {
    const parsed = new Date(`${isoMatch[1]}T00:00:00`);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString();
    }
  }

  // 4. Time of day: "Resets daily at 12:00 AM" / "Resets at 08:00"
  const timeMatch = text.match(
    /(?:resets?|refreshes?)\s+(?:daily\s+)?at\s+(\d{1,2}):(\d{2})\s*(am|pm)?/i
  );
  if (timeMatch) {
    let hours = Number(timeMatch[1]);
    const mins = Number(timeMatch[2]);
    const meridiem = timeMatch[3]?.toLowerCase();
    if (meridiem === 'pm' && hours < 12) hours += 12;
    if (meridiem === 'am' && hours === 12) hours = 0;
    if (hours >= 0 && hours <= 23 && mins >= 0 && mins <= 59) {
      const now = new Date();
      const target = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
        hours,
        mins,
        0
      );
      if (target.getTime() <= now.getTime()) {
        target.setDate(target.getDate() + 1);
      }
      return target.toISOString();
    }
  }

  return null;
}

/**
 * Parses real rendered credit balance & reset text from Google Flow or ElevenLabs UI.
 * Never fabricates values: returns null when not visibly present.
 */
function observeCreditsAndReset(): {
  remainingCredits: number | null;
  dailyLimit: number | null;
  nextResetAt: string | null;
} {
  const attrStrings: string[] = [];
  const labeledEls = queryAllDeep(
    document,
    '[aria-label], [title], [data-tooltip]'
  );
  for (const el of labeledEls) {
    const al = el.getAttribute('aria-label');
    const ti = el.getAttribute('title');
    const dt = el.getAttribute('data-tooltip');
    if (al) attrStrings.push(al);
    if (ti) attrStrings.push(ti);
    if (dt) attrStrings.push(dt);
  }

  const shadowTexts: string[] = [];
  const allNodes = document.querySelectorAll('*');
  for (const node of allNodes) {
    if (node.shadowRoot) {
      shadowTexts.push(node.shadowRoot.textContent ?? '');
    }
  }

  const bodyText = document.body?.innerText ?? '';
  const combinedText = `${attrStrings.join('\n')}\n${shadowTexts.join('\n')}\n${bodyText}`;
  if (!combinedText.trim()) {
    return { remainingCredits: null, dailyLimit: null, nextResetAt: null };
  }

  let remainingCredits: number | null = null;
  let dailyLimit: number | null = null;

  // Pattern 1: "250 / 1,000 credits" or "8,500 / 10,000"
  const fractionMatch = combinedText.match(
    /(\d[\d,]*)\s*\/\s*(\d[\d,]*)\s*(?:ai\s*|flow\s*|monthly\s*|daily\s*)?(?:credits?|characters?)/i
  );
  if (fractionMatch) {
    remainingCredits = Number(fractionMatch[1].replace(/,/g, ''));
    dailyLimit = Number(fractionMatch[2].replace(/,/g, ''));
  } else {
    // Pattern 2: "1,000 credits" / "10,000 credits remaining" / "Credits remaining: 8,500"
    const countFirst = combinedText.match(
      /(\d[\d,]*)\s*(?:ai\s*|flow\s*|monthly\s*|daily\s*)?credits?(?:\s*(?:remaining|left|available))?/i
    );
    const labelFirst = combinedText.match(
      /(?:ai\s*|flow\s*|monthly\s*|daily\s*)?credits?(?:\s*(?:remaining|left|available))?\s*[:\-]?\s*(\d[\d,]*)/i
    );
    const rawNum = countFirst?.[1] ?? labelFirst?.[1];
    if (rawNum) {
      const parsed = Number(rawNum.replace(/,/g, ''));
      if (Number.isFinite(parsed)) {
        remainingCredits = parsed;
      }
    }
  }

  // Fallback: inspect elements with credit/quota/balance hints in attributes or text
  if (remainingCredits === null) {
    const allEls = queryAllDeep(document, 'button, span, div, p');
    for (const el of allEls) {
      const hint = `${el.getAttribute('aria-label') ?? ''} ${el.getAttribute('data-testid') ?? ''} ${el.className ?? ''} ${el.textContent ?? ''}`;
      if (/(?:credit|quota|balance)/i.test(hint) && hint.length < 160) {
        const containerText = el.parentElement?.innerText ?? hint;
        const frac = containerText.match(/(\d[\d,]*)\s*\/\s*(\d[\d,]*)/);
        if (frac) {
          remainingCredits = Number(frac[1].replace(/,/g, ''));
          dailyLimit = Number(frac[2].replace(/,/g, ''));
          break;
        }
        const numMatch = containerText.match(/\b(\d[\d,]*)\b/);
        if (numMatch) {
          const parsed = Number(numMatch[1].replace(/,/g, ''));
          if (Number.isFinite(parsed)) {
            remainingCredits = parsed;
            break;
          }
        }
      }
    }
  }

  const nextResetAt = parseResetTimestamp(combinedText);
  return { remainingCredits, dailyLimit, nextResetAt };
}

let lastSentObsKey = '';

function reportPageStatus(forceObservation = false) {
  const provider = detectServiceProvider();
  const isTracked = provider !== null;
  const detectedEmail = isTracked ? detectVisibleAccountEmail() : null;

  chrome.runtime
    .sendMessage({
      type: 'FLOW_PAGE_STATUS',
      isFlowPage: isTracked,
      provider,
      url: isTracked ? window.location.href : null,
      active: isTracked && !document.hidden && document.hasFocus(),
      detectedEmail,
    })
    .catch(() => {});

  if (isTracked) {
    const obs = observeCreditsAndReset();
    if (obs.remainingCredits !== null || obs.nextResetAt !== null) {
      const key = `${provider}|${detectedEmail ?? ''}|${obs.remainingCredits}|${obs.dailyLimit}|${obs.nextResetAt ? obs.nextResetAt.slice(0, 16) : ''}`;
      if (forceObservation || key !== lastSentObsKey) {
        lastSentObsKey = key;
        chrome.runtime
          .sendMessage({
            type: 'FLOW_CREDIT_OBSERVATION',
            provider,
            email: detectedEmail,
            remainingCredits: obs.remainingCredits,
            dailyLimit: obs.dailyLimit,
            nextResetAt: obs.nextResetAt,
            source: 'extension-dom',
          })
          .catch(() => {});
      }
    }
  }
}

let lastUrl = window.location.href;
let lastDetected: string | null = null;

setInterval(() => {
  const provider = detectServiceProvider();
  const currentDetected = provider ? detectVisibleAccountEmail() : null;
  if (window.location.href !== lastUrl || currentDetected !== lastDetected) {
    lastUrl = window.location.href;
    lastDetected = currentDetected;
    reportPageStatus(false);
  } else if (provider) {
    reportPageStatus(false);
  }
}, 3000);

const observer = new MutationObserver(() => {
  if (!detectServiceProvider()) return;
  reportPageStatus(false);
});

if (document.body) {
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['aria-label', 'title', 'data-email', 'alt'],
  });
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'REQUEST_OBSERVATION') {
    const provider = detectServiceProvider();
    reportPageStatus(true);
    const obs = provider
      ? observeCreditsAndReset()
      : { remainingCredits: null, dailyLimit: null, nextResetAt: null };
    sendResponse({
      isFlowPage: provider !== null,
      provider,
      detectedEmail: provider ? detectVisibleAccountEmail() : null,
      ...obs,
    });
    return true;
  }
  return false;
});

window.addEventListener('focus', () => reportPageStatus(false));
window.addEventListener('blur', () => reportPageStatus(false));
document.addEventListener('visibilitychange', () => reportPageStatus(false));
window.addEventListener('pagehide', () => {
  chrome.runtime
    .sendMessage({
      type: 'FLOW_PAGE_STATUS',
      isFlowPage: false,
      provider: null,
      url: null,
      active: false,
      detectedEmail: null,
    })
    .catch(() => {});
});

reportPageStatus(true);
