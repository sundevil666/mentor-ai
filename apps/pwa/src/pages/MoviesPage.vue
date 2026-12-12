<template>
  <q-page class="movies-learning-page" :class="{ 'movies-learning-page--discuss': activeTab === 'discuss', 'movies-learning-page--report': activeTab === 'report' }">
    <section class="movies-learning-shell">
      <header class="movies-learning-header">
        <p>Learning from films</p>
        <h1>Movies</h1>
      </header>

      <section class="movies-learning-workspace">
        <q-tabs v-model="activeTab" vertical class="movies-learning-tabs" active-color="primary" indicator-color="primary" no-caps>
          <q-tab name="discuss" icon="chat" label="Discuss" />
          <q-tab name="memory" icon="psychology" label="Memory" />
          <q-tab name="report" icon="assignment_turned_in" label="Send report">
            <q-badge v-if="pendingCount" color="deep-orange-7" floating>{{ pendingCount }}</q-badge>
          </q-tab>
        </q-tabs>

        <q-tab-panels v-model="activeTab" animated class="movies-learning-panels">
        <q-tab-panel name="discuss">
          <section class="movie-chat-layout">
            <q-card flat bordered class="movies-learning-card movie-chat-card" :style="{ '--movie-chat-font-size': `${chatFontSize}px` }">
              <q-card-section class="movie-chat-heading">
                <div><div class="text-h6">Film chat</div><span>Messages stay locally. Only recent context is sent for each answer.</span></div>
                <div class="movie-chat-conversations">
                  <q-select class="movie-chat-conversation-select" :model-value="selectedChatId" :options="chatOptions" dense outlined emit-value map-options label="Conversation" aria-label="Film chat conversation" :disable="chatSending || chatSaving || chatSwitching" @update:model-value="selectChat">
                    <q-tooltip>Conversations are stored on this device. Dates show when each was created.</q-tooltip>
                  </q-select>
                  <q-btn color="primary" outline no-caps icon="add" label="New chat" :disable="chatSending || chatSaving || chatSwitching" @click="startNewChat" />
                </div>
                <div class="movie-chat-heading__actions">
                  <q-select v-model="selectedChatModel" class="movie-chat-model-select" dense outlined emit-value map-options :options="chatModelOptions" label="Model" aria-label="Movie chat model" :disable="chatSending">
                    <q-tooltip>Standard API price in USD per 1 million input / output tokens. Actual cost depends on usage.</q-tooltip>
                  </q-select>
                  <span class="movie-chat-model-status" :class="`movie-chat-model-status--${modelCheckStatus}`" role="status" aria-live="polite">
                    <q-spinner v-if="modelCheckStatus === 'checking'" size="16px" />
                    <q-icon v-else :name="modelCheckStatus === 'verified' ? 'verified' : 'error_outline'" size="18px" />
                    {{ modelCheckStatus === 'checking' ? `Checking ${selectedChatModel} with OpenAI…` : modelCheckStatus === 'verified' ? `${confirmedChatModel} confirmed by OpenAI` : modelCheckError }}
                  </span>
                  <div class="movie-chat-font-controls" role="group" aria-label="Chat text size">
                    <q-btn flat round dense icon="text_decrease" aria-label="Decrease chat text size" :disable="chatFontSize <= minimumChatFontSize" @click="changeChatFontSize(-chatFontSizeStep)">
                      <q-tooltip>Smaller text</q-tooltip>
                    </q-btn>
                    <q-btn flat round dense icon="text_increase" aria-label="Increase chat text size" :disable="chatFontSize >= maximumChatFontSize" @click="changeChatFontSize(chatFontSizeStep)">
                      <q-tooltip>Larger text</q-tooltip>
                    </q-btn>
                  </div>
                  <q-icon :name="appStore.isOnline ? 'wifi' : 'wifi_off'" :color="appStore.isOnline ? 'positive' : 'negative'" size="22px" />
                </div>
              </q-card-section>
              <div ref="chatScroll" class="movie-chat-messages" aria-live="polite" @scroll.passive="rememberChatScrollPosition">
                <article v-for="message in chatMessages" :key="message.id" class="movie-chat-message" :class="`movie-chat-message--${message.role}`">
                  <strong>{{ message.role === 'user' ? 'You' : 'Movie coach' }}</strong>
                  <div class="movie-chat-message__content">
                    <template v-for="(segment, segmentIndex) in parseMovieChatContent(message.content)" :key="segmentIndex">
                      <p v-if="segment.type === 'text'">{{ segment.content }}</p>
                      <section v-else class="movie-chat-code-block">
                        <header>
                          <span>{{ segment.language || 'Text' }}</span>
                          <q-btn flat dense no-caps icon="content_copy" label="Copy" aria-label="Copy block contents" @click="copyChatBlock(segment.content)" />
                        </header>
                        <pre><code>{{ segment.content }}</code></pre>
                      </section>
                    </template>
                  </div>
                </article>
                <div v-if="!chatMessages.length" class="movies-learning-empty movie-chat-empty">
                  <q-icon name="forum" size="42px" />
                  <strong>Start with a film, mood or learning goal</strong>
                  <span>The coach can recommend films, discuss difficult scenes and prepare the final report.</span>
                </div>
                <div v-if="chatSending" class="movie-chat-thinking"><q-spinner-dots color="primary" size="32px" /> Movie coach is thinking…</div>
                <div v-else-if="hasUnansweredMessage" class="movie-chat-retry">
                  <span>{{ chatError || 'The coach did not answer this message.' }}</span>
                  <q-btn color="primary" flat no-caps icon="refresh" label="Retry unanswered message" :disable="!appStore.isOnline" @click="retryUnansweredMessage" />
                </div>
              </div>
              <q-card-section class="movie-chat-composer">
                <q-input v-model="chatDraft" outlined autogrow label="Message" maxlength="4000" :disable="chatSending" @keydown.enter.exact.prevent="submitChatMessage" />
                <q-btn flat round icon="download" aria-label="Export chat" :disable="!chatMessages.length" @click="exportChat">
                  <q-tooltip>Download conversation to share</q-tooltip>
                </q-btn>
                <q-btn color="primary" round icon="send" aria-label="Send message" :disable="!canSendChat" :loading="chatSending" @click="submitChatMessage" />
              </q-card-section>
            </q-card>
          </section>
        </q-tab-panel>

        <q-tab-panel name="memory">
          <section class="movie-memory-layout">
            <q-card flat bordered class="movies-learning-card">
              <q-card-section>
                <div class="text-h6">Coach context</div>
                <p class="text-body2 text-grey-7">The stable instruction used for every film conversation.</p>
              </q-card-section>
              <q-card-section class="movie-memory-fields">
                <q-input v-model="coachPrompt" class="movie-coach-prompt-input" outlined type="textarea" label="Coach prompt" hint="This is the main instruction the movie chat always follows." :maxlength="maximumMovieCoachPromptCharacters" counter />
                <div class="movie-memory-actions">
                  <span>Saved on this device and used as the primary instruction for every film-chat request.</span>
                  <q-btn color="primary" no-caps icon="save" label="Save coach prompt" @click="persistCoachPrompt" />
                </div>
                <q-input v-model="userMemory" class="movie-user-memory-input" outlined type="textarea" label="My additional context" hint="This context is placed at the beginning of every film conversation." :maxlength="maximumMovieChatUserMemoryCharacters" counter />
                <div class="movie-memory-actions">
                  <span>Saved on this device and used as the conversation’s starting context.</span>
                  <q-btn color="primary" no-caps icon="save" label="Save my context" @click="persistUserMemory" />
                </div>
              </q-card-section>
            </q-card>

            <q-card flat bordered class="movies-learning-card">
              <q-card-section>
                <div class="text-h6">Learning memory</div>
                <p class="text-body2 text-grey-7">Built from local reports first, then merged with synchronized reports from the database.</p>
              </q-card-section>
              <q-card-section class="movie-memory-fields">
                <q-input :model-value="movieMemory" class="movie-learning-memory-input" outlined readonly type="textarea" label="Shared film context" />
                <span class="movie-memory-status">{{ reports.length }} reports in context · {{ pendingCount }} waiting for database</span>
              </q-card-section>
            </q-card>
          </section>
        </q-tab-panel>

        <q-tab-panel name="report">
          <section class="movies-learning-grid">
            <q-card flat bordered class="movies-learning-card">
              <q-card-section>
                <div class="text-h6">Send the final report</div>
                <p class="text-body2 text-grey-7">Paste the report from the chat. It is saved on this device first, even when the database is unavailable.</p>
              </q-card-section>
              <q-form class="movies-learning-form" @submit.prevent="saveReport">
                <q-input v-model="movieTitle" dense outlined label="Film or episode" maxlength="160" counter />
                <q-input v-model="watchedAt" dense outlined label="Date watched" type="date" />
                <q-input v-model="reportText" class="movie-report-input" outlined type="textarea" label="ChatGPT learning report" hint="Include difficult listening, useful phrases, weak vocabulary and suggested practice." maxlength="20000" counter />
                <q-btn color="primary" icon="save" label="Save report" no-caps type="submit" :disable="!canSave" :loading="saving" />
              </q-form>
            </q-card>

            <section class="movies-learning-history-column">
              <div class="movies-learning-history__heading">
                <div><span>Report status</span><small>{{ reports.length }} reports · {{ pendingCount }} waiting</small></div>
                <q-btn flat round icon="sync" :disable="!pendingCount || !appStore.isOnline" :loading="syncing" @click="retrySync()"><q-tooltip>Upload waiting reports</q-tooltip></q-btn>
              </div>
              <div ref="reportListScroll" class="movies-learning-history">
                <q-card
                  v-for="report in paginatedReports"
                  :key="report.id"
                  flat
                  bordered
                  class="movie-report-card movie-report-card--summary"
                  role="button"
                  tabindex="0"
                  @click="selectedReport = report"
                  @keyup.enter="selectedReport = report"
                  @keyup.space.prevent="selectedReport = report"
                >
                  <q-card-section>
                    <strong>{{ report.movieTitle }}</strong>
                    <p>{{ report.report }}</p>
                  </q-card-section>
                </q-card>
                <div v-if="!reports.length" class="movies-learning-empty"><q-icon name="movie" size="42px" /><strong>No film reports yet</strong><span>Your first saved report will appear here.</span></div>
              </div>
              <nav v-if="totalReportPages > 1" class="movie-report-pagination" aria-label="Film report pages">
                <q-btn
                  v-for="page in visibleReportPages"
                  :key="page"
                  :aria-label="`Open report page ${page}`"
                  :color="page === reportPage ? 'primary' : undefined"
                  :flat="page !== reportPage"
                  :outline="page === reportPage"
                  dense
                  round
                  :label="String(page)"
                  @click="openReportPage(page)"
                />
              </nav>
            </section>
          </section>
        </q-tab-panel>
        </q-tab-panels>
      </section>
    </section>

    <q-dialog v-model="reportDialogOpen">
      <q-card v-if="selectedReport" class="movie-report-dialog">
        <q-card-section class="movie-report-dialog__heading">
          <div class="movie-report-card__identity">
            <strong>{{ selectedReport.movieTitle }}</strong>
            <span class="movie-report-card__date"><q-icon name="event" />{{ formatMovieDate(selectedReport.watchedAt) }}</span>
          </div>
          <q-btn v-close-popup flat round icon="close" aria-label="Close film report" />
        </q-card-section>
        <q-separator />
        <q-card-section class="movie-report-dialog__content">
          <span class="movie-report-status" :class="selectedReport.synchronizedAt ? 'movie-report-status--saved' : 'movie-report-status--waiting'">
            <q-icon :name="selectedReport.synchronizedAt ? 'cloud_done' : 'cloud_off'" />
            {{ selectedReport.synchronizedAt ? 'Saved' : 'Waiting to send' }}
          </span>
          <p>{{ selectedReport.report }}</p>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn
            :aria-label="`Delete ${selectedReport.movieTitle}`"
            color="negative"
            flat
            icon="delete_outline"
            label="Delete report"
            no-caps
            :loading="deletingReportId === selectedReport.id"
            @click="confirmDeleteReport(selectedReport)"
          />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </q-page>
