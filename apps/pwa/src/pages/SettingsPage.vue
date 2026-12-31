<template>
  <q-page class="settings-page settings-page--detail">
    <AppDetailLayout class="settings-shell">
      <template #header>
        <div class="settings-header">
          <q-btn
            class="app-back-button"
            color="primary"
            flat
            icon="arrow_back"
            round
            @click="returnToDashboard"
          >
            <q-tooltip>Back to learning</q-tooltip>
          </q-btn>
          <div>
            <p>Settings</p>
            <h1>Preferences</h1>
          </div>
        </div>
      </template>

      <section class="settings-section">
        <div class="settings-section__heading">
          <q-icon name="library_add" />
          <span>Local lessons</span>
        </div>
        <p>Import private speaking and written recall lessons on this device. Progress is saved locally and queued for synchronization. Model audio requires a separate download for offline use.</p>
        <input ref="lessonFileInput" type="file" accept="application/json,.json" hidden @change="importLocalLessons">
        <q-btn color="primary" label="Import local lessons" no-caps unelevated :loading="lessonImportBusy" @click="lessonFileInput?.click()" />
        <p v-if="lessonImportMessage" role="status">{{ lessonImportMessage }}</p>
        <p v-if="pendingLessonUploads" role="status">{{ pendingLessonUploads }} local lessons are waiting for cloud storage. Mentor AI will retry automatically while the app is open.</p>
      </section>

      <section class="settings-section">
        <div class="settings-section__heading"><q-icon name="notifications_active" /><span>Daily lesson reminder</span></div>
        <p>Reminder time follows your My Shift learning window or selected shift. Mentor AI gradually adjusts it for each shift based on when you start practicing and whether you snooze. One unusual day will not change the schedule. The notification offers a 10 or 30 minute snooze and asks the system to stay visible until dismissed. Mentor AI must remain open.</p>
        <q-toggle v-model="lessonReminderEnabled" label="Remind me to practice" @update:model-value="updateLessonReminder" />
        <p v-if="lessonReminderStatus" role="status">{{ lessonReminderStatus }}</p>
      </section>

      <section class="settings-section">
        <div class="settings-section__heading"><q-icon name="download" /><span>Lesson review</span></div>
        <p>Download your saved lesson results for a teacher review. Includes this device and your cloud results when available. The private file is downloaded here and excludes sign-in details.</p>
        <q-btn color="primary" label="Download lesson review" no-caps outline :loading="reviewExportBusy" @click="downloadLessonReview()" />
        <q-btn class="q-ml-sm" color="primary" label="View lesson review" no-caps flat :loading="reviewExportBusy" @click="downloadLessonReview(true)" />
        <details v-if="reviewExportText" open><summary>Private review details</summary><pre class="lesson-review-details" style="max-height: 320px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere">{{ reviewExportText }}</pre></details>
      </section>

      <section class="settings-section">
        <div class="settings-section__heading">
          <q-icon name="info" />
          <span>Versions</span>
        </div>
        <div class="version-grid">
          <div>
            <span>Application</span>
            <strong>{{ appVersion }}</strong>
          </div>
          <div>
            <span>Lessons</span>
            <strong>{{ lessonVersion }}</strong>
          </div>
          <div>
            <span>Available lessons</span>
            <strong>{{ lessonCount }}</strong>
          </div>
        </div>
        <p class="version-note">
          Updates are checked and installed automatically.
        </p>
      </section>

      <section class="settings-section">
        <div class="settings-section__heading">
          <q-icon name="schedule" />
          <span>Learning context</span>
        </div>
        <div class="voice-actions">
          <q-btn
            color="primary"
            :icon="myShiftConnected ? 'sync' : 'link'"
            :label="myShiftConnected ? 'Sync My Shift' : 'Connect My Shift'"
            no-caps
            unelevated
            :disable="!myShiftConfigured || myShiftBusy"
            :loading="myShiftBusy"
            @click="handleMyShiftAction"
          />
          <span>{{ myShiftStatus }}</span>
        </div>
        <div v-if="myShiftConnected" class="activity-signal">
          <span v-if="synchronizedShiftDisplay">
            {{ synchronizedShiftDisplay.isNext ? 'Next shift' : 'Current shift' }}
          </span>
          <span v-else>My Shift schedule</span>
          <strong>{{ synchronizedShiftDisplay ? shiftLabel(synchronizedShiftDisplay.shift) : 'Schedule unavailable' }}</strong>
          <small v-if="synchronizedShiftDisplay?.isNext">
            {{ formatDisplayDate(synchronizedShiftDisplay.date) }} · synchronized from My Shift
          </small>
          <small v-else-if="synchronizedShiftDisplay">Synchronized from My Shift · read-only</small>
          <small v-else>Tap Sync My Shift to load the current schedule.</small>
        </div>
        <q-select
          v-else
          v-model="selectedShift"
          :options="shiftOptions"
          emit-value
          map-options
          label="Current shift (manual)"
          outlined
          hint="Used only when My Shift synchronization is off."
          persistent-hint
          @update:model-value="saveShift"
        />
      </section>

      <section class="settings-section">
        <div class="settings-section__heading">
          <q-icon name="query_stats" />
          <span>Shift analytics</span>
        </div>
        <div class="activity-signal">
          <span>{{ activityMeta }}</span>
          <strong>{{ paceLabel }}</strong>
        </div>
        <div
          v-if="shiftTimingRows.length > 0"
          class="shift-timing-grid shift-timing-grid--settings"
        >
          <div
            v-for="item in shiftTimingRows"
            :key="item.label"
            class="shift-timing-item"
          >
            <span>{{ item.label }}</span>
            <strong>{{ item.value }}</strong>
          </div>
        </div>
      </section>

      <section class="settings-section">
        <div class="settings-section__heading">
          <q-icon name="record_voice_over" />
          <span>Voice</span>
        </div>
        <q-select v-model="hintVoice" label="Lesson hints" outlined dense emit-value map-options
          :options="hintVoices" @update:model-value="saveHintVoice" />

        <div class="voice-actions">
          <q-btn
            class="app-play-button"
            color="blue-7"
            icon="play_arrow"
            label="Test"
            no-caps
            unelevated
            :disable="!speechAvailable || voiceBusy"
            :loading="voiceBusy"
            @click="testVoice"
          />
          <span>{{ voiceStatus }}</span>
        </div>
      </section>
    </AppDetailLayout>
  </q-page>
