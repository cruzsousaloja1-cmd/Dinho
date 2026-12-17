export const APP_VERSION: string =
  typeof __APP_VERSION__ !== 'undefined' && __APP_VERSION__
    ? __APP_VERSION__
    : '1.0.0-dev';

const UPDATED_VERSION_SESSION_KEY = 'race_updated_to_version';
const LAST_ACTIVE_VERSION_KEY = 'race_app_version';

const getVersionJsonUrl = (): string => {
  const base =
    (typeof import.meta !== 'undefined' &&
      (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL) ||
    '/';
  const normalized = base.endsWith('/') ? base : `${base}/`;
  return `${normalized}version.json?t=${Date.now()}`;
};

let updateCheckInFlight = false;

export const checkServerVersionAndReload = async (): Promise<void> => {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return;
  if (window.location.protocol !== 'http:' && window.location.protocol !== 'https:') return;
  if (updateCheckInFlight) return;
  updateCheckInFlight = true;

  try {
    try {
      localStorage.setItem(LAST_ACTIVE_VERSION_KEY, APP_VERSION);
    } catch {}

    const res = await fetch(getVersionJsonUrl(), {
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      },
    });
    if (!res.ok) return;
    const data = await res.json().catch(() => null);
    const serverVersion = String(data?.version || '').trim();
    if (!serverVersion || serverVersion === APP_VERSION) return;

    // Evita loop caso o cache HTTP/CDN ainda esteja propagando
    try {
      if (sessionStorage.getItem(UPDATED_VERSION_SESSION_KEY) === serverVersion) {
        return;
      }
      sessionStorage.setItem(UPDATED_VERSION_SESSION_KEY, serverVersion);
    } catch {}

    if ('serviceWorker' in navigator) {
      try {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.update().catch(() => {})));
      } catch {}
    }

    if ('caches' in window) {
      try {
        const cacheNames = await window.caches.keys();
        await Promise.all(cacheNames.map((name) => window.caches.delete(name).catch(() => false)));
      } catch {}
    }

    window.location.reload();
  } catch {
    // Silencioso se offline
  } finally {
    updateCheckInFlight = false;
  }
};
