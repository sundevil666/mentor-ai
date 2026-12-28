<template>
  <router-view />
  <transition name="update-overlay">
    <div
      v-if="appStore.isAppUpdateInstalling"
      class="app-update-overlay"
      role="status"
      aria-live="assertive"
      aria-busy="true"
    >
      <q-btn
        v-if="isRouteUpdateInstalling"
        class="app-update-overlay__back"
        aria-label="Go back while this page updates"
        flat
        icon="arrow_back"
        round
        @click="leaveUpdatingPage"
      />
      <div
        class="app-update-overlay__glow"
        aria-hidden="true"
      />
      <div class="app-update-overlay__card">
        <div
          class="app-update-overlay__spinner"
          aria-hidden="true"
        >
          <q-spinner-orbit
            color="primary"
            size="72px"
          />
          <q-icon
            class="app-update-overlay__icon"
            name="auto_awesome"
            color="primary"
            size="26px"
          />
        </div>
        <div class="app-update-overlay__eyebrow">
          Mentor AI
        </div>
        <h1>Updating the application</h1>
        <p>We are saving your progress and preparing the latest version.</p>
        <div class="app-update-overlay__notice">
          <q-icon
            name="touch_app"
            size="20px"
          />
          <span>{{ isRouteUpdateInstalling ? 'You can go back and use another page while this finishes.' : 'No action is needed. Please keep the app open.' }}</span>
        </div>
      </div>
    </div>
  </transition>
</template>

<script setup lang="ts">
import { Notify } from 'quasar';
import { nextTick, onMounted, onUnmounted, ref } from 'vue';
import { useRoute, useRouter, type RouteLocationNormalized } from 'vue-router';
import {
  activatePendingServiceWorkerUpdate,
  consumePendingAppUpdate,
  createAppUpdateReloadUrl,
  checkForAppUpdate,
  isAppUpdateRouteAffected,
  rememberPendingAppUpdate,
  startAppUpdatePolling,
  showSystemUpdateNotification,
  type AppUpdateCheckResult,
} from 'src/services/app-update';
import { useAppStore } from 'src/stores/app-store';
import { syncAllContentProgress } from 'src/services/content-progress';
import { pendingLearningActivityCount, syncLearningActivity } from 'src/services/learning-activity';
import { syncContentEngagement } from 'src/services/content-engagement';
import { syncApplicationTelemetry } from 'src/services/application-telemetry';
import { syncReadingTranscripts } from 'src/services/reading-transcript-outbox';
import { mentorDb } from 'src/services/indexed-db';
import { syncReadingPageSpeech, readingPageSpeechSyncIntervalMs } from 'src/services/reading-page-speech-outbox';
import { syncPersonalBookCloud } from 'src/services/personal-book-cloud-sync';
import { settleTasks } from 'src/services/settle-tasks';
import { runServerMaintenance } from 'src/services/server-maintenance';
import { syncBookReadingAnalytics } from 'src/services/book-reading-analytics';
import { syncReaderVocabulary } from 'src/services/reader-vocabulary';
import { fetchNewLessonCatalog } from 'src/services/offline-lesson-updates';
import { pendingMovieLearningReportCount, syncMovieLearningReports } from 'src/services/movie-learning-reports';
import { syncLocalLessons } from 'src/services/local-lesson-upload';
import { checkLessonReminder, snoozeLessonReminder } from 'src/services/lesson-reminder';

const appStore = useAppStore();
const router = useRouter();
const route = useRoute();
let stopUpdatePolling: (() => void) | undefined;
let readingPageSpeechTimer: ReturnType<typeof setInterval> | null = null;
let dailySyncTimer: ReturnType<typeof setInterval> | null = null;
let lessonReminderTimer: ReturnType<typeof setInterval> | null = null;
let removeRouteGuard: (() => void) | undefined;
let isReloadingForUpdate = false;
let pendingManifest: AppUpdateCheckResult['manifest'] | null = null;
let activatedBackgroundManifest: AppUpdateCheckResult['manifest'] | null = null;
let routeUpdateCancelled = false;
let dismissActiveUpdatePrompt: (() => void) | undefined;
const isRouteUpdateInstalling = ref(false);

