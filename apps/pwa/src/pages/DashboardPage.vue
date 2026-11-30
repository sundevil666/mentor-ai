<template>
  <q-page
    class="learning-page"
    :class="[
      `category-theme--${selectedLessonLibrary}`,
      { 'learning-page--lesson': appStore.session && !appStore.isLessonComplete && currentExercise },
      { 'learning-page--dated-library': !appStore.session && hasLessonDates },
    ]"
  >
    <section class="learning-shell">
      <transition :name="learningTransitionName">
        <section v-if="!appStore.isHydrated" key="hydrating" class="learning-start">
          <p class="learning-start__eyebrow">Loading</p>
          <h1>Restoring your lesson</h1>
        </section>

        <section v-else-if="!appStore.session" key="choice" class="learning-start">
          <template v-if="selectedLessonLibrary === 'home'">
          <HomeLearningBalance />
          <section class="home-capacity" aria-label="Рекомендация нагрузки на сегодня">
            <div>
              <strong>Сегодня: {{ capacity.level === 'high' ? 'содержательный урок' : capacity.level === 'medium' ? 'средний урок' : 'короткий минимум' }}</strong>
              <p>{{ capacity.reason }}<template v-if="capacity.comparableSessions"> Похожих завершённых занятий: {{ capacity.comparableSessions }}.</template><template v-if="independentPractice.total"> Без образца: {{ independentPractice.independent }}/{{ independentPractice.total }} шагов.</template></p>
            </div>
            <q-btn v-if="capacityLesson" color="primary" no-caps :label="`Начать: ${capacityLesson.title}`" @click="offerLessonChoice(capacityLesson)" />
            <q-btn flat no-caps :label="capacityOverride ? 'Силы появились' : 'Сегодня форс-мажор'" @click="toggleCapacityOverride" />
          </section>
          <HomeMentorAdvice :statistics="appStore.statisticsSnapshots" :student-id="appStore.studentId" />

          <section class="home-work-lists" aria-label="Your learning lists">
            <q-tabs v-model="selectedHomeListTab" dense no-caps align="justify" active-color="primary" indicator-color="primary" class="home-work-tabs">
              <q-tab name="required" icon="priority_high" :label="`Priority · ${requiredLessonItems.length}`" />
              <q-tab name="started" icon="play_circle" :label="`In progress · ${startedContentItems.length}`" />
            </q-tabs>
            <q-tab-panels v-model="selectedHomeListTab" animated swipeable class="home-work-panels" :class="`home-work-panels--${selectedHomeListTab}`">
              <q-tab-panel name="required" class="home-work-panel home-work-panel--required">
                <div v-if="requiredLessonItems.length" class="home-work-list">
                  <article v-for="item in requiredLessonItems" :key="item.id" class="priority-link home-work-card home-work-card--required" :class="{ 'priority-link--resume': item.kind === 'paused' }">
                    <button type="button" class="priority-link__main" @click="openRequiredLesson(item)">
                      <q-icon :name="lessonCategoryIcon(item.category)" size="26px" />
                      <span>
                        <small>{{ item.status }} · {{ item.skillLabel }}<template v-if="item.progress !== null"> · {{ item.progress }}%</template></small>
                        <strong>{{ item.title }}</strong>
                      </span>
                      <q-icon name="arrow_forward" size="24px" />
                    </button>
                  </article>
                </div>
                <p v-else class="home-work-empty">Block is empty</p>
              </q-tab-panel>
              <q-tab-panel name="started" class="home-work-panel home-work-panel--started">
                <div v-if="startedContentItems.length" class="home-work-list">
                  <article v-for="item in startedContentItems" :key="item.id" class="priority-link priority-link--resume home-work-card home-work-card--started">
                    <button type="button" class="priority-link__main" @click="openStartedContent(item)">
                      <q-icon :name="item.icon" size="26px" />
                      <span>
                        <small>{{ item.label }}<template v-if="item.progress !== null"> · {{ item.progress }}%</template></small>
                        <strong>{{ item.title }}</strong>
                      </span>
                      <q-icon name="arrow_forward" size="24px" />
                    </button>
                  </article>
                </div>
                <p v-else class="home-work-empty">Block is empty</p>
              </q-tab-panel>
            </q-tab-panels>
          </section>

          </template>

          <section v-else class="training-library">
            <div class="training-library__heading">
              <div>
                <p class="learning-start__eyebrow">{{ activeTrainingLibrary.label }}</p>
                <h1>{{ activeTrainingLibrary.title }}</h1>
              </div>
              <q-icon :name="activeTrainingLibrary.icon" size="42px" color="primary" />
            </div>

            <div class="training-library__workspace" :class="{ 'training-library__workspace--dates': hasLessonDates }">
              <nav v-if="hasLessonDates" class="lesson-dates" :aria-label="`${activeTrainingLibrary.label} lesson dates`">
                <p class="lesson-dates__title">Lesson dates</p>
                <button
                  v-for="date in activeLessonDates"
                  :key="date.dateKey"
                  type="button"
                  class="lesson-dates__button"
                  :class="{ 'lesson-dates__button--selected': selectedLessonDate === date.dateKey, 'lesson-dates__button--completed': date.completed === date.total }"
                  :aria-current="selectedLessonDate === date.dateKey ? 'date' : undefined"
                  :aria-label="`${date.dateLabel}: ${date.completed} of ${date.total} completed${date.completed === date.total ? ', all completed' : ''}`"
                  @click="selectLessonDate(date.dateKey)"
                >
                  <q-icon :name="date.completed === date.total ? 'check_circle' : 'calendar_today'" size="20px" />
                  <span><time :datetime="date.dateKey">{{ date.dateLabel }}</time><small>{{ date.completed }} / {{ date.total }} completed</small></span>
                  <q-icon v-if="selectedLessonDate === date.dateKey" name="chevron_right" size="20px" />
                </button>
              </nav>
              <div
                class="training-library__list"
                :role="hasLessonDates ? 'region' : undefined"
                :aria-label="hasLessonDates ? 'Lessons for selected date' : undefined"
                :tabindex="hasLessonDates ? 0 : undefined"
              >
                <section
                  v-for="section in activeTrainingLessonSections"
                  :key="section.state"
                  class="training-library__progress-section"
                >
                  <h2 v-if="!hasLessonDates" class="training-library__progress-heading">{{ section.label }}</h2>
                  <section
                    v-for="group in section.groups"
                    :key="group.dateKey"
                    class="training-library__date-group"
                  >
                    <h3 v-if="!hasLessonDates" class="training-library__date-heading">
                      <q-icon name="calendar_today" />
                      <time :datetime="group.dateKey">{{ group.dateLabel }}</time>
                    </h3>
                    <article
                      v-for="lesson in group.lessons"
                      :key="lesson.templateKey"
                      class="training-library-card"
                      :class="`training-library-card--${lessonProgressState(lesson.templateKey)}`"
                    >
                      <button type="button" class="training-library-card__body" @click="offerLessonChoice(lesson)">
                        <span class="training-library-card__topline">
                          <span class="training-library-card__title">{{ lesson.title }}</span>
                          <span class="training-library-card__status">
                            <q-icon :name="lessonProgressIcon(lesson.templateKey)" />
                            {{ lessonProgressLabel(lesson.templateKey) }}
                          </span>
                        </span>
                        <strong v-if="lessonProgressState(lesson.templateKey) !== 'completed'">{{ lesson.focus }}</strong>
                        <span>{{ lesson.minutes }} min<template v-if="lesson.recommendedStudyWindow"> · {{ lesson.recommendedStudyWindow }}</template></span>
                      </button>
                      <ContentMentorFeedback category="lesson" :content-id="lesson.templateKey" hide-select-after-feedback />
                      <div class="training-library-card__offline">
                        <q-icon
                          :name="libraryDownloadIcon(lesson.templateKey)"
                          :color="libraryDownloadStatus[lesson.templateKey] === 'ready' ? 'positive' : 'grey-7'"
                          size="20px"
                        />
                        <span>{{ libraryDownloadLabel(lesson.templateKey) }}</span>
                        <q-btn
                          color="primary"
                          :icon="libraryDownloadStatus[lesson.templateKey] === 'ready' ? 'check' : 'download'"
                          :label="libraryDownloadStatus[lesson.templateKey] === 'ready' ? 'Downloaded' : 'Download'"
                          :loading="libraryDownloadStatus[lesson.templateKey] === 'downloading'"
                          :disable="libraryDownloadStatus[lesson.templateKey] === 'ready'"
                          dense
                          flat
                          no-caps
                          @click="downloadLibraryLesson(lesson)"
                        />
                      </div>
                    </article>
                  </section>
                </section>
              </div>
            </div>
          </section>
        </section>

        <AppDetailLayout
          v-else-if="!appStore.isLessonComplete && currentExercise"
          key="exercise"
          class="lesson-stage"
        >
          <template #header>
            <div class="lesson-nav">
            <q-btn
              class="app-back-button"
              color="primary"
              flat
              icon="arrow_back"
              round
              :aria-label="lessonBackLabel"
              @click="handleLessonBack"
            >
              <q-tooltip>{{ lessonBackLabel }}</q-tooltip>
            </q-btn>
            <span class="lesson-nav__category">{{ lessonCategoryLabel(generatedLessonCategory(appStore.session.lesson)) }}</span>
            <div class="lesson-nav__status">
              <span>{{ displayedLessonProgress }}% complete</span>
              <q-btn
                v-if="isListeningPlayer"
                color="primary"
                dense
                flat
                :icon="offlineAudioIcon"
                :label="offlineAudioStatus === 'downloading' ? `${offlineAudioProgress}%` : undefined"
                no-caps
                :disable="offlineAudioStatus === 'downloading'"
                aria-label="Offline audio"
                @click="prepareListeningOfflineAudio(true)"
              >
                <q-tooltip>{{ offlineAudioTooltip }}</q-tooltip>
              </q-btn>
              <q-btn
                v-if="isListeningPlayer"
                color="primary"
                dense
                flat
                :icon="isListeningPlaylistVisible ? 'playlist_remove' : 'playlist_play'"
                round
                :aria-label="isListeningPlaylistVisible ? 'Hide text list' : 'Show text list'"
                @click="toggleListeningPlaylist"
              >
                <q-tooltip>{{
                  isListeningPlaylistVisible ? 'Hide text list' : 'Show text list'
                }}</q-tooltip>
              </q-btn>
              <q-btn
                color="primary"
                dense
                flat
                icon="info_outline"
                round
                aria-label="Lesson details"
              >
                <q-tooltip>Lesson details</q-tooltip>
                <q-menu anchor="bottom right" self="top right">
                  <div class="lesson-info-popover">
                    <span>{{ appStore.session.lesson.title }}</span>
                    <strong>{{ selectedListeningItem?.title ?? currentExercise.prompt }}</strong>
                    <p>{{ currentExercise.microLesson }}</p>
                  </div>
                </q-menu>
              </q-btn>
            </div>
            </div>
          </template>

          <div
            class="lesson-time-progress"
            role="group"
            :aria-label="`Lesson progress. ${lessonTotalTimeLabel}. ${lessonRemainingTimeLabel}.`"
          >
            <div class="lesson-time-progress__labels">
              <span>{{ lessonTotalTimeLabel }}</span>
              <span>{{ lessonRemainingTimeLabel }}</span>
            </div>
            <q-linear-progress
              :value="displayedTimeProgressRatio"
              color="primary"
              track-color="grey-4"
              rounded
              size="8px"
            />
          </div>

          <ContentMentorFeedback
            v-if="currentLessonFeedbackContentId"
            class="lesson-stage__feedback"
            category="lesson"
            :content-id="currentLessonFeedbackContentId"
          />

          <transition :name="exerciseTransitionName">
            <div
              v-if="isSpokenExercise"
              :key="currentExercise.id"
              class="dialogue-drill"
            >
              <ExerciseBrief
                :exercise="currentExercise"
                :show-tip="isExerciseAnswerVisible"
                :lesson-title="appStore.session.lesson.title"
                :step="appStore.session.currentExerciseIndex + 1"
                :total="appStore.session.lesson.exercises.length"
              />
              <section class="exercise-workspace" aria-label="Ответ и проверка">
                <div class="exercise-workspace__heading"><q-icon name="forum" size="20px" /><h2>Твой ответ</h2></div>

              <div v-if="dialogueExpectedText" class="dialogue-drill__native">
                <div class="lesson-answer-reveal__header">
                  <span>Образец ответа</span>
                  <q-btn
                    color="primary"
                    dense
                    flat
                    round
                    :icon="isExerciseAnswerVisible ? 'visibility_off' : 'visibility'"
                    :aria-label="isExerciseAnswerVisible ? 'Hide answer' : 'Show answer'"
                    @click="toggleExerciseAnswer"
                  >
                    <q-tooltip>{{ isExerciseAnswerVisible ? 'Hide answer' : 'Show answer' }}</q-tooltip>
                  </q-btn>
                </div>
                <strong
                  :class="{ 'lesson-answer--concealed': !isExerciseAnswerVisible }"
                  :aria-hidden="!isExerciseAnswerVisible"
                >
                  <template v-for="(segment, index) in dialogueExpectedSegments" :key="`${index}:${segment.text}`">
                    <mark v-if="segment.matched" class="dialogue-drill__matched-word">{{ segment.text }}</mark>
                    <template v-else>{{ segment.text }}</template>
                  </template>
                </strong>
              </div>

              <div
                :class="[
                  'dialogue-drill__recorder',
                  {
                    'dialogue-drill__recorder--active': speechRecordingPhase === 'recording',
                    'dialogue-drill__recorder--captured': dialogueAnswerStatus === 'correct',
                    'dialogue-drill__recorder--error': speechRecognitionError || dialogueAnswerStatus === 'incorrect',
                  },
                ]"
                role="status"
                aria-live="polite"
              >
                <q-btn
                  class="dialogue-drill__record-button"
                  :color="speechRecordingPhase === 'recording' ? 'negative' : 'primary'"
                  :icon="speechRecordingPhase === 'recording' ? 'stop_circle' : 'mic'"
                  :label="speechRecordingButtonLabel"
                  :loading="speechRecordingPhase === 'preparing' || speechRecordingPhase === 'checking'"
                  unelevated
                  no-caps
                  :disable="!speechRecognitionAvailable || speechRecordingPhase === 'preparing' || speechRecordingPhase === 'checking'"
                  @click="recordDialogueAnswer"
                />
                <q-btn
                  class="dialogue-drill__continue"
                  :color="dialogueAnswerStatus === 'correct' ? 'positive' : 'primary'"
                  :label="exerciseNavigation.nextLabel"
                  unelevated
                  :disable="exerciseNavigation.nextDisabled"
                  @click="submit"
                />
                <q-btn class="dialogue-drill__play-button" color="primary" flat icon="volume_up" round @click="playAudio">
                  <q-tooltip>Play native answer</q-tooltip>
                </q-btn>
                <span class="dialogue-drill__recorder-status">
                  <q-icon :name="speechStatusIcon" size="20px" />
                  <span>
                    <strong>{{ speechStatusTitle }}</strong>
                    <small>{{ speechSupportMessage }}</small>
                  </span>
                </span>
                <div v-if="exerciseNavigation.showPrevious" class="dialogue-drill__step-navigation">
                  <q-btn
                    color="primary"
                    flat
                    icon="arrow_back"
                    label="Previous"
                    no-caps
                    :disable="exerciseNavigation.previousDisabled"
                    @click="handleLessonBack"
                  />
                </div>
              </div>

              <q-input
                v-model="answer"
                :class="`dialogue-answer-field dialogue-answer--${dialogueAnswerStatus}`"
                :color="dialogueAnswerStatus === 'correct' ? 'positive' : undefined"
                :error="dialogueAnswerStatus === 'incorrect'"
                hide-bottom-space
                :label="isRecognizingSpeech ? 'Предварительный текст — ещё не проверен' : 'Распознанная речь'"
                outlined
                :readonly="isRecognizingSpeech || !speechRecognitionCaptured || dialogueAnswerStatus === 'correct'"
                :tabindex="!isRecognizingSpeech && speechRecognitionCaptured && dialogueAnswerStatus === 'incorrect' ? 0 : -1"
                @update:model-value="onDialogueTranscriptCorrection"
              >
                <template v-if="dialogueAnswerStatus !== 'idle'" #append>
                  <q-icon
                    :color="dialogueAnswerStatus === 'correct' ? 'positive' : 'negative'"
                    :name="dialogueAnswerStatus === 'correct' ? 'check_circle' : 'cancel'"
                  />
                </template>
              </q-input>
              <small v-if="!isRecognizingSpeech && speechRecognitionCaptured && dialogueAnswerStatus === 'incorrect'">
                Если распознавание ошиблось, исправь текст выше. Проверка обновится без повторной записи.
              </small>
              </section>
            </div>

            <div v-else-if="!isListeningPlayer" :key="currentExercise.id" class="exercise-standard">
              <ExerciseBrief
                :exercise="currentExercise"
                :lesson-title="appStore.session.lesson.title"
                :step="appStore.session.currentExerciseIndex + 1"
                :total="appStore.session.lesson.exercises.length"
              />
              <section class="exercise-workspace" aria-label="Ответ и проверка">
                <div class="exercise-workspace__heading"><q-icon name="forum" size="20px" /><h2>Твой ответ</h2></div>

              <div v-if="currentExercise.audioText" class="audio-row">
                <q-btn color="primary" flat icon="volume_up" round @click="playAudio">
                  <q-tooltip>Play audio</q-tooltip>
                </q-btn>
                <span
                  :class="{ 'lesson-answer--concealed': isSpeakingLesson && !isExerciseAnswerVisible }"
                  :aria-hidden="isSpeakingLesson && !isExerciseAnswerVisible"
                >{{ currentExercise.audioText }}</span>
                <q-btn
                  v-if="isSpeakingLesson"
                  color="primary"
                  dense
                  flat
                  round
                  :icon="isExerciseAnswerVisible ? 'visibility_off' : 'visibility'"
                  :aria-label="isExerciseAnswerVisible ? 'Hide answer' : 'Show answer'"
                  @click="toggleExerciseAnswer"
                >
                  <q-tooltip>{{ isExerciseAnswerVisible ? 'Hide answer' : 'Show answer' }}</q-tooltip>
                </q-btn>
              </div>

              <q-option-group
                v-if="currentExercise.options?.length"
                v-model="answer"
                class="exercise-options"
                :options="optionList"
                color="primary"
              />

              <div class="lesson-actions">
                <q-btn
                  v-if="exerciseNavigation.showPrevious"
                  color="primary"
                  flat
                  icon="arrow_back"
                  label="Previous"
                  no-caps
                  :disable="exerciseNavigation.previousDisabled"
                  @click="handleLessonBack"
                />
                <q-btn
                  :color="standardAnswerStatus === 'correct' ? 'positive' : 'primary'"
                  :label="exerciseNavigation.nextLabel"
                  unelevated
                  :disable="exerciseNavigation.nextDisabled"
                  @click="submit"
                />
              </div>
              </section>
            </div>

            <div v-else :key="currentExercise.id" class="listening-player">
              <ExerciseBrief
                :exercise="currentExercise"
                :show-tip="false"
                :lesson-title="appStore.session.lesson.title"
                :step="appStore.session.currentExerciseIndex + 1"
                :total="appStore.session.lesson.exercises.length"
                compact
              />
              <div
                :class="[
                  'listening-player__body',
                  { 'listening-player__body--playlist-hidden': !isListeningPlaylistVisible },
                ]"
              >
                <aside class="listening-player__playlist">
                  <button
                    v-for="sentence in listeningSentences"
                    :key="sentence.id"
                    :class="[
                      'listening-player__playlist-item',
                      {
                        'listening-player__playlist-item--active':
                          sentence.id === activeListeningSentenceItem?.id,
                      },
                    ]"
                    type="button"
                    @click="selectListeningSentence(sentence)"
                  >
                    <strong>{{ sentence.number }}</strong>
                    <span>{{ sentence.text }}</span>
                  </button>
                </aside>

                <div
                  ref="listeningTextElement"
                  :class="[
                    'listening-player__text',
                    {
                      'listening-player__text--translation-visible': isListeningTranslationVisible,
                    },
                  ]"
                  @scroll="handleListeningTextScroll"
                >
                  <div class="listening-player__step-navigation">
                    <q-btn
                      v-if="exerciseNavigation.showPrevious"
                      color="primary"
                      flat
                      icon="arrow_back"
                      label="Previous"
                      no-caps
                      :disable="exerciseNavigation.previousDisabled"
                      @click="handleLessonBack"
                    />
                    <q-btn
                      color="primary"
                      :label="exerciseNavigation.nextLabel"
                      no-caps
                      unelevated
                      @click="completeListeningExercise"
                    />
                  </div>
                  <q-btn
                    class="listening-player__translate-button"
                    :color="isListeningTranslationVisible ? 'secondary' : 'primary'"
                    flat
                    icon="translate"
                    :label="isListeningTranslationVisible ? 'EN' : 'RU'"
                    no-caps
                    @click="toggleListeningTranslation"
                  >
                    <q-tooltip>{{
                      isListeningTranslationVisible ? 'Show English' : 'Перевести на русский'
                    }}</q-tooltip>
                  </q-btn>
                  <p class="listening-player__sentence listening-player__sentence--previous">
                    {{
                      isListeningTranslationVisible
                        ? translateListeningSentence(previousListeningSentenceItem?.text ?? '')
                        : (previousListeningSentenceItem?.text ?? '')
                    }}
                  </p>
                  <p
                    :class="[
                      'listening-player__sentence',
                      'listening-player__sentence--current',
                      {
                        'listening-player__sentence--compact':
                          (activeListeningSentenceItem?.text.length ?? 0) > 72,
                        'listening-player__sentence--dense':
                          (activeListeningSentenceItem?.text.length ?? 0) > 110,
                      },
                    ]"
                  >
                    <span
                      v-if="isListeningTranslationVisible"
                      class="listening-player__translated-current"
                    >
                      {{ translateListeningSentence(activeListeningSentenceItem?.text ?? '') }}
                    </span>
                    <span
                      v-for="token in listeningTokens.slice(
                        activeListeningSentenceItem?.startWordIndex ?? 0,
                        (activeListeningSentenceItem?.endWordIndex ?? -1) + 1,
                      )"
                      v-else
                      :key="token.index"
                      :data-token-index="token.index"
                      :class="[
                        'listening-player__token',
                        {
                          'listening-player__token--active':
                            token.index >= activeWordIndex && token.index <= activeWordEndIndex,
                          'listening-player__token--past': token.index < activeWordIndex,
                        },
                      ]"
                    >{{ token.word }}{{ token.trailing }}</span>
                  </p>
                  <p class="listening-player__sentence listening-player__sentence--next">
                    {{
                      isListeningTranslationVisible
                        ? translateListeningSentence(nextListeningSentenceItem?.text ?? '')
                        : (nextListeningSentenceItem?.text ?? '')
                    }}
                  </p>
                </div>
              </div>

            </div>
          </transition>

          <template v-if="isListeningPlayer" #controls>
            <div class="listening-player__controls">
              <q-btn color="primary" flat icon="keyboard_double_arrow_left" round @click="jumpSentence(-1)">
                <q-tooltip>Previous sentence</q-tooltip>
              </q-btn>
              <q-btn
                color="blue-7"
                class="app-play-button listening-player__play-button"
                unelevated
                :icon="isListeningPaused ? 'play_arrow' : isListeningStarting || isListeningSpeaking ? 'pause' : 'play_arrow'"
                round
                @click="toggleListeningPlayback"
              >
                <q-tooltip>{{ isListeningPaused ? 'Resume' : isListeningStarting || isListeningSpeaking ? 'Pause' : 'Play' }}</q-tooltip>
              </q-btn>
              <q-btn
                aria-label="Start from the beginning"
                color="primary"
                flat
                icon="restart_alt"
                round
                @click="resetListeningToBeginning"
              >
                <q-tooltip>Start from the beginning</q-tooltip>
              </q-btn>
              <q-btn color="primary" flat icon="keyboard_double_arrow_right" round @click="jumpSentence(1)">
                <q-tooltip>Next sentence</q-tooltip>
              </q-btn>
              <q-btn class="listening-player__word-control" color="primary" flat icon="skip_previous" round @click="jumpWord(-1)">
                <q-tooltip>Previous word</q-tooltip>
              </q-btn>
              <q-btn class="listening-player__word-control" color="primary" flat icon="skip_next" round @click="jumpWord(1)">
                <q-tooltip>Next word</q-tooltip>
              </q-btn>
              <q-btn aria-label="More playback options" color="primary" flat icon="more_vert" round>
                <q-tooltip>More playback options</q-tooltip>
                <q-menu anchor="top right" self="bottom right">
                  <q-list class="listening-player__options-menu">
                    <q-item>
                      <q-item-section avatar><q-icon color="primary" name="repeat" /></q-item-section>
                      <q-item-section>
                        <q-item-label>Repeat selected text</q-item-label>
                      </q-item-section>
                      <q-item-section side>
                        <q-toggle
                          :model-value="isListeningRepeatEnabled"
                          color="primary"
                          aria-label="Repeat selected text"
                          @update:model-value="toggleListeningRepeat"
                        />
                      </q-item-section>
                    </q-item>
                    <q-separator />
                    <q-item-label header>Playback speed</q-item-label>
                    <AudioPlaybackSpeedMenu
                      options-only
                      :model-value="listeningPlaybackRate"
                      :persistence-key="listeningProgressKey ? `listening:${listeningProgressKey}` : null"
                      @update:model-value="setListeningPlaybackRate"
                    />
                  </q-list>
                </q-menu>
              </q-btn>
            </div>
          </template>
        </AppDetailLayout>

        <section v-else key="complete" class="lesson-complete">
          <p class="lesson-complete__eyebrow">Lesson complete</p>
          <h1>Great job! You completed the lesson.</h1>
          <p>Your progress is saved. You can choose the next lesson now.</p>
          <q-btn
            color="primary"
            icon="check_circle"
            label="Back to lessons"
            no-caps
            unelevated
            @click="finishLessonAndReturnToLibrary"
          />
        </section>
      </transition>
    </section>

    <q-dialog v-model="showLessonChoiceDialog">
      <q-card class="lesson-choice-dialog">
        <q-card-section>
          <div class="text-h6">Какой урок сейчас подойдёт?</div>
          <p class="q-mb-none q-mt-sm">{{ capacity.reason }} Выбери по силам сегодня — оба урока останутся доступны.</p>
        </q-card-section>
        <q-card-section class="lesson-choice-dialog__options">
          <q-btn v-if="normalLessonChoice" color="primary" no-caps unelevated :label="`Обычный · ${normalLessonChoice.minutes} мин · ${normalLessonChoice.title}`" @click="confirmLessonChoice(normalLessonChoice)" />
          <q-btn v-if="lightLessonChoice" color="secondary" no-caps outline :label="`Лайт · ${lightLessonChoice.minutes} мин · ${lightLessonChoice.title}`" @click="confirmLessonChoice(lightLessonChoice)" />
        </q-card-section>
        <q-card-actions align="right"><q-btn v-close-popup flat no-caps label="Пока не начинать" /></q-card-actions>
      </q-card>
    </q-dialog>

    <q-dialog v-model="showLessonUpdateDialog" persistent>
      <q-card class="lesson-update-dialog">
        <q-card-section>
          <div class="text-h6">Lesson update available</div>
          <p class="q-mb-none q-mt-sm">
            {{ pendingLessonUpdate?.choice.title }} has newer text and audio. Update it before playback so the lesson and voice track match.
          </p>
        </q-card-section>
        <q-card-section v-if="lessonUpdateError" class="text-negative">
          {{ lessonUpdateError }}
        </q-card-section>
        <q-card-actions align="right">
          <q-btn
            color="primary"
            icon="system_update_alt"
            label="Update lesson"
            no-caps
            unelevated
            :loading="isLessonUpdateInstalling"
            @click="installPendingLessonUpdate"
          />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </q-page>