</template>

<script setup lang="ts">
import type { MovieLearningReport } from '@mentor-ai/shared';
import { defaultMovieChatModel, isMovieChatModel, movieChatModels } from '@mentor-ai/shared';
import { copyToClipboard, Dialog, Notify } from 'quasar';
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useAppStore } from 'src/stores/app-store';
import { appendMovieChatMessage, createMovieChat, loadMovieChatMessages, loadMovieChats, loadMovieChatUserMemory, loadMovieCoachPrompt, saveMovieChatUserMemory, saveMovieCoachPrompt, sendMovieChatMessage, type LocalMovieChat, type LocalMovieChatMessage } from 'src/services/movie-chat';
import { buildMovieChatMemory, maximumMovieChatUserMemoryCharacters, maximumMovieCoachPromptCharacters } from 'src/services/movie-chat-memory';
import { parseMovieChatContent } from 'src/services/movie-chat-content';
import { deleteMovieLearningReport, loadMovieLearningReports, pendingMovieLearningReportCount, refreshMovieLearningReportsFromCloud, saveMovieLearningReport, syncMovieLearningReports } from 'src/services/movie-learning-reports';
import { visibleMovieReportPages } from 'src/services/movie-report-pagination';
import { verifyMovieChatModel } from 'src/services/api-client';

