import type { UpdateNotification } from 'src/stores/app-store';
import { formatDisplayDate } from './date-format.js';

export interface AppUpdateManifest {
  version: string;
  releasedAt?: string;
  updateUrl?: string;
  notes?: string[];
  affectedRoutes?: string[];
}

export interface AppUpdateCheckResult {
  manifest: AppUpdateManifest;
  notification: UpdateNotification | null;
}

export interface PendingAppUpdate {
  targetVersion: string;
  requestedAt: string;
  lessonSessionId?: string;
  lessonTitle?: string;
  exerciseNumber?: number;
  exerciseCount?: number;
  backgroundNotificationShown?: boolean;
  reloadImmediately?: boolean;
}

const manifestUrl = process.env.APP_UPDATE_MANIFEST_URL ?? '/app-update.json';
const currentVersion = process.env.APP_VERSION ?? '0.1.0';
const checkIntervalMs = Number(process.env.APP_UPDATE_CHECK_INTERVAL_MS ?? 15 * 60 * 1000);
const updateReloadRequestKey = 'mentor-ai:update-reload-requested';
const appUpdatesEnabled = shouldCheckForAppUpdates(Boolean(process.env.DEV));

let intervalId: number | undefined;
let inFlightCheck: Promise<AppUpdateCheckResult | null> | null = null;
const notifiedVersions = new Set<string>();

export function startAppUpdatePolling(onUpdate: (result: AppUpdateCheckResult) => void | Promise<void>) {
  if (!appUpdatesEnabled) {
    return () => undefined;
  }

  let lastAutomaticCheckAt = 0;
  const runUpdateCheck = (force = false) => {
    if (!navigator.onLine || document.visibilityState !== 'visible') return;
    const now = Date.now();
    if (!force && lastAutomaticCheckAt && now - lastAutomaticCheckAt < checkIntervalMs) return;
    lastAutomaticCheckAt = now;
    void checkForAppUpdate().then((result) => {
      if (result?.notification) {
        void onUpdate(result);
      }
    });
  };

  runUpdateCheck();

  intervalId = window.setInterval(() => {
    if (document.visibilityState === 'visible' && navigator.onLine) runUpdateCheck();
  }, checkIntervalMs);

  const checkWhenActive = () => {
    if (document.visibilityState === 'visible' && navigator.onLine) {
      runUpdateCheck(true);
    }
  };

  document.addEventListener('visibilitychange', checkWhenActive);
  window.addEventListener('focus', checkWhenActive);
  window.addEventListener('online', checkWhenActive);
  window.addEventListener('pageshow', checkWhenActive);

  return () => {
    if (intervalId) {
      window.clearInterval(intervalId);
      intervalId = undefined;
    }

    document.removeEventListener('visibilitychange', checkWhenActive);
    window.removeEventListener('focus', checkWhenActive);
    window.removeEventListener('online', checkWhenActive);
    window.removeEventListener('pageshow', checkWhenActive);
  };
}

export async function checkForAppUpdate(): Promise<AppUpdateCheckResult | null> {
  if (!appUpdatesEnabled) {
    return null;
  }

  if (inFlightCheck) {
    return inFlightCheck;
  }

  inFlightCheck = fetchAppUpdateManifest()
    .then(async (manifest) => {
      if (!manifest || !isNewVersion(manifest.version)) {
        return null;
      }

      if (notifiedVersions.has(manifest.version)) {
        return { manifest, notification: null };
      }

      try {
        const registration = await navigator.serviceWorker?.getRegistration();
        await registration?.update();
      } catch {
        // The manifest still announces the update when the worker check fails.
      }
      notifiedVersions.add(manifest.version);

      return {
        manifest,
        notification: {
          id: `update-${manifest.version}`,
          version: manifest.version,
          title: 'App update available',
          message: createUpdateAvailableMessage(manifest),
          createdAt: new Date().toISOString(),
          viewedAt: null,
          readAt: null,
        },
      };
    })
    .catch(() => null)
    .finally(() => {
      inFlightCheck = null;
    });

  return inFlightCheck;
}

export async function activatePendingServiceWorkerUpdate(timeoutMs = 8000): Promise<'controllerchange' | 'timeout' | 'unsupported'> {
  if (!('serviceWorker' in navigator)) {
    return 'unsupported';
  }

  const registration = await navigator.serviceWorker.getRegistration();

  if (!registration) {
    return 'unsupported';
  }

  await registration.update();

  const waitingWorker = registration.waiting ?? await waitForWaitingServiceWorker(registration, timeoutMs);

  if (!waitingWorker) {
    return 'timeout';
  }

  if (!navigator.serviceWorker.controller) {
    return 'unsupported';
  }

  return new Promise((resolve) => {
    const timeoutId = window.setTimeout(() => {
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
      resolve('timeout');
    }, timeoutMs);

    const handleControllerChange = () => {
      window.clearTimeout(timeoutId);
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
      resolve('controllerchange');
    };

    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange, { once: true });
    waitingWorker.postMessage({ type: 'mentor-ai:skip-waiting' });
  });
}