</template>

<script setup lang="ts">
import type { GeneratedLesson, LearningContext, PreferredLessonDevice } from '@mentor-ai/shared';
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import {
  clampIndex,
  findLastNumberIndex,
  formatClockTime,
  getSentenceStartWordIndexes,
  normalizeListeningSentence,
  readHomePreference,
  saveHomePreference,
  tokenizeListeningText,
} from 'src/services/dashboard-listening';
import { useRoute, useRouter } from 'vue-router';
import { resolveDashboardTrainingCategory, resolveLessonReturnDestination, synchronizeDashboardLessonRoute, type DashboardTrainingCategory } from 'src/services/navigation-category';
import { sortMaterialsNewestFirst } from 'src/services/material-order';
import { groupLessonsByProgressAndReleaseDate, groupLessonDates, resolveSelectedLessonDate } from 'src/services/lesson-library-order';
import {
  createCurrentActivitySuggestion,
  createLearningContext,
} from 'src/services/learning-context';
import {
  calculateCompletedExerciseRatio,
  calculateLessonProgressRatio,
  calculatePlaybackProgress,
  calculateRemainingSeconds,
  estimateAudioTotalSeconds,
  formatRemainingClockTime,
} from 'src/services/lesson-time-progress';
import {
  hasActiveSpeechPlayback,
  isSpeechBatchCached,
  isSpeechSynthesisAvailable,
  pauseSpeech,
  preloadSpeechBatch,
  preserveDialogueSpeakerLabels,
  resumeSpeech,
  setActiveSpeechPlaybackRate,
  setActiveSpeechRepeat,
  speakWithPreferredVoice,
  stopSpeech,
} from 'src/services/speech-synthesis';
import AudioPlaybackSpeedMenu from 'src/components/AudioPlaybackSpeedMenu.vue';
import ExerciseBrief from 'src/components/ExerciseBrief.vue';
import AppDetailLayout from 'src/components/AppDetailLayout.vue';
import {
  type ContinuousSpeechRecognition,
  startContinuousSpeechRecognition,
  isSpeechRecognitionAvailable,
  recognizeSpeechOnce,
  stopSpeechRecognition,
} from 'src/services/speech-recognition';
import {
  prepareLocalSpeechTranscriber,
  startLocalReadingTranscriber,
  type LocalReadingTranscriber,
} from 'src/services/local-reading-transcriber';
import {
  chooseBestDialogueTranscript,
  isExactDialogueAnswer,
  getDialogueExpectedSegments,
  isConfidentDialogueAnswer,
  resolveDialogueExpectedText,
} from 'src/services/dialogue-speech';
import {
  readListeningProgressPreference,
  saveListeningProgressPreference,
} from 'src/services/user-preferences';
import { useAppStore } from 'src/stores/app-store';
import {
  calculateLessonSessionProgress,
  canFinishRepeatedLesson,
  getLessonExerciseNavigation,
} from 'src/services/home-lesson-progress';
import {
  getSpeechTextsContentVersion,
  isOfflineSpeechLessonUpdateAvailable,
  markOfflineLessonOpened,
  readOfflineLessons,
  isGeneratedLessonAvailableOffline,
  readOfflineGeneratedLessons,
  replaceOfflineSpeechLesson,
} from 'src/services/offline-library';
import { fetchCurrentLesson } from 'src/services/api-client';
import { downloadGeneratedLessonOffline, fetchFreshLessonCatalog } from 'src/services/offline-lesson-updates';
import {
  buildGeneratedLessonLinks,
  generatedLessonCategory,
  mergeAvailableLessonCatalog,
  selectProgressLessonCatalog,
  type LessonProgressState,
} from 'src/services/lesson-category-progress';
import { isLessonAnswerReady, requiresExactLessonAnswer, requiresSpokenLessonAnswer } from 'src/services/lesson-answer-readiness';
import { audioLibrary } from 'src/services/audio-library';
import { storyLibrary } from 'src/services/story-library';
import { loadAllContentProgress } from 'src/services/content-progress';
import { belongsToRequiredLessons, belongsToStartedLessons } from 'src/services/home-lesson-lists';
import { selectUnfinishedStartedContent, type StartedContentState } from 'src/services/home-started-content';
import { listPersonalBooks, type PersonalBook } from 'src/services/personal-book-library';
import HomeLearningBalance from 'src/components/HomeLearningBalance.vue';
import { lessonEffort, recommendLessonCapacity, summarizeIndependentPractice } from 'src/services/lesson-capacity';
import { mentorDb } from 'src/services/indexed-db';
import HomeMentorAdvice from 'src/components/HomeMentorAdvice.vue';
import ContentMentorFeedback from 'src/components/ContentMentorFeedback.vue';
import {
  loadContentEngagementSummaries,
  recordContentEngagement,
  type ContentEngagementSummary,
} from 'src/services/content-engagement';