onMounted(async () => {
  window.addEventListener('mentor-ai:update-available', handleUpdateAvailable);
  window.addEventListener('mentor-ai:install-update', handleInstallUpdateRequest);
  window.addEventListener('mentor-ai:check-update', handleManualUpdateCheck);
  document.addEventListener('visibilitychange', handleVisibilitySync);
  window.addEventListener('mentor-ai:lesson-reminder-settings-changed', handleLessonReminderCheck);
  removeRouteGuard = router.afterEach(handleRouteChanged);
  window.addEventListener('online', handleServerMaintenanceWakeup);
  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);
  navigator.serviceWorker?.addEventListener('message', handleServiceWorkerMessage);
  stopUpdatePolling = startAppUpdatePolling(handleServerUpdateAvailable);
  void runDailyServerMaintenance();
  dailySyncTimer = setInterval(() => { void runDailyServerMaintenance(); }, 60 * 60 * 1_000);
  lessonReminderTimer = setInterval(handleLessonReminderCheck, 30_000);
  handleLessonReminderCheck();
  readingPageSpeechTimer = setInterval(() => { if (document.visibilityState === 'visible' && navigator.onLine) void syncReadingPageSpeech(appStore.studentId).catch(() => undefined); }, readingPageSpeechSyncIntervalMs);
  await showCompletedUpdateNotification();
});

onUnmounted(() => {
  window.removeEventListener('mentor-ai:update-available', handleUpdateAvailable);
  window.removeEventListener('mentor-ai:install-update', handleInstallUpdateRequest);
  window.removeEventListener('mentor-ai:check-update', handleManualUpdateCheck);
  document.removeEventListener('visibilitychange', handleVisibilitySync);
  window.removeEventListener('mentor-ai:lesson-reminder-settings-changed', handleLessonReminderCheck);
  removeRouteGuard?.();
  navigator.serviceWorker?.removeEventListener('message', handleServiceWorkerMessage);
  stopUpdatePolling?.();
  if (readingPageSpeechTimer) clearInterval(readingPageSpeechTimer);
  if (dailySyncTimer) clearInterval(dailySyncTimer);
  if (lessonReminderTimer) clearInterval(lessonReminderTimer);
  window.removeEventListener('online', handleServerMaintenanceWakeup);
  window.removeEventListener('online', handleOnline);
  window.removeEventListener('offline', handleOffline);
});

function handleOnline() { appStore.setNetworkStatus(true); }
function handleLessonReminderCheck() { void checkLessonReminder().catch(() => undefined); }
function handleOffline() { appStore.setNetworkStatus(false); }

function handleUpdateAvailable() {
  void checkForAppUpdate().then((result) => {
    if (result) handleServerUpdateAvailable(result);
  });
}

function handleServerUpdateAvailable(result: AppUpdateCheckResult) {
  if (isReloadingForUpdate) {
    return;
  }

  if (pendingManifest?.version === result.manifest.version || activatedBackgroundManifest?.version === result.manifest.version) return;
  pendingManifest = result.manifest;

  if (isAppUpdateRouteAffected(result.manifest, route.path)) {
    appStore.setAvailableAppUpdate(result.manifest.version, result.notification?.message);
    showActivePageUpdatePrompt(result.manifest.version);
  } else {
    void installUpdateInBackground(result.manifest);
  }
}

function showActivePageUpdatePrompt(version: string) {
  dismissActiveUpdatePrompt?.();
  dismissActiveUpdatePrompt = Notify.create({
    type: 'info',
    icon: 'system_update_alt',
    message: 'This page has an update ready',
    caption: 'Update now, or open another page and Mentor AI will finish it in the background.',
    timeout: 0,
    position: 'bottom-right',
    actions: [{ label: 'OK', color: 'white', handler: () => void installUpdate(version) }],
  });
}

function handleInstallUpdateRequest() {
  const update = appStore.availableAppUpdate;

  if (update) {
    void installUpdate(update.version);
  }
}

async function handleManualUpdateCheck() {
  if (!navigator.onLine) {
    Notify.create({ type: 'warning', icon: 'wifi_off', message: 'Internet is required to update Mentor AI' });
    return;
  }
  appStore.setAppUpdateInstalling(true);
  try {
    const result = await checkForAppUpdate();
    if (result?.manifest) {
      handleServerUpdateAvailable(result);
      await installUpdate(result.manifest.version);
      return;
    }
    appStore.setAppUpdateInstalling(false);
    Notify.create({ type: 'positive', icon: 'check_circle', message: 'Mentor AI is up to date' });
  } catch {
    appStore.setAppUpdateInstalling(false);
    Notify.create({ type: 'negative', icon: 'cloud_off', message: 'Could not update Mentor AI', caption: 'Check the connection and try again.' });
  }
}

