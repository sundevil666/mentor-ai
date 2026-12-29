<template>
  <q-layout view="hHh lpR fFf">
    <q-header bordered class="app-header">
      <q-toolbar>
        <button
          class="app-version-badge"
          type="button"
          :aria-label="`Open update notifications. Current Mentor AI version ${appVersion}`"
        >
          <span class="app-version-badge__wide">{{ appVersionWideLabel }}</span>
          <span class="app-version-badge__compact">{{ appVersionCompactLabel }}</span>
          <q-icon name="notifications" size="18px" />
          <q-badge v-if="appStore.unreadUpdateNotificationCount > 0" color="red-7" floating>
            {{ appStore.unreadUpdateNotificationCount }}
          </q-badge>
          <q-tooltip>Mentor AI {{ appVersion }} · update notifications</q-tooltip>
          <q-menu anchor="bottom left" self="top left" class="update-log-menu">
            <div class="update-log">
              <div class="update-log__header">
                <div>
                  <strong>Update log</strong>
                  <span>{{ appStore.unreadUpdateNotificationCount }} unread</span>
                </div>
                <q-btn
                  v-close-popup
                  dense
                  flat
                  icon="done_all"
                  round
                  :disable="appStore.unreadUpdateNotificationCount === 0"
                  @click="markAllRead"
                >
                  <q-tooltip>Mark all as read</q-tooltip>
                </q-btn>
              </div>

              <q-list v-if="appStore.updateNotifications.length > 0" separator>
                <q-item
                  v-for="notification in appStore.updateNotifications"
                  :key="notification.id"
                  class="update-log__item"
                  :class="{ 'update-log__item--unread': notification.readAt === null }"
                >
                  <q-item-section avatar>
                    <q-icon
                      :color="notification.readAt === null ? 'primary' : 'grey-6'"
                      :name="notification.readAt === null ? 'fiber_manual_record' : 'check_circle'"
                    />
                  </q-item-section>
                  <q-item-section>
                    <q-item-label>{{ notification.title }}</q-item-label>
                    <q-item-label caption>
                      {{ notification.kind === 'lessons' ? 'Offline lessons' : `Version ${notification.version}` }} · {{ formatDateTime(notification.createdAt) }}
                    </q-item-label>
                    <q-item-label caption>
                      {{ notification.message }}
                    </q-item-label>
                  </q-item-section>
                  <q-item-section side>
                    <q-btn
                      v-if="notification.readAt === null"
                      dense
                      flat
                      icon="done"
                      round
                      @click="markRead(notification.id)"
                    >
                      <q-tooltip>Mark as read</q-tooltip>
                    </q-btn>
                  </q-item-section>
                </q-item>
              </q-list>

              <div v-else class="update-log__empty">No updates yet.</div>
            </div>
          </q-menu>
        </button>
        <div class="app-header__center">
          <q-btn
            v-if="personalBookSyncControl.visible"
            class="personal-books__sync-button"
            :aria-label="personalBookSyncControl.status"
            :disable="personalBookSyncControl.disabled"
            :icon="personalBookSyncControl.icon"
            :label="personalBookSyncControl.label"
            :loading="personalBookSyncControl.loading"
            no-caps
            rounded
            unelevated
            @click="personalBookSyncControl.trigger?.()"
          />
        </div>
        <q-btn
          v-if="pendingBulkDownloadCount > 0"
          class="bulk-lesson-download-button"
          :aria-label="bulkLessonDownloadTooltip"
          :aria-busy="isBulkLessonDownloadRunning"
          color="secondary"
          :disable="!appStore.isOnline"
          flat
          :icon="isBulkLessonDownloadRunning ? undefined : 'download_for_offline'"
          :label="isBulkLessonDownloadRunning ? `${bulkLessonDownloadPercent}%` : undefined"
          no-caps
          :round="!isBulkLessonDownloadRunning"
          :rounded="isBulkLessonDownloadRunning"
          @click="downloadAllPendingLessons"
        >
          <q-badge v-if="!isBulkLessonDownloadRunning" color="deep-orange-7" floating>
            {{ pendingBulkDownloadCount }}
          </q-badge>
          <q-tooltip>{{ bulkLessonDownloadTooltip }}</q-tooltip>
        </q-btn>
        <button
          v-if="progressTrackingReady"
          class="level-trend header-level-trend"
          :class="[progressEffectEvent ? `level-trend--${progressEffectEvent.kind}` : '', { 'level-trend--burst': progressBurst }]"
          :style="{ '--momentum-glow': `${Math.min(75, 20 + progressMomentumState.streak * 5)}%`, '--momentum-tint': `${Math.min(20, 6 + progressMomentumState.streak)}%`, '--momentum-speed': `${Math.max(1.7, 3.2 - progressMomentumState.streak * 0.1)}s` }"
          type="button"
          :aria-label="`Открыть подробности прогресса: ${levelTrend.label}${forecastCheckpointState === 'none' ? '' : ` · ${forecastCheckpointShortLabel}`}${progressEffectEvent ? ` · ${progressMomentumDescription}` : ''}`"
          @click="showLevelProgress = true"
        >
          <span class="level-trend__readout">
            <span class="level-trend__label">{{ levelTrend.label }}</span>
            <span class="level-trend__motion" :class="`level-trend__motion--${progressMomentumState.kind ?? 'neutral'}`">
              <span class="level-trend__motion-arrow" aria-hidden="true">{{ progressMotionArrow }}</span>
              {{ progressMotionLabel }}
            </span>
          </span>
          <span class="level-trend__gauge" aria-hidden="true" :style="{ '--gauge-position': `${progressGaugePosition}%` }">
            <span class="level-trend__gauge-needle" />
          </span>
          <span class="level-trend__track" aria-hidden="true">
            <span class="level-trend__track-fill" :style="{ width: `${progressRingValue}%` }" />
            <span class="level-trend__track-point" :style="{ left: `${progressRingValue}%` }" />
          </span>
          <span v-if="forecastCheckpointState !== 'none'" class="level-trend__checkpoint">{{ forecastCheckpointShortLabel }}</span>
          <q-tooltip>{{ progressEffectEvent ? progressMomentumDescription : 'Открыть подробности прогресса' }}</q-tooltip>
        </button>
        <button v-else-if="progressLoadFailed" class="level-trend header-level-trend level-trend--unavailable" type="button" @click="loadLevelProgress">
          Прогресс не загрузился · Повторить
        </button>
        <div v-else class="level-trend header-level-trend level-trend--loading" role="status" aria-live="polite">
          <q-spinner size="18px" />
          <span>Загружаю прогресс…</span>
        </div>
        <q-btn class="learning-balance-button" aria-label="Open learning balance" color="primary" flat icon="balance" round :to="{ name: 'learning-balance' }">
          <q-tooltip>Learning balance</q-tooltip>
        </q-btn>
        <q-btn
          class="sync-status-button"
          :aria-label="syncStatusTooltip"
          :color="!appStore.isOnline ? 'negative' : pendingUploadCount > 0 ? 'deep-orange-7' : 'primary'"
          :flat="pendingUploadCount === 0"
          :icon="syncStatusIcon"
          :label="pendingUploadCount > 0 ? 'Send' : undefined"
          :loading="isManualSyncRunning"
          :round="pendingUploadCount === 0"
          :rounded="pendingUploadCount > 0"
          :unelevated="pendingUploadCount > 0"
          @click="syncLearningDataNow"
        >
          <q-badge v-if="pendingUploadCount > 0" color="red-7" floating>
            {{ pendingUploadCount > 99 ? '99+' : pendingUploadCount }}
          </q-badge>
          <q-tooltip>{{ syncStatusTooltip }}</q-tooltip>
        </q-btn>
        <q-btn
          class="analysis-status-button"
          aria-label="Open statistics"
          color="primary"
          flat
          icon="query_stats"
          round
          :to="{ name: 'statistics' }"
          @click="appStore.markStatisticsSeen()"
        >
          <q-badge v-if="appStore.unreadStatisticsCount > 0" color="deep-orange-7" floating>
            {{ appStore.unreadStatisticsCount }}
          </q-badge>
          <q-tooltip>Statistics</q-tooltip>
        </q-btn>
        <q-btn class="more-nav-button" flat icon="more_vert" round>
          <q-tooltip>More</q-tooltip>
          <q-menu anchor="bottom right" self="top right">
            <q-list class="more-nav-menu" dense>
              <q-item
                clickable
                :disable="offlineContentSyncDisabled"
                @click="checkOfflineLessons(true)"
              >
                <q-item-section avatar>
                  <q-icon
                    :color="offlineLessonState.status === 'error' ? 'negative' : undefined"
                    :name="lessonUpdateIcon"
                  />
                </q-item-section>
                <q-item-section>
                  <q-item-label>Check offline content</q-item-label>
                  <q-item-label caption>{{ lessonUpdateTooltip }}</q-item-label>
                </q-item-section>
              </q-item>
              <q-separator />
              <q-item clickable :to="{ name: 'storage' }">
                <q-item-section avatar><q-icon name="storage" /></q-item-section>
                <q-item-section>Storage</q-item-section>
              </q-item>
              <q-item clickable :to="{ name: 'settings' }">
                <q-item-section avatar>
                  <q-icon name="settings" />
                </q-item-section>
                <q-item-section>Settings</q-item-section>
              </q-item>
              <q-item v-if="showInstallButton" clickable @click="installPwa">
                <q-item-section avatar>
                  <q-icon :name="installButtonIcon" />
                </q-item-section>
                <q-item-section>Install</q-item-section>
              </q-item>
              <q-item v-if="!appStore.authSession" clickable @click="signInWithGoogle">
                <q-item-section avatar>
                  <q-icon name="login" />
                </q-item-section>
                <q-item-section>Sign in with Google</q-item-section>
              </q-item>
              <q-item v-else>
                <q-item-section avatar>
                  <q-icon name="account_circle" />
                </q-item-section>
                <q-item-section>
                  <q-item-label>{{ appStore.studentDisplayName }}</q-item-label>
                  <q-item-label caption>
                    {{ appStore.authSession.user.email }}
                  </q-item-label>
                </q-item-section>
              </q-item>
              <q-item v-if="appStore.authSession" clickable @click="signOut">
                <q-item-section avatar>
                  <q-icon name="logout" />
                </q-item-section>
                <q-item-section>Sign out</q-item-section>
              </q-item>
              <q-separator />
              <q-item clickable @click="toggleTheme">
                <q-item-section avatar>
                  <q-icon :name="isDarkTheme ? 'light_mode' : 'dark_mode'" />
                </q-item-section>
                <q-item-section>{{ isDarkTheme ? 'Day theme' : 'Night theme' }}</q-item-section>
              </q-item>
            </q-list>
          </q-menu>
        </q-btn>
      </q-toolbar>
    </q-header>

    <q-dialog v-model="showInstallHelp">
      <q-card class="ios-install-menu">
        <div class="ios-install">
          <div class="ios-install__icon">
            <img src="/icons/apple-icon-180x180.png" alt="" />
          </div>
          <div class="ios-install__copy">
            <strong>Install Mentor AI</strong>
            <span>{{ installHelpDescription }}</span>
          </div>
          <q-list dense>
            <q-item v-for="step in installHelpSteps" :key="step.text">
              <q-item-section avatar>
                <q-icon :name="step.icon" />
              </q-item-section>
              <q-item-section>{{ step.text }}</q-item-section>
            </q-item>
          </q-list>
          <div v-if="installHelp === 'ios-safari'" class="ios-install__next-action">
            <q-icon name="ios_share" size="28px" />
            <span>
              Closing this guide does not install the app. Next, tap the Safari Share button.
            </span>
          </div>
          <q-btn
            v-close-popup
            color="primary"
            :icon="installHelp === 'ios-safari' ? 'ios_share' : undefined"
            :label="installHelpActionLabel"
            no-caps
          />
        </div>
      </q-card>
    </q-dialog>

    <q-page-container class="app-page-container">
      <router-view v-slot="{ Component, route: viewRoute }">
        <transition :name="routeTransitionName">
          <component :is="Component" :key="viewRoute.name ?? viewRoute.fullPath" />
        </transition>
      </router-view>
    </q-page-container>

    <nav class="mobile-start-dock" aria-label="Primary navigation">
      <template v-for="item in primaryNavigationItems" :key="item.label">
        <button
          v-if="item.tone === 'home'"
          class="mobile-start-dock__button"
          :class="[`mobile-start-dock__button--${item.tone}`, { 'mobile-start-dock__button--active': item.isActive(), 'desktop-navigation-only': item.desktopOnly }]"
          type="button"
          @click="handleHomeNavigation"
        >
          <q-icon :name="item.icon" size="24px" />
          <span>{{ item.label }}</span>
        </button>
        <router-link
          v-else
          class="mobile-start-dock__button"
          :class="[`mobile-start-dock__button--${item.tone}`, { 'mobile-start-dock__button--active': item.isActive(), 'desktop-navigation-only': item.desktopOnly }]"
          :to="item.to"
        >
          <q-icon :name="item.icon" size="24px" />
          <span>{{ item.label }}</span>
        </router-link>
      </template>
    </nav>

    <q-dialog v-model="showLevelProgress">
      <q-card class="level-progress-dialog" role="dialog" aria-labelledby="level-progress-title" aria-describedby="level-progress-description">
        <q-card-section class="level-progress-dialog__heading">
          <div>
            <p class="level-progress-dialog__eyebrow">Прогноз обучения</p>
            <h2 id="level-progress-title">От {{ levelTrend.currentLevel }} до {{ levelTrend.nextLevel }}</h2>
          </div>
          <q-btn v-close-popup flat round icon="close" aria-label="Закрыть" />
        </q-card-section>
        <q-card-section class="level-progress-dialog__body">
          <div class="level-progress-dialog__numbers">
            <div><strong>{{ levelTrend.progressPercent }}%</strong><span>примерный прогресс</span></div>
            <div><strong>{{ levelTrend.daysRemaining === null ? '—' : `≈ ${levelTrend.daysRemaining}` }}</strong><span>{{ forecastCalibration ? 'дней пути при исходном темпе' : 'дней до следующего этапа' }}</span></div>
          </div>
          <p id="level-progress-description" class="level-progress-dialog__lead">
            {{ levelTrend.daysRemaining === null
              ? 'Пока недостаточно данных, чтобы оценить оставшийся путь.'
              : forecastCalibration
                ? `Осталось около ${levelTrend.daysRemaining} дней практики при темпе исходной оценки. Занятия сокращают этот путь; простой сам по себе его не увеличивает.`
                : `Если сохранять нынешний темп, до следующего этапа около ${levelTrend.daysRemaining} дней.` }}
          </p>
          <div class="level-progress-dialog__details">
            <section v-if="forecastCalibration">
              <h3>Путь и скорость</h3>
              <p>После оценки зачтено {{ levelTrend.creditedMinutesSinceReview ?? 0 }} мин практики. Исходный темп — {{ levelTrend.referencePaceMinutesPerDay ?? 0 }} мин/день. Самостоятельные ответы и отчёты о фильмах дают условный вклад.</p>
              <p v-if="levelTrend.currentPaceDaysRemaining !== null">При темпе последних недель календарная оценка — {{ levelTrend.currentPaceDaysRemaining }} дней. Она меняется вместе с темпом.</p>
            </section>
            <section>
              <h3>Проверенные задания</h3>
              <p v-if="levelTrend.checkedExercises > 0">
                {{ levelTrend.independentCorrect }} из {{ levelTrend.checkedExercises }} выполнены верно с первой попытки без подсказки.
                Всего без подсказки выполнено {{ levelTrend.independentlyAttempted }}.
              </p>
              <p v-else>Для старых уроков отдельного счётчика самостоятельных ответов нет. Новые результаты учитываются автоматически.</p>
            </section>
            <section>
              <h3>Темп практики</h3>
              <p>За {{ levelTrend.observedDays }} дней: {{ levelTrend.recordedMinutesPerDay }} мин/день записанной практики. Для прогноза — {{ levelTrend.paceMinutesPerDay }} расчётных мин/день с учётом качества ответов и фильмов.</p>
            </section>
            <section>
              <h3>Фильмы</h3>
              <p>Сохранено отчётов: {{ levelTrend.movieReportCount }}. Отчёт добавляет условное время; сам просмотр не подтверждает понимание.</p>
            </section>
          </div>
          <section class="level-progress-events" aria-label="Последние изменения прогресса">
            <h3>Последние изменения</h3>
            <p class="level-progress-events__momentum">Нижняя линия кнопки показывает {{ progressRingValue }}% пути. Шкала рядом с прогнозом показывает направление последнего шага и серию изменений: слева снижение, в центре без сдвига, справа рост.</p>
            <ol v-if="progressEvents.length">
              <li v-for="(event, index) in progressEvents" :key="`${event.at}-${index}`" :class="`level-progress-events__item--${event.kind}`">
                <strong>{{ event.kind === 'growth' ? 'Рост' : event.kind === 'regression' ? 'Снижение' : 'Без изменений' }}</strong>
                <time :datetime="event.at">{{ formatDisplayDateTime(event.at) }}</time>
                <span>{{ event.reason }} · {{ event.progressPercent }}% · {{ event.daysRemaining === null ? 'срок неизвестен' : `${event.daysRemaining} дн.` }}</span>
              </li>
            </ol>
            <p v-else>Изменения появятся после новых занятий или корректировки прогноза.</p>
          </section>
          <p class="level-progress-dialog__note">Это приблизительный путь по данным приложения, не подтверждение уровня CEFR. Ошибки будут учтены при следующей проверке с ИИ.</p>
          <section v-if="forecastCalibration && levelTrend.nextLevel === 'B1'" class="level-progress-checkpoint" aria-label="Контрольная точка перед B1">
            <h3>Контрольная точка перед B1</h3>
            <p v-if="forecastCheckpointState === 'none'">При 75% пути предложу мини-тест. Если до этого появятся устойчивые самостоятельные ответы, предложу его раньше. Сейчас {{ levelTrend.progressPercent }}% — это ещё не подтверждение B1.</p>
            <template v-else>
              <p>{{ forecastCheckpointState === 'mini-test'
                ? 'Пора проверить знания в новом контексте. Мини-тест поможет решить, нужен ли большой диагностический экзамен или корректировка программы.'
                : forecastCheckpointState === 'full-exam'
                  ? 'По результату мини-теста рекомендована более широкая проверка перед решением о B1.'
                  : 'По результату мини-теста сначала нужно скорректировать программу.' }}</p>
              <p v-if="forecastCalibration.checkpointAt">Последний мини-тест: {{ formatReviewDate(forecastCalibration.checkpointAt) }}</p>
              <button type="button" class="level-progress-checkpoint__copy" @click="copyForecastCheckpointPrompt">
                <q-icon name="content_copy" size="22px" /> {{ forecastCheckpointCopyLabel }}
              </button>
              <p>Пройдите проверку с ИИ без подсказок. После оценки вставьте полученный JSON в поле «Ответ ИИ» ниже: решение и дата сохранятся вместе с корректировкой прогноза.</p>
            </template>
          </section>
          <section class="level-progress-review" aria-label="Корректировка прогноза">
            <h3>Проверка прогноза с ИИ</h3>
            <p v-if="forecastCalibration">
              Последняя корректировка: <strong>{{ formatReviewDate(forecastCalibration.reviewedAt) }}</strong>
              {{ forecastCalibration.reason }}
            </p>
            <p v-else>Персональная исходная точка пока не установлена. Приложение показывает программный прогноз.</p>
            <p class="level-progress-review__status" :class="`level-progress-review__status--${forecastReviewState}`">
              {{ forecastReviewState === 'good' ? 'Проверка пока не нужна' : forecastReviewState === 'due'
                ? 'Желательно проверить прогноз' : 'Пора проверить прогноз' }}
            </p>
            <button type="button" class="level-progress-review__copy" :class="`level-progress-review__copy--${forecastReviewState}`" @click="copyForecastReviewPrompt">
              <q-icon name="content_copy" size="22px" /> Скопировать запрос для ИИ
            </button>
            <p>Отправьте запрос ИИ, затем вставьте его ответ сюда. Дата обновится после применения ответа, а расчет продолжит меняться от новых занятий.</p>
            <q-input v-model="forecastReviewReply" outlined type="textarea" autogrow label="Ответ ИИ в формате JSON" />
            <p v-if="forecastReviewError" class="level-progress-review__error" role="alert">{{ forecastReviewError }}</p>
            <q-btn color="primary" no-caps label="Применить корректировку" :disable="!forecastReviewReply.trim()" :loading="savingForecastReview" @click="applyForecastReviewReply" />
          </section>
        </q-card-section>
      </q-card>
    </q-dialog>

    <q-dialog v-model="showGoogleSignIn">
      <q-card class="google-sign-in-dialog">
        <q-card-section>
          <div class="text-h6">Sign in to Mentor AI</div>
          <div class="text-body2 text-grey-7 q-mt-sm">
            Continue with your Google account to translate words and synchronize your learning progress.
          </div>
        </q-card-section>
        <q-card-section class="google-sign-in-dialog__button">
          <div ref="googleSignInButton" />
        </q-card-section>
        <q-card-actions align="right">
          <q-btn v-close-popup flat label="Cancel" />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </q-layout>