type LessonChoice = {
  templateKey: string;
  title: string;
  focus: string;
  preferredDevice?: PreferredLessonDevice;
};
type ListeningPlaylistItem = {
  id: string;
  title: string;
  text: string;
};
type ListeningSentenceItem = {
  id: string;
  itemId: string;
  number: number;
  text: string;
  startWordIndex: number;
  endWordIndex: number;
};
type TrainingLibraryKey = 'home' | DashboardTrainingCategory;
type LessonReturnDestination = TrainingLibraryKey | 'specific-lessons';
type TrainingLibraryLesson = LessonChoice & { addedAt: string; mode: 'home' | 'listening' | 'speaking'; minutes: number; concept?: GeneratedLesson['concept']; recommendedStudyWindow?: string };
type HomeLesson = TrainingLibraryLesson & { category: DashboardTrainingCategory; skillLabel: string };
type HomeListTab = 'required' | 'started';
type RequiredLessonItem = {
  id: string;
  kind: 'paused' | 'remote' | 'lesson';
  sessionId: string;
  lesson?: HomeLesson;
  title: string;
  category: DashboardTrainingCategory;
  skillLabel: string;
  status: string;
  progress: number | null;
};
type StartedContentItem = {
  id: string;
  category: 'lesson' | 'audio' | 'reading';
  contentId: string;
  title: string;
  label: string;
  icon: string;
  progress: number;
};
type PendingLessonUpdate = {
  choice: TrainingLibraryLesson;
  context: LearningContext;
  speechTexts: string[];
};

const appStore = useAppStore();
const route = useRoute();
const router = useRouter();
const answer = ref('');
const isExerciseAnswerVisible = ref(false);
const activeWordIndex = ref(0);
const activeWordEndIndex = ref(0);
const activeExercisePlaybackProgress = ref(0);
const activeAudioTotalSeconds = ref(0);
const isListeningSpeaking = ref(false);
const isListeningStarting = ref(false);
const isListeningPaused = ref(false);
const isListeningRepeatEnabled = ref(false);
const isListeningTranslationVisible = ref(false);
const isListeningPlaylistVisible = ref(false);
const isLessonLibraryVisible = ref(false);
const savedHomeListTab = readHomePreference('mentor-ai:home-list-tab');
const selectedHomeListTab = ref<HomeListTab>(savedHomeListTab === 'started' ? 'started' : 'required');
const rawStartedContent = ref<ReturnType<typeof selectUnfinishedStartedContent>>([]);
const personalBooks = ref<PersonalBook[]>([]);
const selectedLessonLibrary = ref<TrainingLibraryKey>(resolveDashboardTrainingCategory(route.query.training) ?? 'home');
const lessonReturnDestination = ref<LessonReturnDestination>('home');
const activeEngagementContentId = ref<string | null>(null);
const currentLessonFeedbackContentId = computed(() => (
  appStore.session?.lesson.lessonTemplateKey
  ?? activeEngagementContentId.value
  ?? appStore.session?.lesson.id
  ?? null
));
const lessonEngagementSummaries = ref(new Map<string, ContentEngagementSummary>());
const libraryDownloadStatus = ref<Record<string, 'idle' | 'checking' | 'downloading' | 'ready' | 'error'>>({});
const newLessonCatalog = ref<GeneratedLesson[]>([]);
watch(() => appStore.session?.lesson, (lesson) => {
  if (lesson && !newLessonCatalog.value.some((candidate) => candidate.id === lesson.id)) {
    newLessonCatalog.value = [...newLessonCatalog.value, lesson];
  }
});
const showLessonUpdateDialog = ref(false);
const showLessonChoiceDialog = ref(false);
const normalLessonChoice = ref<TrainingLibraryLesson | null>(null);
const lightLessonChoice = ref<TrainingLibraryLesson | null>(null);
const isLessonUpdateInstalling = ref(false);
const lessonUpdateError = ref('');
const pendingLessonUpdate = ref<PendingLessonUpdate | null>(null);
const offlineAudioStatus = ref<'idle' | 'downloading' | 'ready' | 'error'>('idle');
const offlineAudioProgress = ref(0);
const speechRecordingPhase = ref<'idle' | 'preparing' | 'recording' | 'checking'>('idle');
const isRecognizingSpeech = computed(() => speechRecordingPhase.value !== 'idle');
const speechRecordingButtonLabel = computed(() => ({
  preparing: 'Подготовка…',
  recording: 'Остановить запись',
  checking: 'Проверяем…',
  idle: speechRecognitionCaptured.value ? 'Записать ещё раз' : 'Записать ответ',
})[speechRecordingPhase.value]);
const speechRecognitionError = ref('');
const speechRecognitionProgress = ref('');
const dialogueAnswerStatus = ref<'idle' | 'correct' | 'incorrect'>('idle');
let dialogueRecognitionRunId = 0;
let dialogueSpeechStream: MediaStream | null = null;
let dialogueLocalTranscriber: LocalReadingTranscriber | null = null;
let dialogueLivePreview: ContinuousSpeechRecognition | null = null;
let dialogueRecordingTimeout = 0;
const speechRecognitionCaptured = ref(false);
const selectedListeningItemId = ref<string | null>(null);
const activeSpeechRunId = ref(0);
const learningTransitionName = ref('learning-slide-forward');
const exerciseTransitionName = ref('exercise-slide-forward');
const listeningTextElement = ref<HTMLElement | null>(null);
const isListeningAutoScrollPaused = ref(false);
const listeningPlaybackRate = ref(1);
let listeningAutoScrollPauseTimer: number | undefined;
let isProgrammaticListeningScroll = false;
let programmaticListeningScrollUntil = 0;
let offlineAudioDownloadRunId = 0;
let measuredListeningDurationSeconds = 0;
let measuredListeningTokenCount = 0;
let measuredListeningSegments = new Set<number>();

