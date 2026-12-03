<template>
  <q-page class="audio-page category-theme--audio" :class="{ 'audio-page--detail': selectedAudio }">
    <AppDetailLayout class="audio-shell">
      <template #header>
        <header class="audio-header" :class="{ 'audio-header--detail': selectedAudio }">
          <q-btn
            v-if="selectedAudio"
            aria-label="Back to audio library"
            class="app-back-button"
            color="primary"
            flat
            icon="arrow_back"
            round
            @click="closeAudio"
          />
          <div>
            <p>{{ selectedAudio ? 'Podcast episode' : 'English audio library' }}</p>
            <h1>{{ selectedAudio?.title ?? 'Audio' }}</h1>
          </div>
        </header>
      </template>

      <template v-if="!selectedAudio" #navigation>
        <AudioLibraryTabs active-tab="podcasts" />
      </template>

      <section v-if="!selectedAudio" class="audio-library" aria-label="Podcasts library">
        <article
          v-for="item in audioLibrary"
          :key="item.id"
          class="audio-card"
          :class="{ 'content-library-card--completed': isAudioCompleted(item.id) }"
        >
          <button class="audio-card__main" type="button" @click="selectAudio(item)">
            <q-icon :name="isAudioCompleted(item.id) ? 'verified' : 'chevron_right'" />
            <span>
              <span v-if="isAudioCompleted(item.id)" class="content-library-card__completed-label"><q-icon name="check_circle" /> Completed</span>
              <strong>{{ item.title }}</strong>
              <small v-if="!isAudioCompleted(item.id)">{{ item.description }}</small>
            </span>
          </button>
          <div class="audio-card__meta">
            <span><q-icon name="school" /> {{ item.level }}</span>
            <span><q-icon name="schedule" /> {{ formatAudioDuration(item.durationSeconds) }}</span>
            <span><q-icon name="storage" /> {{ formatAudioSize(item.sizeBytes) }}</span>
            <q-btn v-if="!cachedUrls.has(item.sourceUrl)" :aria-label="`Save ${item.title} offline`" color="primary" flat icon="download_for_offline" round :disable="!isOnline" :loading="busyId === item.id" @click="downloadAudio(item)" />
          </div>
          <ContentMentorFeedback category="audio" :content-id="item.id" hide-select-after-feedback>
            <template v-if="cachedUrls.has(item.sourceUrl)" #action>
              <q-btn :aria-label="`Remove ${item.title} from offline storage`" color="negative" flat icon="delete_outline" round :loading="busyId === item.id" @click="removeAudio(item)" />
            </template>
          </ContentMentorFeedback>
        </article>
      </section>

      <article v-else class="audio-detail" aria-label="Audio lesson">
        <div class="audio-detail__summary">
          <div class="audio-detail__heading">
            <div class="audio-detail__icon"><q-icon name="headphones" /></div>
          </div>
          <p>{{ selectedAudio.description }}</p>
          <div class="audio-card__meta audio-detail__meta">
            <span><q-icon name="school" /> {{ selectedAudio.level }}</span>
            <span><q-icon name="schedule" /> {{ formatAudioDuration(selectedAudio.durationSeconds) }}</span>
            <span><q-icon name="storage" /> {{ formatAudioSize(selectedAudio.sizeBytes) }}</span>
            <span><q-icon :name="playbackIsOffline ? 'offline_pin' : 'cloud_queue'" /> {{ playbackIsOffline ? 'Available offline' : 'Streaming' }}</span>
          </div>
          <ContentMentorFeedback category="audio" :content-id="selectedAudio.id">
            <template v-if="cachedUrls.has(selectedAudio.sourceUrl)" #action>
              <q-btn :aria-label="`Remove ${selectedAudio.title} from offline storage`" color="negative" flat icon="delete_outline" round :loading="busyId === selectedAudio.id" @click="removeAudio(selectedAudio)" />
            </template>
          </ContentMentorFeedback>
        </div>

        <section class="audio-player" aria-label="Audio player">
          <audio ref="audioElement" :src="playbackUrl" controls preload="metadata" @loadedmetadata="restoreAudioProgress" @ended="handleEnded" @pause="handlePause" @play="handlePlay" @seeking="handleSeeking" @timeupdate="saveProgress" />
          <div class="audio-player__actions">
            <a :href="selectedAudio.articleUrl" target="_blank" rel="noopener">Transcript and source <q-icon name="open_in_new" /></a>
          </div>
        </section>
        <div v-if="!cachedUrls.has(selectedAudio.sourceUrl)" class="audio-detail__offline-action">
          <q-btn color="primary" icon="download_for_offline" label="Save offline" no-caps :disable="!isOnline" :loading="busyId === selectedAudio.id" @click="downloadAudio(selectedAudio)" />
        </div>
      </article>

      <p class="audio-credit">Audio and program descriptions: VOA Learning English, public domain. Offline copies stay on this device.</p>

      <template v-if="selectedAudio" #controls>
        <AppAudioDock
          :current-time="currentTime"
          :duration="duration"
          :fallback-duration="selectedAudio.durationSeconds"
          :playback-rate="playbackRate"
          :playing="isPlaying"
          :repeat="repeatEnabled"
          :speed-preference-key="`audio:${selectedAudio.id}`"
          show-repeat
          @seek="seek"
          @toggle-playback="togglePlayback"
          @update:playback-rate="setPlaybackRate"
          @update:repeat="setRepeat"
        />
      </template>
    </AppDetailLayout>
  </q-page>