</template>

<script setup lang="ts">
import { Notify } from 'quasar';
import { mentorDb } from 'src/services/indexed-db';
import { parseLocalLessonImport } from 'src/services/local-lesson-import';
import { pendingLocalLessonCount, saveImportedLessons, syncLocalLessons } from 'src/services/local-lesson-upload';
import { buildLessonReviewExport } from 'src/services/lesson-review-export';
import type { WorkShift } from '@mentor-ai/shared';
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import {
  getSpeechModelStatus,
  isSpeechSynthesisAvailable,
  subscribeToSpeechModelStatus,
} from 'src/services/speech-synthesis';
import {
  createCurrentActivitySuggestion,
  createShiftTimingRows,
  formatActivityMeta,
  formatPaceLabel,
  getSynchronizedShiftDisplay,
} from 'src/services/learning-context';
import { clearLastRoutePreference } from 'src/services/user-preferences';
import { lessonReminderSettings, saveLessonReminderSettings } from 'src/services/lesson-reminder';
import { playHint, readHintVoice, releaseHintVoice, saveHintVoice } from 'src/services/lesson-hint-voice';
import { useAppStore } from 'src/stores/app-store';
import { fetchAppConfiguration, fetchCloudLessonReview } from 'src/services/api-client';
import { formatDisplayDate } from 'src/services/date-format';
import AppDetailLayout from 'src/components/AppDetailLayout.vue';
import {
  beginMyShiftConnection,
  completeMyShiftConnection,
  isMyShiftConfigured,
  isMyShiftConnected,
} from 'src/services/my-shift';

