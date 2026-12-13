import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

interface ChromeProfileInfo {
  dir: string;
  name: string;
  email: string | null;
}

function getLocalStatePath(): string {
  return path.join(
    process.env.LOCALAPPDATA ?? '',
    'Google',
    'Chrome',
    'User Data',
    'Local State'
  );
}

function findChromeExecutable(): string | null {
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    path.join(
      process.env.LOCALAPPDATA ?? '',
      'Google',
      'Chrome',
      'Application',
      'chrome.exe'
    ),
  ];
  for (const exe of candidates) {
    if (exe && fs.existsSync(exe)) {
      return exe;
    }
  }
  return null;
}

export function listChromeProfiles(): ChromeProfileInfo[] {
  const localStatePath = getLocalStatePath();
  if (!fs.existsSync(localStatePath)) {
    return [];
  }
  try {
    const raw = fs.readFileSync(localStatePath, 'utf8');
    const parsed = JSON.parse(raw) as {
      profile?: {
        info_cache?: Record<string, { name?: string; user_name?: string }>;
      };
    };
    const cache = parsed?.profile?.info_cache ?? {};
    return Object.entries(cache).map(([dir, info]) => ({
      dir,
      name: info?.name ?? dir,
      email: info?.user_name ? info.user_name.trim().toLowerCase() : null,
    }));
  } catch {
    return [];
  }
}

export function openFlowInChromeProfile(
  email: string,
  profileName?: string | null,
  provider: 'google_flow' | 'elevenlabs' = 'google_flow'
): {
  openedInProfile: boolean;
  profileDir: string | null;
  fallbackUrl: string;
} {
  const normalizedEmail = email.trim().toLowerCase();
  const targetUrl =
    provider === 'elevenlabs'
      ? 'https://elevenlabs.io/app/subscription'
      : 'https://flow.google.com/';
  const fallbackUrl =
    provider === 'elevenlabs'
      ? targetUrl
      : `https://accounts.google.com/AccountChooser?Email=${encodeURIComponent(
          normalizedEmail
        )}&continue=${encodeURIComponent(targetUrl)}`;

  const chromeExe = findChromeExecutable();
  if (!chromeExe) {
    return { openedInProfile: false, profileDir: null, fallbackUrl };
  }

  const profiles = listChromeProfiles();
  const matched =
    profiles.find((p) => p.email === normalizedEmail) ??
    (profileName
      ? profiles.find(
          (p) =>
            p.dir.toLowerCase() === profileName.trim().toLowerCase() ||
            p.name.toLowerCase() === profileName.trim().toLowerCase()
        )
      : undefined);

  if (!matched) {
    return { openedInProfile: false, profileDir: null, fallbackUrl };
  }

  const child = spawn(
    chromeExe,
    [`--profile-directory=${matched.dir}`, targetUrl],
    {
      detached: true,
      stdio: 'ignore',
    }
  );
  child.unref();

  return {
    openedInProfile: true,
    profileDir: matched.dir,
    fallbackUrl,
  };
}