</template>

<script setup lang="ts">
import { Notify } from 'quasar';
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { audioLibrary, deleteOfflineAudio, formatAudioDuration, formatAudioSize, getCachedAudioUrls, resolveAudioPlaybackUrl, saveAudioOffline, type LibraryAudio } from 'src/services/audio-library';
import { forgetOfflineLesson, markOfflineLessonOpened, registerOfflineAudio } from 'src/services/offline-library';
import { confirmOfflineRemoval } from 'src/services/offline-removal-confirmation';
import ContentMentorFeedback from 'src/components/ContentMentorFeedback.vue';
import AppDetailLayout from 'src/components/AppDetailLayout.vue';
import { loadContentEngagementSummaries, recordContentEngagement, type ContentEngagementSummary } from 'src/services/content-engagement';
import { useAppStore } from 'src/stores/app-store';
import { configurePlaybackAudioSession, useRecoveringMediaPlayPause } from 'src/services/audio-session';
import AppAudioDock from 'src/components/AppAudioDock.vue';
import AudioLibraryTabs from 'src/components/AudioLibraryTabs.vue';
import { ActiveLearningTimer } from 'src/services/learning-activity';
import { resolveAudioResumePosition } from 'src/services/audio-resume';
import { replayCompletedAudio } from 'src/services/audio-repeat';
import { loadAllContentProgress, loadContentProgress, saveContentProgress } from 'src/services/content-progress';
import { isAudioPlaybackCompleted } from 'src/services/audio-completion';

const appStore = useAppStore();
const listeningTimer = new ActiveLearningTimer({ studentId: () => appStore.studentId, kind: 'audio', contentId: () => selectedAudio.value?.id ?? 'audio' });
const audioElement = ref<HTMLAudioElement | null>(null);
const selectedAudio = ref<LibraryAudio | null>(null);
const cachedUrls = ref<Set<string>>(new Set());
const busyId = ref<string | null>(null);
const automaticDownloads = new Set<string>();
const playbackUrl = ref('');
const playbackIsOffline = ref(false);
const playbackRate = ref(1);
const repeatEnabled = ref(false);
let audioProgressReady = false;
const isPlaying = ref(false);
const currentTime = ref(0);
const duration = ref(0);
const isOnline = ref(navigator.onLine);
const engagementSummaries = ref(new Map<string, ContentEngagementSummary>());
const completedAudioIds = ref(new Set<string>());
let playbackCycleActive = false;
let playbackCycleStart = 0;
let playbackCycleHadForwardSeek = false;
let playbackCycleFinished = false;
let lastObservedPlaybackPosition = 0;
let lastProgressSave = 0;