</template>

<script setup lang="ts">
import type { GeneratedLesson, LearningActivityEvent, LearningActivityTotals, LevelForecastCalibration, MovieLearningReport } from '@mentor-ai/shared';
import { Dark, Notify } from 'quasar';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { syncPersonalBookCloud } from 'src/services/personal-book-cloud-sync';
import { personalBookSyncControl } from 'src/services/personal-book-sync-control';
import { openDashboardHome, resolveDashboardTrainingCategory } from 'src/services/navigation-category';
import {
  onBeforeRouteUpdate,
  useRoute,
  useRouter,
  type RouteLocationNormalizedLoaded,
  type RouteLocationRaw,
} from 'vue-router';
import { useAppStore } from 'src/stores/app-store';
import { fetchAuthConfiguration, signInWithGoogleCredential } from 'src/services/auth';
import { recordApplicationTelemetry } from 'src/services/application-telemetry';
import { readThemePreference, saveThemePreference } from 'src/services/user-preferences';
import { formatDisplayDateTime } from 'src/services/date-format';
import { builtInOfflineLessons, cleanupExpiredOfflineLessons, isGeneratedLessonAvailableOffline } from 'src/services/offline-library';
import { loadLearningActivityHistory, loadLearningActivityTotals, pendingLearningActivityCount, syncLearningActivity } from 'src/services/learning-activity';
import { syncAllContentProgress } from 'src/services/content-progress';
import { loadAllContentProgress } from 'src/services/content-progress';
import { loadContentEngagementSummaries, syncContentEngagement } from 'src/services/content-engagement';
import { syncReadingTranscripts } from 'src/services/reading-transcript-outbox';
import { syncReadingPageSpeech } from 'src/services/reading-page-speech-outbox';
import { syncReaderVocabulary } from 'src/services/reader-vocabulary';
import { syncApplicationTelemetry } from 'src/services/application-telemetry';
import { loadMovieLearningReports, pendingMovieLearningReportCount, syncMovieLearningReports } from 'src/services/movie-learning-reports';
import { mentorDb } from 'src/services/indexed-db';
import { calculateLevelJourney } from 'src/services/level-journey';
import { applyForecastCalibration, buildForecastCheckpointPrompt, buildForecastReviewPrompt, forecastCheckpointStatus, forecastReviewStatus, parseForecastReviewReply } from 'src/services/level-forecast-review';
import { loadForecastCalibration, storeForecastCalibration } from 'src/services/level-forecast-calibration';
import { holdReviewedJourney, progressMomentum, progressRingPercent, progressSnapshot, updateProgressSnapshot, type ProgressEvent, type ProgressSnapshot } from 'src/services/level-progress-events';
import {
  downloadGeneratedLessonOffline,
  downloadOfflineMedia,
  fetchNewLessonCatalog,
  findPendingOfflineMediaDownloads,
  getOfflineLessonUpdateState,
  selectPendingBulkLessonDownloads,
  subscribeOfflineLessonUpdates,
  updateOfflineLessons,
  type OfflineLessonUpdateState,
  type PendingOfflineMediaDownload,
} from 'src/services/offline-lesson-updates';
import {
  getInstallHelp,
  isStandalonePwa,
  type BeforeInstallPromptEvent,
} from 'src/services/pwa-install';

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize(options: {
            client_id: string;
            callback(response: { credential?: string }): void;
          }): void;
          renderButton(
            parent: HTMLElement,
            options: { theme: string; size: string; width: number },
          ): void;
        };
      };
    };
  }
}