async function waitForWaitingServiceWorker(
  registration: ServiceWorkerRegistration,
  timeoutMs: number,
): Promise<ServiceWorker | null> {
  const installingWorker = registration.installing;

  if (!installingWorker) {
    return null;
  }

  return new Promise((resolve) => {
    const timeoutId = window.setTimeout(() => {
      installingWorker.removeEventListener('statechange', handleStateChange);
      resolve(null);
    }, timeoutMs);

    const finish = (worker: ServiceWorker | null) => {
      window.clearTimeout(timeoutId);
      installingWorker.removeEventListener('statechange', handleStateChange);
      resolve(worker);
    };

    const handleStateChange = () => {
      if (registration.waiting) {
        finish(registration.waiting);
      } else if (installingWorker.state === 'redundant') {
        finish(null);
      }
    };

    installingWorker.addEventListener('statechange', handleStateChange);
    handleStateChange();
  });
}

export function rememberPendingAppUpdate(update: PendingAppUpdate): void {
  window.localStorage.setItem(updateReloadRequestKey, JSON.stringify(update));
}

export function consumePendingAppUpdate(): PendingAppUpdate | null {
  const raw = window.localStorage.getItem(updateReloadRequestKey);

  if (!raw) {
    return null;
  }

  window.localStorage.removeItem(updateReloadRequestKey);

  try {
    const value = JSON.parse(raw) as Partial<PendingAppUpdate>;

    if (typeof value.targetVersion !== 'string' || typeof value.requestedAt !== 'string') {
      return null;
    }

    return value as PendingAppUpdate;
  } catch {
    return null;
  }
}

export function createAppUpdateReloadUrl(locationValue: Location, version: string): string {
  const url = new URL(locationValue.href);
  url.searchParams.set('app-update', version);
  url.searchParams.set('cache-bust', Date.now().toString());
  return url.toString();
}

export async function showSystemUpdateNotification(notification: UpdateNotification) {
  if (!('Notification' in window) || Notification.permission !== 'granted') {
    return;
  }

  const registration = await navigator.serviceWorker?.getRegistration();

  if (registration) {
    await registration.showNotification(notification.title, {
      body: notification.message,
      icon: '/icons/icon-192x192.png',
      badge: '/icons/icon-192x192.png',
      tag: notification.id,
    });
    return;
  }

  new Notification(notification.title, {
    body: notification.message,
    icon: '/icons/icon-192x192.png',
    tag: notification.id,
  });
}

async function fetchAppUpdateManifest(): Promise<AppUpdateManifest | null> {
  const response = await fetch(`${manifestUrl}?t=${Date.now()}`, {
    cache: 'no-store',
    headers: {
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    return null;
  }

  const manifest = (await response.json()) as Partial<AppUpdateManifest>;

  if (typeof manifest.version !== 'string' || manifest.version.trim().length === 0) {
    return null;
  }

  return {
    version: manifest.version.trim(),
    releasedAt: manifest.releasedAt,
    updateUrl: manifest.updateUrl,
    notes: Array.isArray(manifest.notes) ? manifest.notes.filter((note): note is string => typeof note === 'string') : [],
    affectedRoutes: Array.isArray(manifest.affectedRoutes)
      ? manifest.affectedRoutes.filter((route): route is string => typeof route === 'string')
      : ['*'],
  };
}

export function isAppUpdateRouteAffected(manifest: AppUpdateManifest, path: string): boolean {
  const normalizedPath = normalizeRoutePath(path);
  const affectedRoutes = manifest.affectedRoutes?.length ? manifest.affectedRoutes : ['*'];

  return affectedRoutes.some((route) => {
    if (route === '*') return true;
    const normalizedRoute = normalizeRoutePath(route);
    return normalizedRoute === normalizedPath
      || (normalizedRoute !== '/' && normalizedPath.startsWith(`${normalizedRoute}/`));
  });
}

function normalizeRoutePath(path: string): string {
  const pathname = path.split(/[?#]/, 1)[0] || '/';
  return pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
}

function isNewVersion(version: string): boolean {
  return version !== currentVersion;
}

export function shouldCheckForAppUpdates(isDevelopment: boolean): boolean {
  return !isDevelopment;
}

function createUpdateAvailableMessage(manifest: AppUpdateManifest): string {
  const releasedAt = manifest.releasedAt ? ` Released ${formatDisplayDate(manifest.releasedAt)}.` : '';
  const firstNote = manifest.notes?.[0] ? ` ${manifest.notes[0]}` : '';

  return `Mentor AI ${manifest.version} is ready to install.${releasedAt}${firstNote}`;
}