async function refreshCachedAudio() { cachedUrls.value = await getCachedAudioUrls(); }

onMounted(async () => {
  configurePlaybackAudioSession();
  cachedUrls.value = await getCachedAudioUrls();
  window.addEventListener('mentor-ai:offline-library-changed', refreshCachedAudio);
  window.addEventListener('online', updateOnlineState);
  window.addEventListener('offline', updateOnlineState);
  configureMediaSession();
  await refreshAudioCompletion();
  const requestedAudioId = new URLSearchParams(window.location.search).get('audio');
  const requestedAudio = audioLibrary.find((item) => item.id === requestedAudioId);
  if (requestedAudio) await selectAudio(requestedAudio);
});

onBeforeUnmount(() => {
  persistSyncedProgress(false, true);
  void listeningTimer.stop();
  window.removeEventListener('mentor-ai:offline-library-changed', refreshCachedAudio);
  window.removeEventListener('online', updateOnlineState);
  window.removeEventListener('offline', updateOnlineState);
});

async function selectAudio(item: LibraryAudio) {
  if (selectedAudio.value) closeAudio();
  audioProgressReady = false;
  selectedAudio.value = item;
  markOfflineLessonOpened(item.id, 'audio');
  const playback = await resolveAudioPlaybackUrl(item);
  if (selectedAudio.value?.id !== item.id) return;
  playbackUrl.value = playback.url;
  playbackIsOffline.value = playback.offline;
  if (playback.offline && !cachedUrls.value.has(item.sourceUrl)) {
    cachedUrls.value = new Set([...cachedUrls.value, item.sourceUrl]);
    registerOfflineAudio(item);
  }
  repeatEnabled.value = readRepeatPreference(item.id);
  await nextTick();
  const player = audioElement.value;
  if (!player) return;
  player.playbackRate = playbackRate.value;
  if (player.readyState >= 1) await restoreAudioProgress();
  updateMediaMetadata(item);
}

async function restoreAudioProgress() {
  const item = selectedAudio.value;
  const player = audioElement.value;
  if (!item || !player || audioProgressReady) return;
  const progress = await loadContentProgress('audio', item.id);
  if (selectedAudio.value?.id !== item.id || audioElement.value !== player || audioProgressReady) return;
  duration.value = Number.isFinite(player.duration) ? player.duration : item.durationSeconds;
  player.currentTime = resolveAudioResumePosition(progress?.position ?? readProgress(item.id), duration.value);
  currentTime.value = player.currentTime;
  audioProgressReady = true;
}

function closeAudio() {
  persistSyncedProgress(false, true);
  void listeningTimer.stop();
  audioElement.value?.pause();
  selectedAudio.value = null;
  playbackUrl.value = '';
  isPlaying.value = false;
  currentTime.value = 0;
  duration.value = 0;
  playbackCycleActive = false;
  playbackCycleFinished = false;
}

async function downloadAudio(item: LibraryAudio) {
  busyId.value = item.id;
  try {
    await saveAudioOffline(item);
    registerOfflineAudio(item);
    cachedUrls.value = await getCachedAudioUrls();
    Notify.create({ type: 'positive', icon: 'offline_pin', message: `${item.title} is available offline.` });
  } catch {
    Notify.create({ type: 'negative', icon: 'cloud_off', message: 'Could not save this audio.', caption: 'Check the connection and available storage.' });
  } finally { busyId.value = null; }
}