async function installUpdate(version: string) {
  if (isReloadingForUpdate) {
    return;
  }

  isReloadingForUpdate = true;
  dismissActiveUpdatePrompt?.();
  appStore.setAppUpdateInstalling(true);

  try {
    if (!appStore.isHydrated) await appStore.hydrate();
    window.dispatchEvent(new Event('mentor-ai:prepare-app-update'));
    const lessonProgress = await appStore.prepareForAppUpdate();

    rememberPendingAppUpdate({
      targetVersion: version,
      requestedAt: new Date().toISOString(),
      ...lessonProgress,
    });

    const activationResult = await activatePendingServiceWorkerUpdate();

    // controllerchange triggers the single shared reload handler. Avoid racing it
    // with a second location.replace(), which can leave some PWA browsers blank.
    if (activationResult !== 'controllerchange') {
      window.location.replace(createAppUpdateReloadUrl(window.location, version));
    }
  } catch {
    isReloadingForUpdate = false;
    appStore.setAppUpdateInstalling(false);
    Notify.create({ type: 'negative', icon: 'cloud_off', message: 'Could not install the update', caption: 'Your progress is safe. Check the connection and try again.' });
  }
}

async function installUpdateInBackground(manifest: AppUpdateCheckResult['manifest']) {
  if (isReloadingForUpdate || appStore.isAppUpdateRunningInBackground) return;
  appStore.setAppUpdateRunningInBackground(true);
  dismissActiveUpdatePrompt?.();

  try {
    const progress = await prepareUpdateProgress();
    rememberPendingAppUpdate({
      targetVersion: manifest.version,
      requestedAt: new Date().toISOString(),
      backgroundNotificationShown: true,
      reloadImmediately: false,
      ...progress,
    });
    activatedBackgroundManifest = manifest;
    pendingManifest = null;
    appStore.availableAppUpdate = null;

    const notification = await appStore.recordUpdateNotification(
      manifest.version,
      'A Mentor AI update is ready and will be applied safely when the app reloads.',
    );
    if (document.visibilityState !== 'visible') await showSystemUpdateNotification(notification);
    Notify.create({
      type: 'positive',
      icon: 'published_with_changes',
      message: 'Mentor AI update is ready',
      actions: [{ label: 'Update', color: 'white', handler: () => void installUpdate(manifest.version) }],
      timeout: 0,
      position: 'bottom-right',
    });
    if (document.visibilityState !== 'visible') await activateAndReloadBackgroundUpdate(route.fullPath);
  } catch {
    Notify.create({ type: 'negative', icon: 'cloud_off', message: 'Could not update Mentor AI in the background' });
  } finally {
    appStore.setAppUpdateRunningInBackground(false);
  }
}

async function prepareUpdateProgress() {
  if (!appStore.isHydrated) await appStore.hydrate();
  window.dispatchEvent(new Event('mentor-ai:prepare-app-update'));
  return appStore.prepareForAppUpdate();
}

function handleRouteChanged(to: RouteLocationNormalized, from: RouteLocationNormalized) {
  if (activatedBackgroundManifest) {
    void showRouteUpdateAndReload(to.fullPath, isAppUpdateRouteAffected(activatedBackgroundManifest, to.path));
    return;
  }
  if (!pendingManifest || to.fullPath === from.fullPath) return;
  if (isAppUpdateRouteAffected(pendingManifest, to.path)) {
    routeUpdateCancelled = false;
    isRouteUpdateInstalling.value = true;
    appStore.setAppUpdateInstalling(true);
    void installUpdateToRoute(pendingManifest.version, to.fullPath);
  } else {
    void installUpdateInBackground(pendingManifest);
  }
}

async function installUpdateToRoute(version: string, target: string) {
  try {
    const progress = await prepareUpdateProgress();
    rememberPendingAppUpdate({
      targetVersion: version,
      requestedAt: new Date().toISOString(),
      reloadImmediately: false,
      ...progress,
    });
    await activatePendingServiceWorkerUpdate();
    if (routeUpdateCancelled) {
      activatedBackgroundManifest = pendingManifest;
      pendingManifest = null;
      return;
    }
    reloadWithBackgroundUpdate(target);
  } catch {
    isRouteUpdateInstalling.value = false;
    appStore.setAppUpdateInstalling(false);
  }
}

async function showRouteUpdateAndReload(target: string, showLoader: boolean) {
  if (showLoader) {
    isRouteUpdateInstalling.value = true;
    appStore.setAppUpdateInstalling(true);
    await nextTick();
    await new Promise((resolve) => window.setTimeout(resolve, 80));
  }
  await activateAndReloadBackgroundUpdate(target);
}