const appStore = useAppStore();
const route = useRoute();
const appVersion = process.env.APP_VERSION ?? 'development';
const [appReleaseVersion, appBuildVersion] = appVersion.split('+');
const appVersionWideLabel = appBuildVersion
  ? `v${appReleaseVersion} · ${appBuildVersion.slice(0, 7)}`
  : `v${appReleaseVersion}`;
const appVersionCompactLabel = appBuildVersion
  ? `v${appBuildVersion.slice(0, 7)}`
  : `v${appReleaseVersion}`;

const isDarkTheme = ref(false);
const googleClientId = ref<string | null>(null);
const googleSignInButton = ref<HTMLElement | null>(null);
const showGoogleSignIn = ref(false);
const showLevelProgress = ref(false);
const forecastCalibration = ref<LevelForecastCalibration | null>(null);
const forecastReviewReply = ref('');
const forecastReviewError = ref('');
const savingForecastReview = ref(false);
const routeTransitionName = ref('route-slide-forward');
const levelActivity = ref<LearningActivityTotals>({ grammarSeconds: 0, listeningSeconds: 0, speakingSeconds: 0, phrasesSeconds: 0, audioSeconds: 0, readingSeconds: 0, vocabularySeconds: 0, totalSeconds: 0, updatedAt: null });
const levelTrendNow = ref(new Date());
const levelActivityHistory = ref<LearningActivityEvent[]>([]);
const levelMovieReports = ref<MovieLearningReport[]>([]);
const progressEvents = ref<ProgressEvent[]>([]);
const progressBurst = ref(false);
const progressTrackingReady = ref(false);
const progressLoadFailed = ref(false);
let lastProgressSnapshot: ProgressSnapshot | null = null;
let progressObservationTimer: ReturnType<typeof setTimeout> | undefined;
let progressBurstTimer: ReturnType<typeof setTimeout> | undefined;
const pendingActivityCount = ref(0);
const pendingReadingTranscriptCount = ref(0);
const pendingMovieReportCount = ref(0);
const isManualSyncRunning = ref(false);
const isBulkLessonDownloadRunning = ref(false);
const bulkLessonDownloadCompleted = ref(0);
const bulkLessonDownloadTotal = ref(0);
const pendingBulkLessonDownloads = ref<GeneratedLesson[]>([]);
const pendingBulkMediaDownloads = ref<PendingOfflineMediaDownload[]>([]);
const pendingBulkDownloadCount = computed(() => pendingBulkLessonDownloads.value.length + pendingBulkMediaDownloads.value.length);
const bulkLessonDownloadPercent = computed(() => (
  bulkLessonDownloadTotal.value > 0
    ? Math.round((bulkLessonDownloadCompleted.value / bulkLessonDownloadTotal.value) * 100)
    : 0
));
const pendingUploadCount = computed(() => appStore.pendingSyncCount + pendingActivityCount.value + pendingReadingTranscriptCount.value + pendingMovieReportCount.value);
const bulkLessonDownloadTooltip = computed(() => {
  if (!appStore.isOnline) return `${pendingBulkDownloadCount.value} items are waiting for download. Connect to download them.`;
  if (isBulkLessonDownloadRunning.value) {
    return `Downloading new offline items: ${bulkLessonDownloadPercent.value}% · ${bulkLessonDownloadCompleted.value}/${bulkLessonDownloadTotal.value}.`;
  }
  return `Download all ${pendingBulkDownloadCount.value} items for offline use.`;
});
const rawLevelTrend = computed(() => calculateLevelJourney(appStore.studentModel, levelActivity.value, appStore.statisticsSnapshots, levelActivityHistory.value, levelTrendNow.value, levelMovieReports.value, forecastCalibration.value ?? undefined));
const suggestedLevelTrend = computed(() => calculateLevelJourney(appStore.studentModel, levelActivity.value, appStore.statisticsSnapshots, levelActivityHistory.value, levelTrendNow.value, levelMovieReports.value));
const calculatedLevelTrend = computed(() => applyForecastCalibration(rawLevelTrend.value, forecastCalibration.value, levelTrendNow.value,
  { events: levelActivityHistory.value, statistics: appStore.statisticsSnapshots, movies: levelMovieReports.value }));