const appStore = useAppStore();
type MovieLearningTab = 'discuss' | 'memory' | 'report';
type ChatScrollBehavior = 'auto' | 'smooth';
const movieLearningTabStorageKey = 'mentor-ai:movie-learning-tab:v1';
const movieChatFontSizeStorageKey = 'mentor-ai:movie-chat-font-size:v1';
const movieChatScrollPositionStorageKey = 'mentor-ai:movie-chat-scroll-position:v1';
const movieChatModelStorageKey = 'mentor-ai:movie-chat-model:v1';
const selectedMovieChatStorageKey = 'mentor-ai:selected-movie-chat:v1';
const chatModelOptions = movieChatModels.map((model) => ({
  value: model.id,
  label: `${model.id} · $${model.inputPrice.toFixed(2)} in / $${model.outputPrice.toFixed(2)} out`,
}));
const minimumChatFontSize = 14;
const maximumChatFontSize = 22;
const chatFontSizeStep = 2;
const movieLearningTabs: MovieLearningTab[] = ['discuss', 'memory', 'report'];
const storedMovieLearningTab = typeof localStorage === 'undefined' ? null : localStorage.getItem(movieLearningTabStorageKey);
const storedMovieChatFontSizeValue = typeof localStorage === 'undefined' ? null : localStorage.getItem(movieChatFontSizeStorageKey);
const storedMovieChatFontSize = storedMovieChatFontSizeValue === null ? Number.NaN : Number(storedMovieChatFontSizeValue);
const activeTab = ref<MovieLearningTab>(movieLearningTabs.includes(storedMovieLearningTab as MovieLearningTab) ? storedMovieLearningTab as MovieLearningTab : 'discuss');
const chatFontSize = ref(Number.isFinite(storedMovieChatFontSize)
  ? Math.min(maximumChatFontSize, Math.max(minimumChatFontSize, storedMovieChatFontSize))
  : 16);