async function savePlayedAudio(item: LibraryAudio) {
  if (!navigator.onLine || cachedUrls.value.has(item.sourceUrl) || automaticDownloads.has(item.id)) return;
  automaticDownloads.add(item.id);
  try {
    await saveAudioOffline(item);
    registerOfflineAudio(item);
    cachedUrls.value = new Set([...cachedUrls.value, item.sourceUrl]);
    if (selectedAudio.value?.id === item.id) playbackIsOffline.value = true;
  } catch {
    // Playback continues streaming; another play can retry the download.
  } finally {
    automaticDownloads.delete(item.id);
  }
}

async function removeAudio(item: LibraryAudio) {
  if (!(await confirmOfflineRemoval(item.title))) return;
  busyId.value = item.id;
  await deleteOfflineAudio(item);
  forgetOfflineLesson(item.id, 'audio');
  cachedUrls.value = await getCachedAudioUrls();
  busyId.value = null;
  Notify.create({ type: 'positive', message: `${item.title} removed from this device.` });
}

function setPlaybackRate(rate: number) { playbackRate.value = rate; if (audioElement.value) audioElement.value.playbackRate = rate; }
async function togglePlayback() { const player = audioElement.value; if (!player) return; if (player.paused) { try { await player.play(); } catch { Notify.create({ type: 'negative', message: 'Tap play again to start this audio.' }); } } else player.pause(); }
function seek(value: number | null) { if (audioElement.value && value !== null) audioElement.value.currentTime = value; }
function setRepeat(value: boolean) { repeatEnabled.value = value; saveRepeatPreference(); }
function saveRepeatPreference() { const item = selectedAudio.value; if (item) localStorage.setItem(`mentor-ai:audio-repeat:${item.id}`, String(repeatEnabled.value)); }
function readRepeatPreference(id: string) { return localStorage.getItem(`mentor-ai:audio-repeat:${id}`) === 'true'; }
function saveProgress() {
  const player = audioElement.value;
  const item = selectedAudio.value;
  if (!player || !item || !audioProgressReady || !Number.isFinite(player.currentTime)) return;
  currentTime.value = player.currentTime;
  duration.value = Number.isFinite(player.duration) ? player.duration : item.durationSeconds;
  localStorage.setItem(`mentor-ai:audio-progress:${item.id}`, String(Math.floor(player.currentTime)));
  persistSyncedProgress();
  observePlaybackCycle(player);
  void listeningTimer.checkpoint();
  if ('mediaSession' in navigator && Number.isFinite(player.duration) && player.duration > 0) navigator.mediaSession.setPositionState({ duration: player.duration, playbackRate: player.playbackRate, position: Math.min(player.currentTime, player.duration) });
}
function persistSyncedProgress(completed = false, force = false) {
  const player = audioElement.value;
  const item = selectedAudio.value;
  if (!player || !item || !audioProgressReady || !Number.isFinite(player.currentTime)) return;
  const now = Date.now();
  if (!completed && !force && now - lastProgressSave < 5_000) return;
  lastProgressSave = now;
  const resolvedDuration = Number.isFinite(player.duration) && player.duration > 0 ? player.duration : item.durationSeconds;
  void saveContentProgress({
    studentId: appStore.studentId,
    category: 'audio',
    contentId: item.id,
    position: completed ? resolvedDuration : player.currentTime,
    furthestPosition: completed ? resolvedDuration : player.currentTime,
    duration: resolvedDuration,
    completed,
    updatedAt: new Date(now).toISOString(),
  });
}
function readProgress(id: string) { const saved = Number(localStorage.getItem(`mentor-ai:audio-progress:${id}`)); return Number.isFinite(saved) && saved > 0 ? saved : 0; }
function handlePlay() {
  configurePlaybackAudioSession();
  isPlaying.value = true;
  if (selectedAudio.value) {
    markOfflineLessonOpened(selectedAudio.value.id, 'audio');
    void savePlayedAudio(selectedAudio.value);
  }
  setMediaSessionPlaybackState('playing');
  listeningTimer.start();
  if (playbackCycleActive || !selectedAudio.value) return;
  playbackCycleActive = true;
  playbackCycleStart = audioElement.value?.currentTime ?? 0;
  lastObservedPlaybackPosition = playbackCycleStart;
  playbackCycleHadForwardSeek = false;
  playbackCycleFinished = false;
  void recordAudioEngagement('started');
}
function handlePause() {
  persistSyncedProgress(false, true);
  void listeningTimer.stop();
  isPlaying.value = false;
  setMediaSessionPlaybackState('paused');
}
function handleSeeking() {
  const position = audioElement.value?.currentTime ?? 0;
  if (position > lastObservedPlaybackPosition + 2) playbackCycleHadForwardSeek = true;
}
function observePlaybackCycle(player: HTMLAudioElement) {
  if (playbackCycleFinished && player.currentTime < 2) {
    playbackCycleActive = false;
    handlePlay();
  }
  lastObservedPlaybackPosition = player.currentTime;
  if (Number.isFinite(player.duration) && player.duration > 0 && player.currentTime >= player.duration - 1) completePlaybackCycle();
}
function completePlaybackCycle() {
  if (!playbackCycleActive || playbackCycleFinished) return;
  playbackCycleFinished = true;
  if (selectedAudio.value) completedAudioIds.value = new Set([...completedAudioIds.value, selectedAudio.value.id]);
  persistSyncedProgress(true, true);
  void recordAudioEngagement('finished');
  if (playbackCycleStart <= 2 && !playbackCycleHadForwardSeek) void recordAudioEngagement('full-play');
}
function isAudioCompleted(id: string) {
  return isAudioPlaybackCompleted(
    completedAudioIds.value.has(id) ? { completed: true } : undefined,
    engagementSummaries.value.get(id),
  );
}
async function refreshAudioCompletion() {
  const [summaries, progress] = await Promise.all([
    loadContentEngagementSummaries('audio'),
    loadAllContentProgress(),
  ]);
  engagementSummaries.value = summaries;
  completedAudioIds.value = new Set(
    progress
      .filter((item) => item.category === 'audio' && item.completed)
      .map((item) => item.contentId),
  );
}
function handleEnded() {
  const item = selectedAudio.value;
  completePlaybackCycle();
  if (item) localStorage.removeItem(`mentor-ai:audio-progress:${item.id}`);
  persistSyncedProgress(true, true);
  isPlaying.value = false;
  if (repeatEnabled.value && audioElement.value) {
    void replayCompletedAudio(audioElement.value).catch(() => {
      Notify.create({ type: 'negative', message: 'Tap play again to repeat this audio.' });
    });
  }
}
function recordAudioEngagement(type: 'started' | 'finished' | 'full-play') {
  if (!selectedAudio.value) return Promise.resolve();
  return recordContentEngagement({
    studentId: appStore.studentId,
    category: 'audio',
    contentId: selectedAudio.value.id,
    type,
  }).then(refreshAudioCompletion);
}
function configureMediaSession() {
  if (!('mediaSession' in navigator)) return;
  const usesNativeIosControls = useRecoveringMediaPlayPause(navigator.mediaSession, () => audioElement.value);
  if (usesNativeIosControls) return;
  navigator.mediaSession.setActionHandler('seekbackward', (details) => seekBy(-(details.seekOffset ?? 15)));
  navigator.mediaSession.setActionHandler('seekforward', (details) => seekBy(details.seekOffset ?? 15));
}
function setMediaSessionPlaybackState(state: 'none' | 'paused' | 'playing') {
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = state;
}
function updateMediaMetadata(item: LibraryAudio) { if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: item.title, artist: 'VOA Learning English', album: 'Mentor AI · Audio' }); }
function seekBy(seconds: number) { const player = audioElement.value; if (player) player.currentTime = Math.max(0, Math.min(player.duration || Number.MAX_SAFE_INTEGER, player.currentTime + seconds)); }
function updateOnlineState() { isOnline.value = navigator.onLine; }
</script>