const levelTrend = ref(calculatedLevelTrend.value);
let displayedReviewKey = '';
watch([calculatedLevelTrend, forecastCalibration, () => appStore.studentId], ([current, calibration, studentId]) => {
  const key = calibration ? `${studentId}:${calibration.reviewedAt}` : '';
  levelTrend.value = holdReviewedJourney(current, levelTrend.value, Boolean(key && key === displayedReviewKey));
  displayedReviewKey = key;
}, { immediate: true });
const progressEffectEvent = computed(() => progressEvents.value[0]);
const progressMomentumState = computed(() => progressMomentum(progressEvents.value));
const progressRingValue = computed(() => progressRingPercent(levelTrend.value.progressPercent));
const progressGaugePosition = computed(() => progressMomentumState.value.kind === 'growth'
  ? Math.min(92, 68 + (progressMomentumState.value.streak - 1) * 12)
  : progressMomentumState.value.kind === 'regression'
    ? Math.max(8, 32 - (progressMomentumState.value.streak - 1) * 12) : 50);
const progressMotionArrow = computed(() => progressMomentumState.value.kind === 'growth' ? '↗'
  : progressMomentumState.value.kind === 'regression' ? '↘' : '→');
const progressMotionLabel = computed(() => {
  const event = progressEffectEvent.value;
  if (!event) return 'Ждём первого шага';
  if (event.kind === 'stagnation') return event.reason.includes('Урок') ? 'Урок · без сдвига' : 'Без сдвига';
  const direction = event.kind === 'growth' ? 'Рост' : 'Снижение';
  const change = event.percentDelta && Math.abs(event.percentDelta) >= 0.1
    ? ` · ${event.percentDelta > 0 ? '+' : '−'}${Math.abs(event.percentDelta)} п.п.`
    : event.daysDelta ? ` · ${Math.abs(event.daysDelta)} дн. ${event.daysDelta > 0 ? 'ближе' : 'дальше'}` : '';
  return `${direction}${change}${progressMomentumState.value.streak > 1 ? ` · ×${progressMomentumState.value.streak}` : ''}`;
});
const progressMomentumDescription = computed(() => progressMomentumState.value.kind === 'growth'
  ? `Рост, серия ${progressMomentumState.value.streak}`
  : progressMomentumState.value.kind === 'regression'
    ? `Снижение, серия ${progressMomentumState.value.streak}`
    : 'Прогноз пока без изменений');
const forecastReviewState = computed(() => forecastReviewStatus(rawLevelTrend.value, forecastCalibration.value, levelTrendNow.value, suggestedLevelTrend.value));
const forecastCheckpointState = computed(() => forecastCheckpointStatus(rawLevelTrend.value, levelTrend.value, forecastCalibration.value, levelTrendNow.value));
const forecastCheckpointShortLabel = computed(() => forecastCheckpointState.value === 'mini-test' ? 'мини-тест'
  : forecastCheckpointState.value === 'full-exam' ? 'большой тест' : 'план');
const forecastCheckpointCopyLabel = computed(() => forecastCheckpointState.value === 'mini-test' ? 'Скопировать запрос для мини-теста'
  : forecastCheckpointState.value === 'full-exam' ? 'Скопировать запрос для большого теста' : 'Скопировать запрос для корректировки плана');