const storedChatModel = typeof localStorage === 'undefined' ? null : localStorage.getItem(movieChatModelStorageKey);
const selectedChatModel = ref(isMovieChatModel(storedChatModel) ? storedChatModel : defaultMovieChatModel);
const confirmedChatModel = ref('');
const modelCheckStatus = ref<'checking' | 'verified' | 'error'>('checking');
const modelCheckError = ref('');
let modelCheckSequence = 0;
const chatDraft = ref('');
const chatDrafts = new Map<string, string>();
const chats = ref<LocalMovieChat[]>([]);
const selectedChatId = ref('');
const chatSwitching = ref(false);
let chatSelectionSequence = 0;
const chatMessages = ref<LocalMovieChatMessage[]>([]);
const chatSending = ref(false);
const chatSaving = ref(false);
const chatError = ref('');
const chatScroll = ref<HTMLElement | null>(null);
const reportListScroll = ref<HTMLElement | null>(null);
const movieTitle = ref('');
const watchedAt = ref(new Date().toISOString().slice(0, 10));
const reportText = ref('');
const reports = ref<MovieLearningReport[]>([]);
const pendingCount = ref(0);
const saving = ref(false);
const syncing = ref(false);
const deletingReportId = ref<string | null>(null);
const selectedReport = ref<MovieLearningReport | null>(null);
const reportPage = ref(1);
const userMemory = ref('');
const coachPrompt = ref('');
const savedCoachPrompt = ref('');
const reportsPerPage = 10;
const canSave = computed(() => Boolean(movieTitle.value.trim() && watchedAt.value && reportText.value.trim()));
const canSendChat = computed(() => Boolean(selectedChatId.value && chatDraft.value.trim() && appStore.isOnline && !chatSending.value && !chatSaving.value && !chatSwitching.value));
const hasUnansweredMessage = computed(() => chatMessages.value.at(-1)?.role === 'user');
const chatOptions = computed(() => chats.value.map((chat) => ({
  value: chat.id,
  label: `${chat.title || 'New chat'} · ${new Date(chat.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`,
})));
const movieMemory = computed(() => buildMovieChatMemory(userMemory.value, reports.value));
const reportDialogOpen = computed({
  get: () => Boolean(selectedReport.value),
  set: (open: boolean) => {
    if (!open) selectedReport.value = null;
  },
});
const totalReportPages = computed(() => Math.max(1, Math.ceil(reports.value.length / reportsPerPage)));
const paginatedReports = computed(() => {
  const start = (reportPage.value - 1) * reportsPerPage;
  return reports.value.slice(start, start + reportsPerPage);
});
const visibleReportPages = computed(() => {
  return visibleMovieReportPages(reportPage.value, totalReportPages.value);
});

watch(activeTab, async (tab) => {
  localStorage.setItem(movieLearningTabStorageKey, tab);
  if (tab === 'discuss') {
    void checkSelectedChatModel();
    await restoreChatScrollPosition();
  }
});

watch(selectedChatModel, (model) => {
  localStorage.setItem(movieChatModelStorageKey, model);
  void checkSelectedChatModel();
});

watch(() => appStore.isOnline, (online) => {
  if (online) void checkSelectedChatModel();
  else {
    modelCheckSequence += 1;
    modelCheckStatus.value = 'error';
    modelCheckError.value = 'Offline: model not checked';
  }
});

watch(totalReportPages, (total) => {
  if (reportPage.value > total) reportPage.value = total;
});

onMounted(async () => {
  if (activeTab.value === 'discuss') void checkSelectedChatModel();
  savedCoachPrompt.value = loadMovieCoachPrompt();
  coachPrompt.value = savedCoachPrompt.value;
  userMemory.value = loadMovieChatUserMemory();
  chats.value = await loadMovieChats();
  const storedChatId = localStorage.getItem(selectedMovieChatStorageKey);
  await selectChat(chats.value.some((chat) => chat.id === storedChatId) ? storedChatId! : chats.value[0]!.id);
  await refreshReports();
  if (activeTab.value === 'discuss') await restoreChatScrollPosition();
  if (appStore.isOnline) {
    await refreshMovieLearningReportsFromCloud().then(refreshReports).catch(() => undefined);
  }
});

async function selectChat(chatId: string) {
  if (chatSending.value || chatSaving.value || !chats.value.some((chat) => chat.id === chatId)) return;
  const sequence = ++chatSelectionSequence;
  if (selectedChatId.value) chatDrafts.set(selectedChatId.value, chatDraft.value);
  selectedChatId.value = chatId;
  localStorage.setItem(selectedMovieChatStorageKey, chatId);
  chatDraft.value = chatDrafts.get(chatId) ?? '';
  chatMessages.value = [];
  chatError.value = '';
  chatSwitching.value = true;
  try {
    const messages = await loadMovieChatMessages(chatId);
    if (sequence !== chatSelectionSequence) return;
    chatMessages.value = messages;
    await restoreChatScrollPosition();
  } finally {
    if (sequence === chatSelectionSequence) chatSwitching.value = false;
  }
}

async function startNewChat() {
  if (chatSending.value || chatSaving.value || chatSwitching.value) return;
  try {
    const chat = await createMovieChat();
    chats.value = [chat, ...chats.value];
    await selectChat(chat.id);
  } catch (error) {
    Notify.create({ type: 'warning', icon: 'error_outline', message: error instanceof Error ? error.message : 'Could not create chat.' });
  }
}

async function checkSelectedChatModel() {
  const sequence = ++modelCheckSequence;
  const model = selectedChatModel.value;
  confirmedChatModel.value = '';
  if (!appStore.isOnline) {
    modelCheckStatus.value = 'error';
    modelCheckError.value = 'Offline: model not checked';
    return;
  }
  modelCheckStatus.value = 'checking';
  try {
    const result = await verifyMovieChatModel(model);
    if (sequence !== modelCheckSequence) return;
    if (result.model !== model) throw new Error('OpenAI returned a different model.');
    confirmedChatModel.value = result.model;
    modelCheckStatus.value = 'verified';
  } catch (error) {
    if (sequence !== modelCheckSequence) return;
    modelCheckStatus.value = 'error';
    modelCheckError.value = error instanceof Error ? error.message : 'Model check failed.';
  }
}

function persistCoachPrompt() {
  saveMovieCoachPrompt(coachPrompt.value);
  savedCoachPrompt.value = loadMovieCoachPrompt();
  coachPrompt.value = savedCoachPrompt.value;
  Notify.create({ type: 'positive', icon: 'save', message: 'The main movie coach prompt was saved on this device.' });
}

function persistUserMemory() {
  saveMovieChatUserMemory(userMemory.value);
  Notify.create({ type: 'positive', icon: 'save', message: 'Your film-learning context was saved on this device.' });
}