async function activateAndReloadBackgroundUpdate(target: string) {
  try {
    await activatePendingServiceWorkerUpdate();
    reloadWithBackgroundUpdate(target);
  } catch {
    isRouteUpdateInstalling.value = false;
    appStore.setAppUpdateInstalling(false);
    Notify.create({ type: 'negative', icon: 'cloud_off', message: 'Could not apply the update', caption: 'Your progress is safe. Try again when the connection is stable.' });
  }
}

function reloadWithBackgroundUpdate(target: string) {
  if (!activatedBackgroundManifest && !pendingManifest) return;
  isReloadingForUpdate = true;
  const version = activatedBackgroundManifest?.version ?? pendingManifest?.version ?? 'new-version';
  const targetUrl = new URL(target, window.location.origin);
  window.location.replace(createAppUpdateReloadUrl(targetUrl as unknown as Location, version));
}

function leaveUpdatingPage() {
  routeUpdateCancelled = true;
  isRouteUpdateInstalling.value = false;
  appStore.setAppUpdateInstalling(false);
  router.back();
}

async function showCompletedUpdateNotification() {
  const pendingUpdate = consumePendingAppUpdate();

  if (!pendingUpdate) {
    return;
  }

  removeUpdateReloadParameters();

  if (!appStore.isHydrated) {
    await appStore.hydrate();
  }

  const restoredActiveLesson = Boolean(
    pendingUpdate.lessonSessionId
    && (
      appStore.session?.id === pendingUpdate.lessonSessionId
      || await appStore.resumePausedLesson(pendingUpdate.lessonSessionId)
    ),
  );

  if (pendingUpdate.backgroundNotificationShown) return;

  const installedVersion = process.env.APP_VERSION ?? pendingUpdate.targetVersion;
  const progressCaption = pendingUpdate.lessonTitle
    ? `${pendingUpdate.lessonTitle} · exercise ${pendingUpdate.exerciseNumber}/${pendingUpdate.exerciseCount} ${restoredActiveLesson ? 'restored' : 'saved'}.`
    : 'The latest application version is now active.';
  const notification = await appStore.recordUpdateNotification(
    installedVersion,
    `Mentor AI was updated. ${progressCaption}`,
  );

  if (document.visibilityState !== 'visible') {
    await showSystemUpdateNotification(notification);
  }
  Notify.create({
    type: 'positive',
    icon: 'check_circle',
    message: 'Mentor AI was updated',
    caption: progressCaption,
    timeout: 10000,
  });
}

function removeUpdateReloadParameters() {
  const url = new URL(window.location.href);
  url.searchParams.delete('app-update');
  url.searchParams.delete('cache-bust');
  window.history.replaceState(window.history.state, '', url);
}

function handleVisibilitySync() {
  if (document.visibilityState === 'visible') {
    void runDailyServerMaintenance();
  } else if (activatedBackgroundManifest) {
    reloadWithBackgroundUpdate(route.fullPath);
  }
}

function handleServiceWorkerMessage(event: MessageEvent) {
  if (event.data?.type === 'mentor-ai:lesson-reminder-snooze') {
    if (event.data.minutes === 10 || event.data.minutes === 30) void snoozeLessonReminder(event.data.minutes);
  }
  if (event.data?.type === 'mentor-ai:learning-sync-finished') {
    void runDailyServerMaintenance();
  }
}

async function handleServerMaintenanceWakeup() {
  void runDailyServerMaintenance();
}

async function runDailyServerMaintenance() {
  if (!navigator.onLine || document.visibilityState !== 'visible') return;
  if (!appStore.isHydrated) await appStore.hydrate();
  void syncLocalLessons().catch(() => undefined);
  await runServerMaintenance(async () => {
    const syncResults = await settleTasks<unknown>([
      () => appStore.refreshMyShiftActivity(false),
      () => appStore.refreshRemoteLearningState(),
      () => syncAllContentProgress(),
      () => syncContentEngagement(),
      () => syncLearningActivity(),
      () => syncApplicationTelemetry(),
      () => syncReadingTranscripts(),
      () => syncReadingPageSpeech(appStore.studentId),
      () => syncReaderVocabulary(appStore.studentId),
      () => syncMovieLearningReports(),
      () => fetchNewLessonCatalog(),
      () => syncPersonalBookCloud(),
      () => appStore.publishSessionHandoff(true),
      () => syncBookReadingAnalytics(appStore.studentId),
    ]);
    window.dispatchEvent(new Event('mentor-ai:daily-server-maintenance-finished'));
    if ([2, 3, 4, 6, 7, 8, 9, 13].some((index) => syncResults[index]?.status === 'rejected')
      || (await pendingLearningActivityCount()) > 0
      || (await (await mentorDb).count('reading-transcript-outbox')) > 0
      || (await (await mentorDb).count('vocabulary-practice-items')) > 0
      || (await pendingMovieLearningReportCount()) > 0) {
      throw new Error('Learning data remains queued for synchronization');
    }
  }, { scope: appStore.studentId }).catch(() => undefined);
}