const deferredInstallPrompt = ref<BeforeInstallPromptEvent | null>(null);
const isPwaInstalled = ref(false);
const showInstallHelp = ref(false);
const offlineLessonState = ref<OfflineLessonUpdateState>(getOfflineLessonUpdateState());
let unsubscribeOfflineLessonUpdates: (() => void) | undefined;
let levelTrendClock: ReturnType<typeof setInterval> | undefined;
const showInstallButton = computed(() => !isPwaInstalled.value);
const installButtonIcon = computed(() =>
  deferredInstallPrompt.value ? 'install_mobile' : 'add_to_home_screen',
);
const installHelp = computed(() => getInstallHelp());
const installHelpDescription = computed(() => {
  if (installHelp.value === 'ios-safari') {
    return 'Three manual Safari actions are required. The website cannot press them for you.';
  }
  if (installHelp.value === 'ios-browser') {
    return 'On iPhone and iPad, open this page in Safari to install it as an app.';
  }
  return 'Use your browser menu to install Mentor AI as an app.';
});
const installHelpActionLabel = computed(() => {
  if (installHelp.value === 'ios-safari') {
    return 'Close, then tap Share';
  }

  return 'Close guide';
});
const installHelpSteps = computed(() => {
  if (installHelp.value === 'ios-safari') {
    return [
      { icon: 'ios_share', text: 'Tap Share in the Safari toolbar.' },
      { icon: 'add_box', text: 'Choose Add to Home Screen.' },
      { icon: 'check_circle', text: 'Tap Add, then open Mentor AI from its new icon.' },
    ];
  }
  if (installHelp.value === 'ios-browser') {
    return [
      { icon: 'more_horiz', text: 'Open this page in Safari.' },
      { icon: 'ios_share', text: 'Tap Share in Safari.' },
      { icon: 'add_box', text: 'Choose Add to Home Screen, then tap Add.' },
    ];
  }
  return [
    { icon: 'more_vert', text: 'Open your browser menu.' },
    { icon: 'install_mobile', text: 'Choose Install app or Add to Home screen.' },
    { icon: 'check_circle', text: 'Confirm the installation.' },
  ];
});
const lessonUpdateIcon = computed(() => appStore.isAppUpdateRunningInBackground
  ? 'published_with_changes'
  : offlineLessonState.value.status === 'error'
  ? 'cloud_off'
  : offlineLessonState.value.status === 'ready' ? 'offline_pin' : 'download_for_offline');
const lessonUpdateTooltip = computed(() => {
  if (appStore.isAppUpdateRunningInBackground) return 'Mentor AI is updating in the background…';
  const current = offlineLessonState.value;
  if (current.status === 'checking') return 'Checking the server for current lessons…';
  if (current.status === 'downloading') return `Saving current lessons offline: ${current.completed}/${current.total}.`;
  if (current.status === 'error') return 'Lesson update failed. Tap to try again.';
  if (!appStore.isOnline) return 'Offline. Saved lessons remain available.';
  return 'Current lessons are available offline. Tap to check the server now.';
});
const offlineContentSyncDisabled = computed(() => appStore.isAppUpdateRunningInBackground
  || !appStore.isOnline
  || offlineLessonState.value.status === 'checking'
  || offlineLessonState.value.status === 'downloading');
const syncStatusIcon = computed(() => {
  if (!appStore.isOnline) return 'cloud_off';

  if (pendingUploadCount.value > 0) {
    return 'cloud_upload';
  }

  return appStore.isSyncRefreshing ? 'sync' : 'cloud_done';
});
const syncStatusTooltip = computed(() => {
  if (!appStore.isOnline) {
    return pendingUploadCount.value > 0
      ? `Offline. ${pendingUploadCount.value} learning updates are saved on this device and will upload automatically.`
      : 'Offline. New learning progress will stay safely on this device until internet returns.';
  }

  if (pendingUploadCount.value > 0) {
    return `${pendingUploadCount.value} learning updates are waiting to upload. Tap to sync now.`;
  }

  if (appStore.isSyncRefreshing) {
    return 'Checking progress from your other devices.';
  }

  return 'Tap to upload local progress and refresh from the server.';
});
const activeDashboardTraining = computed(() => {
  return resolveDashboardTrainingCategory(route.query.training, appStore.session?.context.mode);
});
const router = useRouter();
const primaryNavigationItems: Array<{
  label: string;
  icon: string;
  tone: 'home' | 'grammar' | 'listening' | 'speaking' | 'vocabulary' | 'patterns' | 'audio' | 'stories' | 'movies';
  desktopOnly?: boolean;
  to: RouteLocationRaw;
  isActive: () => boolean;
}> = [
  {
    label: 'Home',
    icon: 'home',
    tone: 'home',
    to: { name: 'dashboard', query: { training: 'home' } },
    isActive: () => route.name === 'dashboard' && activeDashboardTraining.value === undefined,
  },
  {
    label: 'Grammar',
    icon: 'spellcheck',
    tone: 'grammar',
    to: { name: 'dashboard', query: { training: 'grammar' } },
    isActive: () => route.name === 'dashboard' && activeDashboardTraining.value === 'grammar',
  },
  {
    label: 'Listen',
    icon: 'headphones',
    tone: 'listening',
    to: { name: 'dashboard', query: { training: 'listening' } },
    isActive: () => route.name === 'dashboard' && activeDashboardTraining.value === 'listening',
  },
  {
    label: 'Speak',
    icon: 'record_voice_over',
    tone: 'speaking',
    to: { name: 'dashboard', query: { training: 'speaking' } },
    isActive: () => route.name === 'dashboard' && activeDashboardTraining.value === 'speaking',
  },
  {
    label: 'Vocab',
    icon: 'translate',
    tone: 'vocabulary',
    to: { name: 'dashboard', query: { training: 'vocabulary' } },
    isActive: () => route.name === 'dashboard' && activeDashboardTraining.value === 'vocabulary',
  },
  {
    label: 'Phrases',
    icon: 'forum',
    tone: 'patterns',
    to: { name: 'patterns' },
    isActive: () => route.name === 'patterns',
  },
  {
    label: 'Audio',
    icon: 'podcasts',
    tone: 'audio',
    to: { name: 'audio' },
    isActive: () => route.name === 'audio' || route.name === 'audio-stories',
  },
  {
    label: 'Reading',
    icon: 'menu_book',
    tone: 'stories',
    to: { name: 'reading' },
    isActive: () => route.name === 'reading',
  },
  {
    label: 'Movies',
    icon: 'movie',
    tone: 'movies',
    desktopOnly: true,
    to: { name: 'movies' },
    isActive: () => route.name === 'movies',
  },
];

async function handleHomeNavigation() {
  await openDashboardHome(Boolean(appStore.session), {
    leaveActiveLesson: () => appStore.returnToLessonChoice(),
    showHome: async () => {
      await router.push({ name: 'dashboard', query: { training: 'home' } });
    },
  });
}

onMounted(async () => {
  levelTrendClock = setInterval(() => { levelTrendNow.value = new Date(); }, 60_000);
  await cleanupExpiredOfflineLessons();
  unsubscribeOfflineLessonUpdates = subscribeOfflineLessonUpdates((nextState) => { offlineLessonState.value = nextState; });
  isPwaInstalled.value = isStandalonePwa();
  window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  window.addEventListener('appinstalled', handleAppInstalled);
  document.addEventListener('visibilitychange', handleOfflineStorageVisibility);
  window.addEventListener('online', handleApplicationOnline);
  window.addEventListener('offline', handleApplicationOffline);
  window.addEventListener('mentor-ai:request-google-sign-in', signInWithGoogle);
  window.addEventListener('mentor-learning-activity-updated', refreshLevelActivity);
  window.addEventListener('mentor-learning-activity-updated', refreshPendingActivityCount);
  window.addEventListener('mentor-learning-upload-queue-updated', refreshPendingReadingTranscriptCount);
  window.addEventListener('mentor-movie-reports-updated', refreshPendingMovieReportCount);
  window.addEventListener('mentor-content-engagement', handleLessonEngagementChange);
  window.addEventListener('mentor-ai:offline-lessons-changed', handleOfflineLessonCatalogChange);
  window.addEventListener('mentor-ai:lesson-catalog-changed', handleOfflineLessonCatalogChange);
  window.addEventListener('mentor-ai:offline-library-changed', handleOfflineLessonCatalogChange);
  window.addEventListener('mentor-ai:daily-server-maintenance-finished', handleDailyServerMaintenanceFinished);
  window.addEventListener('error', handleRuntimeError);
  window.addEventListener('unhandledrejection', handleUnhandledRejection);
  isDarkTheme.value = readSavedTheme();
  applyTheme(isDarkTheme.value);
  await loadAuthConfiguration();

  await loadLevelProgress();
  await Promise.allSettled([refreshPendingActivityCount(), refreshPendingReadingTranscriptCount()]);
  await refreshPendingBulkLessonDownloads();
  await recordApplicationTelemetry({ studentId: appStore.studentId, type: 'app-opened', route: String(route.name ?? 'unknown') });
});