const currentExercise = computed(() => appStore.currentExercise);
const lessonEstimatedMinutes = computed(() =>
  Math.max(1, Math.round(appStore.session?.lesson.estimatedMinutes ?? 1)),
);
const currentExerciseProgress = computed(() => {
  if (isListeningPlayer.value && listeningTokens.value.length > 1) {
    return clampIndex(activeWordIndex.value, 0, listeningTokens.value.length - 1)
      / (listeningTokens.value.length - 1);
  }

  return activeExercisePlaybackProgress.value;
});
const lessonProgressRatio = computed(() => {
  const session = appStore.session;

  if (!session || session.lesson.exercises.length === 0) {
    return 0;
  }

  if (session.completedAt) {
    return 1;
  }

  return calculateLessonProgressRatio(
    session.currentExerciseIndex,
    currentExerciseProgress.value,
    session.lesson.exercises.length,
    Boolean(session.completedAt),
  );
});
const displayedLessonProgress = computed(() => {
  const session = appStore.session;
  if (!session) return 0;

  return Math.round(calculateCompletedExerciseRatio(
    session.currentExerciseIndex,
    session.lesson.exercises.length,
    Boolean(session.completedAt),
  ) * 100);
});
const currentExercisePlaybackText = computed(() => (
  currentExercise.value && requiresSpokenLessonAnswer(currentExercise.value)
    ? resolveDialogueExpectedText(currentExercise.value)
    : currentExercise.value?.audioText?.trim() ?? ''
));
const hasCurrentExerciseAudio = computed(() => Boolean(currentExercisePlaybackText.value));
const estimatedCurrentAudioSeconds = computed(() => {
  const wordCount = isListeningPlayer.value
    ? listeningTokens.value.length
    : currentExercisePlaybackText.value.split(/\s+/).filter(Boolean).length;

  return estimateAudioTotalSeconds(wordCount);
});
const displayedTimeProgressRatio = computed(() =>
  hasCurrentExerciseAudio.value ? currentExerciseProgress.value : lessonProgressRatio.value,
);
const displayedTotalSeconds = computed(() =>
  hasCurrentExerciseAudio.value
    ? activeAudioTotalSeconds.value || estimatedCurrentAudioSeconds.value
    : lessonEstimatedMinutes.value * 60,
);
const lessonRemainingSeconds = computed(() => calculateRemainingSeconds(
  displayedTotalSeconds.value,
  displayedTimeProgressRatio.value,
));
const lessonTotalTimeLabel = computed(() => formatClockTime(displayedTotalSeconds.value));
const lessonRemainingTimeLabel = computed(() => formatRemainingClockTime(lessonRemainingSeconds.value));
const isListeningPlayer = computed(() => {
  if (!appStore.session || !currentExercise.value) {
    return false;
  }

  return currentExercise.value.type === 'listening-text';
});
const isSpokenExercise = computed(
  () => Boolean(currentExercise.value && requiresSpokenLessonAnswer(currentExercise.value)),
);
const isSpeakingLesson = computed(() => (
  appStore.session ? generatedLessonCategory(appStore.session.lesson) === 'speaking' : false
));
const dialogueExpectedText = computed(() => currentExercisePlaybackText.value);
const dialogueExpectedSegments = computed(() => getDialogueExpectedSegments(
  speechRecognitionCaptured.value ? answer.value : '',
  dialogueExpectedText.value,
));
const isRepeatedLesson = computed(() => canFinishRepeatedLesson(
  appStore.session?.lesson.lessonTemplateKey,
  lessonCompletionCounts.value,
));
const standardAnswerReady = computed(() => Boolean(currentExercise.value && isLessonAnswerReady(
  currentExercise.value,
  answer.value,
  appStore.session?.lesson.localEvaluation ?? [],
)));
const standardAnswerRequiresMatch = computed(() => Boolean(currentExercise.value && requiresExactLessonAnswer(
  currentExercise.value,
  appStore.session?.lesson.localEvaluation ?? [],
)));
const standardAnswerStatus = computed(() => {
  if (isSpokenExercise.value || isListeningPlayer.value || !standardAnswerRequiresMatch.value || !answer.value.trim()) return 'idle';
  return standardAnswerReady.value ? 'correct' : 'incorrect';
});
const exerciseNavigation = computed(() => getLessonExerciseNavigation(
  isRepeatedLesson.value,
  appStore.session?.currentExerciseIndex ?? 0,
  isListeningPlayer.value
    || (isSpokenExercise.value
      ? dialogueAnswerStatus.value === 'correct'
      : standardAnswerReady.value),
  isSpokenExercise.value || standardAnswerRequiresMatch.value,
));
const localSpeechRecognitionAvailable = computed(() => (
  typeof navigator !== 'undefined'
  && typeof navigator.mediaDevices?.getUserMedia === 'function'
  && typeof MediaRecorder !== 'undefined'
));
const speechRecognitionAvailable = computed(() => (
  localSpeechRecognitionAvailable.value || isSpeechRecognitionAvailable()
));
const speechSupportMessage = computed(() => {
  if (speechRecordingPhase.value === 'checking') return 'Запись завершена. Подожди результат проверки — говорить больше не нужно.';
  if (isRecognizingSpeech.value) {
    return speechRecognitionProgress.value || 'Speak now. Tap Stop recording when you finish.';
  }

  if (speechRecognitionError.value) {
    return speechRecognitionError.value;
  }

  if (speechRecognitionCaptured.value) {
    return dialogueAnswerStatus.value === 'correct'
      ? 'Your answer matches the native phrase.'
      : 'The recognized answer does not match yet. Tap Record again to retry.';
  }

  if (!speechRecognitionAvailable.value) {
    return 'Voice recognition is not available on this device.';
  }

  return 'Нажми «Записать ответ» и произнеси фразу. После паузы запись завершится сама.';
});
const speechStatusTitle = computed(() => {
  if (speechRecordingPhase.value === 'preparing') return 'Готовим микрофон';
  if (speechRecordingPhase.value === 'checking') return 'Проверяем ответ';
  if (speechRecordingPhase.value === 'recording') return 'Идёт запись';
  if (speechRecognitionError.value) return 'Recording failed';
  if (dialogueAnswerStatus.value === 'correct') return 'Correct answer';
  if (dialogueAnswerStatus.value === 'incorrect') return 'Try again';
  if (!speechRecognitionAvailable.value) return 'Voice recording unavailable';
  return 'Можно говорить';
});
const speechStatusIcon = computed(() => {
  if (speechRecordingPhase.value === 'preparing' || speechRecordingPhase.value === 'checking') return 'hourglass_top';
  if (speechRecordingPhase.value === 'recording') return 'graphic_eq';
  if (speechRecognitionError.value) return 'error_outline';
  if (dialogueAnswerStatus.value === 'correct') return 'check_circle';
  if (dialogueAnswerStatus.value === 'incorrect') return 'cancel';
  if (!speechRecognitionAvailable.value) return 'mic_off';
  return 'mic_none';
});
const listeningPlaylist = computed<ListeningPlaylistItem[]>(() => {
  const lesson = appStore.session?.lesson;

  if (!lesson) {
    return [];
  }

  return lesson.exercises
    .map((exercise, index) => {
      const text = (
        exercise.audioText ?? (exercise.type === 'listening-text' ? exercise.prompt : '')
      ).trim();

      if (!text) {
        return null;
      }

      return {
        id: exercise.id,
        title: exercise.prompt || `Text ${index + 1}`,
        text,
      };
    })
    .filter((item): item is ListeningPlaylistItem => item !== null);
});
const selectedListeningItem = computed(() => {
  const playlist = listeningPlaylist.value;

  return playlist.find((item) => item.id === selectedListeningItemId.value) ?? playlist[0] ?? null;
});
const listeningText = computed(
  () => preserveDialogueSpeakerLabels(
    selectedListeningItem.value?.text ??
      currentExercise.value?.audioText ??
      currentExercise.value?.prompt ??
      '',
  ),
);
const listeningTokens = computed(() => tokenizeListeningText(listeningText.value));
const listeningSentences = computed<ListeningSentenceItem[]>(() => {
  const item = selectedListeningItem.value;
  const tokens = listeningTokens.value;

  if (!item) {
    return [];
  }

  const starts = getSentenceStartWordIndexes(tokens);

  return starts.map((startWordIndex, sentenceIndex) => {
    const endWordIndex = (starts[sentenceIndex + 1] ?? tokens.length) - 1;

    return {
      id: `${item.id}:${startWordIndex}`,
      itemId: item.id,
      number: sentenceIndex + 1,
      text: tokens
        .slice(startWordIndex, endWordIndex + 1)
        .map((token) => `${token.word}${token.trailing}`)
        .join('')
        .replace(/\s+/g, ' ')
        .trim(),
      startWordIndex,
      endWordIndex,
    };
  });
});
const listeningProgressKey = computed(() => {
  const session = appStore.session;
  const item = selectedListeningItem.value;

  if (!session || !item || !isListeningPlayer.value) {
    return null;
  }

  return `${session.lesson.id}:${item.id}`;
});
const offlineAudioIcon = computed(() => {
  if (offlineAudioStatus.value === 'ready') return 'offline_pin';
  if (offlineAudioStatus.value === 'error') return 'cloud_download';
  if (offlineAudioStatus.value === 'downloading') return 'downloading';
  return 'download_for_offline';
});
const offlineAudioTooltip = computed(() => {
  if (offlineAudioStatus.value === 'ready') return 'This lesson is ready offline';
  if (offlineAudioStatus.value === 'error') return 'Offline audio is incomplete. Tap to retry.';
  if (offlineAudioStatus.value === 'downloading') {
    return `Preparing offline audio: ${offlineAudioProgress.value}%`;
  }
  return 'Download this lesson for offline listening';
});
const sentenceStartWordIndexes = computed(() => getSentenceStartWordIndexes(listeningTokens.value));
const activeListeningSentenceIndex = computed(() => {
  const itemId = selectedListeningItem.value?.id;
  const exactIndex = listeningSentences.value.findIndex(
    (sentence) =>
      sentence.itemId === itemId &&
      activeWordIndex.value >= sentence.startWordIndex &&
      activeWordIndex.value <= sentence.endWordIndex,
  );

  return exactIndex >= 0 ? exactIndex : 0;
});
const activeListeningSentenceItem = computed(
  () => listeningSentences.value[activeListeningSentenceIndex.value] ?? null,
);
const previousListeningSentenceItem = computed(
  () => listeningSentences.value[activeListeningSentenceIndex.value - 1] ?? null,
);
const nextListeningSentenceItem = computed(
  () => listeningSentences.value[activeListeningSentenceIndex.value + 1] ?? null,
);
const optionList = computed(
  () => currentExercise.value?.options?.map((option) => ({ label: option, value: option })) ?? [],
);
const currentSuggestion = computed(() =>
  createCurrentActivitySuggestion(appStore.preferredWorkShift, appStore.activitySnapshots, capacityNow.value, appStore.myShiftActivity),
);
const capacityNow = ref(new Date());
const capacityOverride = ref(false);
const independentPractice = ref({ independent: 0, total: 0 });
const capacityKey = computed(() => `mentor-ai:capacity-override:${appStore.studentId}:${capacityNow.value.toLocaleDateString('sv-SE')}`);
const capacity = computed(() => recommendLessonCapacity(currentSuggestion.value, appStore.activitySnapshots, appStore.statisticsSnapshots, capacityOverride.value ? 'recovery' : null, capacityNow.value));
const capacityLesson = computed(() => {
  const available = generatedHomeLessons.value.filter((lesson) => lessonProgressState(lesson.templateKey) !== 'completed');
  const preferred = available.filter((lesson) => lessonEffort(lesson.recommendedStudyWindow) === capacity.value.level);
  const pool = preferred.length ? preferred : capacity.value.level === 'high' ? available.filter((lesson) => lessonEffort(lesson.recommendedStudyWindow) !== 'recovery') : available;
  return pool.sort((left, right) => {
    const leftPriority = newLessonCatalog.value.find((item) => (item.lessonTemplateKey ?? item.id) === left.templateKey)?.priority ?? 0;
    const rightPriority = newLessonCatalog.value.find((item) => (item.lessonTemplateKey ?? item.id) === right.templateKey)?.priority ?? 0;
    return rightPriority - leftPriority || right.addedAt.localeCompare(left.addedAt);
  })[0] ?? null;
});
function toggleCapacityOverride() {
  capacityOverride.value = !capacityOverride.value;
  try { if (capacityOverride.value) localStorage.setItem(capacityKey.value, 'recovery'); else localStorage.removeItem(capacityKey.value); } catch { /* Current view still responds. */ }
}
async function refreshIndependentPractice() {
  try {
    const db = await mentorDb;
    const records = await db.getAll('concept-evidence') as Array<{ studentId: string; createdAt: string; results: import('@mentor-ai/shared').ExerciseResult[] }>;
    independentPractice.value = summarizeIndependentPractice(records.filter((record) => record.studentId === appStore.studentId && record.createdAt >= new Date(capacityNow.value.getTime() - 30 * 86400000).toISOString()));
  } catch { independentPractice.value = { independent: 0, total: 0 }; }
}
watch(() => appStore.statisticsSnapshots.length, () => { void refreshIndependentPractice(); });
let capacityTimer: ReturnType<typeof setInterval> | undefined;
const trainingLibraries: Record<DashboardTrainingCategory, {
  label: string;
  title: string;
  icon: string;
  lessons: TrainingLibraryLesson[];
}> = {
  grammar: {
    label: 'Grammar',
    title: 'Grammar lessons',
    icon: 'spellcheck',
    lessons: [],
  },
  listening: {
    label: 'Listen',
    title: 'Listening lessons',
    icon: 'headphones',
    lessons: [
      { templateKey: 'commute-listening', addedAt: '2026-08-24T10:00:00.000Z', title: 'Commute listening', focus: 'A complete listening session for the journey', mode: 'listening', minutes: 10 },
      { templateKey: 'shop-listening', addedAt: '2026-08-24T10:00:01.000Z', title: 'At a small shop', focus: 'Follow a short dialogue and understand a real request', mode: 'listening', minutes: 7 },
    ],
  },
  speaking: {
    label: 'Speak',
    title: 'Speaking lessons',
    icon: 'record_voice_over',
    lessons: [
      { templateKey: 'weekly-weak-spots-dialogue', addedAt: '2026-08-24T10:00:00.000Z', title: 'Work conversation', focus: 'Say five complete phrases for a real workday', mode: 'speaking', minutes: 9 },
      { templateKey: 'polite-speaking', addedAt: '2026-08-24T10:00:01.000Z', title: 'Polite requests', focus: 'Keep a conversation going when you need help', mode: 'speaking', minutes: 7 },
    ],
  },
  vocabulary: {
    label: 'Vocabulary',
    title: 'Vocabulary lessons',
    icon: 'translate',
    lessons: [
      { templateKey: 'greetings-vocabulary', addedAt: '2026-08-24T10:00:00.000Z', title: 'Vocabulary Growth: greetings', focus: 'Recognize, recall, and use everyday greetings', mode: 'home', concept: 'vocabulary', minutes: 5 },
      { templateKey: 'work-vocabulary', addedAt: '2026-08-24T10:00:01.000Z', title: 'Vocabulary Growth: work words', focus: 'Practice useful words for your workday', mode: 'home', concept: 'vocabulary', minutes: 5 },
      { templateKey: 'travel-vocabulary', addedAt: '2026-08-24T10:00:02.000Z', title: 'Vocabulary Growth: travel words', focus: 'Recall practical words for travel and commuting', mode: 'home', concept: 'vocabulary', minutes: 5 },
    ],
  },
};
const generatedHomeLessons = computed<HomeLesson[]>(() => buildGeneratedLessonLinks(newLessonCatalog.value));
const lessonsByTrainingCategory = computed(() => ({
  grammar: generatedHomeLessons.value.filter((lesson) => lesson.category === 'grammar'),
  listening: sortMaterialsNewestFirst([...generatedHomeLessons.value.filter((lesson) => lesson.category === 'listening'), ...trainingLibraries.listening.lessons]),
  speaking: sortMaterialsNewestFirst([...generatedHomeLessons.value.filter((lesson) => lesson.category === 'speaking'), ...trainingLibraries.speaking.lessons]),
  vocabulary: sortMaterialsNewestFirst([...generatedHomeLessons.value.filter((lesson) => lesson.category === 'vocabulary'), ...trainingLibraries.vocabulary.lessons]),
}));
const activeTrainingLibrary = computed(() => {
  const category = selectedLessonLibrary.value === 'home' ? 'grammar' : selectedLessonLibrary.value;
  return { ...trainingLibraries[category], lessons: lessonsByTrainingCategory.value[category] };
});
const allHomeLessons = computed<HomeLesson[]>(() => [
  ...trainingLibraries.listening.lessons.map((lesson) => ({ ...lesson, category: 'listening' as const, skillLabel: 'Listening' })),
  ...trainingLibraries.speaking.lessons.map((lesson) => ({ ...lesson, category: 'speaking' as const, skillLabel: 'Speaking' })),
  ...trainingLibraries.vocabulary.lessons.map((lesson) => ({ ...lesson, category: 'vocabulary' as const, skillLabel: 'Vocabulary' })),
  ...generatedHomeLessons.value,
]);
const lessonCompletionCounts = computed(() => {
  const counts = new Map<string, number>();
  for (const snapshot of appStore.statisticsSnapshots) {
    const keys = new Set([snapshot.lessonTemplateKey, snapshot.lessonId].filter((key): key is string => Boolean(key)));
    for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
});
function lessonProgressState(templateKey: string): LessonProgressState {
  const generatedLessonId = newLessonCatalog.value.find(
    (lesson) => (lesson.lessonTemplateKey ?? lesson.id) === templateKey,
  )?.id;
  const summaries = [templateKey, generatedLessonId]
    .filter((key): key is string => Boolean(key))
    .map((key) => lessonEngagementSummaries.value.get(key));
  const completedByEngagement = summaries.some((summary) => (summary?.fullPlays ?? 0) > 0 || (summary?.finishes ?? 0) > 0);
  const startedByEngagement = summaries.some((summary) => (summary?.starts ?? 0) > 0);
  if ((lessonCompletionCounts.value.get(templateKey) ?? 0) > 0
    || (generatedLessonId && (lessonCompletionCounts.value.get(generatedLessonId) ?? 0) > 0)
    || completedByEngagement) {
    return 'completed';
  }
  if (startedByEngagement || appStore.pausedSessions.some((session) => session.lesson.lessonTemplateKey === templateKey)) {
    return 'started';
  }
  return 'new';
}
const hasLessonDates = computed(() => selectedLessonLibrary.value === 'speaking' || selectedLessonLibrary.value === 'listening');
function readSelectedLessonDate(category: string): string | null {
  try { return localStorage.getItem(`mentor-ai:${category}-selected-date`); } catch { return null; }
}
const savedLessonDates = ref<Record<string, string | null>>({
  speaking: readSelectedLessonDate('speaking'),
  listening: readSelectedLessonDate('listening'),
});
const activeLessonDates = computed(() => groupLessonDates(
  activeTrainingLibrary.value.lessons,
  (lesson) => lessonProgressState(lesson.templateKey),
));
const selectedLessonDate = computed(() => resolveSelectedLessonDate(savedLessonDates.value[selectedLessonLibrary.value] ?? null, activeLessonDates.value));
function selectLessonDate(dateKey: string) {
  const category = selectedLessonLibrary.value;
  savedLessonDates.value[category] = dateKey;
  try { localStorage.setItem(`mentor-ai:${category}-selected-date`, dateKey); } catch { /* Keep selection usable when storage is unavailable. */ }
}
const activeTrainingLessonSections = computed(() => {
  const sections = groupLessonsByProgressAndReleaseDate(
    activeTrainingLibrary.value.lessons,
    (lesson) => lessonProgressState(lesson.templateKey),
    hasLessonDates.value ? ['started', 'new', 'completed'] : undefined,
  );
  if (!hasLessonDates.value) return sections;
  return sections.map((section) => ({
    ...section,
    groups: section.groups.filter((group) => group.dateKey === selectedLessonDate.value),
  })).filter((section) => section.groups.length > 0);
});
function lessonProgressLabel(templateKey: string) {
  const state = lessonProgressState(templateKey);
  if (state === 'completed') return 'Completed';
  if (state === 'started') return 'In progress';
  return 'Not started';
}
function lessonProgressIcon(templateKey: string) {
  const state = lessonProgressState(templateKey);
  if (state === 'completed') return 'check_circle';
  if (state === 'started') return 'pending';
  return 'radio_button_unchecked';
}

async function refreshLessonProgressStates() {
  lessonEngagementSummaries.value = await loadContentEngagementSummaries('lesson');
}

function handleLessonEngagementChange() {
  void refreshLessonProgressStates();
  void refreshStartedContent();
}

async function refreshStartedContent() {
  const [progress, books] = await Promise.all([
    loadAllContentProgress(),
    listPersonalBooks(),
  ]);
  rawStartedContent.value = selectUnfinishedStartedContent(progress);
  personalBooks.value = books;
}
const homeLessonQueue = computed(() => {
  return [...allHomeLessons.value].sort((left, right) => (
    right.addedAt.localeCompare(left.addedAt) || left.templateKey.localeCompare(right.templateKey)
  ));
});
function lessonSessionProgress(session: typeof appStore.pausedSessions[number]) {
  return calculateLessonSessionProgress(session.currentExerciseIndex, session.lesson.exercises.length);
}
const requiredLessonItems = computed<RequiredLessonItem[]>(() => {
  const requiredLessons = selectProgressLessonCatalog(fetchedLessonCatalog.value, newLessonCatalog.value)
    .filter((lesson) => lesson.doFirst === true);
  const requiredKeys = new Set(requiredLessons.flatMap((lesson) => [lesson.id, lesson.lessonTemplateKey].filter(
    (key): key is string => Boolean(key),
  )));
  const localAttempts = new Map(appStore.pausedSessions.map((session) => [
    session.lesson.lessonTemplateKey ?? session.lesson.id,
    session,
  ]));
  const remoteAttempts = new Map(appStore.remoteSessionHandoffs.map((session) => [
    session.lesson.lessonTemplateKey ?? session.lesson.id,
    session,
  ]));

  return homeLessonQueue.value
    .filter((lesson) => belongsToRequiredLessons(
      requiredKeys.has(lesson.templateKey),
      lessonProgressState(lesson.templateKey) === 'completed',
    ))
    .map((lesson): RequiredLessonItem => {
      const local = localAttempts.get(lesson.templateKey);
      const remote = remoteAttempts.get(lesson.templateKey);
      if (local) return {
        id: `paused:${local.id}`,
        kind: 'paused',
        sessionId: local.id,
        lesson,
        title: lesson.title,
        category: lesson.category,
        skillLabel: lesson.skillLabel,
        status: 'Must finish',
        progress: lessonSessionProgress(local),
      };
      if (remote) return {
        id: `remote:${remote.id}`,
        kind: 'remote',
        sessionId: remote.id,
        lesson,
        title: lesson.title,
        category: lesson.category,
        skillLabel: lesson.skillLabel,
        status: 'Must finish',
        progress: calculateLessonSessionProgress(remote.currentExerciseIndex, remote.lesson.exercises.length),
      };
      return {
        id: `lesson:${lesson.templateKey}`,
        kind: 'lesson',
        sessionId: '',
        lesson,
        title: lesson.title,
        category: lesson.category,
        skillLabel: lesson.skillLabel,
        status: 'Must complete',
        progress: null,
      };
    });
});

const startedContentItems = computed<StartedContentItem[]>(() => {
  const lessons = new Map<string, HomeLesson>();
  for (const lesson of allHomeLessons.value) lessons.set(lesson.templateKey, lesson);
  for (const generated of newLessonCatalog.value) {
    const lesson = allHomeLessons.value.find((candidate) => candidate.templateKey === (generated.lessonTemplateKey ?? generated.id));
    if (lesson) lessons.set(generated.id, lesson);
  }
  const requiredKeys = new Set(selectProgressLessonCatalog(fetchedLessonCatalog.value, newLessonCatalog.value)
    .filter((lesson) => lesson.doFirst === true)
    .flatMap((lesson) => [lesson.id, lesson.lessonTemplateKey].filter((key): key is string => Boolean(key))));
  const audios = new Map([...audioLibrary, ...storyLibrary].map((item) => [item.id, item]));
  const books = new Map(personalBooks.value.map((book) => [book.id, book]));

  const resolveItem = (item: StartedContentState): StartedContentItem | null => {
    const lesson = lessons.get(item.contentId);
    const audio = audios.get(item.contentId);
    const book = books.get(item.contentId);
    if (lesson) return {
      id: `started:${item.category}:${item.contentId}`,
      category: 'lesson',
      contentId: item.contentId,
      title: lesson.title,
      label: lesson.skillLabel,
      icon: lessonCategoryIcon(lesson.category),
      progress: item.progress,
    };
    if (audio) return {
      id: `started:${item.category}:${item.contentId}`,
      category: 'audio',
      contentId: item.contentId,
      title: audio.title,
      label: storyLibrary.some((story) => story.id === item.contentId) ? 'Audio story' : 'Listening',
      icon: 'headphones',
      progress: item.progress,
    };
    if (book) return {
      id: `started:${item.category}:${item.contentId}`,
      category: 'reading',
      contentId: item.contentId,
      title: book.title,
      label: 'Reading',
      icon: 'menu_book',
      progress: item.progress,
    };
    return null;
  };

  return rawStartedContent.value
    .filter((item) => item.category !== 'lesson' || belongsToStartedLessons(requiredKeys.has(item.contentId), item.progress))
    .map(resolveItem)
    .filter((item): item is StartedContentItem => item !== null);
});

const fetchedLessonCatalog = ref<GeneratedLesson[]>([]);
const lessonBackLabel = computed(() => {
  if ((appStore.session?.currentExerciseIndex ?? 0) > 0) return 'Back to previous step';
  if (lessonReturnDestination.value === 'grammar') return 'Back to Grammar lessons';
  if (lessonReturnDestination.value === 'listening') return 'Back to Listening lessons';
  if (lessonReturnDestination.value === 'speaking') return 'Back to Speaking lessons';
  if (lessonReturnDestination.value === 'vocabulary') return 'Back to Vocabulary lessons';
  if (lessonReturnDestination.value === 'specific-lessons') return 'Back to Specific lessons';
  return 'Back to Home';
});

function lessonCategoryIcon(category: DashboardTrainingCategory) {
  return trainingLibraries[category].icon;
}

function lessonCategoryLabel(category: DashboardTrainingCategory) {
  return trainingLibraries[category].label;
}

async function openTrainingLibrary(library: DashboardTrainingCategory) {
  if (appStore.session) await returnToLessonChoice();
  selectedLessonLibrary.value = library;
  await refreshLibraryDownloadStatuses(lessonsByTrainingCategory.value[library]);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function startLibraryLesson(lesson: TrainingLibraryLesson) {
  const context = createLearningContext(currentSuggestion.value, {
    mode: lesson.mode,
    selectedConcept: lesson.concept ?? 'learning',
    manualConceptChoice: true,
    lessonTemplateKey: lesson.templateKey,
  });
  const deviceLesson = (await readOfflineGeneratedLessons()).find((item) => (item.lessonTemplateKey ?? item.id) === lesson.templateKey)
    ?? readOfflineLessons().find((item) => item.id === lesson.templateKey)?.generatedLesson;
  if (navigator.onLine && lesson.mode !== 'home' && !deviceLesson) {
    try {
      const freshLesson = await fetchCurrentLesson(context, true);
      const speechTexts = getLessonOfflineSpeechTexts(freshLesson.exercises);
      const saved = readOfflineLessons().find((item) => item.id === lesson.templateKey && item.category === lesson.mode);
      if (isOfflineSpeechLessonUpdateAvailable(saved, speechTexts)) {
        pendingLessonUpdate.value = { choice: lesson, context, speechTexts };
        lessonUpdateError.value = '';
        showLessonUpdateDialog.value = true;
        return;
      }
    } catch {
      // Opening the previously downloaded lesson remains possible if the update check is unavailable.
    }
  }
  await beginLibraryLesson(lesson, context);
}

function offerLessonChoice(selected: TrainingLibraryLesson) {
  const generated = newLessonCatalog.value.find((lesson) => (lesson.lessonTemplateKey ?? lesson.id) === selected.templateKey);
  if (!generated) { void startLibraryLesson(selected); return; }
  const candidates = generatedHomeLessons.value.filter((lesson) => {
    const entry = newLessonCatalog.value.find((item) => (item.lessonTemplateKey ?? item.id) === lesson.templateKey);
    return entry?.planId === generated.planId && lessonProgressState(lesson.templateKey) !== 'completed';
  });
  const ranked = (choices: TrainingLibraryLesson[]) => choices.sort((left, right) => {
    if (left.templateKey === selected.templateKey) return -1;
    if (right.templateKey === selected.templateKey) return 1;
    const leftPriority = newLessonCatalog.value.find((item) => (item.lessonTemplateKey ?? item.id) === left.templateKey)?.priority ?? 0;
    const rightPriority = newLessonCatalog.value.find((item) => (item.lessonTemplateKey ?? item.id) === right.templateKey)?.priority ?? 0;
    return rightPriority - leftPriority;
  });
  normalLessonChoice.value = ranked(candidates.filter((lesson) => lessonEffort(lesson.recommendedStudyWindow) !== 'recovery'))[0] ?? null;
  lightLessonChoice.value = ranked(candidates.filter((lesson) => lessonEffort(lesson.recommendedStudyWindow) === 'recovery'))[0] ?? null;
  if (!normalLessonChoice.value || !lightLessonChoice.value) { void startLibraryLesson(selected); return; }
  showLessonChoiceDialog.value = true;
}

function confirmLessonChoice(lesson: TrainingLibraryLesson) {
  showLessonChoiceDialog.value = false;
  void startLibraryLesson(lesson);
}

async function beginLibraryLesson(lesson: TrainingLibraryLesson, context: LearningContext) {
  markOfflineLessonOpened(lesson.templateKey, lesson.mode === 'home' ? 'lessons' : lesson.mode);
  lessonReturnDestination.value = selectedLessonLibrary.value;
  answer.value = '';
  setForwardTransition();
  const outcome = await appStore.startLesson(context);
  if (outcome === 'started') recordLessonStart(lesson.templateKey);
  await syncActiveLessonNavigation();
}

async function installPendingLessonUpdate() {
  const pending = pendingLessonUpdate.value;
  if (!pending || isLessonUpdateInstalling.value) return;
  if (pending.choice.mode === 'home') return;
  isLessonUpdateInstalling.value = true;
  lessonUpdateError.value = '';
  try {
    const result = await preloadSpeechBatch(pending.speechTexts);
    if (result.failed > 0) throw new Error('The new audio could not be downloaded. Check the connection and try again.');
    await replaceOfflineSpeechLesson({
      id: pending.choice.templateKey,
      category: pending.choice.mode,
      title: pending.choice.title,
      speechTexts: pending.speechTexts,
    });
    libraryDownloadStatus.value[pending.choice.templateKey] = 'ready';
    showLessonUpdateDialog.value = false;
    pendingLessonUpdate.value = null;
    await beginLibraryLesson(pending.choice, pending.context);
  } catch (error) {
    lessonUpdateError.value = error instanceof Error ? error.message : 'The lesson could not be updated.';
  } finally {
    isLessonUpdateInstalling.value = false;
  }
}

async function downloadLibraryLesson(lesson: TrainingLibraryLesson) {
  libraryDownloadStatus.value[lesson.templateKey] = 'downloading';
  try {
    const generatedLesson = newLessonCatalog.value.find((item) => (item.lessonTemplateKey ?? item.id) === lesson.templateKey)
      ?? await appStore.loadLesson(createLearningContext(currentSuggestion.value, {
      mode: lesson.mode,
      selectedConcept: lesson.concept ?? 'learning',
      manualConceptChoice: true,
      lessonTemplateKey: lesson.templateKey,
    }), new Date().toISOString());
    await downloadGeneratedLessonOffline(generatedLesson);
    libraryDownloadStatus.value[lesson.templateKey] = 'ready';
  } catch {
    libraryDownloadStatus.value[lesson.templateKey] = 'error';
  }
}

async function refreshLibraryDownloadStatuses(lessons: TrainingLibraryLesson[]) {
  await Promise.all(lessons.map(async (lesson) => {
    if (libraryDownloadStatus.value[lesson.templateKey] === 'downloading') return;
    libraryDownloadStatus.value[lesson.templateKey] = 'checking';
    try {
      const catalogLesson = newLessonCatalog.value.find((item) => (item.lessonTemplateKey ?? item.id) === lesson.templateKey);
      if (catalogLesson) {
        libraryDownloadStatus.value[lesson.templateKey] = await isGeneratedLessonAvailableOffline(catalogLesson) ? 'ready' : 'idle';
        return;
      }
      const saved = readOfflineLessons().find((item) => item.id === lesson.templateKey);
      libraryDownloadStatus.value[lesson.templateKey] = saved?.speechTexts?.length
        && await isSpeechBatchCached(saved.speechTexts) ? 'ready' : 'idle';
    } catch {
      libraryDownloadStatus.value[lesson.templateKey] = 'idle';
    }
  }));
}

let offlineLibraryRefreshTimer: ReturnType<typeof setTimeout> | undefined;
function handleOfflineLibraryChange() {
  clearTimeout(offlineLibraryRefreshTimer);
  offlineLibraryRefreshTimer = setTimeout(refreshVisibleLibraryDownloadStatuses, 150);
}

function refreshVisibleLibraryDownloadStatuses() {
  if (selectedLessonLibrary.value !== 'home') {
    void refreshLibraryDownloadStatuses(activeTrainingLibrary.value.lessons);
  }
}

watch(() => activeTrainingLibrary.value.lessons, handleOfflineLibraryChange);

function getLessonOfflineSpeechTexts(exercises: Array<{ audioText?: string }>) {
  return exercises.flatMap((exercise) => {
    const text = exercise.audioText?.trim();
    if (!text) return [];
    const tokens = tokenizeListeningText(text);
    const starts = getSentenceStartWordIndexes(tokens);
    return starts.map((start, index) => tokens.slice(start, (starts[index + 1] ?? tokens.length))
      .map((token) => `${token.word}${token.trailing}`).join('').replace(/\s+/g, ' ').trim());
  });
}

function libraryDownloadLabel(templateKey: string) {
  const status = libraryDownloadStatus.value[templateKey];
  if (status === 'ready') return 'Available offline';
  if (status === 'checking') return 'Checking offline availability…';
  if (status === 'downloading') return 'Downloading for offline use…';
  if (status === 'error') return 'Download incomplete — try again';
  return 'Internet required';
}

function libraryDownloadIcon(templateKey: string) {
  const status = libraryDownloadStatus.value[templateKey];
  if (status === 'ready') return 'offline_pin';
  if (status === 'downloading' || status === 'checking') return 'downloading';
  if (status === 'error') return 'cloud_off';
  return 'cloud_queue';
}

async function refreshNewLessonCatalog() {
  const cached = await readOfflineGeneratedLessons().catch(() => []);
  const applyCatalog = (lessons: GeneratedLesson[]) => {
    newLessonCatalog.value = mergeAvailableLessonCatalog(
      lessons,
      cached,
      appStore.session?.lesson ?? null,
      appStore.pausedSessions.map((session) => session.lesson),
    );
  };
  // Render device content before any server request or unrelated dashboard work.
  applyCatalog(cached);
  void fetchFreshLessonCatalog().then((lessons) => {
    fetchedLessonCatalog.value = lessons;
    applyCatalog(lessons);
  }).catch(() => { /* Keep the durable device catalog on network failure. */ });
}

onMounted(async () => {
  try { capacityOverride.value = localStorage.getItem(capacityKey.value) === 'recovery'; } catch { /* Storage can be unavailable. */ }
  capacityTimer = setInterval(() => {
    const previousDay = capacityNow.value.toLocaleDateString('sv-SE');
    capacityNow.value = new Date();
    if (capacityNow.value.toLocaleDateString('sv-SE') !== previousDay) {
      try { capacityOverride.value = localStorage.getItem(capacityKey.value) === 'recovery'; } catch { capacityOverride.value = false; }
    }
  }, 60_000);
  if (!appStore.isHydrated) {
    await appStore.hydrate();
  }
  await refreshIndependentPractice();
  await refreshNewLessonCatalog();
  await refreshStartedContent();
  await refreshLessonProgressStates();
  if (appStore.session) {
    await syncActiveLessonNavigation();
  } else if (route.query.training === 'grammar' || route.query.training === 'listening' || route.query.training === 'speaking' || route.query.training === 'vocabulary') {
    await openTrainingLibrary(route.query.training);
  }

  window.addEventListener('mentor-ai:offline-library-changed', handleOfflineLibraryChange);
  window.addEventListener('mentor-ai:lesson-catalog-changed', refreshNewLessonCatalog);
  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);
  window.addEventListener('beforeunload', handlePageExit);
  window.addEventListener('pagehide', handlePageExit);
  window.addEventListener('mentor-ai:prepare-app-update', handlePrepareAppUpdate);
  window.addEventListener('mentor-content-engagement', handleLessonEngagementChange);
  window.addEventListener('mentor-ai:daily-server-maintenance-finished', handleDailyMaintenanceFinished);
});

onUnmounted(() => {
  clearInterval(capacityTimer);
  clearTimeout(offlineLibraryRefreshTimer);
  stopListeningAudio();
  stopDialogueSpeechRecording();
  resetListeningAutoScroll();
  window.removeEventListener('mentor-ai:offline-library-changed', handleOfflineLibraryChange);
  window.removeEventListener('mentor-ai:lesson-catalog-changed', refreshNewLessonCatalog);
  window.removeEventListener('online', handleOnline);
  window.removeEventListener('offline', handleOffline);
  window.removeEventListener('beforeunload', handlePageExit);
  window.removeEventListener('pagehide', handlePageExit);
  window.removeEventListener('mentor-ai:prepare-app-update', handlePrepareAppUpdate);
  window.removeEventListener('mentor-content-engagement', handleLessonEngagementChange);
  window.removeEventListener('mentor-ai:daily-server-maintenance-finished', handleDailyMaintenanceFinished);
});

watch(selectedHomeListTab, (tab) => saveHomePreference('mentor-ai:home-list-tab', tab));

watch(
  () => route.query.training,
  (training) => {
    if (training === 'grammar' || training === 'listening' || training === 'speaking' || training === 'vocabulary') {
      if (appStore.session && generatedLessonCategory(appStore.session.lesson) === training) {
        selectedLessonLibrary.value = training;
        return;
      }

      void openTrainingLibrary(training);
      return;
    }

    selectedLessonLibrary.value = 'home';
    if (appStore.session) {
      void returnToLessonChoice('home');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  },
);

watch(
  () => appStore.session?.completedAt,
  (completedAt) => {
    const contentId = activeEngagementContentId.value;
    if (!completedAt || !contentId) return;
    activeEngagementContentId.value = null;
  },
);

watch(
  () => currentExercise.value?.id,
  () => {
    isListeningPlaylistVisible.value = false;
    void nextTick(() => window.scrollTo({ top: 0, behavior: 'auto' }));
    answer.value = '';
    dialogueAnswerStatus.value = 'idle';
    dialogueRecognitionRunId += 1;
    speechRecognitionError.value = '';
    speechRecognitionCaptured.value = false;
    stopDialogueSpeechRecording();
    if (isListeningPlayer.value) {
      selectedListeningItemId.value =
        currentExercise.value?.id ?? listeningPlaylist.value[0]?.id ?? null;
      restoreListeningPlayback();
      return;
    }

    if (isSpokenExercise.value && localSpeechRecognitionAvailable.value) {
      prepareLocalSpeechTranscriber();
    }

    resetListeningPlayback();
  },
);

watch(isListeningPlayer, (isActiveListeningPlayer) => {
  if (isActiveListeningPlayer) {
    selectedListeningItemId.value =
      currentExercise.value?.id ?? listeningPlaylist.value[0]?.id ?? null;
    restoreListeningPlayback();
    void nextTick(() => prepareListeningOfflineAudio());
    return;
  }

  offlineAudioDownloadRunId += 1;
  offlineAudioStatus.value = 'idle';
  offlineAudioProgress.value = 0;
  resetListeningPlayback();
});

watch(currentExercise, () => {
  isExerciseAnswerVisible.value = false;
  activeExercisePlaybackProgress.value = 0;
  resetActiveAudioTiming();
});

watch(listeningPlaylist, (playlist) => {
  if (!isListeningPlayer.value || playlist.length === 0) {
    selectedListeningItemId.value = null;
    return;
  }

  if (!playlist.some((item) => item.id === selectedListeningItemId.value)) {
    selectedListeningItemId.value = currentExercise.value?.id ?? playlist[0]?.id ?? null;
  }
});

watch(
  listeningText,
  () => {
    offlineAudioStatus.value = 'idle';
    offlineAudioProgress.value = 0;
    void prepareListeningOfflineAudio();
  },
  { immediate: true },
);

watch([activeWordIndex, activeWordEndIndex], () => {
  saveListeningPlaybackProgress();
  void scrollActiveListeningPhraseIntoView();
});

async function startHomeLesson(lesson: HomeLesson) {
  lessonReturnDestination.value = 'home';
  offerLessonChoice(lesson);
}

async function openRequiredLesson(item: RequiredLessonItem) {
  if (item.kind === 'paused') {
    await resumePausedLesson(item.sessionId);
    return;
  }
  if (item.kind === 'remote') {
    await continueFromDevice(item.sessionId);
    return;
  }
  if (item.lesson) await startHomeLesson(item.lesson);
}

async function openStartedContent(item: StartedContentItem) {
  if (item.category === 'lesson') {
    const paused = appStore.pausedSessions.find((session) => (
      session.lesson.id === item.contentId || session.lesson.lessonTemplateKey === item.contentId
    ));
    if (paused) {
      await resumePausedLesson(paused.id);
      return;
    }
    const remote = appStore.remoteSessionHandoffs.find((session) => (
      session.lesson.id === item.contentId || session.lesson.lessonTemplateKey === item.contentId
    ));
    if (remote) {
      await continueFromDevice(remote.id);
      return;
    }
    const generated = newLessonCatalog.value.find((candidate) => candidate.id === item.contentId);
    const templateKey = generated?.lessonTemplateKey ?? generated?.id ?? item.contentId;
    const lesson = allHomeLessons.value.find((candidate) => candidate.templateKey === templateKey);
    if (lesson) await startHomeLesson(lesson);
    return;
  }
  if (item.category === 'audio') {
    const isStory = storyLibrary.some((story) => story.id === item.contentId);
    await router.push({ name: isStory ? 'audio-stories' : 'audio', query: { [isStory ? 'story' : 'audio']: item.contentId } });
    return;
  }
  if (item.category === 'reading') await router.push({ name: 'reading' });
}

function handleDailyMaintenanceFinished() {
  void refreshStartedContent();
  void refreshLessonProgressStates();
}

async function resumePausedLesson(sessionId: string) {
  setForwardTransition();
  await appStore.resumePausedLesson(sessionId);
  await syncActiveLessonNavigation();
}

function recordLessonStart(contentId: string) {
  activeEngagementContentId.value = contentId;
  void recordContentEngagement({
    studentId: appStore.studentId,
    category: 'lesson',
    contentId,
    type: 'started',
  });
}

async function continueFromDevice(handoffId: string) {
  const handoff = appStore.remoteSessionHandoffs.find((item) => item.id === handoffId);

  if (!handoff) {
    return;
  }

  answer.value = '';
  isLessonLibraryVisible.value = false;
  setForwardTransition();
  await appStore.continueSessionHandoff(handoff);
  await syncActiveLessonNavigation();
}

async function syncActiveLessonNavigation() {
  const training = await synchronizeDashboardLessonRoute(
    appStore.session ? generatedLessonCategory(appStore.session.lesson) : undefined,
    route.query.training,
    async (nextTraining) => {
      await router.replace({
        name: 'dashboard',
        query: { ...route.query, training: nextTraining },
      });
    },
  );

  if (training) {
    selectedLessonLibrary.value = training;
    lessonReturnDestination.value = training;
  }
}

async function submit() {
  if (exerciseNavigation.value.nextDisabled) return;
  if (answer.value.trim().length === 0) {
    if (!isRepeatedLesson.value) return;
    answer.value = currentExercise.value?.expectedResponse?.trim() ?? 'completed';
  }

  const submittedAnswer = isSpokenExercise.value && dialogueAnswerStatus.value === 'correct'
    ? currentExercise.value?.expectedResponse?.trim() ?? answer.value
    : answer.value;
  setForwardTransition();
  await appStore.submitCurrentExercise(submittedAnswer);
}

function toggleExerciseAnswer() {
  const willReveal = !isExerciseAnswerVisible.value;
  isExerciseAnswerVisible.value = willReveal;
  if (willReveal) void appStore.revealCurrentExerciseHint();
}

async function completeListeningExercise() {
  answer.value = 'listened';
  stopListeningAudio();
  await submit();
}

async function recordDialogueAnswer() {
  if (!speechRecognitionAvailable.value) {
    return;
  }

  if (speechRecordingPhase.value === 'preparing' || speechRecordingPhase.value === 'checking') return;
  if (speechRecordingPhase.value === 'recording') {
    finishDialogueSpeechRecording();
    return;
  }

  void appStore.recordCurrentExerciseSpeechAttempt();

  speechRecognitionError.value = '';
  speechRecognitionCaptured.value = false;
  answer.value = '';
  dialogueAnswerStatus.value = 'idle';
  speechRecordingPhase.value = 'preparing';
  speechRecognitionProgress.value = '';
  const recognitionRunId = ++dialogueRecognitionRunId;

  try {
    if (localSpeechRecognitionAvailable.value) {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (recognitionRunId !== dialogueRecognitionRunId) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      dialogueSpeechStream = stream;
      dialogueLocalTranscriber = startLocalReadingTranscriber(dialogueSpeechStream, {
        wholeUtterance: true,
        hasCompleteAnswer: () => isExactDialogueAnswer(answer.value, dialogueExpectedText.value),
        onSpeechEnd: () => {
          if (recognitionRunId === dialogueRecognitionRunId) finishDialogueSpeechRecording();
        },
        onFinished: () => {
          if (recognitionRunId !== dialogueRecognitionRunId) return;
          if (!speechRecognitionCaptured.value) {
            answer.value = '';
            speechRecognitionError.value = 'Не удалось распознать ответ. Нажми «Записать ответ» и попробуй снова.';
          }
          stopDialogueSpeechRecording();
        },
        onTranscript: (transcript) => {
          if (recognitionRunId !== dialogueRecognitionRunId) return;
          // The local result covers the whole recording; replace the provisional
          // browser text instead of selecting a partial fragment against it.
          answer.value = '';
          applyDialogueTranscript(transcript, recognitionRunId);
        },
        onReady: () => {
          if (recognitionRunId !== dialogueRecognitionRunId) return;
          speechRecordingPhase.value = 'recording';
          startDialoguePreview(recognitionRunId);
          dialogueRecordingTimeout = window.setTimeout(() => finishDialogueSpeechRecording(), 25_000);
          speechRecognitionProgress.value = 'Произнеси ответ. После паузы запись завершится сама — нажимать ещё раз не нужно.';
        },
        onProgress: (message) => { if (recognitionRunId === dialogueRecognitionRunId) speechRecognitionProgress.value = `${message}. Keep this screen open.`; },
        onError: (message) => {
          if (recognitionRunId !== dialogueRecognitionRunId || dialogueAnswerStatus.value === 'correct') return;
          speechRecognitionError.value = message;
          stopDialogueSpeechRecording();
        },
        chunkDurationMs: 5_000,
      });
      speechRecognitionProgress.value = 'Preparing Whisper Base English…';
      return;
    }

    speechRecordingPhase.value = 'recording';
    const result = await recognizeSpeechOnce('en-US', undefined, (transcript) => {
      if (recognitionRunId !== dialogueRecognitionRunId) return;
      answer.value = transcript;
    });
    applyDialogueTranscript(result.transcript, recognitionRunId);
  } catch (error) {
    if (recognitionRunId !== dialogueRecognitionRunId) return;
    speechRecognitionCaptured.value = false;
    speechRecognitionError.value =
      error instanceof Error
        ? error.message
        : 'Speech recognition failed. Tap Record answer to try again.';
  } finally {
    if (recognitionRunId === dialogueRecognitionRunId && !dialogueLocalTranscriber) speechRecordingPhase.value = 'idle';
  }
}

function applyDialogueTranscript(transcript: string, recognitionRunId: number) {
  if (recognitionRunId !== dialogueRecognitionRunId || !transcript.trim() || dialogueAnswerStatus.value === 'correct') return;
  const expected = dialogueExpectedText.value;
  const bestTranscript = chooseBestDialogueTranscript(answer.value, transcript, expected);
  const matchesExpected = isConfidentDialogueAnswer(bestTranscript, expected);
  answer.value = bestTranscript;
  speechRecognitionCaptured.value = true;
  dialogueAnswerStatus.value = matchesExpected ? 'correct' : 'incorrect';
  if (matchesExpected) stopDialogueSpeechRecording();
}

function onDialogueTranscriptCorrection(value: string | number | null) {
  if (isRecognizingSpeech.value || !speechRecognitionCaptured.value) return;
  dialogueAnswerStatus.value = isConfidentDialogueAnswer(String(value ?? ''), dialogueExpectedText.value)
    ? 'correct'
    : 'incorrect';
}

function startDialoguePreview(recognitionRunId: number) {
  if (!isSpeechRecognitionAvailable()) return;
  const parts: string[] = [];
  try {
    dialogueLivePreview = startContinuousSpeechRecognition({
      lang: 'en-US',
      onInterim: (text) => {
        if (dialogueLivePreview && recognitionRunId === dialogueRecognitionRunId) answer.value = [...parts, text].join(' ').trim();
      },
      onFinal: (text) => {
        if (!dialogueLivePreview || recognitionRunId !== dialogueRecognitionRunId) return;
        parts.push(text);
        answer.value = parts.join(' ');
      },
      // Partial previews stay provisional; an exact full answer can finish after a pause.
      onError: () => { dialogueLivePreview?.stop(); dialogueLivePreview = null; },
    });
  } catch { /* Local recording remains available without browser preview. */ }
}

function finishDialogueSpeechRecording() {
  if (speechRecordingPhase.value !== 'recording') return;
  if (isExactDialogueAnswer(answer.value, dialogueExpectedText.value)) {
    applyDialogueTranscript(answer.value, dialogueRecognitionRunId);
    return;
  }
  speechRecordingPhase.value = 'checking';
  if (!dialogueLocalTranscriber) {
    stopDialogueSpeechRecording();
    return;
  }
  window.clearTimeout(dialogueRecordingTimeout);
  dialogueLivePreview?.stop();
  dialogueLivePreview = null;
  speechRecognitionProgress.value = 'Checking the full recording…';
  dialogueLocalTranscriber.finish();
  dialogueSpeechStream?.getTracks().forEach(track => track.stop());
}

function stopDialogueSpeechRecording() {
  dialogueRecognitionRunId += 1;
  dialogueLivePreview?.stop();
  dialogueLivePreview = null;
  dialogueLocalTranscriber?.stop();
  dialogueLocalTranscriber = null;
  dialogueSpeechStream?.getTracks().forEach((track) => track.stop());
  dialogueSpeechStream = null;
  window.clearTimeout(dialogueRecordingTimeout);
  dialogueRecordingTimeout = 0;
  stopSpeechRecognition();
  speechRecognitionProgress.value = '';
  speechRecordingPhase.value = 'idle';
}

async function playAudio() {
  const text = currentExercisePlaybackText.value;
  const exerciseId = currentExercise.value?.id;

  if (text && isSpeechSynthesisAvailable()) {
    activeExercisePlaybackProgress.value = 0;
    await speakWithPreferredVoice(text, {
      voice: currentExercise.value?.audioVoice ?? 'mia',
      onTimeUpdate: (currentTime, duration) => {
        if (
          currentExercise.value?.id !== exerciseId
          || !Number.isFinite(duration)
          || duration <= 0
        ) {
          return;
        }

        activeAudioTotalSeconds.value = duration;
        activeExercisePlaybackProgress.value = calculatePlaybackProgress(currentTime, duration);
      },
      onEnd: () => {
        if (currentExercise.value?.id === exerciseId) {
          activeExercisePlaybackProgress.value = 1;
        }
      },
    });
  }

  await appStore.replayAudio();
}

async function toggleListeningPlayback() {
  if (!isSpeechSynthesisAvailable()) {
    return;
  }

  if (!isListeningSpeaking.value && await requireCurrentLessonUpdateBeforePlayback()) {
    return;
  }

  if (isListeningStarting.value) {
    activeSpeechRunId.value += 1;
    stopSpeech();
    isListeningStarting.value = false;
    isListeningSpeaking.value = true;
    isListeningPaused.value = true;
    return;
  }

  if (isListeningSpeaking.value && !isListeningPaused.value) {
    await pauseSpeech();
    isListeningPaused.value = true;
    return;
  }

  if (isListeningSpeaking.value && isListeningPaused.value) {
    isListeningPaused.value = false;

    if (await resumeSpeech()) {
      return;
    }

    speakListeningPhrase(activeWordIndex.value, activeSpeechRunId.value);
    return;
  }

  await startListeningAtWord(activeWordIndex.value);
}

async function requireCurrentLessonUpdateBeforePlayback() {
  const session = appStore.session;
  const templateKey = session?.lesson.lessonTemplateKey;
  const mode = session?.context.mode;
  if (!session || !templateKey || !navigator.onLine || (mode !== 'listening' && mode !== 'speaking')) return false;
  if (await isGeneratedLessonAvailableOffline(session.lesson)) return false;

  try {
    const freshLesson = await fetchCurrentLesson(session.context, true);
    const currentTexts = getLessonOfflineSpeechTexts(session.lesson.exercises);
    const freshTexts = getLessonOfflineSpeechTexts(freshLesson.exercises);
    if (getSpeechTextsContentVersion(currentTexts) === getSpeechTextsContentVersion(freshTexts)) return false;

    const choice = trainingLibraries[mode].lessons.find((lesson) => lesson.templateKey === templateKey) ?? {
      templateKey,
      addedAt: freshLesson.createdAt,
      title: freshLesson.title,
      focus: freshLesson.title,
      mode,
      minutes: freshLesson.estimatedMinutes,
    };
    stopListeningAudio();
    pendingLessonUpdate.value = { choice, context: session.context, speechTexts: freshTexts };
    lessonUpdateError.value = '';
    showLessonUpdateDialog.value = true;
    return true;
  } catch {
    return false;
  }
}

async function jumpWord(direction: -1 | 1) {
  const maxIndex = Math.max(listeningTokens.value.length - 1, 0);
  await startListeningAtWord(clampIndex(activeWordIndex.value + direction, 0, maxIndex));
}

async function resetListeningToBeginning() {
  if (await requireCurrentLessonUpdateBeforePlayback()) return;
  await startListeningAtWord(0);
  await scrollActiveListeningPhraseIntoView();
}

async function jumpSentence(direction: -1 | 1) {
  const sentenceStarts = sentenceStartWordIndexes.value;

  if (sentenceStarts.length === 0) {
    await jumpWord(direction);
    return;
  }

  const currentSentenceIndex = Math.max(
    0,
    findLastNumberIndex(sentenceStarts, activeWordIndex.value),
  );
  const nextSentenceIndex = clampIndex(
    currentSentenceIndex + direction,
    0,
    sentenceStarts.length - 1,
  );

  await startListeningAtWord(sentenceStarts[nextSentenceIndex] ?? 0);
}

async function selectListeningSentence(sentence: ListeningSentenceItem) {
  stopListeningAudio();

  if (sentence.itemId !== selectedListeningItemId.value) {
    selectedListeningItemId.value = sentence.itemId;
    await nextTick();
  }

  activeWordIndex.value = sentence.startWordIndex;
  activeWordEndIndex.value = sentence.startWordIndex;
  await scrollActiveListeningPhraseIntoView();
}

async function prepareListeningOfflineAudio(force = false) {
  if (!isListeningPlayer.value || offlineAudioStatus.value === 'downloading') {
    return;
  }

  if (!force && offlineAudioStatus.value === 'ready') {
    return;
  }

  const texts = listeningSentences.value.map((sentence) => sentence.text);

  if (texts.length === 0) {
    return;
  }

  const runId = offlineAudioDownloadRunId + 1;
  offlineAudioDownloadRunId = runId;
  offlineAudioStatus.value = 'downloading';
  offlineAudioProgress.value = 0;

  const result = await preloadSpeechBatch(texts, (completed, total) => {
    if (runId !== offlineAudioDownloadRunId) {
      return;
    }

    offlineAudioProgress.value = Math.round((completed / total) * 100);
  });

  if (runId !== offlineAudioDownloadRunId) {
    return;
  }

  offlineAudioProgress.value = 100;
  offlineAudioStatus.value = result.failed === 0 ? 'ready' : 'error';
}

function toggleListeningRepeat() {
  const repeat = !isListeningRepeatEnabled.value;
  const wasPlaying = hasActiveSpeechPlayback()
    || isListeningSpeaking.value
    || isListeningStarting.value;
  isListeningRepeatEnabled.value = repeat;

  if (!repeat) {
    setActiveSpeechRepeat(false);
  } else if (wasPlaying) {
    // Never loop the current sentence fragment: near the end this can be only
    // the final word. Rebuild and loop the complete selected text instead.
    void startListeningAtWord(0);
  }
}

function toggleListeningTranslation() {
  isListeningTranslationVisible.value = !isListeningTranslationVisible.value;
}

function toggleListeningPlaylist() {
  isListeningPlaylistVisible.value = !isListeningPlaylistVisible.value;
}

async function startListeningAtWord(wordIndex: number) {
  const tokens = listeningTokens.value;

  if (tokens.length === 0 || !isSpeechSynthesisAvailable()) {
    return;
  }

  const safeWordIndex = clampIndex(wordIndex, 0, tokens.length - 1);
  const runId = activeSpeechRunId.value + 1;

  resetActiveAudioTiming();
  activeSpeechRunId.value = runId;
  activeWordIndex.value = safeWordIndex;
  activeWordEndIndex.value = safeWordIndex;
  isListeningPaused.value = false;
  isListeningStarting.value = true;
  isListeningSpeaking.value = false;
  stopSpeech();
  void speakListeningPhrase(safeWordIndex, runId);
  await appStore.replayAudio();
}

async function speakListeningPhrase(wordIndex: number, runId: number) {
  const tokens = listeningTokens.value;

  if (tokens.length === 0 || runId !== activeSpeechRunId.value || !isSpeechSynthesisAvailable()) {
    return;
  }

  const token = tokens[wordIndex];

  if (!token) {
    finishListeningPlayback(runId);
    return;
  }

  const nextSentenceStart = isListeningRepeatEnabled.value
    ? undefined
    : sentenceStartWordIndexes.value.find((start) => start > wordIndex);
  const sentenceEndWordIndex = nextSentenceStart ?? tokens.length;
  const playbackTokens = tokens.slice(wordIndex, sentenceEndWordIndex);
  const playbackText = playbackTokens.map((item) => `${item.word}${item.trailing}`).join('');
  activeWordIndex.value = wordIndex;
  activeWordEndIndex.value = wordIndex;
  const started = await speakWithPreferredVoice(playbackText, {
    mediaTitle: selectedListeningItem.value?.title ?? 'English listening practice',
    playbackRate: listeningPlaybackRate.value,
    repeat: isListeningRepeatEnabled.value,
    onTimeUpdate: (currentTime, duration) => {
      if (runId !== activeSpeechRunId.value || !Number.isFinite(duration) || duration <= 0) {
        return;
      }

      if (!measuredListeningSegments.has(wordIndex)) {
        measuredListeningSegments.add(wordIndex);
        measuredListeningDurationSeconds += duration;
        measuredListeningTokenCount += playbackTokens.length;
      }

      if (measuredListeningTokenCount > 0) {
        activeAudioTotalSeconds.value = estimateAudioTotalSeconds(
          tokens.length,
          measuredListeningDurationSeconds,
          measuredListeningTokenCount,
        );
      }

      const progressIndex = Math.min(
        playbackTokens.length - 1,
        Math.floor((currentTime / duration) * playbackTokens.length),
      );
      activeWordIndex.value = wordIndex + progressIndex;
      activeWordEndIndex.value = activeWordIndex.value;
    },
    onEnd: () => {
      if (runId !== activeSpeechRunId.value) {
        return;
      }

      const nextWordIndex = wordIndex + playbackTokens.length;

      if (nextWordIndex < tokens.length) {
        void speakListeningPhrase(nextWordIndex, runId);
        return;
      }

      activeWordIndex.value = tokens.length - 1;
      activeWordEndIndex.value = tokens.length - 1;
      finishListeningPlayback(runId, false);
    },
    onError: () => {
      if (runId === activeSpeechRunId.value) {
        finishListeningPlayback(runId);
      }
    },
  });

  if (runId !== activeSpeechRunId.value) {
    return;
  }

  if (started) {
    isListeningStarting.value = false;
    isListeningSpeaking.value = true;
    return;
  }

  finishListeningPlayback(runId);
}

function setListeningPlaybackRate(rate: number) {
  listeningPlaybackRate.value = rate;
  setActiveSpeechPlaybackRate(rate);
}

function finishListeningPlayback(runId: number, allowRepeat = true) {
  if (runId !== activeSpeechRunId.value) {
    return;
  }

  if (
    allowRepeat &&
    isListeningRepeatEnabled.value &&
    listeningTokens.value.length > 0 &&
    isSpeechSynthesisAvailable()
  ) {
    activeWordIndex.value = 0;
    activeWordEndIndex.value = 0;
    void speakListeningPhrase(0, runId);
    return;
  }

  isListeningSpeaking.value = false;
  isListeningStarting.value = false;
  isListeningPaused.value = false;
}

function stopListeningAudio(saveProgress = true) {
  if (saveProgress) {
    saveListeningPlaybackProgress();
  }

  activeSpeechRunId.value += 1;

  stopSpeech();

  isListeningSpeaking.value = false;
  isListeningStarting.value = false;
  isListeningPaused.value = false;
}

function resetListeningPlayback() {
  stopListeningAudio();
  resetActiveAudioTiming();
  activeWordIndex.value = 0;
  activeWordEndIndex.value = 0;
  isListeningTranslationVisible.value = false;
  resetListeningAutoScroll();
}

function resetActiveAudioTiming() {
  activeAudioTotalSeconds.value = 0;
  measuredListeningDurationSeconds = 0;
  measuredListeningTokenCount = 0;
  measuredListeningSegments = new Set<number>();
}

function restoreListeningPlayback() {
  stopListeningAudio(false);
  resetListeningAutoScroll();

  const progressKey = listeningProgressKey.value;
  const maxIndex = Math.max(listeningTokens.value.length - 1, 0);
  const savedWordIndex = progressKey
    ? readListeningProgressPreference(progressKey)?.wordIndex
    : undefined;
  const safeWordIndex = clampIndex(savedWordIndex ?? 0, 0, maxIndex);

  activeWordIndex.value = safeWordIndex;
  activeWordEndIndex.value = safeWordIndex;
}

function saveListeningPlaybackProgress() {
  const progressKey = listeningProgressKey.value;

  if (!progressKey || listeningTokens.value.length === 0) {
    return;
  }

  saveListeningProgressPreference(
    progressKey,
    clampIndex(activeWordIndex.value, 0, listeningTokens.value.length - 1),
  );
}

function handleListeningTextScroll() {
  if (isProgrammaticListeningScroll || Date.now() < programmaticListeningScrollUntil) {
    return;
  }

  pauseListeningAutoScroll();
}

function pauseListeningAutoScroll() {
  isListeningAutoScrollPaused.value = true;

  if (listeningAutoScrollPauseTimer !== undefined) {
    window.clearTimeout(listeningAutoScrollPauseTimer);
  }

  listeningAutoScrollPauseTimer = window.setTimeout(() => {
    isListeningAutoScrollPaused.value = false;
    listeningAutoScrollPauseTimer = undefined;
  }, 4000);
}

function resetListeningAutoScroll() {
  isListeningAutoScrollPaused.value = false;
  isProgrammaticListeningScroll = false;
  programmaticListeningScrollUntil = 0;

  if (listeningAutoScrollPauseTimer !== undefined) {
    window.clearTimeout(listeningAutoScrollPauseTimer);
    listeningAutoScrollPauseTimer = undefined;
  }

  window.requestAnimationFrame(() => {
    if (listeningTextElement.value) {
      listeningTextElement.value.scrollTop = 0;
    }
  });
}

async function scrollActiveListeningPhraseIntoView() {
  if (isListeningAutoScrollPaused.value) {
    return;
  }

  await nextTick();

  const container = listeningTextElement.value;

  if (!container || listeningTokens.value.length === 0) {
    return;
  }

  const activeToken = container.querySelector<HTMLElement>(
    `[data-token-index="${activeWordIndex.value}"]`,
  );

  if (!activeToken) {
    return;
  }

  const containerRect = container.getBoundingClientRect();
  const tokenRect = activeToken.getBoundingClientRect();
  const tokenTop = tokenRect.top - containerRect.top;
  const tokenCenter = tokenTop + tokenRect.height / 2;

  const targetScrollTop = clampIndex(
    Math.round(container.scrollTop + tokenCenter - container.clientHeight * 0.5),
    0,
    Math.max(container.scrollHeight - container.clientHeight, 0),
  );

  if (Math.abs(container.scrollTop - targetScrollTop) < 8) {
    return;
  }

  isProgrammaticListeningScroll = true;
  programmaticListeningScrollUntil = Date.now() + 900;
  container.scrollTo({
    top: targetScrollTop,
    behavior: 'smooth',
  });
  window.setTimeout(() => {
    isProgrammaticListeningScroll = false;
  }, 900);
}

async function returnToLessonChoice(destination?: LessonReturnDestination) {
  const returnDestination = destination ?? resolveLessonReturnDestination(
    appStore.session ? generatedLessonCategory(appStore.session.lesson) : undefined,
    lessonReturnDestination.value,
  );
  answer.value = '';
  isListeningPlaylistVisible.value = false;
  isLessonLibraryVisible.value = false;
  offlineAudioDownloadRunId += 1;
  offlineAudioStatus.value = 'idle';
  offlineAudioProgress.value = 0;
  stopListeningAudio();
  setBackTransition();
  await appStore.returnToLessonChoice();
  selectedLessonLibrary.value = returnDestination === 'specific-lessons' ? 'home' : returnDestination;
  isLessonLibraryVisible.value = returnDestination === 'specific-lessons';
  if (route.query.training !== selectedLessonLibrary.value) {
    await router.replace({ name: 'dashboard', query: { ...route.query, training: selectedLessonLibrary.value } });
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function finishLessonAndReturnToLibrary() {
  const destination = appStore.session
    ? generatedLessonCategory(appStore.session.lesson)
    : lessonReturnDestination.value;
  await returnToLessonChoice(destination);
  await refreshLessonProgressStates();
}

async function handleLessonBack() {
  if ((appStore.session?.currentExerciseIndex ?? 0) <= 0) {
    await returnToLessonChoice();
    return;
  }

  answer.value = '';
  speechRecognitionCaptured.value = false;
  speechRecognitionError.value = '';
  if (isRecognizingSpeech.value) {
    stopDialogueSpeechRecording();
  }
  stopListeningAudio();
  setBackTransition();
  await appStore.returnToPreviousExercise();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function setForwardTransition() {
  learningTransitionName.value = 'learning-slide-forward';
  exerciseTransitionName.value = 'exercise-slide-forward';
}

function setBackTransition() {
  learningTransitionName.value = 'learning-slide-back';
  exerciseTransitionName.value = 'exercise-slide-back';
}

function handleOnline() {
  appStore.setNetworkStatus(true);
}

function handleOffline() {
  appStore.setNetworkStatus(false);
}

function handlePageExit() {
  void appStore.persistSession();
  stopListeningAudio();
}

function handlePrepareAppUpdate() {
  saveListeningPlaybackProgress();
  stopListeningAudio(false);
}

function translateListeningSentence(sentence: string): string {
  const normalizedSentence = normalizeListeningSentence(sentence);
  const translation = listeningSentenceTranslations[normalizedSentence];

  return translation ?? sentence;
}

const listeningSentenceTranslations: Record<string, string> = {
  [normalizeListeningSentence('Mia: What time do you start work today?')]:
    'Мия: Во сколько ты сегодня начинаешь работу?',
  [normalizeListeningSentence('Tom: I start at seven, but I need to leave home at six.')]:
    'Том: Я начинаю в семь, но мне нужно выйти из дома в шесть.',
  [normalizeListeningSentence('Mia: Are you going by bus or by car?')]:
    'Мия: Ты едешь на автобусе или на машине?',
  [normalizeListeningSentence('Tom: By bus.')]: 'Том: На автобусе.',
  [normalizeListeningSentence('Tom: Could you send me the address again, please?')]:
    'Том: Можешь отправить мне адрес ещё раз, пожалуйста?',
  [normalizeListeningSentence('Mia: Sure.')]: 'Мия: Конечно.',
  [normalizeListeningSentence('Mia: I also ran into Pavel near the station this morning.')]:
    'Мия: Я ещё случайно встретила Павла возле станции сегодня утром.',
  [normalizeListeningSentence('Tom: Nice.')]: 'Том: Отлично.',
  [normalizeListeningSentence('Tom: I want to ask him about the new schedule later.')]:
    'Том: Я хочу позже спросить его о новом расписании.',
  [normalizeListeningSentence(
    'This morning I am going to work, and I want to use my travel time for English.',
  )]: 'Сегодня утром я еду на работу и хочу использовать время в дороге для английского.',
  [normalizeListeningSentence('I leave home with my bag, my phone, and my headphones.')]:
    'Я выхожу из дома с сумкой, телефоном и наушниками.',
  [normalizeListeningSentence('The street is quiet, but the bus stop is already a little busy.')]:
    'На улице тихо, но на автобусной остановке уже немного людно.',
  [normalizeListeningSentence(
    'I check the time and I see that I have ten minutes before the bus arrives.',
  )]: 'Я смотрю на время и вижу, что до прихода автобуса у меня есть десять минут.',
  [normalizeListeningSentence(
    'I decide to listen to a simple English story and read the text at the same time.',
  )]: 'Я решаю послушать простую английскую историю и одновременно читать текст.',
  [normalizeListeningSentence('When I hear a new word, I do not stop immediately.')]:
    'Когда я слышу новое слово, я не останавливаюсь сразу.',
  [normalizeListeningSentence(
    'First, I listen to the whole sentence and try to understand the main idea.',
  )]: 'Сначала я слушаю все предложение и пытаюсь понять главную мысль.',
  [normalizeListeningSentence('Then I replay the sentence and look at the word again.')]:
    'Потом я повторно включаю предложение и снова смотрю на слово.',
  [normalizeListeningSentence('This helps me connect the sound, the spelling, and the meaning.')]:
    'Это помогает мне связать звучание, написание и значение.',
  [normalizeListeningSentence('On the bus, I sit near the window and lower the volume a little.')]:
    'В автобусе я сажусь у окна и немного уменьшаю громкость.',
  [normalizeListeningSentence(
    'I can hear the voice clearly, but I can also hear the world around me.',
  )]: 'Я хорошо слышу голос, но также слышу мир вокруг себя.',
  [normalizeListeningSentence(
    'The speaker talks about a normal day, simple plans, and small choices.',
  )]: 'Диктор говорит об обычном дне, простых планах и маленьких выборах.',
  [normalizeListeningSentence(
    'I hear phrases like I will take the bus, I need a coffee, and I will start work soon.',
  )]: 'Я слышу фразы вроде: я поеду на автобусе, мне нужен кофе, и я скоро начну работать.',
  [normalizeListeningSentence('These phrases are useful because I can say them in my own life.')]:
    'Эти фразы полезны, потому что я могу сказать их в своей жизни.',
  [normalizeListeningSentence(
    'I repeat some words quietly in my head, but I do not need to speak loudly.',
  )]: 'Я тихо повторяю некоторые слова про себя, но мне не нужно говорить громко.',
  [normalizeListeningSentence('The goal is not to understand every word perfectly.')]:
    'Цель не в том, чтобы идеально понять каждое слово.',
  [normalizeListeningSentence(
    'The goal is to stay with the text, catch the rhythm, and understand more each time.',
  )]: 'Цель в том, чтобы оставаться с текстом, улавливать ритм и каждый раз понимать больше.',
  [normalizeListeningSentence('After two minutes, the story feels easier.')]:
    'Через две минуты история кажется легче.',
  [normalizeListeningSentence(
    'I notice the same words again and again: morning, bus, work, listen, today, and later.',
  )]: 'Я снова и снова замечаю одни и те же слова: morning, bus, work, listen, today и later.',
  [normalizeListeningSentence(
    'Repeated words become friendly because my ears meet them many times.',
  )]: 'Повторяющиеся слова становятся знакомыми, потому что мои уши встречают их много раз.',
  [normalizeListeningSentence(
    'When the bus turns onto the main road, I move to the next paragraph.',
  )]: 'Когда автобус поворачивает на главную дорогу, я перехожу к следующему абзацу.',
  [normalizeListeningSentence('The text talks about a person planning a small English routine.')]:
    'В тексте говорится о человеке, который планирует маленькую привычку для английского.',
  [normalizeListeningSentence(
    'The person listens for ten minutes in the morning and reads for five minutes in the evening.',
  )]: 'Этот человек слушает десять минут утром и читает пять минут вечером.',
  [normalizeListeningSentence('This routine is small, but it is easy to repeat.')]:
    'Эта привычка маленькая, но ее легко повторять.',
  [normalizeListeningSentence(
    'A small routine every day is stronger than a hard lesson once a month.',
  )]: 'Небольшая ежедневная привычка сильнее, чем тяжелый урок раз в месяц.',
  [normalizeListeningSentence('I like this idea because I am often tired after work.')]:
    'Мне нравится эта идея, потому что после работы я часто устаю.',
  [normalizeListeningSentence('If I only have a little energy, I can still listen and read.')]:
    'Если у меня мало энергии, я все равно могу слушать и читать.',
  [normalizeListeningSentence(
    'If I have more energy, I can repeat sentences and answer questions.',
  )]: 'Если у меня больше энергии, я могу повторять предложения и отвечать на вопросы.',
  [normalizeListeningSentence(
    'The voice says that progress can feel slow, but listening grows quietly.',
  )]: 'Голос говорит, что прогресс может казаться медленным, но навык слушания растет незаметно.',
  [normalizeListeningSentence(
    'One day a phrase is difficult, and later the same phrase feels normal.',
  )]: 'В один день фраза трудная, а позже та же фраза кажется обычной.',
  [normalizeListeningSentence('I look at the highlighted words and follow them with my eyes.')]:
    'Я смотрю на выделенные слова и слежу за ними глазами.',
  [normalizeListeningSentence('When the highlight moves, I know exactly where the voice is.')]:
    'Когда выделение двигается, я точно знаю, где сейчас голос.',
  [normalizeListeningSentence('If I lose my place, I go back one sentence and listen again.')]:
    'Если я теряю место, я возвращаюсь на одно предложение назад и слушаю снова.',
  [normalizeListeningSentence('If one word is unclear, I go back one word and hear it again.')]:
    'Если одно слово непонятно, я возвращаюсь на одно слово назад и слушаю его снова.',
  [normalizeListeningSentence('This makes listening active, but still calm.')]:
    'Это делает слушание активным, но все еще спокойным.',
  [normalizeListeningSentence(
    'Near the end of the ride, I understand the story better than at the beginning.',
  )]: 'Ближе к концу поездки я понимаю историю лучше, чем в начале.',
  [normalizeListeningSentence(
    'I can remember the main idea: use small moments, listen often, and read while listening.',
  )]:
    'Я могу запомнить главную мысль: использовать короткие моменты, часто слушать и читать во время слушания.',
  [normalizeListeningSentence('I do not need perfect grammar in my head while I listen.')]:
    'Пока я слушаю, мне не нужна идеальная грамматика в голове.',
  [normalizeListeningSentence('I need attention, patience, and a simple text that I can finish.')]:
    'Мне нужны внимание, терпение и простой текст, который я могу закончить.',
  [normalizeListeningSentence('When I arrive at work, I stop the audio and save my progress.')]:
    'Когда я прихожу на работу, я останавливаю аудио и сохраняю прогресс.',
  [normalizeListeningSentence('Later, I can return to the same text and it will feel easier.')]:
    'Позже я могу вернуться к тому же тексту, и он будет казаться легче.',
  [normalizeListeningSentence(
    'The same listening text can teach me new sounds on the first day and confidence on the second day.',
  )]:
    'Один и тот же текст для слушания может в первый день учить новым звукам, а во второй давать уверенность.',
  [normalizeListeningSentence(
    'Every replay is useful evidence because it shows what my ears are training.',
  )]: 'Каждое повторное прослушивание полезно, потому что показывает, что тренируют мои уши.',
  [normalizeListeningSentence('Today I listened, read, and stayed with English for ten minutes.')]:
    'Сегодня я слушал, читал и оставался с английским десять минут.',
  [normalizeListeningSentence('That is real practice, and it counts.')]:
    'Это настоящая практика, и она засчитывается.',
};
</script>