const appStore = useAppStore();
const reminderSettings = lessonReminderSettings();
const lessonReminderEnabled = ref(reminderSettings.enabled);
const lessonReminderStatus = ref('');
async function updateLessonReminder() {
  if (lessonReminderEnabled.value && 'Notification' in window && Notification.permission !== 'granted') {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      lessonReminderEnabled.value = false;
      lessonReminderStatus.value = 'Allow notifications for Mentor AI in your browser and system settings to enable reminders.';
    }
  }
  saveLessonReminderSettings(lessonReminderEnabled.value);
}
const reviewExportBusy = ref(false);
const reviewExportText = ref('');
async function downloadLessonReview(display = false) {
  reviewExportBusy.value = true;
  try {
    await appStore.hydrate();
    const db = await mentorDb;
    const names = ['statistics', 'speech-results', 'sync-queue', 'learning-sessions', 'lessons'];
    const stores = Object.fromEntries(await Promise.all(names.map(async (name) => [name, await db.getAll(name)])));
    const review = buildLessonReviewExport(appStore.studentId, stores, new Date().toISOString());
    let cloud: unknown = null;
    let cloudError: string | null = null;
    try { cloud = await fetchCloudLessonReview(); }
    catch { cloudError = 'Cloud results unavailable; device records only.'; }
    const json = JSON.stringify({ ...review, cloud, cloudError }, null, 2);
    if (display) {
      reviewExportText.value = json;
      return;
    }
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `mentor-lesson-review-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch {
    Notify.create({ type: 'negative', message: 'Could not export lesson results. Please try again.' });
  } finally { reviewExportBusy.value = false; }
}
const appVersion = process.env.APP_VERSION ?? 'development';
const lessonVersion = ref('Checking…');
const lessonCount = ref('—');
const router = useRouter();
const lessonFileInput = ref<HTMLInputElement | null>(null);
const lessonImportBusy = ref(false);
const lessonImportMessage = ref('');
const pendingLessonUploads = ref(0);
async function refreshPendingLessonUploads() {
  pendingLessonUploads.value = await pendingLocalLessonCount();
}
async function importLocalLessons(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  lessonImportBusy.value = true;
  try {
    if (file.size > 1_000_000) throw new Error('Lesson file is too large.');
    const lessons = parseLocalLessonImport(await file.text());
    const { added, updated } = await saveImportedLessons(lessons);
    await refreshPendingLessonUploads();
    await appStore.refreshImportedLessons(lessons);
    window.dispatchEvent(new Event('mentor-ai:lesson-catalog-changed'));
    void syncLocalLessons(true).catch(() => undefined);
    lessonImportMessage.value = `${added} lessons added, ${updated} updated on this device. Open Speak to start.`;
    Notify.create({ type: 'positive', message: lessonImportMessage.value });
  } catch (error) {
    lessonImportMessage.value = error instanceof Error ? error.message : 'Import failed.';
    Notify.create({ type: 'negative', message: lessonImportMessage.value });
  } finally {
    lessonImportBusy.value = false;
    input.value = '';
  }
}

const selectedShift = ref<WorkShift>('unknown');
const myShiftConfigured = isMyShiftConfigured();
const myShiftConnected = ref(isMyShiftConnected());
const myShiftBusy = ref(false);
const myShiftMessage = ref('');
const speechAvailable = isSpeechSynthesisAvailable();
const voiceState = ref(getSpeechModelStatus());
const unsubscribeVoiceStatus = subscribeToSpeechModelStatus(() => {
  voiceState.value = getSpeechModelStatus();
});
const hintVoice = ref(readHintVoice());
const hintVoices = [
  { label: 'Kokoro · Bella (US)', value: 'bella' },
  { label: 'Original lesson voices', value: 'original' },
];
const voiceTestText = 'This is how your lesson hints will sound.';
const shiftOptions: Array<{ label: string; value: WorkShift }> = [
  { label: 'Unknown', value: 'unknown' },
  { label: 'First shift', value: 'first' },
  { label: 'Second shift', value: 'second' },
  { label: 'Third shift', value: 'third' },
  { label: 'Day off', value: 'off' },
];
const voiceBusy = computed(() =>
  ['loading', 'generating'].includes(voiceState.value.status),
);
const voiceStatus = computed(() => {
  if (!speechAvailable) {
    return 'Neural speech is not available in this browser.';
  }

  if (voiceState.value.status === 'loading') {
    return 'Connecting to the voice service…';
  }

  if (voiceState.value.status === 'generating') {
    return 'Preparing audio…';
  }

  if (voiceState.value.status === 'playing') {
    return 'Playing now.';
  }

  if (voiceState.value.status === 'ready') {
    return 'Ready.';
  }

  if (voiceState.value.status === 'error') {
    return 'The model could not load. Check the connection and try again.';
  }

  return hintVoice.value === 'bella'
    ? 'Free on this device. The first use downloads Kokoro.'
    : 'Uses the voices assigned to each exercise.';
});
const currentSuggestion = computed(() =>
  createCurrentActivitySuggestion(appStore.preferredWorkShift, appStore.activitySnapshots, new Date(), appStore.myShiftActivity),
);
const synchronizedShiftDisplay = computed(() => getSynchronizedShiftDisplay(appStore.myShiftActivity));
const myShiftStatus = computed(() => {
  if (myShiftMessage.value) return myShiftMessage.value;
  if (!myShiftConfigured) return 'Client ID must be configured before connecting.';
  if (appStore.myShiftSyncError) return appStore.myShiftSyncError;
  if (!myShiftConnected.value) return 'Use your My Shift account to share activity.';
  const synchronized = appStore.myShiftLastSyncAt
    ? ` Last synchronized ${formatDisplayDate(appStore.myShiftLastSyncAt)}.`
    : '';
  return `Connected. Schedule context is synchronized.${synchronized}`;
});
const activityMeta = computed(() => formatActivityMeta(currentSuggestion.value));
const paceLabel = computed(() => formatPaceLabel(currentSuggestion.value));
const shiftTimingRows = computed(() => createShiftTimingRows(currentSuggestion.value));

onMounted(async () => {
  window.addEventListener('mentor-ai:local-lessons-changed', refreshPendingLessonUploads);
  await refreshPendingLessonUploads();
  await finishMyShiftCallback();
  if (!appStore.isHydrated) {
    await appStore.hydrate();
  }

  selectedShift.value = appStore.preferredWorkShift;
  await loadVersions();
});

async function finishMyShiftCallback() {
  const code = typeof router.currentRoute.value.query.code === 'string' ? router.currentRoute.value.query.code : null;
  const state = typeof router.currentRoute.value.query.state === 'string' ? router.currentRoute.value.query.state : null;
  if (!code || !state) return;

  myShiftBusy.value = true;
  try {
    await completeMyShiftConnection(code, state);
    myShiftConnected.value = true;
    myShiftMessage.value = 'Connected successfully.';
    await router.replace({ name: 'settings' });
    await appStore.refreshMyShiftActivity();
  } catch (error) {
    myShiftMessage.value = error instanceof Error ? error.message : 'Connection failed.';
  } finally {
    myShiftBusy.value = false;
  }
}

async function handleMyShiftAction() {
  myShiftBusy.value = true;
  try {
    if (!myShiftConnected.value) {
      await beginMyShiftConnection();
      return;
    }
    await appStore.refreshMyShiftActivity();
    if (appStore.myShiftSyncError) {
      myShiftMessage.value = appStore.myShiftSyncError;
    } else if (synchronizedShiftDisplay.value) {
      myShiftMessage.value = `Schedule synchronized. ${synchronizedShiftDisplay.value.isNext ? 'Next' : 'Current'} shift: ${shiftLabel(synchronizedShiftDisplay.value.shift)}.`;
    } else {
      myShiftMessage.value = 'Connected, but My Shift did not return a current or upcoming work shift.';
    }
  } catch (error) {
    myShiftMessage.value = error instanceof Error ? error.message : 'My Shift request failed.';
  } finally {
    myShiftBusy.value = false;
  }
}

async function loadVersions() {
  try {
    const configuration = await fetchAppConfiguration();
    lessonVersion.value = configuration.lessonLibrary.updatedAt
      ? formatDisplayDate(configuration.lessonLibrary.updatedAt)
      : configuration.lessonLibrary.version;
    lessonCount.value = String(configuration.lessonLibrary.lessonCount);
  } catch {
    lessonVersion.value = 'Unavailable offline';
  }
}

onUnmounted(() => {
  window.removeEventListener('mentor-ai:local-lessons-changed', refreshPendingLessonUploads);
  unsubscribeVoiceStatus();
  releaseHintVoice();
});

function saveShift(value: WorkShift) {
  if (myShiftConnected.value) return;
  appStore.setPreferredWorkShift(value);
}

function shiftLabel(shift: WorkShift | null) {
  return shiftOptions.find((option) => option.value === shift)?.label ?? 'Unknown';
}

function testVoice() {
  void playHint(voiceTestText);
}

function returnToDashboard() {
  clearLastRoutePreference();
  void router.replace({ name: 'dashboard' });
}
</script>