onBeforeUnmount(() => {
  if (levelTrendClock) clearInterval(levelTrendClock);
  if (progressObservationTimer) clearTimeout(progressObservationTimer);
  if (progressBurstTimer) clearTimeout(progressBurstTimer);
  window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  window.removeEventListener('appinstalled', handleAppInstalled);
  document.removeEventListener('visibilitychange', handleOfflineStorageVisibility);
  window.removeEventListener('online', handleApplicationOnline);
  window.removeEventListener('offline', handleApplicationOffline);
  window.removeEventListener('mentor-ai:request-google-sign-in', signInWithGoogle);
  window.removeEventListener('mentor-learning-activity-updated', refreshLevelActivity);
  window.removeEventListener('mentor-learning-activity-updated', refreshPendingActivityCount);
  window.removeEventListener('mentor-learning-upload-queue-updated', refreshPendingReadingTranscriptCount);
  window.removeEventListener('mentor-movie-reports-updated', refreshPendingMovieReportCount);
  window.removeEventListener('mentor-content-engagement', handleLessonEngagementChange);
  window.removeEventListener('mentor-ai:offline-lessons-changed', handleOfflineLessonCatalogChange);
  window.removeEventListener('mentor-ai:lesson-catalog-changed', handleOfflineLessonCatalogChange);
  clearTimeout(bulkCatalogRefreshTimer);
  window.removeEventListener('mentor-ai:offline-library-changed', handleOfflineLessonCatalogChange);
  window.removeEventListener('mentor-ai:daily-server-maintenance-finished', handleDailyServerMaintenanceFinished);
  window.removeEventListener('error', handleRuntimeError);
  window.removeEventListener('unhandledrejection', handleUnhandledRejection);
  unsubscribeOfflineLessonUpdates?.();
});

watch(() => route.name, (name, previous) => {
  if (!name || name === previous || !appStore.isHydrated) return;
  void recordApplicationTelemetry({ studentId: appStore.studentId, type: 'route-viewed', route: String(name) });
});
watch(() => appStore.studentId, async () => {
  if (!progressTrackingReady.value) return;
  await loadLevelProgress();
});
watch(() => [levelTrend.value.progressPercent, levelTrend.value.daysRemaining, levelTrend.value.currentLevel,
  levelTrend.value.nextLevel, levelTrend.value.checkedExercises, levelTrend.value.movieReportCount,
  levelActivity.value.totalSeconds, levelActivity.value.updatedAt, appStore.statisticsSnapshots.length,
  forecastCalibration.value?.reviewedAt, levelTrendNow.value], () => {
  if (!progressTrackingReady.value) return;
  if (progressObservationTimer) clearTimeout(progressObservationTimer);
  progressObservationTimer = setTimeout(observeProgress, 1_200);
});

function progressStorageKey() { return `mentor-ai:progress-events:${appStore.studentId}`; }
async function loadLevelProgress() {
  progressTrackingReady.value = false;
  progressLoadFailed.value = false;
  if (progressObservationTimer) clearTimeout(progressObservationTimer);
  try {
    if (!appStore.isHydrated) await appStore.hydrate();
    await Promise.all([loadLevelActivity(true), refreshPendingMovieReportCount(), refreshForecastCalibration()]);
    initializeProgressTracking();
  } catch {
    progressLoadFailed.value = true;
  }
}
function initializeProgressTracking() {
  let saved: ProgressSnapshot | null = null;
  try {
    const raw = localStorage.getItem(progressStorageKey());
    if (raw) {
      const parsed = JSON.parse(raw) as ProgressSnapshot;
      if (typeof parsed.stage === 'string' && Number.isFinite(parsed.progressPercent)
        && typeof parsed.lastChangeAt === 'string' && Array.isArray(parsed.events) && parsed.activity) saved = parsed;
    }
  } catch { /* Storage can be unavailable in private browsing. */ }
  if (saved && forecastCalibration.value?.reviewedAt === saved.reviewAt
    && saved.stage === `${levelTrend.value.currentLevel}→${levelTrend.value.nextLevel}`) {
    levelTrend.value = holdReviewedJourney(levelTrend.value,
      { ...levelTrend.value, progressPercent: saved.progressPercent, daysRemaining: saved.daysRemaining }, true);
  }
  if (saved) saved.events = saved.events.filter((event) => !(event.kind === 'regression'
    && event.reason === 'Прогноз пересчитан после обновления данных обучения'));
  if (!saved) {
    const latestLesson = appStore.latestStatistics;
    const lessonAge = latestLesson ? Date.now() - Date.parse(latestLesson.createdAt) : NaN;
    if (Number.isFinite(lessonAge) && lessonAge >= 0 && lessonAge < 10 * 60_000) {
      saved = progressSnapshot(levelTrend.value, levelActivity.value, forecastCalibration.value?.reviewedAt ?? null,
        new Date(), appStore.statisticsSnapshots.length);
      saved.events = [{ kind: 'stagnation', at: latestLesson!.createdAt,
        reason: 'Недавний урок; для сравнения ещё нет предыдущей точки',
        progressPercent: saved.progressPercent, daysRemaining: saved.daysRemaining }];
    }
  }
  lastProgressSnapshot = saved;
  progressEvents.value = saved?.events.slice(0, 4) ?? [];
  progressTrackingReady.value = true;
  observeProgress();
}
function observeProgress() {
  if (!progressTrackingReady.value) return;
  const now = new Date();
  const current = progressSnapshot(levelTrend.value, levelActivity.value, forecastCalibration.value?.reviewedAt ?? null,
    now, appStore.statisticsSnapshots.length);
  const result = lastProgressSnapshot ? updateProgressSnapshot(lastProgressSnapshot, current, now)
    : { snapshot: current, event: null };
  lastProgressSnapshot = result.snapshot;
  progressEvents.value = result.snapshot.events;
  try { localStorage.setItem(progressStorageKey(), JSON.stringify(result.snapshot)); } catch { /* Keep this session's log. */ }
  if (result.event) {
    progressBurst.value = true;
    if (progressBurstTimer) clearTimeout(progressBurstTimer);
    progressBurstTimer = setTimeout(() => { progressBurst.value = false; }, 3_600);
  }
}

async function checkOfflineLessons(showResult: boolean) {
  try {
    const result = await updateOfflineLessons(appStore.loadLesson.bind(appStore));
    if (result.downloaded > 0) {
      await appStore.recordLessonUpdateNotification(
        result.downloadedLessons,
        result.downloadedStories,
        result.downloadedAudio,
        result.eventId,
      );
    }
    if (!showResult) return;
    Notify.create({
      type: 'positive',
      icon: 'offline_pin',
      message: result.current
        ? 'Everything is downloaded and available offline'
        : `${result.downloaded} offline item${result.downloaded === 1 ? '' : 's'} downloaded`,
    });
  } catch {
    if (!showResult) return;
    Notify.create({ type: 'negative', icon: 'cloud_off', message: 'Could not update offline lessons', caption: 'Check the connection and try again.' });
  }
}

onBeforeRouteUpdate((to, from) => {
  routeTransitionName.value =
    getRouteOrder(to) < getRouteOrder(from) ? 'route-slide-back' : 'route-slide-forward';
});

function formatDateTime(value: string) {
  return formatDisplayDateTime(value);
}

function getRouteOrder(route: RouteLocationNormalizedLoaded) {
  const order = route.meta.routeOrder;

  return typeof order === 'number' ? order : 0;
}

function markRead(id: string) {
  void appStore.markUpdateNotificationRead(id);
}

function markAllRead() {
  void appStore.markAllUpdateNotificationsRead();
}