function changeChatFontSize(change: number) {
  chatFontSize.value = Math.min(maximumChatFontSize, Math.max(minimumChatFontSize, chatFontSize.value + change));
  localStorage.setItem(movieChatFontSizeStorageKey, String(chatFontSize.value));
}

async function copyChatBlock(content: string) {
  try {
    await copyToClipboard(content);
    Notify.create({ type: 'positive', icon: 'content_copy', message: 'Block copied.' });
  } catch {
    Notify.create({ type: 'warning', icon: 'error_outline', message: 'Could not copy this block.' });
  }
}

async function exportChat() {
  try {
    const messages = await loadMovieChatMessages(selectedChatId.value);
    if (!messages.length) return;
    const transcript = messages.map((message) =>
      `[${message.createdAt}] ${message.role === 'user' ? 'You' : 'Movie coach'}\n${message.content}`,
    ).join('\n\n---\n\n');
    const blob = new Blob([`Film chat conversation · created ${chats.value.find((chat) => chat.id === selectedChatId.value)?.createdAt ?? ''}\n\n${transcript}\n`], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `film-chat-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (error) {
    Notify.create({ type: 'warning', icon: 'error_outline', message: error instanceof Error ? error.message : 'Could not export chat.' });
  }
}

async function submitChatMessage() {
  if (!canSendChat.value) return;
  const content = chatDraft.value.trim();
  chatSaving.value = true;
  chatDraft.value = '';
  try {
    await appendMovieChatMessage(selectedChatId.value, 'user', content);
    chats.value = await loadMovieChats();
    chatMessages.value = await loadMovieChatMessages(selectedChatId.value);
    await scrollChatToEnd();
  } catch (error) {
    chatDraft.value = content;
    Notify.create({ type: 'warning', icon: 'error_outline', message: error instanceof Error ? error.message : 'The message could not be saved.' });
    return;
  } finally {
    chatSaving.value = false;
  }
  await requestChatReply();
}
async function retryUnansweredMessage() {
  if (!hasUnansweredMessage.value || chatSending.value || !appStore.isOnline) return;
  await requestChatReply();
}
async function requestChatReply() {
  chatSending.value = true;
  chatError.value = '';
  try {
    const response = await sendMovieChatMessage(chatMessages.value, savedCoachPrompt.value, movieMemory.value, selectedChatModel.value);
    await appendMovieChatMessage(selectedChatId.value, 'assistant', response.reply);
    chatMessages.value = await loadMovieChatMessages(selectedChatId.value);
    await scrollChatToEnd();
  } catch (error) {
    chatError.value = error instanceof Error ? error.message : 'Movie chat is unavailable.';
    Notify.create({
      type: 'warning',
      icon: 'cloud_off',
      message: `${chatError.value} Your message is saved; use Retry to send it again.`,
    });
  } finally {
    chatSending.value = false;
    await scrollChatToEnd();
  }
}
async function scrollChatToEnd(behavior: ChatScrollBehavior = 'smooth') {
  await nextTick();
  chatScroll.value?.scrollTo({ top: chatScroll.value.scrollHeight, behavior });
}
function rememberChatScrollPosition() {
  if (!chatScroll.value) return;
  if (selectedChatId.value) localStorage.setItem(`${movieChatScrollPositionStorageKey}:${selectedChatId.value}`, String(chatScroll.value.scrollTop));
}
async function restoreChatScrollPosition() {
  await nextTick();
  const scrollElement = chatScroll.value;
  if (!scrollElement) return;
  const storedValue = localStorage.getItem(`${movieChatScrollPositionStorageKey}:${selectedChatId.value}`);
  const storedPosition = storedValue === null ? Number.NaN : Number(storedValue);
  scrollElement.scrollTop = Number.isFinite(storedPosition)
    ? Math.max(0, Math.min(storedPosition, scrollElement.scrollHeight - scrollElement.clientHeight))
    : scrollElement.scrollHeight;
}
async function openReportPage(page: number) {
  reportPage.value = page;
  await nextTick();
  reportListScroll.value?.scrollTo({ top: 0, behavior: 'smooth' });
}
async function refreshReports() {
  [reports.value, pendingCount.value] = await Promise.all([loadMovieLearningReports(), pendingMovieLearningReportCount()]);
}
async function saveReport() {
  if (!canSave.value || saving.value) return;
  saving.value = true;
  try {
    await saveMovieLearningReport({ studentId: appStore.studentId, movieTitle: movieTitle.value, watchedAt: watchedAt.value, report: reportText.value });
    movieTitle.value = '';
    reportText.value = '';
    reportPage.value = 1;
    await refreshReports();
    Notify.create({
      type: 'positive',
      icon: 'save',
      message: 'Report saved on this device. It will upload during the daily sync or when you tap Send.',
    });
  } finally { saving.value = false; }
}
async function retrySync(showResult = true) {
  if (syncing.value || !appStore.isOnline) return null;
  syncing.value = true;
  try {
    await syncMovieLearningReports();
    await refreshReports();
    if (showResult) Notify.create({ type: 'positive', icon: 'cloud_done', message: 'Film reports synchronized.' });
    return null;
  } catch (error) {
    await refreshReports();
    const message = error instanceof Error && error.message.trim() ? error.message.trim() : 'Unknown film report synchronization error.';
    if (showResult) Notify.create({
      type: 'warning',
      icon: 'cloud_off',
      message: `Film report upload failed: ${message}`,
      caption: 'The report remains safely stored on this device.',
      timeout: 12_000,
    });
    return message;
  } finally { syncing.value = false; }
}

function formatMovieDate(value: string) {
  const date = new Date(`${value}T12:00:00`);
  if (!Number.isFinite(date.getTime())) return value;
  return new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}
function confirmDeleteReport(report: MovieLearningReport) {
  Dialog.create({
    title: 'Delete this report?',
    message: `${report.movieTitle} will be removed from your film history on every device. This cannot be undone.`,
    cancel: true,
    persistent: true,
    ok: { label: 'Delete', color: 'negative', noCaps: true },
  }).onOk(() => { void removeReport(report); });
}
async function removeReport(report: MovieLearningReport) {
  if (deletingReportId.value) return;
  deletingReportId.value = report.id;
  try {
    await deleteMovieLearningReport(report);
    selectedReport.value = null;
    await refreshReports();
    Notify.create({ type: 'positive', icon: 'delete_outline', message: `${report.movieTitle} was removed from your film history.` });
  } catch (error) {
    Notify.create({
      type: 'warning',
      icon: 'cloud_off',
      message: error instanceof Error ? error.message : 'The report could not be deleted.',
    });
  } finally {
    deletingReportId.value = null;
  }
}
</script>

<style scoped>
.movies-learning-page { padding: 18px 24px 120px; }
.movies-learning-page--discuss,
.movies-learning-page--report { box-sizing: border-box; height: calc(100dvh - 50px); overflow: hidden; padding-bottom: 104px; }
.movies-learning-shell { margin: 0 auto; max-width: 1180px; }
.movies-learning-page--discuss .movies-learning-shell { max-width: 1440px; }
.movies-learning-page--discuss .movies-learning-shell,
.movies-learning-page--report .movies-learning-shell { display: flex; flex-direction: column; height: 100%; }
.movies-learning-header { margin-bottom: 12px; }
.movies-learning-header p { color: var(--app-primary); font-weight: 800; margin: 0 0 4px; text-transform: uppercase; }
.movies-learning-header h1 { font-size: clamp(2rem, 4vw, 3rem); margin: 0; }
.movies-learning-workspace { display: grid; gap: 20px; grid-template-columns: 150px minmax(0, 1fr); }
.movies-learning-page--discuss .movies-learning-workspace,
.movies-learning-page--report .movies-learning-workspace { flex: 1; min-height: 0; }
.movies-learning-tabs { align-self: start; border-right: 1px solid var(--app-border); }
.movies-learning-tabs :deep(.q-tab) { justify-content: center; min-height: 58px; }
.movies-learning-tabs :deep(.q-tab__content) { justify-content: center; }
.movies-learning-tabs :deep(.q-tab__icon) { flex: 0 0 24px; width: 24px; }
.movies-learning-panels { background: transparent; }
.movies-learning-page--discuss .movies-learning-panels,
.movies-learning-page--report .movies-learning-panels { min-height: 0; overflow: hidden; }
.movies-learning-page--discuss .movies-learning-panels :deep(.q-panel),
.movies-learning-page--discuss .movies-learning-panels :deep(.q-tab-panel),
.movies-learning-page--report .movies-learning-panels :deep(.q-panel), .movies-learning-page--report .movies-learning-panels :deep(.q-tab-panel) { height: 100%; }
.movies-learning-panels :deep(.q-tab-panel) { padding: 0; }
.movie-chat-layout { height: 100%; margin: 0 auto; max-width: 1200px; min-height: 0; }
.movie-memory-layout { display: grid; gap: 20px; }
.movie-memory-fields { display: grid; gap: 16px; padding-top: 0; }
.movie-coach-prompt-input :deep(.q-field__control), .movie-user-memory-input :deep(.q-field__control) { height: 300px; }
.movie-coach-prompt-input :deep(.q-field__native), .movie-user-memory-input :deep(.q-field__native) { height: 238px; overflow-y: auto; resize: none; scrollbar-color: var(--app-border-strong) transparent; scrollbar-width: thin; }
.movie-coach-prompt-input :deep(.q-field__native::-webkit-scrollbar), .movie-user-memory-input :deep(.q-field__native::-webkit-scrollbar) { width: 8px; }
.movie-coach-prompt-input :deep(.q-field__native::-webkit-scrollbar-thumb), .movie-user-memory-input :deep(.q-field__native::-webkit-scrollbar-thumb) { background: var(--app-border-strong); border: 2px solid transparent; border-radius: 999px; background-clip: padding-box; }
.movie-coach-prompt-input :deep(.q-field__native::-webkit-scrollbar-track), .movie-user-memory-input :deep(.q-field__native::-webkit-scrollbar-track) { background: transparent; }
.movie-learning-memory-input :deep(.q-field__control) { height: 200px; }
.movie-learning-memory-input :deep(.q-field__native) { height: 166px; overflow-y: auto; resize: none; scrollbar-color: var(--app-border-strong) transparent; scrollbar-width: thin; }
.movie-learning-memory-input :deep(.q-field__native::-webkit-scrollbar) { width: 8px; }
.movie-learning-memory-input :deep(.q-field__native::-webkit-scrollbar-thumb) { background: var(--app-border-strong); border: 2px solid transparent; border-radius: 999px; background-clip: padding-box; }
.movie-learning-memory-input :deep(.q-field__native::-webkit-scrollbar-track) { background: transparent; }
.movie-user-memory-input { margin-bottom: 12px; }
.movie-memory-actions { align-items: center; display: grid; gap: 12px 16px; grid-template-columns: minmax(0, 1fr) auto; }
.movie-memory-actions .q-btn { white-space: nowrap; }
.movie-memory-actions span, .movie-memory-status { color: var(--app-muted-strong); font-size: 0.86rem; }
.movies-learning-grid { display: grid; gap: 24px; grid-template-columns: minmax(360px, 0.85fr) minmax(420px, 1.15fr); }
.movies-learning-page--report .movies-learning-grid { height: 100%; min-height: 0; }
.movies-learning-card, .movie-report-card { background: var(--app-surface); border-color: var(--app-border); border-radius: 18px; }
.movies-learning-form { display: grid; gap: 16px; }
.movie-report-input :deep(.q-field__control) { height: 300px; }
.movie-report-input :deep(.q-field__native) { height: 238px; overflow-y: auto; resize: none; scrollbar-color: var(--app-border-strong) transparent; scrollbar-width: thin; }
.movie-report-input :deep(.q-field__native::-webkit-scrollbar) { width: 8px; }
.movie-report-input :deep(.q-field__native::-webkit-scrollbar-thumb) { background: var(--app-border-strong); border: 2px solid transparent; border-radius: 999px; background-clip: padding-box; }
.movie-report-input :deep(.q-field__native::-webkit-scrollbar-track) { background: transparent; }
.movie-chat-card { display: grid; grid-template-rows: auto minmax(0, 1fr) auto; height: 100%; min-height: 0; }
.movie-chat-heading { align-items: center; border-bottom: 1px solid var(--app-border); display: flex; gap: 16px; justify-content: space-between; }
.movie-chat-conversations { align-items: center; display: flex; flex: 1 1 300px; gap: 8px; min-width: 260px; }
.movie-chat-conversation-select { flex: 1 1 auto; min-width: 190px; }
.movie-chat-heading span { color: var(--app-muted-strong); font-size: 0.86rem; }
.movie-chat-heading__actions, .movie-chat-font-controls { align-items: center; display: flex; flex: 0 0 auto; }
.movie-chat-heading__actions { gap: 10px; }
.movie-chat-heading { flex-wrap: wrap; }
.movie-chat-model-select { min-width: 290px; max-width: 340px; }
.movie-chat-model-select :deep(.q-field__native) { font-size: 0.8rem; }
.movie-chat-model-status { align-items: center; display: inline-flex; gap: 5px; max-width: 230px; }
.movie-chat-heading .movie-chat-model-status--verified { color: var(--q-positive); }
.movie-chat-heading .movie-chat-model-status--error { color: var(--q-negative); }
.movie-chat-font-controls { background: var(--app-surface-active); border: 1px solid var(--app-border); border-radius: 999px; padding: 2px; }
.movie-chat-messages { display: flex; flex-direction: column; gap: 12px; min-height: 0; overflow-y: auto; padding: 22px 24px; }
.movie-chat-message { border-radius: 16px; max-width: 86%; padding: 12px 15px; }
.movie-chat-message--user { align-self: flex-end; background: var(--app-primary); color: white; }
.movie-chat-message--assistant { align-self: stretch; background: var(--app-surface-active); border: 1px solid var(--app-border); max-width: 100%; }
.movie-chat-message__content { display: grid; gap: 10px; margin-top: 5px; }
.movie-chat-message p { font-size: var(--movie-chat-font-size); line-height: 1.55; margin: 0; white-space: pre-wrap; }
.movie-chat-code-block { background: #17202b; border: 1px solid rgb(255 255 255 / 14%); border-radius: 10px; color: #f5f7fa; min-width: min(560px, 70vw); overflow: hidden; }
.movie-chat-code-block header { align-items: center; background: rgb(255 255 255 / 7%); border-bottom: 1px solid rgb(255 255 255 / 12%); display: flex; justify-content: space-between; padding: 4px 6px 4px 12px; }
.movie-chat-code-block header span { color: #c7d0da; font-size: 0.78rem; font-weight: 700; text-transform: uppercase; }
.movie-chat-code-block header :deep(.q-btn) { color: #f5f7fa; }
.movie-chat-code-block pre { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: var(--movie-chat-font-size); line-height: 1.55; margin: 0; max-width: 100%; overflow-x: auto; padding: 14px; white-space: pre-wrap; word-break: break-word; }
.movie-chat-message--user .movie-chat-code-block { background: rgb(0 0 0 / 28%); }
.movie-chat-thinking { align-items: center; color: var(--app-muted-strong); display: flex; gap: 8px; }
.movie-chat-retry { align-items: center; align-self: flex-end; background: var(--app-surface-active); border: 1px solid var(--app-border); border-radius: 12px; display: flex; flex-wrap: wrap; gap: 8px; max-width: 100%; padding: 6px 8px 6px 12px; }
.movie-chat-retry span { color: var(--app-muted-strong); font-size: 0.86rem; }
.movie-chat-composer { align-items: flex-end; border-top: 1px solid var(--app-border); display: grid; gap: 10px; grid-template-columns: minmax(0, 1fr) auto auto; }
.movie-chat-composer :deep(.q-field__native) { font-size: var(--movie-chat-font-size); line-height: 1.55; }
.movie-chat-empty { margin: auto; }
.movies-learning-form { padding: 0 16px 20px; }
.movies-learning-history-column { display: grid; gap: 14px; grid-template-rows: auto minmax(0, 1fr) auto; min-height: 0; }
.movies-learning-history { align-content: start; display: grid; gap: 10px; grid-auto-rows: max-content; }
.movies-learning-page--report .movies-learning-history { min-height: 0; overflow-y: auto; padding: 0 8px 4px 0; scrollbar-color: var(--app-border-strong) transparent; scrollbar-gutter: stable; scrollbar-width: thin; }
.movies-learning-history::-webkit-scrollbar { width: 8px; }
.movies-learning-history::-webkit-scrollbar-thumb { background: var(--app-border-strong); border: 2px solid transparent; border-radius: 999px; background-clip: padding-box; }
.movies-learning-history::-webkit-scrollbar-track { background: transparent; }
.movies-learning-history__heading, .movie-report-card__heading { align-items: center; display: flex; gap: 12px; justify-content: space-between; }
.movies-learning-history__heading > div { display: grid; gap: 3px; }
.movies-learning-history__heading span, .movie-report-card strong { font-size: 1.05rem; font-weight: 800; }
.movies-learning-history__heading small { color: var(--app-muted-strong); }
.movie-report-card { overflow: hidden; position: relative; transition: border-color 160ms ease, box-shadow 160ms ease, transform 160ms ease; }
.movie-report-card::before { background: color-mix(in srgb, var(--app-primary) 72%, transparent); bottom: 14px; content: ''; left: 0; position: absolute; top: 14px; width: 3px; }
.movie-report-card:hover { border-color: color-mix(in srgb, var(--app-primary) 36%, var(--app-border)); box-shadow: 0 10px 28px rgb(0 0 0 / 8%); transform: translateY(-1px); }
.movie-report-card .q-card__section { padding: 18px 20px 18px 22px; }
.movie-report-card--summary { cursor: pointer; }
.movie-report-card--summary:focus-visible { border-color: var(--app-primary); box-shadow: 0 0 0 3px color-mix(in srgb, var(--app-primary) 24%, transparent); outline: none; }
.movie-report-card--summary strong { display: block; font-size: 1.05rem; overflow-wrap: anywhere; }
.movie-report-card--summary p { display: -webkit-box; margin-top: 8px; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
.movie-report-card__heading { align-items: flex-start; }
.movie-report-card__identity { display: grid; gap: 5px; min-width: 0; }
.movie-report-card__identity strong { line-height: 1.3; overflow-wrap: anywhere; }
.movie-report-card__date { align-items: center; color: var(--app-muted-strong); display: inline-flex; font-size: 0.82rem; gap: 5px; }
.movie-report-card__date .q-icon { font-size: 1rem; }
.movie-report-card__actions { align-items: center; display: flex; flex: 0 0 auto; gap: 4px; }
.movie-report-status { align-items: center; display: inline-flex; font-size: 0.78rem; font-weight: 700; gap: 5px; white-space: nowrap; }
.movie-report-status .q-icon { font-size: 1.05rem; }
.movie-report-status--saved { color: var(--app-muted-strong); }
.movie-report-status--waiting { background: color-mix(in srgb, #ef6c00 12%, transparent); border-radius: 999px; color: #d45f00; padding: 5px 9px; }
.movie-report-delete { opacity: 0.64; transition: opacity 160ms ease, background-color 160ms ease; }
.movie-report-delete:hover, .movie-report-delete:focus-visible { opacity: 1; }
.movie-report-card p { color: var(--app-text); line-height: 1.62; margin: 15px 0 0; white-space: pre-wrap; }
.movie-report-pagination { align-items: center; display: flex; gap: 6px; justify-content: center; min-height: 40px; }
.movie-report-pagination :deep(.q-btn) { font-weight: 800; }
.movie-report-dialog { background: var(--app-surface); border-radius: 18px; display: grid; grid-template-rows: auto auto minmax(0, 1fr) auto; max-height: min(760px, 86vh); max-width: 760px; width: min(760px, 92vw); }
.movie-report-dialog__heading { align-items: flex-start; display: flex; gap: 20px; justify-content: space-between; }
.movie-report-dialog__heading strong { font-size: 1.25rem; line-height: 1.35; }
.movie-report-dialog__content { overflow-y: auto; }
.movie-report-dialog__content p { line-height: 1.65; margin: 16px 0 0; white-space: pre-wrap; }
.movies-learning-empty { align-items: center; border: 1px dashed var(--app-border-strong); border-radius: 18px; color: var(--app-muted-strong); display: grid; gap: 8px; justify-items: center; padding: 48px 24px; text-align: center; }
@media (min-width: 1000px) {
  .movies-learning-page { padding-left: 16px; padding-right: 16px; }
  .movies-learning-shell { max-width: none; }
  .movies-learning-page--discuss .movies-learning-shell { max-width: none; }
  .movies-learning-page--discuss .movies-learning-header { align-items: baseline; display: flex; gap: 12px; margin-bottom: 8px; }
  .movies-learning-page--discuss .movies-learning-header p { margin: 0; }
  .movies-learning-page--discuss .movies-learning-header h1 { font-size: 1.7rem; line-height: 1.2; }
  .movies-learning-page--discuss .movies-learning-workspace { gap: 12px; grid-template-columns: 116px minmax(0, 1fr); }
  .movies-learning-page--discuss .movies-learning-tabs :deep(.q-tab) { min-height: 48px; }
  .movie-chat-layout { margin: 0; max-width: none; width: 100%; }
  .movie-chat-heading { padding: 8px 16px; }
  .movie-chat-messages { gap: 8px; padding: 12px 16px; }
  .movie-chat-message { padding: 9px 12px; }
  .movie-chat-composer { padding: 10px 16px; }
}
@media (max-width: 760px) {
  .movie-chat-conversations { flex: 1 1 100%; }
  .movie-chat-heading { align-items: stretch; flex-direction: column; }
  .movie-chat-heading__actions { flex-wrap: wrap; }
  .movie-chat-model-select { flex: 1 1 245px; max-width: none; min-width: 0; }
  .movie-memory-actions { grid-template-columns: 1fr; }
  .movie-memory-actions .q-btn { justify-self: start; }
  .movie-report-card__heading { align-items: stretch; flex-direction: column; }
  .movie-report-card__actions { justify-content: space-between; }
}
</style>