</script>

<style scoped>
.app-update-overlay {
  position: fixed;
  inset: 0;
  z-index: 10000;
  display: grid;
  place-items: center;
  overflow: hidden;
  padding: 24px;
  isolation: isolate;
  background: var(--app-bg);
  color: var(--app-text);
  cursor: wait;
  touch-action: none;
  user-select: none;
}

.app-update-overlay__back {
  position: fixed;
  top: calc(env(safe-area-inset-top) + 12px);
  left: max(12px, env(safe-area-inset-left));
  z-index: 1;
  color: var(--app-primary);
}

.app-update-overlay__glow {
  position: absolute;
  inset: -30%;
  pointer-events: none;
  background:
    radial-gradient(ellipse at 25% 35%, rgba(20, 184, 166, 0.25), transparent 48%),
    radial-gradient(ellipse at 75% 65%, rgba(59, 130, 246, 0.2), transparent 48%),
    radial-gradient(ellipse at 55% 15%, rgba(139, 92, 246, 0.14), transparent 45%);
  animation: update-aurora 22s ease-in-out infinite alternate;
  will-change: transform;
}

.app-update-overlay__glow::before,
.app-update-overlay__glow::after {
  content: '';
  position: absolute;
  inset: 12%;
  border-radius: 50%;
  background: radial-gradient(ellipse, rgba(45, 212, 191, 0.2), transparent 65%);
  animation: update-aurora 16s ease-in-out -8s infinite alternate-reverse;
}

.app-update-overlay__glow::after {
  inset: 25% 5%;
  background: radial-gradient(ellipse, rgba(129, 140, 248, 0.18), transparent 65%);
  animation-duration: 29s;
  animation-delay: -14s;
}

.app-update-overlay__card {
  position: relative;
  width: min(100%, 420px);
  padding: 36px 28px 30px;
  border: 1px solid var(--app-border);
  border-radius: 28px;
  background: var(--app-surface);
  background: color-mix(in srgb, var(--app-surface) 88%, transparent);
  box-shadow: 0 28px 80px rgba(15, 23, 42, 0.16);
  text-align: center;
  backdrop-filter: blur(18px);
}

.app-update-overlay__spinner {
  position: relative;
  display: grid;
  width: 88px;
  height: 88px;
  margin: 0 auto 18px;
  place-items: center;
}

.app-update-overlay__icon { position: absolute; }

.app-update-overlay__eyebrow {
  margin-bottom: 6px;
  color: var(--app-primary);
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 0.16em;
  text-transform: uppercase;
}

.app-update-overlay h1 {
  margin: 0;
  color: var(--app-text);
  font-size: clamp(24px, 7vw, 32px);
  font-weight: 800;
  line-height: 1.15;
}

.app-update-overlay p {
  margin: 14px auto 22px;
  color: var(--app-muted);
  font-size: 16px;
  line-height: 1.55;
}

.app-update-overlay__notice {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 9px;
  min-height: 48px;
  padding: 10px 14px;
  border-radius: 16px;
  color: var(--app-primary);
  background: var(--app-surface-soft);
  font-size: 14px;
  font-weight: 700;
}

.update-overlay-enter-active,
.update-overlay-leave-active { transition: opacity 180ms ease; }
.update-overlay-enter-from,
.update-overlay-leave-to { opacity: 0; }

@keyframes update-aurora {
  0% { transform: translate3d(-5%, -3%, 0) rotate(-12deg) scale(1); }
  50% { transform: translate3d(5%, 4%, 0) rotate(8deg) scale(1.12); }
  100% { transform: translate3d(-2%, 6%, 0) rotate(24deg) scale(1.04); }
}

@media (prefers-reduced-motion: reduce) {
  .app-update-overlay__glow,
  .app-update-overlay__glow::before,
  .app-update-overlay__glow::after {
    animation: none;
    will-change: auto;
  }

  .app-update-overlay__spinner :deep(svg) { animation: none !important; }

  .update-overlay-enter-active,
  .update-overlay-leave-active { transition: none; }
}
</style>