function handleOfflineStorageVisibility() {
  if (document.visibilityState === 'visible') void cleanupExpiredOfflineLessons();
}

function handleApplicationOnline() {
  void recordApplicationTelemetry({ studentId: appStore.studentId, type: 'online' });
  void refreshPendingBulkLessonDownloads();
}
function handleApplicationOffline() {
  void recordApplicationTelemetry({ studentId: appStore.studentId, type: 'offline', severity: 'warning' });
}
async function refreshLevelActivity() { await loadLevelActivity(false); }

let levelActivityLoadSequence = 0;
async function loadLevelActivity(refreshHistory: boolean) {
  const sequence = ++levelActivityLoadSequence;
  const studentId = appStore.studentId;
  const [totals, history] = await Promise.all([
    loadLearningActivityTotals(),
    loadLearningActivityHistory(refreshHistory).catch(() => loadLearningActivityHistory()),
  ]);
  if (sequence !== levelActivityLoadSequence || studentId !== appStore.studentId) return;
  levelActivity.value = totals;
  levelActivityHistory.value = history;
}
async function refreshPendingActivityCount() { pendingActivityCount.value = await pendingLearningActivityCount(); }
async function refreshPendingReadingTranscriptCount() {
  pendingReadingTranscriptCount.value = await (await mentorDb).count('reading-transcript-outbox');
}
async function refreshPendingMovieReportCount() {
  pendingMovieReportCount.value = await pendingMovieLearningReportCount();
  levelMovieReports.value = (await loadMovieLearningReports()).filter((report) => report.studentId === appStore.studentId);
}
async function refreshForecastCalibration() {
  forecastCalibration.value = await loadForecastCalibration(appStore.studentId);
}
function formatReviewDate(value: string) {
  return new Intl.DateTimeFormat('ru-RU', { dateStyle: 'long' }).format(new Date(value));
}

async function copyForecastReviewPrompt() {
  try {
    await navigator.clipboard.writeText(buildForecastReviewPrompt(rawLevelTrend.value, levelTrend.value,
      appStore.studentModel, levelActivity.value, forecastCalibration.value, levelTrendNow.value));
    Notify.create({ type: 'positive', message: 'Запрос для ИИ скопирован. Вставьте ответ ниже.' });
  } catch {
    Notify.create({ type: 'negative', message: 'Не удалось скопировать запрос. Проверьте доступ к буферу обмена.' });
  }
}

async function copyForecastCheckpointPrompt() {
  if (!forecastCalibration.value || forecastCheckpointState.value === 'none') return;
  try {
    await navigator.clipboard.writeText(buildForecastCheckpointPrompt(forecastCheckpointState.value,
      rawLevelTrend.value, levelTrend.value, appStore.studentModel, levelActivity.value,
      forecastCalibration.value, levelTrendNow.value));
    Notify.create({ type: 'positive', message: 'Запрос скопирован. После проверки вставьте итоговый JSON сюда.' });
  } catch {
    Notify.create({ type: 'negative', message: 'Не удалось скопировать запрос. Проверьте доступ к буферу обмена.' });
  }
}

async function applyForecastReviewReply() {
  forecastReviewError.value = '';
  try {
    const reply = parseForecastReviewReply(forecastReviewReply.value);
    savingForecastReview.value = true;
    const raw = rawLevelTrend.value;
    const calibration: LevelForecastCalibration = {
      studentId: appStore.studentId, reviewedAt: new Date().toISOString(),
      currentLevel: raw.currentLevel, nextLevel: raw.nextLevel,
      referenceProgressPercent: raw.progressPercent, correctedProgressPercent: reply.progressPercent,
      referenceDaysRemaining: raw.daysRemaining, correctedDaysRemaining: reply.daysRemaining,
      referenceCheckedExercises: raw.checkedExercises, reason: reply.reason,
      ...(reply.checkpointDecision
        ? { checkpointAt: new Date().toISOString(), checkpointProgressPercent: reply.progressPercent,
          checkpointDecision: reply.checkpointDecision }
        : forecastCalibration.value?.checkpointDecision
          ? { checkpointAt: forecastCalibration.value.checkpointAt,
            checkpointProgressPercent: forecastCalibration.value.checkpointProgressPercent,
            checkpointDecision: forecastCalibration.value.checkpointDecision }
          : {}),
    };
    const result = await storeForecastCalibration(calibration);
    forecastCalibration.value = result.saved;
    forecastReviewReply.value = '';
    Notify.create({ type: result.synced ? 'positive' : 'warning', message: result.synced
      ? 'Корректировка сохранена и синхронизирована.' : 'Корректировка сохранена на этом устройстве. Синхронизация повторится позже.' });
  } catch (error) {
    forecastReviewError.value = error instanceof Error ? error.message : 'Не удалось применить корректировку.';
  } finally {
    savingForecastReview.value = false;
  }
}
function handleLessonEngagementChange() {
  void refreshPendingBulkLessonDownloads();
}
let bulkCatalogRefreshTimer: ReturnType<typeof setTimeout> | undefined;
function handleOfflineLessonCatalogChange() {
  clearTimeout(bulkCatalogRefreshTimer);
  bulkCatalogRefreshTimer = setTimeout(() => { void refreshPendingBulkLessonDownloads(); }, 150);
}
async function refreshPendingBulkLessonDownloads() {
  if (!appStore.isHydrated || !navigator.onLine || isBulkLessonDownloadRunning.value) return;
  try {
    const [catalog, lessonEngagement, audioEngagement, contentProgress] = await Promise.all([
      fetchNewLessonCatalog(),
      loadContentEngagementSummaries('lesson'),
      loadContentEngagementSummaries('audio'),
      loadAllContentProgress(),
    ]);
    const privateCatalog = catalog.filter((lesson) => !builtInOfflineLessons.some((item) => item.id === lesson.lessonTemplateKey));
    const completedLessonKeys = new Set<string>();
    for (const snapshot of appStore.statisticsSnapshots) {
      if (snapshot.lessonId) completedLessonKeys.add(snapshot.lessonId);
      if (snapshot.lessonTemplateKey) completedLessonKeys.add(snapshot.lessonTemplateKey);
    }
    for (const [key, summary] of lessonEngagement) {
      if (summary.finishes > 0 || summary.fullPlays > 0) completedLessonKeys.add(key);
    }
    const completedMediaIds = new Set(
      contentProgress
        .filter((item) => item.category === 'audio' && item.completed)
        .map((item) => item.contentId),
    );
    for (const [key, summary] of audioEngagement) {
      if (summary.finishes > 0 || summary.fullPlays > 0) completedMediaIds.add(key);
    }
    const readiness = await Promise.all(privateCatalog.map(async (lesson) => ({
      id: lesson.id,
      ready: await isGeneratedLessonAvailableOffline(lesson),
    })));
    const savedIds = new Set(readiness.filter((lesson) => lesson.ready).map((lesson) => lesson.id));
    pendingBulkLessonDownloads.value = selectPendingBulkLessonDownloads(
      privateCatalog,
      savedIds,
      completedLessonKeys,
    );
    pendingBulkMediaDownloads.value = await findPendingOfflineMediaDownloads(completedMediaIds);
  } catch {
    // Keep the last known list; the next online or maintenance event retries it.
  }
}
async function downloadAllPendingLessons() {
  if (isBulkLessonDownloadRunning.value || !navigator.onLine) return;
  const lessons = [...pendingBulkLessonDownloads.value];
  const media = [...pendingBulkMediaDownloads.value];
  if (lessons.length + media.length === 0) return;
  isBulkLessonDownloadRunning.value = true;
  bulkLessonDownloadCompleted.value = 0;
  bulkLessonDownloadTotal.value = lessons.length + media.length;
  let failed = 0;
  for (const lesson of lessons) {
    try {
      await downloadGeneratedLessonOffline(lesson);
      bulkLessonDownloadCompleted.value += 1;
    } catch {
      failed += 1;
    }
  }
  for (const item of media) {
    try {
      await downloadOfflineMedia(item);
      bulkLessonDownloadCompleted.value += 1;
    } catch {
      failed += 1;
    }
  }
  isBulkLessonDownloadRunning.value = false;
  await refreshPendingBulkLessonDownloads();
  if (failed > 0) {
    Notify.create({
      type: 'warning',
      icon: 'cloud_off',
      message: `${bulkLessonDownloadCompleted.value} offline items downloaded. ${failed} will retry next time.`,
    });
    return;
  }
  Notify.create({
    type: 'positive',
    icon: 'offline_pin',
    message: `${bulkLessonDownloadCompleted.value} new items are ready offline.`,
  });
}
async function syncLearningDataNow() {
  if (isManualSyncRunning.value) return;
  if (!navigator.onLine) {
    Notify.create({ type: 'warning', icon: 'cloud_off', message: 'Saved on this device. Upload will resume when internet returns.' });
    return;
  }
  isManualSyncRunning.value = true;
  try {
    const operations = [
      ['Book library upload', syncPersonalBookCloud(true)],
      ['Lesson continuation upload', appStore.publishSessionHandoff(true)],
      ['Learning state refresh', appStore.refreshRemoteLearningState(true)],
      ['Content progress upload', syncAllContentProgress()],
      ['Content engagement upload', syncContentEngagement()],
      ['Learning activity upload', syncLearningActivity()],
      ['Reading transcript upload', syncReadingTranscripts()],
      ['Reading speech upload', syncReadingPageSpeech(appStore.studentId, Date.now(), undefined, true)],
      ['Reader vocabulary upload', syncReaderVocabulary(appStore.studentId)],
      ['Diagnostics upload', syncApplicationTelemetry()],
      ['Film report upload', syncMovieLearningReports()],
    ] as const;
    const results = await Promise.allSettled(operations.map(([, operation]) => operation));
    await Promise.all([loadLevelActivity(true), refreshPendingActivityCount(), refreshPendingReadingTranscriptCount(), refreshPendingMovieReportCount()]);
    const failures = results.flatMap((result, index) => result.status === 'rejected'
      ? [{ operation: operations[index]![0], detail: syncErrorMessage(result.reason) }]
      : []);
    if (pendingUploadCount.value > 0) {
      const primaryFailure = pendingMovieReportCount.value > 0
        ? failures.find((failure) => failure.operation === 'Film report upload') ?? failures[0]
        : failures[0];
      const additionalFailures = failures.filter((failure) => failure !== primaryFailure);
      Notify.create({
        type: 'warning',
        icon: 'cloud_off',
        message: primaryFailure
          ? `${primaryFailure.operation}: ${primaryFailure.detail}`
          : `${pendingUploadCount.value} update${pendingUploadCount.value === 1 ? '' : 's'} remain on this device because the server did not acknowledge them.`,
        caption: additionalFailures.length > 0
          ? `Also failed: ${additionalFailureSummary(additionalFailures.map((failure) => failure.operation))}. Your local data is safe.`
          : 'Your local data is safe. Fix the issue above, then try again.',
        timeout: 12_000,
      });
    } else {
      const backgroundRefreshFailed = failures.length > 0;
      Notify.create({
        type: 'positive',
        icon: 'cloud_done',
        message: backgroundRefreshFailed
          ? 'Saved learning data uploaded. Background refresh will retry automatically.'
          : 'Learning data uploaded and refreshed.',
      });
    }
  } catch (error) {
    Notify.create({
      type: 'negative',
      icon: 'cloud_off',
      message: `Sync failed: ${syncErrorMessage(error)}`,
      caption: 'Your local data is still saved.',
      timeout: 12_000,
    });
  } finally {
    isManualSyncRunning.value = false;
  }
}
function additionalFailureSummary(operations: string[]): string {
  const visible = operations.slice(0, 2).join(', ');
  const remaining = operations.length - 2;
  return remaining > 0 ? `${visible}, and ${remaining} more` : visible;
}
function syncErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim()) return error.message.trim();
  if (typeof error === 'string' && error.trim()) return error.trim();
  return 'Unknown synchronization error.';
}
function handleRuntimeError(event: ErrorEvent) {
  void recordApplicationTelemetry({
    studentId: appStore.studentId,
    type: 'runtime-error',
    severity: 'error',
    route: String(route.name ?? 'unknown'),
    errorCode: event.error instanceof Error ? event.error.name : 'ErrorEvent',
  });
}
function handleUnhandledRejection(event: PromiseRejectionEvent) {
  void recordApplicationTelemetry({
    studentId: appStore.studentId,
    type: 'unhandled-rejection',
    severity: 'error',
    route: String(route.name ?? 'unknown'),
    errorCode: event.reason instanceof Error ? event.reason.name : 'UnhandledRejection',
  });
}
function handleDailyServerMaintenanceFinished() {
  void refreshPendingBulkLessonDownloads();
}

function handleBeforeInstallPrompt(event: Event) {
  event.preventDefault();
  deferredInstallPrompt.value = event as BeforeInstallPromptEvent;
}

function handleAppInstalled() {
  deferredInstallPrompt.value = null;
  isPwaInstalled.value = true;
  showInstallHelp.value = false;
  Notify.create({ type: 'positive', icon: 'check_circle', message: 'Mentor AI installed' });
}

async function installPwa() {
  const prompt = deferredInstallPrompt.value;
  if (!prompt) {
    showInstallHelp.value = true;
    return;
  }

  await prompt.prompt();
  const choice = await prompt.userChoice;
  deferredInstallPrompt.value = null;
  if (choice.outcome === 'dismissed') {
    Notify.create({
      message: 'Installation cancelled',
      caption: 'You can install Mentor AI later.',
      timeout: 3500,
    });
  }
}

function toggleTheme() {
  isDarkTheme.value = !isDarkTheme.value;
  applyTheme(isDarkTheme.value);
  saveThemePreference(isDarkTheme.value ? 'dark' : 'light');
}

function applyTheme(useDarkTheme: boolean) {
  Dark.set(useDarkTheme);
  document.documentElement.classList.toggle('mentor-theme-dark', useDarkTheme);
}

async function loadAuthConfiguration() {
  try {
    const configuration = await fetchAuthConfiguration();
    googleClientId.value = configuration.googleClientId;
  } catch {
    googleClientId.value = null;
  }
}

async function signInWithGoogle() {
  if (!googleClientId.value) {
    Notify.create({
      type: 'warning',
      icon: 'login',
      message: 'Google sign-in is not configured yet',
      caption: 'Set GOOGLE_CLIENT_ID and GOOGLE_ALLOWED_EMAILS on the backend.',
      timeout: 7000,
    });
    return;
  }

  showGoogleSignIn.value = true;

  try {
    await loadGoogleIdentityScript();
    await nextTick();

    const googleIdentity = window.google?.accounts?.id;
    const button = googleSignInButton.value;
    if (!googleIdentity || !button) {
      throw new Error('Google Sign-In is unavailable.');
    }

    googleIdentity.initialize({
      client_id: googleClientId.value,
      callback: (response) => {
        if (!response.credential) return;

        void completeGoogleSignIn(response.credential);
      },
    });
    button.replaceChildren();
    googleIdentity.renderButton(button, {
      theme: isDarkTheme.value ? 'filled_black' : 'outline',
      size: 'large',
      width: 280,
    });
  } catch {
    showGoogleSignIn.value = false;
    Notify.create({
      type: 'negative',
      icon: 'error',
      message: 'Could not open Google sign-in',
      caption: 'Check your internet connection and try again.',
    });
  }
}

async function completeGoogleSignIn(credential: string) {
  try {
    const session = await signInWithGoogleCredential(credential);
    await appStore.signIn(session);
    showGoogleSignIn.value = false;
    window.dispatchEvent(new Event('mentor-ai:google-sign-in-complete'));
  } catch {
    Notify.create({
      type: 'negative',
      icon: 'error',
      message: 'Google sign-in failed',
      caption: 'Make sure this Google account is allowed and try again.',
    });
  }
}

function signOut() {
  void appStore.signOut();
}

function loadGoogleIdentityScript(): Promise<void> {
  if (window.google?.accounts?.id) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Google Identity Services failed to load.'));
    document.head.appendChild(script);
  });
}

function readSavedTheme() {
  const savedTheme = readThemePreference();

  if (savedTheme === 'dark') {
    return true;
  }

  if (savedTheme === 'light') {
    return false;
  }

  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

</script>
