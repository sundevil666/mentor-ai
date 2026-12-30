<template>
  <q-page
    class="videos-page"
    :class="[
      isAudioLibrary ? 'category-theme--audio' : 'category-theme--stories',
      {
        'videos-page--detail': selectedStory || selectedBook,
        'videos-page--audio-detail': selectedStory,
        'videos-page--book-detail': selectedBook,
        'videos-page--reading-mode': readingMode,
      },
    ]"
  >
    <AppDetailLayout class="videos-shell" :class="{ 'videos-shell--detail': selectedStory || selectedBook, 'videos-shell--book-detail': selectedBook }">
      <template #header>
        <header
          v-if="!readingMode"
          class="videos-header"
          :class="{ 'videos-header--book-detail': selectedBook }"
        >
          <q-btn
            v-if="selectedStory || selectedBook"
            aria-label="Back to library"
            class="app-back-button"
            color="primary"
            flat
            icon="arrow_back"
            round
            @click="closeDetail"
          />
          <div>
            <p>{{ isAudioLibrary ? 'English audio library' : 'Your private English library' }}</p>
            <h1>{{ selectedStory?.title ?? selectedBook?.title ?? (isAudioLibrary ? 'Audio stories' : 'Reading') }}</h1>
          </div>
        </header>
      </template>

      <template v-if="(isAudioLibrary && !selectedStory) || (!isAudioLibrary && !selectedBook)" #navigation>
        <AudioLibraryTabs
          v-if="isAudioLibrary"
          active-tab="stories"
        />

        <q-tabs
          v-else
          v-model="activeReadingCategory"
          class="story-library-tabs"
          active-color="primary"
          align="justify"
          indicator-color="primary"
          no-caps
        >
          <q-tab
            v-for="category in readingCategories"
            :key="category.id"
            :icon="category.icon"
            :label="category.label"
            :name="category.id"
          />
        </q-tabs>
      </template>

      <section v-if="isAudioLibrary && !selectedStory" class="video-library" aria-label="Audio stories library">
        <AudioCollection
          v-for="entry in audioStoryEntries"
          :key="entry.id"
          :collection-id="entry.collectionId"
          :title="entry.title"
          :track-count="entry.items.length"
          :completed-count="entry.items.filter((story) => isStoryCompleted(story.id)).length"
        >
          <article
            v-for="story in entry.items"
            :key="story.id"
            class="video-card"
            :class="{ 'content-library-card--completed': isStoryCompleted(story.id) }"
            role="link"
            tabindex="0"
            @click="openStory(story.id)"
            @keydown.enter="openStory(story.id)"
            @keydown.space.prevent="openStory(story.id)"
          >
            <q-icon class="video-card__play-backdrop" :name="isStoryCompleted(story.id) ? 'verified' : 'headphones'" />
            <div class="video-card__body">
              <div class="video-card__heading">
                <h2>{{ story.title }}</h2>
                <span v-if="isStoryCompleted(story.id)" class="content-library-card__completed-label"><q-icon name="check_circle" /> Completed</span>
              </div>
              <p v-if="!isStoryCompleted(story.id)">{{ story.description }}</p>
              <div class="video-card__meta">
                <span><q-icon name="school" /> {{ story.level }}</span>
                <span><q-icon name="schedule" /> {{ formatStoryDuration(story.durationSeconds) }}</span>
                <span><q-icon name="menu_book" /> {{ story.author }}</span>
                <span class="video-card__engagement"><q-icon name="insights" /> {{ engagementLabel(story.id) }}</span>
              </div>
            </div>
          </article>
        </AudioCollection>
      </section>

      <section v-else-if="selectedStory" class="video-detail video-detail--subtitles-hidden">
        <div class="audio-program-card__art"><q-icon name="auto_stories" size="82px" /></div>
        <audio
          ref="audioElement"
          class="story-audio"
          :src="selectedStory.sourceUrl"
          controls
          preload="metadata"
          @ended="handleEnded"
          @loadedmetadata="restoreProgress"
          @pause="handlePause"
          @play="handlePlay"
          @timeupdate="handleTimeUpdate"
        />
        <q-btn
          v-if="isIosStandalone()"
          class="full-width"
          color="primary"
          icon="open_in_new"
          label="Open this story in Safari for lock-screen audio"
          no-caps
          outline
          @click="openStoryInSafari"
        />
        <div class="video-detail__body">
          <div class="video-card__meta video-detail__meta">
            <span><q-icon name="school" /> {{ selectedStory.level }}</span>
            <span><q-icon name="record_voice_over" /> Read by {{ selectedStory.reader }}</span>
            <span><q-icon name="storage" /> {{ formatStorySize(selectedStory.sizeBytes) }}</span>
            <ContentMentorFeedback
              class="video-card__feedback"
              category="audio"
              :content-id="selectedStory.id"
            >
              <template #action>
                <q-btn
                  :aria-label="isSaved(selectedStory) ? `Remove ${selectedStory.title} from offline storage` : `Save ${selectedStory.title} offline`"
                  class="video-detail__offline-action"
                  :color="isSaved(selectedStory) ? 'negative' : 'primary'"
                  flat
                  :icon="isSaved(selectedStory) ? 'delete_outline' : 'download_for_offline'"
                  round
                  :loading="busy"
                  @click="toggleOffline(selectedStory)"
                />
              </template>
            </ContentMentorFeedback>
          </div>
          <p>{{ selectedStory.description }}</p>
          <p class="story-source">{{ selectedStory.sourceLabel }}. Save the recording on this device for reliable offline listening.</p>
        </div>
      </section>

      <section v-else-if="!isAudioLibrary && !selectedBook && activeReadingCategory === 'fiction'" class="personal-books" aria-label="Fiction books">
        <input ref="bookFileInput" class="personal-books__file-input" type="file" accept=".epub,.fb2,.txt,application/epub+zip,application/x-fictionbook+xml,text/plain" @change="handleBookFileSelection">
        <p class="personal-books__formats">Supported formats: EPUB, FB2, TXT. Maximum file size: 30 MB.</p>
        <div class="personal-books__ability" :class="`personal-books__ability--${readerBookCalibration.confidence}`">
          <q-icon name="auto_graph" />
          <span><small>Your reading fit</small><strong>≈{{ readerBookCalibration.readerAbility }}/100</strong></span>
          <small>{{ readerBookCalibration.evidenceCount ? `Based on ${readerBookCalibration.evidenceCount} ${readerBookCalibration.evidenceCount === 1 ? 'book' : 'books'} · ${readerBookCalibration.analyticsBookCount} with analytics · ${readerBookCalibration.finishedBookCount} finished` : 'Provisional starting estimate' }} · {{ readerBookCalibration.confidence }} confidence</small>
        </div>

        <details class="personal-books__fit-evidence" @toggle="refreshBookAnalytics">
          <summary>How is this estimated?</summary>
          <p>Approximate fit on our text-difficulty scale, not a comprehension test or CEFR level. Your latest rating counts most. Translation requests per 1,000 observed words estimate how much help you need. Finished books carry more weight; completion alone does not prove understanding. Each book counts once. Breaks never lower your estimate.</p>
          <ul v-if="readerBookCalibration.evidence.length">
            <li v-for="item in readerBookCalibration.evidence" :key="item.bookId">
              <strong>{{ item.title }}</strong>: {{ item.description }}. Text difficulty {{ item.difficulty }}/100.
            </li>
          </ul>
          <template v-if="localBookAnalytics.length">
            <p><strong>Reading activity saved on this device</strong></p>
            <ul>
              <li v-for="record in localBookAnalytics" :key="record.id">
                <strong>{{ personalBooks.find(book => book.id === record.snapshot.bookId)?.title ?? 'Removed book' }}</strong>:
                {{ record.snapshot.readWords }} observed words, {{ record.snapshot.wordLookups }} word translation requests,
                {{ record.snapshot.passageLookups }} passage translation requests, {{ record.snapshot.pronunciationRequests }} pronunciation requests.
                Speech: {{ record.snapshot.speechMatchedWords }}/{{ record.snapshot.speechPageWords }} page words matched.
                {{ record.snapshot.revision > record.acknowledgedRevision ? 'Saved locally · waiting for daily upload.' : 'Uploaded · offline summary kept.' }}
                {{ record.snapshot.examplesTruncated ? 'Examples are a limited sample.' : '' }}
              </li>
            </ul>
            <p>Activity collected since this feature was enabled; earlier activity is not reconstructed. Speech non-matches include unread words and recognition misses, not confirmed pronunciation errors. Usable translation samples already adjust your fit and next-book recommendation. Pronunciation requests and speech non-matches never lower reading fit.</p>
          </template>
          <p>The calculation starts at an assumed 45/100 and adjusts with this evidence. The estimate updates locally as activity is saved and whenever a book is finished. Translation samples need at least 10% coverage and 2,000 observed words (500–2,000 for short books); fewer than three requests do not establish ease. Completed books without usable analytics still provide weaker support. Device samples are not added together. These are approximate rules, not a language test. {{ readerBookCalibration.excludedBookCount }} books currently lack usable evidence or a text analysis. Add “How does it feel?” ratings to improve the estimate.</p>
        </details>

        <q-tabs
          v-if="personalBooks.length"
          v-model="activeBookSection"
          class="personal-books__action-tabs"
          active-color="primary"
          align="justify"
          indicator-color="primary"
          no-caps
        >
          <q-tab name="read" icon="menu_book" :label="`To read (${readBookCount})`" />
          <q-tab name="rewrite" icon="edit_note" :label="`To rewrite (${rewriteBookCount})`" />
          <q-tab name="recommendations" icon="recommend" :label="`Recommendations (${nextFreeBookRecommendation ? 1 : 0})`" />
          <q-tab name="done" icon="inventory_2" :label="`Done (${doneBookCount})`" />
        </q-tabs>

        <div v-if="activeBookSection !== 'recommendations' && displayedPersonalBooks.length" class="personal-book-list">
          <div
            v-for="book in displayedPersonalBooks"
            :key="book.id"
            class="personal-book-row"
          >
            <button class="personal-book-row__open" type="button" @click="openBook(book.id)">
              <q-icon name="menu_book" />
              <span class="personal-book-row__content">
                <strong>{{ book.title }}</strong>
                <span class="personal-book-row__statuses">
                  <small :class="`personal-book-row__reading-status--${personalBookStatuses[book.id] ?? 'new'}`">
                    {{ completedBookStatusLabel(book) }}
                  </small>
                  <small v-if="book.difficultyAssessment" :class="`personal-book-row__recommendation--${personalBookAction(book)}`">
                    {{ personalBookAction(book) === 'read' ? 'Read' : 'Rewrite' }}
                  </small>
                </span>
                <span class="personal-book-row__progress" :aria-label="bookListProgress(book).ariaLabel">
                  <span><small>Read</small><strong>{{ bookListProgress(book).wordsRead }}</strong></span>
                  <span><small>Left</small><strong>{{ bookListProgress(book).wordsRemaining }}</strong></span>
                  <span><small>Page</small><strong>{{ bookListProgress(book).pageLabel || '—' }}</strong></span>
                  <span><small>Finish</small><strong>{{ bookListProgress(book).finishLabel }}</strong></span>
                </span>
                <span
                  v-if="book.difficultyAssessment"
                  class="personal-book-row__difficulty"
                  :class="`personal-book-row__difficulty--${bookFitPrediction(book)?.band}`"
                >
                  <span class="personal-book-row__difficulty-heading">
                    <span>Text difficulty <strong>{{ bookFitPrediction(book)?.calibratedDifficulty }}<small>/100</small></strong></span>
                    <span class="personal-book-row__fit-label">Your fit: {{ bookFitPrediction(book)?.label }}</span>
                  </span>
                </span>
              </span>
            </button>
            <div class="personal-book-row__actions">
              <q-btn
                :aria-label="`Rate how ${book.title} feels to read`"
                :class="{ 'personal-book-row__rating--selected': book.difficultyAssessment?.readerRating }"
                flat
                :icon="book.difficultyAssessment?.readerRating ? 'check_circle' : 'rate_review'"
                round
                size="sm"
                @click="openBookDifficultyReview(book)"
              >
                <q-tooltip>{{ bookReaderDifficultyRatingLabel(book.difficultyAssessment?.readerRating) }}</q-tooltip>
              </q-btn>
              <q-btn
                :aria-label="`Check difficulty of ${book.title}`"
                :class="{
                  'personal-book-row__difficulty-check--pending': !book.difficultyAssessment,
                  'personal-book-row__difficulty-check--complete': book.difficultyAssessment,
                }"
                color="primary"
                icon="psychology"
                round
                size="sm"
                :flat="Boolean(book.difficultyAssessment)"
                :unelevated="!book.difficultyAssessment"
                :loading="assessingBookIds.has(book.id)"
                @click="analyzeBookDifficulty(book)"
              >
                <q-tooltip>{{ book.difficultyAssessment ? 'Check difficulty again' : 'Check difficulty' }}</q-tooltip>
              </q-btn>
              <q-btn :aria-label="`Delete ${book.title}`" color="negative" flat icon="delete_outline" round size="sm" @click="confirmDeleteBook(book)">
                <q-tooltip>Delete book</q-tooltip>
              </q-btn>
            </div>
          </div>
        </div>

        <div v-else-if="activeBookSection !== 'recommendations' && personalBooks.length" class="personal-books__filtered-empty">
          <q-icon :name="activeBookSection === 'read' ? 'menu_book' : activeBookSection === 'rewrite' ? 'edit_note' : 'inventory_2'" size="38px" />
          <p>{{ activeBookSection === 'read' ? 'No books to read in this list.' : activeBookSection === 'rewrite' ? 'No books to rewrite in this list.' : 'No completed books yet.' }}</p>
        </div>

        <div v-else-if="!personalBooks.length" class="personal-books__empty">
          <q-icon name="library_books" size="64px" />
          <h2>No books yet</h2>
          <p>Tap + to import your first book.</p>
        </div>

        <q-card v-if="activeBookSection === 'recommendations' && nextFreeBookRecommendation" class="personal-books__next-recommendation" flat bordered>
          <q-card-section>
            <div class="text-overline">A good next step</div>
            <div class="text-h6">{{ nextFreeBookRecommendation.title }}</div>
            <p class="q-mb-sm">{{ nextFreeBookRecommendation.author }} · target difficulty {{ nextFreeBookRecommendation.targetDifficulty }}/100</p>
            <p class="personal-books__recommendation-fit" :class="`personal-book-row__fit-label--${nextFreeBookFit?.band}`">
              {{ nextFreeBookFit?.label }} for your current {{ readerBookCalibration.readerAbility }}/100 reading fit
            </p>
            <p class="text-caption">Free legal edition when permitted in your country. Check the source's copyright note before downloading.</p>
            <q-btn
              color="primary"
              icon="download"
              label="Open free edition"
              no-caps
              :href="nextFreeBookRecommendation.url"
              target="_blank"
              rel="noopener noreferrer"
            />
          </q-card-section>
        </q-card>
        <div v-else-if="activeBookSection === 'recommendations'" class="personal-books__filtered-empty">
          <q-icon name="recommend" size="38px" />
          <p>Read and translate with tracking, finish a book, or add a reading rating to build your estimate. A free recommendation appears when an unimported book fits the estimate.</p>
        </div>
      </section>

      <section v-else-if="selectedBook && selectedBookPages.length" class="personal-reader" :class="{ 'personal-reader--focus': readingMode }" :style="[readerSidebarStyle, readerSpeechFrameStyle]" aria-label="Book reader">
        <div
          ref="readerContent"
          class="personal-reader__content"
          :class="{
            'personal-reader__content--listening': readingSpeechActive,
            'personal-reader__content--hearing': readingSpeechActive && readingSpeechHasSignal,
            'personal-reader__content--dragging': readerDragging,
          }"
          @touchstart="handleReaderTouchStart"
          @touchmove="handleReaderTouchMove"
          @touchend="handleReaderTouchEnd"
          @touchcancel="resetReaderTouch"
          @wheel="handleReaderWheel"
        >
          <article ref="readerPaper" class="personal-reader__paper" :style="{ fontSize: `${readerFontSize}px` }" @click="handleReaderTextTap">
            <ReaderBookText :pages="renderedBookPages" />
          </article>
          <span class="personal-reader__end-spacer" aria-hidden="true" />
        </div>

        <div v-if="readingMode && selectedReaderText" class="personal-reader__lookup-popover" :class="{ 'personal-reader__lookup-popover--docked': readerLookupDocked }" :style="readerLookupDocked ? undefined : readerLookupPosition">
          <Teleport to="#reader-lookup-sidebar" :disabled="!readerLookupDocked">
          <section
            class="personal-reader__lookup"
            :class="{ 'personal-reader__lookup--empty': !selectedReaderText && !readerLookupLoading && !readerLookupError }"
            aria-live="polite"
            aria-label="Selected text helper"
          >
            <div v-if="selectedReaderText" class="personal-reader__lookup-heading">
              <strong>{{ readerLookupKind === 'word' ? 'Word' : 'Phrase' }}</strong>
              <q-btn :aria-label="readerLookupDocked ? 'Show translation beside text' : 'Move translation to sidebar'" :title="readerLookupDocked ? 'Show beside text' : 'Move to sidebar'" :icon="readerLookupDocked ? 'open_in_new' : 'dock_to_right'" flat round size="sm" @click="toggleReaderLookupDock" />
              <q-btn aria-label="Close translation" icon="close" flat round size="sm" @click="clearReaderLookup" />
              <div>
                <q-btn
                  v-if="selectedReaderWordIndex !== null"
                  :aria-label="selectedReaderWordIndex === readerMarkerWordIndex ? 'Remove reading marker' : 'Mark this reading place'"
                  :color="selectedReaderWordIndex === readerMarkerWordIndex ? 'positive' : 'primary'"
                  :icon="selectedReaderWordIndex === readerMarkerWordIndex ? 'bookmark' : 'bookmark_add'"
                  round
                  size="sm"
                  :outline="selectedReaderWordIndex !== readerMarkerWordIndex"
                  @click="toggleReaderMarker"
                />
                <q-btn aria-label="Play selected text" color="primary" icon="volume_up" round size="sm" unelevated @click="speakReaderText(selectedReaderText)" />
              </div>
            </div>
            <ReaderLookupText v-if="selectedReaderText" class="personal-reader__lookup-text" :text="selectedReaderText" :max-font-size="readerFontSize * 1.08" label="Selected text" />
            <div v-if="readerPhonetic" class="personal-reader__lookup-phonetic">
              <span>Transcription</span>
              <strong>{{ readerPhonetic }}</strong>
            </div>
            <div v-else-if="readerPhoneticLoading && readerLookupKind === 'word'" class="personal-reader__lookup-loading personal-reader__lookup-loading--phonetic">
              <q-spinner color="primary" size="16px" />
              <span>Loading transcription…</span>
            </div>
            <div class="personal-reader__lookup-result">
              <div v-if="readerLookupLoading" class="personal-reader__lookup-loading">
                <q-spinner color="primary" size="24px" />
                <span>{{ readerLookupLoadingMessage }}</span>
              </div>
              <ReaderLookupText v-else-if="readerLookup?.translation" class="personal-reader__lookup-translation" :text="readerLookup.translation" :max-font-size="readerFontSize * 0.96" label="Translation" />
              <p v-else-if="readerLookup?.translationError" class="personal-reader__lookup-error">{{ readerLookup.translationError }}</p>
              <div v-else-if="readerLookupError" class="personal-reader__lookup-error">
                <p>{{ readerLookupError }}</p>
                <q-btn v-if="readerLookupSignInRequired" color="primary" icon="login" label="Sign in with Google" no-caps @click="requestReaderGoogleSignIn" />
                <q-btn v-else-if="readerLookupRetryAvailable" color="primary" icon="refresh" label="Try again" no-caps outline @click="retryReaderTranslation" />
              </div>
              <p v-else class="personal-reader__lookup-hint">Tap a word, or press and hold to select a phrase.</p>
            </div>
            <div v-if="selectedReaderText && readerWordContext(selectedReaderText).warning" class="personal-reader__lookup-register">
              <strong>{{ readerWordContext(selectedReaderText).warning?.label }}</strong>
              <span>{{ readerWordContext(selectedReaderText).warning?.closerTranslation }}</span>
            </div>
            <a
              v-if="selectedReaderText"
              class="personal-reader__lookup-context-link"
              :href="readerWordContext(selectedReaderText).reversoUrl"
              target="_blank"
              rel="noopener noreferrer"
            >Другие значения и примеры в Reverso Context ↗</a>
          </section>
          </Teleport>
        </div>

        <div
          v-if="readingMode && readingSpeechActive"
          class="personal-reader__speech-frame"
          :class="{ 'personal-reader__speech-frame--hearing': readingSpeechHasSignal }"
          aria-hidden="true"
        >
          <span class="personal-reader__speech-frame-base" />
          <span class="personal-reader__speech-frame-wave" />
        </div>

        <aside v-if="readingMode" class="personal-reader__sidebar" aria-label="Reading controls">
          <div class="personal-reader__sidebar-actions">
            <q-btn class="personal-reader__exit" color="primary" icon="arrow_back" label="Library" no-caps outline @click="closeBook" />
            <q-btn aria-label="Reading settings" icon="more_vert" outline round>
              <q-menu anchor="bottom right" self="top right">
                <div class="personal-reader__settings-menu">
                  <div class="personal-reader__settings-book-title">{{ selectedBook.title }} · {{ selectedBook.author }}</div>
                  <div class="personal-reader__font-controls" aria-label="Text size">
                    <span>Text {{ readerFontSize }} px</span>
                    <div>
                      <q-btn aria-label="Decrease text size" icon="text_decrease" outline round :disable="readerFontSize <= minReaderFontSize" @click="changeReaderFontSize(-1)" />
                      <q-btn aria-label="Increase text size" color="primary" icon="text_increase" round unelevated :disable="readerFontSize >= maxReaderFontSize" @click="changeReaderFontSize(1)" />
                    </div>
                  </div>

                  <div class="personal-reader__sidebar-size-controls" aria-label="Sidebar size">
                    <span>Panel {{ readerSidebarScalePercent }}%</span>
                    <div>
                      <q-btn aria-label="Decrease sidebar size" icon="zoom_out" outline round :disable="readerSidebarScale <= minReaderSidebarScale" @click="changeReaderSidebarScale(-1)" />
                      <q-btn aria-label="Increase sidebar size" color="primary" icon="zoom_in" round unelevated :disable="readerSidebarScale >= maxReaderSidebarScale" @click="changeReaderSidebarScale(1)" />
                    </div>
                  </div>

                  <q-separator />
                  <q-btn
                    align="left"
                    class="full-width"
                    icon="rate_review"
                    label="Rate book difficulty"
                    no-caps
                    outline
                    @click="openBookDifficultyReview(selectedBook)"
                  />
                  <q-btn
                    align="left"
                    class="full-width"
                    icon="format_clear"
                    label="Clean book text"
                    no-caps
                    outline
                    :loading="bookCleanupRunning"
                    @click="cleanCurrentBookText"
                  />
                </div>
              </q-menu>
            </q-btn>
          </div>

          <header class="personal-reader__book-heading" :title="`${selectedBook.title} · ${selectedBook.author}`">
            <h1>{{ selectedBook.title }}</h1>
            <p>{{ selectedBook.author }}</p>
          </header>

          <section class="personal-reader__speech-coach" :class="`personal-reader__speech-coach--${readingSpeechStatus}`" aria-live="polite" aria-label="Reading pronunciation coach">
            <div class="personal-reader__recognition-test gt-sm">
              <q-select
                v-model="readingRecognitionEngine"
                :options="readingRecognitionOptions"
                emit-value
                map-options
                dense
                outlined
                label="Recognition test"
                :disable="readingSpeechActive"
                @update:model-value="onReadingRecognitionEngineChanged"
              />
              <span class="personal-reader__recognition-current" role="status">Текущая модель: {{ readingRecognitionLabel }}</span>
              <q-btn
                v-if="!readingSpeechActive"
                flat
                dense
                no-caps
                icon="replay"
                label="Повторить"
                title="Start this page again with another recognizer"
                @click="repeatReadingSpeechPage"
              />
              <q-btn
                v-if="readingDiagnosticRuns.length"
                flat
                dense
                no-caps
                icon="download"
                :label="`Лог (${readingDiagnosticRuns.length})`"
                title="Download local reading recognition diagnostics"
                @click="downloadReadingDiagnostics"
              />
            </div>
            <div class="personal-reader__reading-actions">
              <button
                class="personal-reader__speech-orb"
                :class="{
                  'personal-reader__speech-orb--active': readingSpeechActive,
                  'personal-reader__speech-orb--hearing': readingSpeechActive && readingSpeechHasSignal,
                  'personal-reader__speech-orb--error': readingSpeechStatus === 'error',
                }"
                :aria-label="readingSpeechActionLabel"
                :aria-pressed="readingSpeechActive"
                :disabled="readingSpeechTransitioning"
                :style="{ '--reader-speech-level': String(readingSpeechLevel), '--reader-speech-flow': String(readingSpeechFlow), '--reader-speech-tremor': String(readingSpeechLevel * readingSpeechFlow) }"
                type="button"
                @click="toggleReadingSpeech"
              >
                <span v-for="bar in 7" :key="bar" :style="{ '--speech-bar': String(bar) }" />
                <q-icon name="mic" />
              </button>
              <q-btn-group class="personal-reader__stop-group" rounded>
                <q-btn
                  class="personal-reader__stop-here"
                  color="primary"
                  icon="bookmark_added"
                  label="Save"
                  aria-label="Save reading place here"
                  title="Save reading place here"
                  no-caps
                  :loading="readerStopSaving"
                  @click="saveReaderStopHere"
                />
                <q-btn
                  v-if="readerStopHistory.length"
                  aria-label="Saved reading places"
                  class="personal-reader__stop-history-button"
                  color="primary"
                  icon="more_horiz"
                  padding="sm"
                >
                  <q-menu anchor="bottom right" self="top right">
                    <q-list class="personal-reader__stop-history" aria-label="Saved reading places">
                      <q-item-label header>Saved places</q-item-label>
                      <q-item
                        v-for="entry in readerStopHistory"
                        :key="entry.id"
                        v-close-popup
                        clickable
                        @click="goToReaderStop(entry)"
                      >
                        <q-item-section>
                          <q-item-label>“{{ entry.word }}”</q-item-label>
                          <q-item-label caption>{{ formatReaderStopTime(entry.savedAt) }}</q-item-label>
                        </q-item-section>
                      </q-item>
                    </q-list>
                  </q-menu>
                </q-btn>
              </q-btn-group>
            </div>
            <div v-if="readingSpeechPermissionBlocked || readingSpeechCaptureUnavailable" class="personal-reader__speech-actions">
              <q-btn
                aria-label="Microphone access help"
                color="negative"
                flat
                icon="settings"
                round
                @click="showMicrophoneAccessHelp"
              />
            </div>
          </section>


          <section
            v-if="readingMode && selectedBook"
            class="personal-reader__forecast"
            :class="`personal-reader__forecast--${dailyReadingGoalState}`"
            :aria-label="bookReadingForecastAriaLabel"
          >
            <div class="personal-reader__forecast-stat personal-reader__forecast-stat--read" :class="{ 'personal-reader__forecast-stat--celebrating': readerCelebrating }" :style="{ '--reader-read-hue': String(readerReadHue), '--reader-celebration-scale': String(readerCelebrationScale) }">
              <small>Read today</small>
              <div class="personal-reader__forecast-value">
                <strong :aria-label="`${dailyReadingWords.toLocaleString('en')} words read today`">{{ animatedDailyReadingWords.toLocaleString('en') }}</strong>
                <span>words</span>
              </div>
              <div v-if="readerCelebrating" class="personal-reader__read-fireworks" aria-hidden="true">
                <i v-for="spark in readerFireworkSparks" :key="spark" :style="{ '--spark-angle': (spark * 360 / readerFireworkSparks) + 'deg', '--spark-delay': ((spark % 3) * 55) + 'ms' }" />
              </div>
            </div>
            <div class="personal-reader__forecast-stat personal-reader__forecast-stat--remaining">
              <strong>{{ bookReadingDaysLabel }}</strong>
              <span>Finish {{ bookReadingFinishDate }}</span>
            </div>
            <div class="personal-reader__forecast-stat personal-reader__forecast-stat--goal">
              <small>Today's goal</small>
              <div class="personal-reader__forecast-value">
                <strong>{{ dailyReadingTarget.toLocaleString('en') }}</strong>
                <span>words</span>
              </div>
            </div>
            <div
              class="personal-reader__goal-progress"
              role="progressbar"
              aria-label="Today's reading goal progress"
              aria-valuemin="0"
              :aria-valuemax="dailyReadingTarget"
              :aria-valuenow="dailyReadingWords"
            >
              <span :style="{ width: `${dailyReadingProgressRatio * 100}%` }" />
            </div>
          </section>
          <div id="reader-lookup-sidebar" class="personal-reader__sidebar-lookup" />
          <div class="personal-reader__sidebar-navigation">
            <nav class="personal-reader__sidebar-page-row" aria-label="Book navigation">
              <q-btn aria-label="Previous part" color="primary" dense icon="arrow_back" round size="sm" unelevated :disable="currentBookPageIndex === 0" @click="goToBookPage(currentBookPageIndex - 1)" />
              <span :aria-label="`Current page ${currentBookPageIndex + 1}`">{{ currentBookPageIndex + 1 }}</span>
              <span class="personal-reader__sidebar-page-spacer" aria-hidden="true" />
              <span :aria-label="`${readerPageCount} pages total`">{{ readerPageCount }}</span>
              <q-btn aria-label="Next part" color="primary" dense icon="arrow_forward" round size="sm" unelevated :disable="currentBookPageIndex >= readerPageCount - 1" @click="goToBookPage(currentBookPageIndex + 1)" />
            </nav>
            <q-linear-progress aria-label="Reading progress" rounded size="6px" :value="(currentBookPageIndex + 1) / readerPageCount" color="primary" track-color="grey-3" />
          </div>
        </aside>

        <nav v-else class="personal-reader__navigation" aria-label="Book navigation">
          <q-btn aria-label="Previous part" class="personal-reader__previous" color="primary" icon="arrow_back" round unelevated :disable="currentBookPageIndex === 0" @click="goToBookPage(currentBookPageIndex - 1)" />
          <q-btn aria-label="Next part" class="personal-reader__next" color="primary" icon="arrow_forward" round unelevated :disable="currentBookPageIndex >= readerPageCount - 1" @click="goToBookPage(currentBookPageIndex + 1)" />
        </nav>
      </section>

      <p v-if="isAudioLibrary && !selectedStory" class="video-storage-note">{{ offlineSummary }} Public-domain recordings stream from their archive and can be saved on this device for offline listening.</p>
      <template v-if="selectedStory" #controls>
        <AppAudioDock
          :current-time="currentTime"
          :duration="duration"
          :fallback-duration="selectedStory.durationSeconds"
          :playback-rate="playbackRate"
          :playing="playing"
          :repeat="repeat"
          :speed-preference-key="`story:${selectedStory.id}`"
          progress-label="Story progress"
          show-repeat
          @seek="seek"
          @toggle-playback="togglePlayback"
          @update:playback-rate="setPlaybackRate"
          @update:repeat="setStoryRepeat"
        />
      </template>
    </AppDetailLayout>

    <q-btn
      v-if="!isAudioLibrary && !selectedBook && activeReadingCategory === 'fiction'"
      aria-label="Add a book"
      class="personal-books__add-button"
      color="primary"
      fab
      icon="add"
      :loading="importingBook"
      @click="chooseBookFile"
    />

    <q-dialog v-model="showImportConfirmation" persistent>
      <q-card class="personal-book-import-dialog">
        <q-card-section>
          <div class="text-h6">Import this book?</div>
          <p class="q-mb-none">{{ pendingBookFile?.name }}</p>
        </q-card-section>
        <q-card-section class="q-pt-none">
          <q-checkbox v-model="rightsConfirmed" label="I have a lawful copy and will use it privately." />
          <p class="text-caption q-mb-none">Mentor AI does not remove DRM or share imported books with other accounts.</p>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat label="Cancel" no-caps @click="cancelBookImport" />
          <q-btn color="primary" label="Import" no-caps unelevated :disable="!rightsConfirmed" :loading="importingBook" @click="confirmBookImport" />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <q-dialog v-model="showDifficultyReview" persistent>
      <q-card class="book-difficulty-review-dialog">
        <q-card-section>
          <div class="text-h6">How does this book feel?</div>
          <p class="q-mb-none">{{ difficultyReviewBook?.title }}</p>
          <p class="text-caption q-mb-none">Your answer calibrates your reading level but does not change the book's text difficulty score. You can change it at any time.</p>
        </q-card-section>
        <q-card-section class="book-difficulty-review-dialog__choices q-pt-none">
          <q-btn color="negative" :icon="difficultyReviewBook?.difficultyAssessment?.readerRating === 'very-hard' ? 'drive_file_move' : 'edit_note'" label="Unbearable — move to translation" no-caps :outline="difficultyReviewBook?.difficultyAssessment?.readerRating !== 'very-hard'" :unelevated="difficultyReviewBook?.difficultyAssessment?.readerRating === 'very-hard'" @click="submitBookDifficultyReview('very-hard')" />
          <q-btn color="warning" :icon="difficultyReviewBook?.difficultyAssessment?.readerRating === 'hard' ? 'check' : undefined" label="Hard, but manageable — keep reading" no-caps :outline="difficultyReviewBook?.difficultyAssessment?.readerRating !== 'hard'" :unelevated="difficultyReviewBook?.difficultyAssessment?.readerRating === 'hard'" @click="submitBookDifficultyReview('hard')" />
          <q-btn color="positive" :icon="difficultyReviewBook?.difficultyAssessment?.readerRating === 'comfortable' ? 'check' : undefined" label="Comfortable → To read" no-caps :outline="difficultyReviewBook?.difficultyAssessment?.readerRating !== 'comfortable'" :unelevated="difficultyReviewBook?.difficultyAssessment?.readerRating === 'comfortable'" @click="submitBookDifficultyReview('comfortable')" />
          <q-btn color="primary" :icon="difficultyReviewBook?.difficultyAssessment?.readerRating === 'easy' ? 'check' : undefined" label="Easy → To read" no-caps :outline="difficultyReviewBook?.difficultyAssessment?.readerRating !== 'easy'" :unelevated="difficultyReviewBook?.difficultyAssessment?.readerRating === 'easy'" @click="submitBookDifficultyReview('easy')" />
        </q-card-section>
        <q-card-actions align="right"><q-btn flat label="Not now" no-caps @click="postponeDifficultyReview" /></q-card-actions>
      </q-card>
    </q-dialog>


  </q-page>
</template>

<script setup lang="ts">
import { Dialog, Notify } from 'quasar';
import { resolveAudioResumePosition } from 'src/services/audio-resume';
import { replayCompletedAudio } from 'src/services/audio-repeat';
import { computed, nextTick, onBeforeUnmount, onMounted, onUnmounted, ref, watch } from 'vue';
import type { ContentProgress, ReaderTextLookup, ReadingChapter, ReadingPage } from '@mentor-ai/shared';
import type { BookReaderDifficultyRating } from '@mentor-ai/shared';
import ContentMentorFeedback from 'src/components/ContentMentorFeedback.vue';
import AppDetailLayout from 'src/components/AppDetailLayout.vue';
import AppAudioDock from 'src/components/AppAudioDock.vue';
import AudioCollection from 'src/components/AudioCollection.vue';
import { groupAudioCollections } from 'src/services/audio-collections';
import ReaderBookText from 'src/components/ReaderBookText.vue';
import { createReaderHighlighter } from 'src/services/reader-highlights';
import ReaderLookupText from 'src/components/ReaderLookupText.vue';
import AudioLibraryTabs from 'src/components/AudioLibraryTabs.vue';
import { loadContentEngagementSummaries, recordContentEngagement, type ContentEngagementSummary } from 'src/services/content-engagement';
import { loadContentProgress, saveContentProgress } from 'src/services/content-progress';
import { shouldUseSyncedReaderPosition } from 'src/services/content-progress-merge';
import { forgetOfflineLesson, markOfflineLessonOpened, registerOfflineStory } from 'src/services/offline-library';
import { confirmOfflineRemoval } from 'src/services/offline-removal-confirmation';
import { deleteOfflineStory, formatStoryDuration, formatStorySize, getCachedStoryUrls, saveStoryOffline, storyLibrary, type LibraryStory } from 'src/services/story-library';
import { useAppStore } from 'src/stores/app-store';
import { configureCaptureAudioSession, configurePlaybackAudioSession, isIosStandalone, useRecoveringMediaPlayPause } from 'src/services/audio-session';
import { deletePersonalBook, importPersonalBook, listPersonalBooks, loadPersonalBook, markPersonalBookOpened, savePersonalBookDifficultyAssessment, type PersonalBook } from 'src/services/personal-book-library';
import { personalBookSyncControl } from 'src/services/personal-book-sync-control';
import { fetchReaderPhonetic, fetchReaderTextLookup, readMyMemoryUsage, ReaderTranslationSignInRequiredError } from 'src/services/api-client';
import { getAuthToken } from 'src/services/auth';
import { enrichReaderVocabularyLookup, findReaderVocabularyLookup, listReaderVocabulary, recordReaderVocabularyInteraction } from 'src/services/reader-vocabulary';
import { assessBookDifficulty } from 'src/services/book-difficulty-assessment';
import { applyReadingReview, isBookDifficultyReviewDue, postponeBookDifficultyReview, preserveBookLaneOnDifficultyCheck, recommendNextBookForReader } from 'src/services/book-reading-guidance';
import { listBookReadingAnalytics, recordBookReadingAnalytics } from 'src/services/book-reading-analytics';
import { calibrateReaderFromBooks, predictBookFit, predictUnseenBookFit } from 'src/services/reader-book-calibration';
import { bookReaderDifficultyRatingLabel, personalBookAction, personalBookKanbanColumn, personalBookReadingStatus, personalBookReadingStatusLabel, sortPersonalBooksNewestFirst, type PersonalBookKanbanColumn, type PersonalBookReadingStatus } from 'src/services/personal-book-status';
import { readerWordContext } from 'src/services/reader-word-context';
import { speakWithPreferredVoice, speakWithSystemVoice } from 'src/services/speech-synthesis';
import { createDailyReadingProgress, dailyReadingTargetWords, dailyWordsRead, localReadingDate, millisecondsUntilNextReadingDay, prepareDailyReadingProgress, recordDailyReadWords, type DailyReadingProgress } from 'src/services/daily-reading-progress';
import { ReadingPageSpeech, type ReadingPageWord } from 'src/services/reading-page-speech';
import { readReadingPageSummaries, saveReadingPageSummary } from 'src/services/reading-page-speech-outbox';
import { activeReadingHighlightIndexes, immediateReadingInterimWords, tokenizeReadingSpeech } from 'src/services/reading-speech-tracker';
import type { MicTranscriber } from '@moonshine-ai/moonshine-wasm';
import { syncPersonalBookCloud } from 'src/services/personal-book-cloud-sync';
import { isSpeechRecognitionAvailable, startContinuousSpeechRecognition, type ContinuousSpeechRecognition } from 'src/services/speech-recognition';
import { startLocalReadingTranscriber, type LocalReadingTranscriber } from 'src/services/local-reading-transcriber';
import { startSherpaReadingTranscriber, type SherpaReadingTranscriber } from 'src/services/sherpa-reading-transcriber';
import { calculateReaderPageCount, calculateReaderPaginationGeometry, calculateReaderResumeScrollTop, chooseReaderPersistedWordIndex, chooseReaderSpeechStartAnchor, chooseReaderStopWordIndex, shouldRecordCompletedReaderPage } from 'src/services/reader-pagination';
import { calculateReaderDragOffset, detectReaderSwipe, isReaderHorizontalDrag, isReaderHorizontalWheel, normalizeReaderWheelDelta, readerTouchDestination, readerWheelDestination, readerWheelTurnQuietMs, isReaderWheelTurnContinuation, shouldCommitReaderWheel, type ReaderSwipePoint } from 'src/services/reader-swipe';
import { beginReaderLookupInteraction, shouldProcessReadingTranscript } from 'src/services/reader-lookup-interaction';
import { browserReaderTranslationAvailable, startBrowserReaderTranslation } from 'src/services/browser-reader-translation';
import { createReaderVoiceMeter, sampleReaderVoice } from 'src/services/reader-voice-meter';
import { ActiveLearningTimer } from 'src/services/learning-activity';
import { addReadingStopHistoryEntry, parseReadingStopHistory, type ReadingStopHistoryEntry } from 'src/services/reading-stop-history';
import { bookReadingForecast, formatReadingDaysRemaining } from 'src/services/book-reading-forecast';
import { formatDisplayDate } from 'src/services/date-format';
import {
  bookReaderSettingsKey,
  clampProgressRatio,
  formatBookPartLabel,
  maxReaderFontSize,
  maxReaderSidebarScale,
  minReaderFontSize,
  minReaderSidebarScale,
  readBookReaderSettings,
  readReaderSidebarScale,
  saveBookReaderSettings as persistBookReaderSettings,
  saveReaderSidebarScale,
  splitBookParagraphs,
  tokenizeReaderParagraph,
} from 'src/services/reader-settings';

const props = withDefaults(defineProps<{
  libraryMode?: 'audio' | 'reading';
}>(), {
  libraryMode: 'reading',
});

const appStore = useAppStore();
const listeningActivityTimer = new ActiveLearningTimer({ studentId: () => appStore.studentId, kind: 'listening', contentId: () => selectedStoryId.value ?? 'story' });
const readingActivityTimer = new ActiveLearningTimer({ studentId: () => appStore.studentId, kind: 'reading', contentId: () => selectedBook.value?.id ?? 'book' });
type ReadingCategory = 'fiction';
const activeReadingCategory = ref<ReadingCategory>('fiction');
const audioStoryEntries = groupAudioCollections(storyLibrary);
const isAudioLibrary = computed(() => props.libraryMode === 'audio');
const selectedStoryId = ref<string | null>(null);
const selectedBook = ref<PersonalBook | null>(null);
const selectedBookChapters = ref<ReadingChapter[]>([]);
const selectedBookPages = ref<ReadingPage[]>([]);
const currentBookPageIndex = ref(0);
const readerFurthestWordPosition = ref(0);
const readerContent = ref<HTMLElement | null>(null);
const readerDragging = ref(false);
const readerPaper = ref<HTMLElement | null>(null);
const readerPageCount = ref(1);
const readerPageStride = ref(1);
const chapterPageIndexes = ref<number[]>([]);
const selectedBookChapterIndex = ref(0);
let stableReaderWordPosition = -1;
const resumeWordIndex = ref(-1);
const resumeSentenceStartIndex = ref(-1);
const resumeSentenceEndIndex = ref(-1);
const bookCleanupRunning = ref(false);
const readerStopSaving = ref(false);
const readerStopHistory = ref<ReadingStopHistoryEntry[]>([]);
let readingDayTimer: ReturnType<typeof setTimeout> | null = null;
const selectedReaderText = ref('');
const readerLookupDocked = ref(typeof localStorage !== 'undefined' && localStorage.getItem('mentor-ai:reader-lookup-docked') === 'true');
function toggleReaderLookupDock() {
  readerLookupDocked.value = !readerLookupDocked.value;
  localStorage.setItem('mentor-ai:reader-lookup-docked', String(readerLookupDocked.value));
}

const readerLookupPoint = ref({ x: 0, top: 0, bottom: 0 });
const readerLookupPosition = computed(() => {
  const width = Math.min(340, window.innerWidth - 24);
  const gap = 32;
  const spaceAbove = Math.max(0, readerLookupPoint.value.top - gap);
  const spaceBelow = Math.max(0, window.innerHeight - readerLookupPoint.value.bottom - gap);
  const below = spaceBelow >= spaceAbove;
  return {
    left: `${Math.min(Math.max(readerLookupPoint.value.x, width / 2 + 12), window.innerWidth - width / 2 - 12)}px`,
    maxHeight: `${Math.min(480, below ? spaceBelow : spaceAbove)}px`,
    ...(below ? { top: `${readerLookupPoint.value.bottom + gap}px` } : { bottom: `${window.innerHeight - readerLookupPoint.value.top + gap}px` }),
  };
});
const selectedReaderWordIndex = ref<number | null>(null);
const readerMarkerWordIndex = ref<number | null>(null);
const readerLookup = ref<ReaderTextLookup | null>(null);
const readerLookupLoading = ref(false);
const readerLookupLoadingMessage = ref('Translating…');
const readerPhonetic = ref<string | undefined>();
const readerPhoneticLoading = ref(false);
const readerLookupError = ref('');
const readerLookupRetryAvailable = ref(false);
const readerLookupSignInRequired = ref(false);
const myMemoryUsage = ref(readMyMemoryUsage());
function loadTranslationUsage() { myMemoryUsage.value = readMyMemoryUsage(); }
function formatCharacterCount(value: number) {
  return new Intl.NumberFormat('en-US').format(value);
}
const readerFontSize = ref(20);
const readingMode = ref(false);
const readerSidebarScale = ref(readReaderSidebarScale());
type ReadingSpeechStatus = 'idle' | 'requesting' | 'listening' | 'noise' | 'paused' | 'error';
type ReadingRecognitionEngine = 'sherpa' | 'whisper' | 'moonshine-small' | 'moonshine-medium';
const readingRecognitionOptions = [
  { label: 'Sherpa (current)', value: 'sherpa' },
  { label: 'Whisper Base', value: 'whisper' },
  { label: 'Moonshine Small', value: 'moonshine-small' },
  { label: 'Moonshine Medium', value: 'moonshine-medium' },
];
const readingRecognitionEngine = ref<ReadingRecognitionEngine>('sherpa');
const readingRecognitionLabel = computed(() => readingRecognitionOptions.find((option) => option.value === readingRecognitionEngine.value)?.label ?? readingRecognitionEngine.value);
function onReadingRecognitionEngineChanged() {
  Notify.create({ type: 'info', icon: 'graphic_eq', message: `Модель переключена: ${readingRecognitionLabel.value}`, timeout: 3_000 });
}
type ReadingDiagnosticEvent = {
  ms: number;
  page: number;
  kind: string;
  text?: string;
  matched?: number[];
  nextWord?: string;
  reference?: string[];
};
type ReadingDiagnosticRun = {
  model: ReadingRecognitionEngine;
  book: string;
  startedAt: string;
  dailyWordsAtStart: number;
  events: ReadingDiagnosticEvent[];
};
const readingDiagnosticRuns = ref<ReadingDiagnosticRun[]>([]);
let readingDiagnosticActiveRun: ReadingDiagnosticRun | null = null;
let readingDiagnosticStartedAt = 0;
let readingDiagnosticLastPartialAt = -Infinity;
function logReadingDiagnostic(kind: string, detail: Omit<ReadingDiagnosticEvent, 'ms' | 'page' | 'kind'> = {}) {
  const run = readingDiagnosticActiveRun;
  if (!run || run.events.length >= 4000) return;
  const ms = Math.round(performance.now() - readingDiagnosticStartedAt);
  if (kind === 'partial') {
    if (ms - readingDiagnosticLastPartialAt < 300) return;
    readingDiagnosticLastPartialAt = ms;
  }
  const page = currentBookPageIndex.value + 1;
  const previous = run.events.at(-1);
  if (previous?.kind === kind && previous.page === page && previous.text === detail.text && previous.text !== undefined) return;
  run.events.push({ ms, page, kind, ...detail, ...(detail.text ? { text: detail.text.slice(0, 400) } : {}) });
}
function downloadReadingDiagnostics() {
  if (!readingDiagnosticRuns.value.length) return;
  const data = {
    format: 'mentor-reader-asr-test-v1',
    note: 'Local diagnostic export. Transcripts are recognizer output, not proof of pronunciation. No audio is included.',
    dailyWordsAtExport: dailyReadingWords.value,
    runs: readingDiagnosticRuns.value.map((run) => ({
      ...run,
      firstTranscriptMs: run.events.find((event) => event.kind === 'partial' || event.kind === 'final')?.ms ?? null,
      firstHighlightMs: run.events.find((event) => (event.matched?.length ?? 0) > 0)?.ms ?? null,
      highlightedWords: run.events.reduce((count, event) => count + (event.matched?.length ?? 0), 0),
      pages: [...new Set(run.events.map((event) => event.page))].map((page) => {
        const events = run.events.filter((event) => event.page === page);
        const openedAt = events.find((event) => event.kind === 'start' || event.kind === 'page')?.ms ?? events[0]?.ms ?? 0;
        const firstTranscript = events.find((event) => event.kind === 'partial' || event.kind === 'final');
        const firstHighlight = events.find((event) => (event.matched?.length ?? 0) > 0);
        return {
          page,
          referenceWords: events.find((event) => event.reference)?.reference?.length ?? null,
          firstTranscriptAfterPageMs: firstTranscript ? firstTranscript.ms - openedAt : null,
          firstHighlightAfterPageMs: firstHighlight ? firstHighlight.ms - openedAt : null,
          highlightedWords: new Set(events.flatMap((event) => event.matched ?? [])).size,
        };
      }),
    })),
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `mentor-reader-asr-${new Date().toISOString().replaceAll(':', '-')}.json`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
type RenderedReaderToken = { text: string; isWord: boolean; wordIndex?: number };
const readingSpeechStatus = ref<ReadingSpeechStatus>('idle');
const readingSpeechTransitioning = ref(false);
const readingSpeechLevel = ref(0);
const readingSpeechFlow = ref(0);
const readingSpeechHearing = ref(false);
const readingSpeechWordsPerMinute = ref(0);
const readingSpeechMessage = ref('Tap the microphone to request access and start listening.');
const readingSpeechPermissionBlocked = ref(false);
const readingSpeechCaptureUnavailable = ref(false);
const spokenReaderWordIndexes = ref(new Set<number>());
const activeReaderWordIndexes = ref(new Set<number>());
const readingSpeechAnchor = ref(0);
let readingSpeechFurthestWordIndex = -1;
let readingPageSpeech: ReadingPageSpeech | null = null;
let readerPageWordCache = new Map<number, ReadingPageWord[]>();
let syncedReaderPositionWordIndex = -1;
let syncedReaderPositionUpdatedAt: string | undefined;
let readingSpeechRecognition: ContinuousSpeechRecognition | null = null;
let localReadingTranscriber: LocalReadingTranscriber | null = null;
let sherpaReadingTranscriber: SherpaReadingTranscriber | null = null;
let moonshineReadingTranscriber: MicTranscriber | null = null;
let moonshineProcessedWordCount = 0;
let readingSpeechSherpaStopping = false;
let readingSpeechStream: MediaStream | null = null;
let readingSpeechAudioContext: AudioContext | null = null;
let readingSpeechMeterTimer: ReturnType<typeof setInterval> | null = null;
let readingSpeechSessionId = 0;
let readingSpeechSherpaProcessedWordCount = 0;
let readingSpeechLastMeterAt = 0;
let readingSpeechMeter = createReaderVoiceMeter();
let readingSpeechMeterStartedAt = 0;
let readingSpeechPaceWordCount = 0;
let readingSpeechPaceSampleAt = 0;
let readingSpeechSuppressedForLookup = false;
const dailyReadingProgress = ref<DailyReadingProgress>(readDailyReadingProgress());
const personalBooks = ref<PersonalBook[]>([]);
const localBookAnalytics = ref<Awaited<ReturnType<typeof listBookReadingAnalytics>>>([]);
async function refreshBookAnalytics() {
  const studentId = appStore.studentId;
  const records = await listBookReadingAnalytics(studentId).catch(() => null);
  if (records && studentId === appStore.studentId) localBookAnalytics.value = records;
}
let bookAnalyticsRefreshTimer = 0;
function scheduleBookAnalyticsRefresh(event: Event) {
  const detail = (event as CustomEvent<{ studentId: string }>).detail;
  if (detail?.studentId !== appStore.studentId) return;
  window.clearTimeout(bookAnalyticsRefreshTimer);
  bookAnalyticsRefreshTimer = window.setTimeout(() => { void refreshBookAnalytics(); }, 200);
}
function refreshBookCalibration() { void refreshPersonalBookStatuses(); }

const personalBookStatuses = ref<Record<string, PersonalBookReadingStatus>>({});
const personalBookContentProgress = ref<Record<string, ContentProgress | undefined>>({});
type PersonalBookSection = PersonalBookKanbanColumn | 'recommendations';
const activeBookSection = ref<PersonalBookSection>('read');
const bookSyncing = ref(false);
const bookSyncError = ref('');
const cloudBookCount = ref<number | null>(null);
const bookFileInput = ref<HTMLInputElement | null>(null);
const pendingBookFile = ref<File | null>(null);
const showImportConfirmation = ref(false);
const rightsConfirmed = ref(false);
const importingBook = ref(false);
const assessingBookIds = ref(new Set<string>());
const showDifficultyReview = ref(false);
const difficultyReviewBook = ref<PersonalBook | null>(null);
const audioElement = ref<HTMLAudioElement | null>(null);
const cachedUrls = ref(new Set<string>());
const automaticStoryDownloads = new Set<string>();
const engagementSummaries = ref(new Map<string, ContentEngagementSummary>());
const completedStoryIds = ref(new Set<string>());
const currentTime = ref(0);
const duration = ref(0);
const playing = ref(false);
const repeat = ref(false);
let storyProgressReady = false;
const playbackRate = ref(1);
const busy = ref(false);
let lastProgressSave = 0;
let readerResizeObserver: ResizeObserver | null = null;
let readerResizeFrame = 0;
let readerPaginationRequestId = 0;
let lastReaderViewportWidth = 0;
let lastReaderViewportHeight = 0;
let readerSelectionTimer = 0;
let readerLookupRequestId = 0;
let readerTouchStart: ReaderSwipePoint | null = null;
let readerTouchStartScrollLeft = 0;
let readerTouchStartPageIndex = 0;
let readerWheelStartPageIndex = 0;
let readerWheelStartScrollLeft = 0;
let readerWheelDeltaX = 0;
let readerWheelSettleTimer = 0;
let readerWheelGestureLocked = false;
let readerWheelCommittedAt = -1;
let readerScrollAnimationFrame = 0;
let suppressReaderTapUntil = 0;
let personalBookSyncPromise: Promise<boolean> | null = null;
const selectedStory = computed(() => storyLibrary.find((story) => story.id === selectedStoryId.value) ?? null);
const offlineSummary = computed(() => `${storyLibrary.length} stories · ${formatStoryDuration(storyLibrary.reduce((sum, story) => sum + story.durationSeconds, 0))} total listening.`);
const readingCategories = computed(() => ([
  {
    id: 'fiction' as const,
    icon: 'auto_stories',
    label: `Fiction (${personalBooks.value.length})`,
  },
]));
const personalBookColumn = (book: PersonalBook) => personalBookKanbanColumn(book, personalBookStatuses.value[book.id] ?? 'new');
const readBookCount = computed(() => personalBooks.value.filter((book) => personalBookColumn(book) === 'read').length);
const rewriteBookCount = computed(() => personalBooks.value.filter((book) => personalBookColumn(book) === 'rewrite').length);
const doneBookCount = computed(() => personalBooks.value.filter((book) => personalBookColumn(book) === 'done').length);
const readerBookCalibration = computed(() => calibrateReaderFromBooks(
  personalBooks.value,
  personalBookStatuses.value,
  Object.fromEntries(personalBooks.value.map((book) => {
    const local = readBookProgress(book.id, book.chapterCount);
    const synced = personalBookContentProgress.value[book.id];
    return [book.id, Math.max(local.wordPosition ?? 0, (local.furthestProgressRatio ?? 0) * book.wordCount, synced?.furthestPosition ?? 0)];
  })),
  localBookAnalytics.value.map((record) => record.snapshot),
));
function bookFitPrediction(book: PersonalBook) {
  return book.difficultyAssessment
    ? predictBookFit(book.difficultyAssessment, readerBookCalibration.value, personalBookStatuses.value[book.id] ?? 'new')
    : null;
}
const displayedPersonalBooks = computed(() => sortPersonalBooksNewestFirst(
  personalBooks.value.filter((book) => activeBookSection.value !== 'recommendations' && personalBookColumn(book) === activeBookSection.value),
));
const nextFreeBookRecommendation = computed(() => recommendNextBookForReader(readerBookCalibration.value, personalBooks.value));
const nextFreeBookFit = computed(() => nextFreeBookRecommendation.value
  ? predictUnseenBookFit(nextFreeBookRecommendation.value.targetDifficulty, readerBookCalibration.value)
  : null);

function completedBookStatusLabel(book: PersonalBook) {
  const status = personalBookStatuses.value[book.id] ?? 'new';
  if (status === 'finished' && personalBookAction(book) === 'rewrite') return 'Written';
  return personalBookReadingStatusLabel(status);
}
const bookSyncStatus = computed(() => {
  if (!getAuthToken()) return 'Sign in with Google to synchronize books across devices.';
  if (bookSyncing.value) return `Syncing ${personalBooks.value.length} local book${personalBooks.value.length === 1 ? '' : 's'}…`;
  if (bookSyncError.value) return `Cloud sync failed: ${bookSyncError.value}`;
  if (cloudBookCount.value !== null) return `${cloudBookCount.value} book${cloudBookCount.value === 1 ? '' : 's'} in your Google account cloud library.`;
  return 'Cloud library is ready to synchronize.';
});
const bookSyncIcon = computed(() => bookSyncError.value ? 'cloud_off' : bookSyncing.value ? 'sync' : cloudBookCount.value === null ? 'cloud_sync' : 'cloud_done');
const bookSyncCompactLabel = computed(() => {
  if (!getAuthToken()) return 'Sign in';
  if (bookSyncing.value) return 'Syncing…';
  if (bookSyncError.value) return 'Not synced';
  if (cloudBookCount.value === null) return 'Sync books';
  return `${cloudBookCount.value} synced`;
});
watch(
  [isAudioLibrary, selectedBook, bookSyncStatus, bookSyncIcon, bookSyncCompactLabel, bookSyncing],
  () => {
    personalBookSyncControl.visible = !isAudioLibrary.value && !selectedBook.value;
    personalBookSyncControl.disabled = !getAuthToken();
    personalBookSyncControl.icon = bookSyncIcon.value;
    personalBookSyncControl.label = bookSyncCompactLabel.value;
    personalBookSyncControl.loading = bookSyncing.value;
    personalBookSyncControl.status = bookSyncStatus.value;
    personalBookSyncControl.trigger = retryPersonalBookSync;
  },
  { immediate: true },
);
function resolveBookChapterIndex(pageIndex: number) {
  let activeIndex = 0;
  chapterPageIndexes.value.forEach((chapterPageIndex, chapterIndex) => {
    if (chapterPageIndex <= pageIndex) activeIndex = chapterIndex;
  });
  return activeIndex;
}
const currentBookChapterIndex = computed(() => selectedBookChapterIndex.value);
const readerLookupKind = computed(() => /\s/.test(selectedReaderText.value) ? 'phrase' : 'word');
const dailyReadingWords = computed(() => dailyWordsRead(dailyReadingProgress.value));
const readingForecastToday = ref(new Date());
const dailyReadingTarget = computed(() => dailyReadingTargetWords(dailyReadingProgress.value));
const dailyReadingProgressRatio = computed(() => Math.min(1, dailyReadingWords.value / dailyReadingTarget.value));
const readerReadHue = computed(() => Math.round(5 + 135 * dailyReadingProgressRatio.value));
const animatedDailyReadingWords = ref(dailyReadingWords.value);
const readerCelebrating = ref(false);
const readerCelebrationScale = computed(() => dailyReadingProgressRatio.value >= 1 ? 1.9 : 0.55 + dailyReadingProgressRatio.value * 0.8);
const readerFireworkSparks = computed(() => dailyReadingProgressRatio.value >= 1 ? 24 : Math.round(6 + dailyReadingProgressRatio.value * 10));
let readerCountAnimationFrame = 0;
let readerCelebrationTimer: ReturnType<typeof setTimeout> | null = null;
watch(dailyReadingWords, (next, previous) => {
  cancelAnimationFrame(readerCountAnimationFrame);
  if (readerCelebrationTimer) clearTimeout(readerCelebrationTimer);
  readerCelebrating.value = false;
  if (next <= previous || !readingMode.value || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    animatedDailyReadingWords.value = next;
    return;
  }
  const from = animatedDailyReadingWords.value;
  const started = performance.now();
  const duration = 1550;
  const tick = (now: number) => {
    const progress = Math.min(1, (now - started) / duration);
    const eased = progress < 0.5 ? 2 * progress * progress : 1 - ((-2 * progress + 2) ** 2) / 2;
    animatedDailyReadingWords.value = Math.round(from + (next - from) * eased);
    if (progress < 1) {
      readerCountAnimationFrame = requestAnimationFrame(tick);
    } else {
      readerCelebrating.value = true;
      readerCelebrationTimer = setTimeout(() => { readerCelebrating.value = false; }, 1350);
    }
  };
  readerCountAnimationFrame = requestAnimationFrame(tick);
});
const dailyReadingGoalState = computed(() => dailyReadingWords.value >= dailyReadingTarget.value * 1.5 ? 'exceeded' : dailyReadingWords.value >= dailyReadingTarget.value ? 'complete' : 'building');
const currentBookReadingForecast = computed(() => bookReadingForecast(
  selectedBook.value?.wordCount ?? 0,
  readerFurthestWordPosition.value,
  dailyReadingTarget.value,
  readingForecastToday.value,
));
const bookReadingDaysLabel = computed(() => {
  return formatReadingDaysRemaining(currentBookReadingForecast.value.readingDaysRemaining);
});
const bookReadingFinishDate = computed(() => formatDisplayDate(currentBookReadingForecast.value.finishDate));
const bookReadingForecastAriaLabel = computed(() => `${bookReadingDaysLabel.value}. Estimated finish ${bookReadingFinishDate.value}, at ${dailyReadingTarget.value.toLocaleString('en')} words per reading day.`);
const personalBookListProgress = computed(() => Object.fromEntries(personalBooks.value.map((book) => {
  const localProgress = readBookProgress(book.id, book.chapterCount);
  const synchronizedProgress = personalBookContentProgress.value[book.id];
  const wordsRead = Math.max(
    localProgress.wordPosition ?? 0,
    Math.round((localProgress.furthestProgressRatio ?? 0) * book.wordCount),
    synchronizedProgress?.furthestPosition ?? 0,
  );
  const forecast = bookReadingForecast(book.wordCount, wordsRead, dailyReadingTarget.value, readingForecastToday.value);
  const currentPage = localProgress.currentPageIndex !== undefined && localProgress.pageCountAtSave
    ? Math.min(localProgress.pageCountAtSave, localProgress.currentPageIndex + 1)
    : undefined;
  const pageLabel = currentPage && localProgress.pageCountAtSave
    ? `${currentPage}/${localProgress.pageCountAtSave}`
    : '';
  const wordsReadLabel = formatCompactBookCount(wordsRead);
  const wordsRemainingLabel = formatCompactBookCount(forecast.wordsRemaining);
  const finishDate = formatCompactBookDate(forecast.finishDate, readingForecastToday.value);
  const finishLabel = forecast.wordsRemaining === 0 ? 'Complete' : finishDate;
  return [book.id, {
    wordsRead: wordsReadLabel,
    wordsRemaining: wordsRemainingLabel,
    pageLabel,
    finishLabel,
    ariaLabel: `${wordsRead.toLocaleString('en')} words read. ${forecast.wordsRemaining.toLocaleString('en')} words left.${currentPage && localProgress.pageCountAtSave ? ` Page ${currentPage} of ${localProgress.pageCountAtSave}.` : ''} ${forecast.wordsRemaining === 0 ? 'Book complete.' : `Estimated finish ${formatDisplayDate(forecast.finishDate)}.`}`,
  }];
})));
function bookListProgress(book: PersonalBook) {
  return personalBookListProgress.value[book.id]!;
}
function formatCompactBookCount(value: number) {
  return new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(value);
}
function formatCompactBookDate(value: Date, today: Date) {
  return new Intl.DateTimeFormat('en', {
    day: 'numeric',
    month: 'short',
    ...(value.getFullYear() === today.getFullYear() ? {} : { year: 'numeric' as const }),
  }).format(value);
}
const readerSidebarScalePercent = computed(() => 100 + readerSidebarScale.value * 10);
const readerSidebarStyle = computed(() => ({
  '--reader-sidebar-width': `${210 + readerSidebarScale.value * 25}px`,
  '--reader-sidebar-mobile-width': `${208 + readerSidebarScale.value * 16}px`,
  '--reader-sidebar-font-size': `${16 + readerSidebarScale.value * 1.5}px`,
}));
const renderedBookPages = computed(() => {
  let wordIndex = 0;
  return selectedBookPages.value.map((page, pageIndex) => ({
    ...page,
    title: formatBookPartLabel(pageIndex, getChapterTitle(page.chapterId)),
    paragraphs: splitBookParagraphs(page.text).map((paragraph) => tokenizeReaderParagraph(paragraph).map<RenderedReaderToken>((token) => (
      token.isWord ? { ...token, wordIndex: wordIndex++ } : token
    ))),
  }));
});
const readerReferenceWords = computed(() => renderedBookPages.value.flatMap((page) => page.paragraphs.flatMap((paragraph) => paragraph.filter((token) => token.isWord).map((token) => token.text))));
const readerTokens = computed(() => renderedBookPages.value.flatMap((page) => page.paragraphs.flat()));
const readerWordTokenPositions = computed(() => {
  const positions: number[] = [];
  readerTokens.value.forEach((token, index) => {
    if (token.wordIndex !== undefined) positions[token.wordIndex] = index;
  });
  return positions;
});
let readerHighlighter: ReturnType<typeof createReaderHighlighter> | null = null;
const readerWordElements = new Map<number, HTMLElement>();
let readerWordsByText = new Map<string, number[]>();
function updateReaderHighlights() {
  if (!readerHighlighter) return;
  const set = (kind: string, indexes: Iterable<number>) => readerHighlighter!.update(`personal-reader__word--${kind}`, indexes);
  const one = (index: number | null) => index !== null && index >= 0 ? [index] : [];
  set('selected', one(selectedReaderWordIndex.value));
  set('marker', one(readerMarkerWordIndex.value));
  set('resume', one(resumeWordIndex.value));
  const sentence: number[] = [];
  if (resumeSentenceStartIndex.value >= 0) {
    for (let index = resumeSentenceStartIndex.value; index <= resumeSentenceEndIndex.value; index++) sentence.push(index);
  }
  set('resume-sentence', sentence);
  set('expected', readingSpeechActive.value || readingSpeechTransitioning.value ? one(readingSpeechAnchor.value) : []);
  set('spoken', spokenReaderWordIndexes.value);
  set('active', activeReaderWordIndexes.value);
  set('current', one(currentReaderHighlightWordIndex.value));
  set('loading', readerLookupLoading.value ? readerWordsByText.get(selectedReaderText.value.toLocaleLowerCase('en')) ?? [] : []);
}
watch([readerPaper, renderedBookPages], () => {
  readerHighlighter?.clear();
  readerWordElements.clear();
  readerWordsByText = new Map();
  for (const element of readerPaper.value?.querySelectorAll<HTMLElement>('[data-reader-word-index]') ?? []) {
    const index = Number(element.dataset.readerWordIndex);
    readerWordElements.set(index, element);
    const text = (element.dataset.readerWord ?? '').toLocaleLowerCase('en');
    const indexes = readerWordsByText.get(text) ?? [];
    indexes.push(index);
    readerWordsByText.set(text, indexes);
  }
  readerHighlighter = readerPaper.value ? createReaderHighlighter(readerWordElements) : null;
  updateReaderHighlights();
}, { flush: 'post' });
watch([
  selectedReaderWordIndex, readerMarkerWordIndex, resumeWordIndex,
  resumeSentenceStartIndex, resumeSentenceEndIndex, readingSpeechStatus,
  readingSpeechTransitioning, readingSpeechAnchor, spokenReaderWordIndexes,
  activeReaderWordIndexes, readerLookupLoading, selectedReaderText,
], updateReaderHighlights, { flush: 'post' });
const currentReaderHighlightWordIndex = computed(() => {
  return [...activeReaderWordIndexes.value].at(-1) ?? -1;
});
const readingSpeechActive = computed(() => readingSpeechStatus.value === 'listening' || readingSpeechStatus.value === 'noise' || readingSpeechStatus.value === 'requesting');
const readingSpeechHasSignal = computed(() => readingSpeechHearing.value);
const readerSpeechFrameStyle = computed(() => {
  const energy = readingSpeechActive.value ? Math.max(0.04, readingSpeechLevel.value) : 0;
  const energyRatio = Math.max(0, Math.min(1, energy / 0.2));
  return {
    '--reader-speech-reactivity': String(0.55 + energyRatio * 0.35 + readingSpeechFlow.value * 0.1),
    '--reader-speech-level': String(readingSpeechLevel.value),
    '--reader-speech-flow': String(readingSpeechFlow.value),
    '--reader-speech-tremor': String(readingSpeechLevel.value * readingSpeechFlow.value),
  };
});
const readingSpeechActionLabel = computed(() => {
  if (readingSpeechTransitioning.value) return 'Microphone state is changing';
  if (readingSpeechActive.value) return 'Stop microphone';
  if (readingSpeechStatus.value === 'error') return 'Retry microphone';
  return 'Turn microphone on';
});

async function refreshCachedStories() {
  if (isAudioLibrary.value) cachedUrls.value = await getCachedStoryUrls();
}

onMounted(async () => {
  window.addEventListener('translation-usage-updated', loadTranslationUsage);
  window.addEventListener('mentor-ai:daily-server-maintenance-finished', loadTranslationUsage);
  void loadTranslationUsage();
  configurePlaybackAudioSession();
  scheduleReadingDayRefresh();
  if (isAudioLibrary.value) {
    cachedUrls.value = await getCachedStoryUrls();
    engagementSummaries.value = await loadContentEngagementSummaries('audio');
    await refreshCompletedStories();
  } else {
    personalBooks.value = await listPersonalBooks();
    await refreshPersonalBookStatuses();
  }
  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('mentor-ai:offline-library-changed', refreshCachedStories);
  window.addEventListener('online', handleBookSyncWakeup);
  window.addEventListener('mentor-ai:book-reading-analytics-changed', scheduleBookAnalyticsRefresh);
  window.addEventListener('mentor-ai:daily-server-maintenance-finished', refreshBookCalibration);
  window.addEventListener('mentor-ai:google-sign-in-complete', retryReaderTranslationAfterSignIn);
  document.addEventListener('keydown', handleReaderKeydown);
  document.addEventListener('click', handleReaderOutsideClick);
  document.addEventListener('selectionchange', handleReaderSelectionChange);
  const requestedStoryId = isAudioLibrary.value
    ? new URLSearchParams(window.location.search).get('story')
    : null;
  if (requestedStoryId && storyLibrary.some((story) => story.id === requestedStoryId)) {
    await openStory(requestedStoryId);
  }
});
onBeforeUnmount(() => {
  cancelAnimationFrame(readerCountAnimationFrame);
  if (readerCelebrationTimer) clearTimeout(readerCelebrationTimer);
  persistProgress();
});
onUnmounted(() => {
  window.removeEventListener('translation-usage-updated', loadTranslationUsage);
  window.removeEventListener('mentor-ai:daily-server-maintenance-finished', loadTranslationUsage);
  if (readingDayTimer) clearTimeout(readingDayTimer);
  void listeningActivityTimer.stop();
  void readingActivityTimer.stop();
  personalBookSyncControl.visible = false;
  personalBookSyncControl.trigger = null;
  persistProgress();
  persistBookProgress();
  applyReadingMode(false);
  stopReaderPagination();
  clearMediaSession();
  document.removeEventListener('visibilitychange', handleVisibilityChange);
  document.removeEventListener('click', handleReaderOutsideClick);
  window.removeEventListener('mentor-ai:offline-library-changed', refreshCachedStories);
  window.removeEventListener('online', handleBookSyncWakeup);
  window.removeEventListener('mentor-ai:book-reading-analytics-changed', scheduleBookAnalyticsRefresh);
  window.removeEventListener('mentor-ai:daily-server-maintenance-finished', refreshBookCalibration);
  window.clearTimeout(bookAnalyticsRefreshTimer);
  window.removeEventListener('mentor-ai:google-sign-in-complete', retryReaderTranslationAfterSignIn);
  document.removeEventListener('keydown', handleReaderKeydown);
  document.removeEventListener('selectionchange', handleReaderSelectionChange);
  window.clearTimeout(readerSelectionTimer);
  window.clearTimeout(readerWheelSettleTimer);
  cancelAnimationFrame(readerScrollAnimationFrame);
  stopReadingSpeech('idle');
  readerHighlighter = null;
  readerWordElements.clear();
  readerWordsByText.clear();
});

async function openStory(id: string) {
  configurePlaybackAudioSession();
  if (selectedStoryId.value) closeStory();
  storyProgressReady = false;
  currentTime.value = 0;
  duration.value = 0;
  repeat.value = localStorage.getItem(`mentor-ai:audio-repeat:${id}`) === 'true';
  selectedStoryId.value = id;
  markOfflineLessonOpened(id, 'stories');
  await nextTick();
  configureMediaSession();
}
function closeStory() { persistProgress(); audioElement.value?.pause(); selectedStoryId.value = null; clearMediaSession(); }
function closeDetail() {
  if (selectedStory.value) closeStory();
  if (selectedBook.value) closeBook();
}
function chooseBookFile() { bookFileInput.value?.click(); }
function handleBookFileSelection(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0] ?? null;
  input.value = '';
  if (!file) return;
  pendingBookFile.value = file;
  rightsConfirmed.value = false;
  showImportConfirmation.value = true;
}
function cancelBookImport() {
  showImportConfirmation.value = false;
  pendingBookFile.value = null;
  rightsConfirmed.value = false;
}
async function confirmBookImport() {
  const file = pendingBookFile.value;
  if (!file || !rightsConfirmed.value) return;
  importingBook.value = true;
  try {
    const book = await importPersonalBook(file);
    await analyzeBookDifficulty(book, false, true);
    personalBooks.value = await listPersonalBooks();
    await refreshPersonalBookStatuses();
    const signedIn = Boolean(getAuthToken());
    const cloudSynced = signedIn && await syncPersonalBooks().catch(() => false);
    cancelBookImport();
    Notify.create({
      type: cloudSynced || !signedIn ? 'positive' : 'warning',
      message: cloudSynced
        ? `${book.title} is ready offline and on your other signed-in devices.`
        : signedIn
          ? `${book.title} is ready offline. Cloud backup is scheduled once a day. Use Sync books to send it now.`
          : `${book.title} is ready to read offline. Sign in with Google to sync it to other devices.`,
    });
    await openBook(book.id);
  } catch (error) {
    Notify.create({ type: 'negative', message: error instanceof Error ? error.message : 'Could not import this book.' });
  } finally {
    importingBook.value = false;
  }
}

async function analyzeBookDifficulty(book: PersonalBook, notify = true, allowPlacementChange = false) {
  if (assessingBookIds.value.has(book.id)) return;
  assessingBookIds.value = new Set(assessingBookIds.value).add(book.id);
  try {
    const archive = await loadPersonalBook(book.id);
    if (!archive) throw new Error('This book is no longer available on this device.');
    const vocabulary = await listReaderVocabulary(appStore.studentId);
    const freshAssessment = assessBookDifficulty({
      pages: archive.pages,
      vocabulary,
      pageSpeech: readReadingPageSummaries(appStore.studentId, book.id),
    });
    const previousAssessment = archive.book.difficultyAssessment;
    const progress = readBookProgress(book.id, archive.pages.length);
    const reviewedAssessment = previousAssessment?.readerRating
      ? applyReadingReview(freshAssessment, {
        progressRatio: progress.furthestProgressRatio ?? progress.progressRatio ?? 0,
        lastProgressAt: progress.updatedAt ?? archive.book.lastOpenedAt,
        rating: previousAssessment.readerRating,
        now: freshAssessment.analyzedAt,
      })
      : freshAssessment;
    const assessment = preserveBookLaneOnDifficultyCheck(
      reviewedAssessment,
      personalBookAction(book),
      allowPlacementChange || Boolean(previousAssessment?.readerRating),
    );
    await savePersonalBookDifficultyAssessment(book.id, assessment);
    personalBooks.value = await listPersonalBooks();
    await refreshPersonalBookStatuses();
    if (selectedBook.value?.id === book.id) selectedBook.value = personalBooks.value.find((item) => item.id === book.id) ?? selectedBook.value;
    void syncPersonalBooks().catch(() => undefined);
    if (notify) {
      Notify.create({
        type: assessment.recommendation === 'read' ? 'positive' : 'warning',
        icon: assessment.recommendation === 'read' ? 'menu_book' : 'edit_note',
        message: assessment.recommendation === 'read'
          ? `${book.title}: read freely. Difficulty ${assessment.score}/100 (${assessment.confidence} confidence).`
          : `${book.title}: better to rewrite and translate. Difficulty ${assessment.score}/100 (${assessment.confidence} confidence).`,
        caption: assessment.reasons.join(' '),
        timeout: 8000,
      });
      if (!allowPlacementChange) {
        Notify.create({
          type: 'info',
          message: 'Difficulty updated without moving the book. Use “How does it feel?” to change its column.',
          timeout: 5000,
        });
      }
    }
  } catch (error) {
    if (notify) Notify.create({ type: 'negative', message: error instanceof Error ? error.message : 'Could not analyze this book.' });
    else throw error;
  } finally {
    const next = new Set(assessingBookIds.value);
    next.delete(book.id);
    assessingBookIds.value = next;
  }
}

function openBookDifficultyReview(book: PersonalBook | null) {
  if (!book) return;
  difficultyReviewBook.value = book;
  showDifficultyReview.value = true;
}

async function postponeDifficultyReview() {
  const book = difficultyReviewBook.value;
  showDifficultyReview.value = false;
  difficultyReviewBook.value = null;
  if (!book?.difficultyAssessment) return;

  try {
    await savePersonalBookDifficultyAssessment(book.id, postponeBookDifficultyReview(book.difficultyAssessment));
    personalBooks.value = await listPersonalBooks();
    if (selectedBook.value?.id === book.id) {
      selectedBook.value = personalBooks.value.find((item) => item.id === book.id) ?? selectedBook.value;
    }
    void syncPersonalBooks().catch(() => undefined);
  } catch (error) {
    Notify.create({ type: 'negative', message: error instanceof Error ? error.message : 'Could not postpone the book review.' });
  }
}

async function submitBookDifficultyReview(rating: BookReaderDifficultyRating) {
  const book = difficultyReviewBook.value;
  if (!book) return;
  try {
    let current = personalBooks.value.find((item) => item.id === book.id) ?? book;
    if (!current.difficultyAssessment) {
      await analyzeBookDifficulty(current, false);
      current = personalBooks.value.find((item) => item.id === book.id) ?? current;
    }
    if (!current.difficultyAssessment) throw new Error('The initial book analysis is not available.');
    const progress = readBookProgress(current.id, current.pageCount);
    const reviewed = applyReadingReview(current.difficultyAssessment, {
      progressRatio: progress.furthestProgressRatio ?? progress.progressRatio ?? 0,
      lastProgressAt: progress.updatedAt ?? current.lastOpenedAt,
      rating,
    });
    await savePersonalBookDifficultyAssessment(current.id, reviewed);
    personalBooks.value = await listPersonalBooks();
    if (selectedBook.value?.id === current.id) selectedBook.value = personalBooks.value.find((item) => item.id === current.id) ?? selectedBook.value;
    showDifficultyReview.value = false;
    difficultyReviewBook.value = null;
    void syncPersonalBooks().catch(() => undefined);
    Notify.create({
      type: reviewed.recommendation === 'rewrite' ? 'warning' : 'positive',
      message: reviewed.recommendation === 'rewrite'
        ? 'Marked unbearable and moved to To rewrite for written translation.'
        : rating === 'hard'
          ? 'Saved as hard but manageable. The book stays in To read.'
          : 'Your reading fit is saved. A free next-book suggestion is ready in the library.',
    });
  } catch (error) {
    Notify.create({ type: 'negative', message: error instanceof Error ? error.message : 'Could not save your book rating.' });
  }
}

function syncPersonalBooks(force = false): Promise<boolean> {
  if (!getAuthToken()) return Promise.resolve(false);
  if (personalBookSyncPromise) return personalBookSyncPromise;
  bookSyncing.value = true;
  bookSyncError.value = '';
  personalBookSyncPromise = (async () => {
    const synchronized = await syncPersonalBookCloud(force);
    personalBooks.value = await listPersonalBooks();
    await refreshPersonalBookStatuses();
    if (synchronized) cloudBookCount.value = personalBooks.value.length;
    return synchronized;
  })().catch((error) => {
    bookSyncError.value = error instanceof Error ? error.message : 'Unknown synchronization error.';
    throw error;
  }).finally(() => {
    bookSyncing.value = false;
    personalBookSyncPromise = null;
  });
  return personalBookSyncPromise;
}

async function refreshPersonalBookStatuses() {
  const entries = await Promise.all(personalBooks.value.map(async (book) => {
    const progress = await loadContentProgress('reading', book.id);
    const localProgress = readBookProgress(book.id, book.chapterCount);
    return { bookId: book.id, progress, status: personalBookReadingStatus(book, progress, localProgress.furthestProgressRatio) };
  }));
  personalBookStatuses.value = Object.fromEntries(entries.map((entry) => [entry.bookId, entry.status]));
  personalBookContentProgress.value = Object.fromEntries(entries.map((entry) => [entry.bookId, entry.progress]));
  await refreshBookAnalytics();
}
function updateBookCalibrationProgress(book: PersonalBook, progress: ContentProgress) {
  personalBookContentProgress.value = { ...personalBookContentProgress.value, [book.id]: progress };
  const local = readBookProgress(book.id, book.chapterCount);
  personalBookStatuses.value = { ...personalBookStatuses.value, [book.id]: personalBookReadingStatus(book, progress, local.furthestProgressRatio) };
}

function handleBookSyncWakeup() {
  void syncPersonalBooks().catch(() => undefined);
}
function retryPersonalBookSync() { void syncPersonalBooks(true).catch(() => undefined); }
async function openBook(bookId: string) {
  const loaded = await loadPersonalBook(bookId);
  if (!loaded || loaded.pages.length === 0) {
    Notify.create({ type: 'negative', message: 'This book has no readable pages.' });
    return;
  }
  // Apply this book's visual settings before selectedBook makes the reader
  // visible. Otherwise the previous/default font is painted for one frame and
  // then jumps after spoken progress finishes loading.
  const readerSettings = readBookReaderSettings(loaded.book.id);
  readerFontSize.value = readerSettings.fontSize;
  applyReadingMode(true);
  selectedBook.value = loaded.book;
  selectedBookChapters.value = loaded.chapters;
  selectedBookPages.value = loaded.pages;
  currentBookPageIndex.value = 0;
  selectedBookChapterIndex.value = 0;
  stableReaderWordPosition = -1;
  readerPageCount.value = 1;
  readerPageStride.value = 1;
  chapterPageIndexes.value = loaded.pages.map(() => 0);
  const localBookProgress = readBookProgress(loaded.book.id, loaded.pages.length);
  if (localBookProgress.wordPosition !== undefined) setResumeHighlight(localBookProgress.wordPosition);
  readerFurthestWordPosition.value = Math.max(
    0,
    localBookProgress.wordPosition ?? 0,
    Math.round((localBookProgress.furthestProgressRatio ?? 0) * loaded.book.wordCount),
  );
  await restoreSpokenReadingProgress(loaded.book.id);
  readerFurthestWordPosition.value = Math.max(readerFurthestWordPosition.value, readingSpeechFurthestWordIndex + 1);
  readerMarkerWordIndex.value = readReaderMarker(loaded.book.id);
  readerStopHistory.value = readReaderStopHistory(loaded.book.id);
  await markPersonalBookOpened(loaded.book);
  personalBooks.value = await listPersonalBooks();
  await refreshPersonalBookStatuses();
  await nextTick();
  await repaginateReader(localBookProgress);
  if (shouldUseSyncedReaderPosition(localBookProgress.updatedAt, syncedReaderPositionUpdatedAt)) {
    goToSyncedReaderPosition();
  } else if (localBookProgress.updatedAt) {
    void persistReaderNavigationProgress(localBookProgress.wordPosition, localBookProgress.updatedAt);
  }
  startReaderPagination();
  readingActivityTimer.start();
  if (isBookDifficultyReviewDue(loaded.book.difficultyAssessment)) openBookDifficultyReview(loaded.book);
}
function closeBook() {
  void readingActivityTimer.stop();
  persistBookProgress();
  void refreshPersonalBookStatuses();
  saveReadingPageSpeech();
  stopReaderPagination();
  applyReadingMode(false);
  selectedBook.value = null;
  selectedBookChapters.value = [];
  selectedBookPages.value = [];
  currentBookPageIndex.value = 0;
  readerFurthestWordPosition.value = 0;
  selectedBookChapterIndex.value = 0;
  stableReaderWordPosition = -1;
  resumeWordIndex.value = -1;
  resumeSentenceStartIndex.value = -1;
  resumeSentenceEndIndex.value = -1;
  readerPageCount.value = 1;
  readerPageStride.value = 1;
  chapterPageIndexes.value = [];
  readingPageSpeech = null;
  readerPageWordCache = new Map();
  spokenReaderWordIndexes.value = new Set();
  activeReaderWordIndexes.value = new Set();
  readingSpeechFurthestWordIndex = -1;
  syncedReaderPositionWordIndex = -1;
  syncedReaderPositionUpdatedAt = undefined;
  selectedReaderWordIndex.value = null;
  readerMarkerWordIndex.value = null;
  readerStopHistory.value = [];
  clearReaderLookup();
  stopReadingSpeech('idle');
}
async function cleanCurrentBookText() {
  const book = selectedBook.value;
  if (!book || bookCleanupRunning.value) return;
  bookCleanupRunning.value = true;
  const wordPosition = getStableReaderWordPosition();
  try {
    const loaded = await loadPersonalBook(book.id);
    if (!loaded || loaded.pages.length === 0) throw new Error('This book has no readable pages.');
    selectedBook.value = loaded.book;
    selectedBookChapters.value = loaded.chapters;
    selectedBookPages.value = loaded.pages;
    personalBooks.value = await listPersonalBooks();
    await repaginateReader({ wordPosition });
    void syncPersonalBooks().catch(() => undefined);
    Notify.create({ type: 'positive', icon: 'format_clear', message: 'Empty paragraphs were removed and the book was saved.' });
  } catch (error) {
    Notify.create({ type: 'negative', message: error instanceof Error ? error.message : 'Could not clean this book.' });
  } finally {
    bookCleanupRunning.value = false;
  }
}
function goToBookPage(pageIndex: number | null, smooth = true) {
  if (pageIndex === null || !Number.isInteger(pageIndex)) return;
  refreshReadingDay();
  const destinationPageIndex = Math.max(0, Math.min(readerPageCount.value - 1, pageIndex));
  const previousPageIndex = currentBookPageIndex.value;
  if (destinationPageIndex !== currentBookPageIndex.value) {
    saveReadingPageSpeech();
    const resumePageIndex = getReaderWordPageIndex(resumeWordIndex.value);
    if (shouldRecordCompletedReaderPage({
      currentPageIndex: currentBookPageIndex.value,
      destinationPageIndex,
      resumePageIndex,
      speechActive: readingSpeechStatus.value === 'listening' || readingSpeechStatus.value === 'noise',
      speechAttempted: readingPageSpeech?.attempted ?? false,
    })) recordCompletedReaderPage(currentBookPageIndex.value);
  }
  persistBookProgress();
  currentBookPageIndex.value = destinationPageIndex;
  selectedBookChapterIndex.value = resolveBookChapterIndex(destinationPageIndex);
  markReadingDevicePositionChanged();
  scrollToReaderPage(smooth);
  persistBookProgress();
  const destinationWordIndex = getReaderPageWordAnchor(destinationPageIndex);
  readingSpeechAnchor.value = destinationWordIndex >= 0 ? destinationWordIndex : readingSpeechAnchor.value;
  loadReadingPageSpeech(destinationPageIndex);
  if (readingDiagnosticActiveRun && destinationPageIndex !== previousPageIndex) {
    logReadingDiagnostic('page', { reference: getReadingPageWords(destinationPageIndex).map((word) => word.text).slice(0, 500) });
  }
  sherpaReadingTranscriber?.reset();
  resetSherpaReadingFragment();
  activeReaderWordIndexes.value = new Set();
  void persistReaderNavigationProgress();
  void readingActivityTimer.checkpoint();
}
function getChapterTitle(chapterId?: string) {
  return selectedBookChapters.value.find((chapter) => chapter.id === chapterId)?.title;
}
function handleReaderTextTap(event: MouseEvent) {
  if (Date.now() < suppressReaderTapUntil) return;
  const selection = window.getSelection();
  if (selection && !selection.isCollapsed && isReaderSelection(selection)) {
    queueReaderSelectionLookup();
    return;
  }
  const target = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>('[data-reader-word]') : null;
  const targetWord = target?.dataset.readerWord;
  const targetWordIndex = Number(target?.dataset.readerWordIndex);
  const word = targetWord;
  if (word) {
    const range = document.createRange();
    if (target) range.selectNodeContents(target);
    const rect = target ? range.getBoundingClientRect() : null;
    readerLookupPoint.value = { x: rect ? rect.left + rect.width / 2 : event.clientX, top: rect ? rect.top : event.clientY, bottom: rect ? rect.bottom : event.clientY };
    void selectReaderText(word, true, Number.isInteger(targetWordIndex) ? targetWordIndex : null);
  } else {
    clearReaderLookup();
  }
}
function handleReaderOutsideClick(event: MouseEvent) {
  if (!readingMode.value || !selectedReaderText.value) return;
  const target = event.target;
  if (!(target instanceof Node)) return;
  if (readerPaper.value?.contains(target)) return;
  if (target instanceof Element && target.closest('.personal-reader__lookup')) return;
  clearReaderLookup();
}
function handleReaderTouchStart(event: TouchEvent) {
  cancelReaderScrollAnimation();
  resetReaderWheel();
  const touch = event.touches.length === 1 ? event.touches[0] : undefined;
  readerTouchStartPageIndex = currentBookPageIndex.value;
  readerTouchStartScrollLeft = readerTouchStartPageIndex * readerPageStride.value;
  if (readerContent.value) readerContent.value.scrollLeft = readerTouchStartScrollLeft;
  readerTouchStart = touch ? { clientX: touch.clientX, clientY: touch.clientY } : null;
  readerDragging.value = false;
}

function handleReaderWheel(event: WheelEvent) {
  const viewport = readerContent.value;
  if (!readingMode.value || !viewport || !isReaderHorizontalWheel(event, viewport.clientHeight)) return;
  event.preventDefault();
  if (readerWheelGestureLocked || isReaderWheelTurnContinuation(readerWheelCommittedAt, event.timeStamp)) {
    window.clearTimeout(readerWheelSettleTimer);
    readerWheelSettleTimer = window.setTimeout(resetReaderWheel, readerWheelTurnQuietMs);
    return;
  }
  cancelReaderScrollAnimation();
  if (!readerWheelSettleTimer) {
    readerWheelStartPageIndex = currentBookPageIndex.value;
    readerWheelStartScrollLeft = readerWheelStartPageIndex * readerPageStride.value;
    readerWheelDeltaX = 0;
  }
  const { deltaX } = normalizeReaderWheelDelta(event, viewport.clientHeight);
  readerWheelDeltaX += deltaX;
  const canGoPrevious = readerWheelStartPageIndex > 0;
  const canGoNext = readerWheelStartPageIndex < readerPageCount.value - 1;
  const blocked = (readerWheelDeltaX < 0 && !canGoPrevious) || (readerWheelDeltaX > 0 && !canGoNext);
  const visibleDelta = readerWheelDeltaX * (blocked ? 0.16 : 1);
  const maximumTravel = readerPageStride.value * 0.72;
  viewport.scrollLeft = readerWheelStartScrollLeft + Math.max(-maximumTravel, Math.min(maximumTravel, visibleDelta));
  readerDragging.value = true;
  window.clearTimeout(readerWheelSettleTimer);
  if (shouldCommitReaderWheel(readerWheelDeltaX)) {
    readerWheelGestureLocked = true;
    readerWheelCommittedAt = event.timeStamp;
    readerDragging.value = false;
    const destination = readerWheelDestination(readerWheelStartPageIndex, readerPageCount.value, readerWheelDeltaX);
    readerWheelDeltaX = 0;
    if (destination === currentBookPageIndex.value) scrollToReaderPage(false);
    else goToBookPage(destination, false);
    readerWheelSettleTimer = window.setTimeout(resetReaderWheel, readerWheelTurnQuietMs);
    return;
  }
  readerWheelSettleTimer = window.setTimeout(settleReaderWheel, 110);
}

function settleReaderWheel() {
  readerWheelSettleTimer = 0;
  readerDragging.value = false;
  readerWheelDeltaX = 0;
  scrollToReaderPage(false);
}

function resetReaderWheel() {
  window.clearTimeout(readerWheelSettleTimer);
  readerWheelSettleTimer = 0;
  readerWheelDeltaX = 0;
  readerWheelGestureLocked = false;
}
function handleReaderTouchMove(event: TouchEvent) {
  const start = readerTouchStart;
  const touch = event.touches.length === 1 ? event.touches[0] : undefined;
  const viewport = readerContent.value;
  if (!start || !touch || !viewport) return;
  const current = { clientX: touch.clientX, clientY: touch.clientY };
  if (!readerDragging.value && !isReaderHorizontalDrag(start, current)) return;
  readerDragging.value = true;
  event.preventDefault();
  const dragOffset = calculateReaderDragOffset(
    start,
    current,
    currentBookPageIndex.value > 0,
    currentBookPageIndex.value < readerPageCount.value - 1,
  );
  viewport.scrollLeft = readerTouchStartScrollLeft - dragOffset;
}
function handleReaderTouchEnd(event: TouchEvent) {
  const start = readerTouchStart;
  const wasDragging = readerDragging.value;
  readerTouchStart = null;
  readerDragging.value = false;
  const touch = event.changedTouches.length === 1 ? event.changedTouches[0] : undefined;
  if (!start || !touch) {
    if (wasDragging) scrollToReaderPage(false);
    return;
  }
  const direction = detectReaderSwipe(start, { clientX: touch.clientX, clientY: touch.clientY });
  if (wasDragging) suppressReaderTapUntil = Date.now() + 400;
  if (!direction) {
    if (wasDragging) scrollToReaderPage(false);
    return;
  }
  goToBookPage(readerTouchDestination(readerTouchStartPageIndex, readerPageCount.value, direction), false);
}
function resetReaderTouch() {
  readerTouchStart = null;
  if (readerDragging.value) scrollToReaderPage(false);
  readerDragging.value = false;
}
function handleReaderSelectionChange() {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || !isReaderSelection(selection)) return;
  queueReaderSelectionLookup();
}
function queueReaderSelectionLookup() {
  window.clearTimeout(readerSelectionTimer);
  readerSelectionTimer = window.setTimeout(() => {
    const selection = window.getSelection();
    const text = selection && isReaderSelection(selection) ? normalizeReaderSelection(selection.toString()) : '';
    if (text) {
      const rect = selection?.getRangeAt(0).getBoundingClientRect();
      if (rect) readerLookupPoint.value = { x: rect.left + rect.width / 2, top: rect.top, bottom: rect.bottom };
      void selectReaderText(text, false, null);
    }
  }, 450);
}
function isReaderSelection(selection: Selection) {
  const paper = readerPaper.value;
  return Boolean(paper && selection.anchorNode && selection.focusNode && paper.contains(selection.anchorNode) && paper.contains(selection.focusNode));
}
function getWordAtPoint(x: number, y: number) {
  const documentWithCaret = document as Document & {
    caretRangeFromPoint?: (clientX: number, clientY: number) => Range | null;
    caretPositionFromPoint?: (clientX: number, clientY: number) => { offsetNode: Node; offset: number } | null;
  };
  let node: Node | null = null;
  let offset = 0;
  const range = documentWithCaret.caretRangeFromPoint?.(x, y);
  if (range) {
    node = range.startContainer;
    offset = range.startOffset;
  } else {
    const position = documentWithCaret.caretPositionFromPoint?.(x, y);
    node = position?.offsetNode ?? null;
    offset = position?.offset ?? 0;
  }
  if (!node || node.nodeType !== Node.TEXT_NODE || !readerPaper.value?.contains(node)) return '';
  const text = node.textContent ?? '';
  const matches = Array.from(text.matchAll(/[\p{L}]+(?:[-'’][\p{L}]+)*/gu));
  return matches.find((match) => {
    const start = match.index ?? 0;
    return offset >= start && offset <= start + match[0].length;
  })?.[0] ?? '';
}
function normalizeReaderSelection(value: string) {
  return value.replace(/\s+/g, ' ').trim().slice(0, 500);
}
async function selectReaderText(rawText: string, speakImmediately: boolean, wordIndex: number | null, recordInteraction = true) {
  const text = normalizeReaderSelection(rawText);
  if (!text || !selectedBook.value) return;
  const interactionBook = selectedBook.value;
  const contextText = getReaderLookupContext(text, wordIndex);
  const interactionRecord = recordInteraction ? recordReaderVocabularyInteraction({
    studentId: appStore.studentId,
    bookId: interactionBook.id,
    chapterId: selectedBookPages.value[currentBookChapterIndex.value]?.chapterId,
    text,
    contextText,
    pageIndex: currentBookPageIndex.value,
    translationRequested: true,
    pronunciationRequested: speakImmediately,
  }).catch(showAnalyticsStorageWarning) : Promise.resolve();
  const shouldResumeReadingSpeech = readingSpeechActive.value;
  const requestId = ++readerLookupRequestId;
  const browserLookupPromise = startBrowserReaderTranslation(text, (percent) => {
    if (requestId === readerLookupRequestId) readerLookupLoadingMessage.value = `Downloading Chrome translation model… ${percent}%`;
  });
  try {
    await beginReaderLookupInteraction({
      revealSelection: () => {
        selectedReaderText.value = text;
        selectedReaderWordIndex.value = wordIndex;
        readerLookup.value = null;
        readerPhonetic.value = undefined;
        readerLookupError.value = '';
        readerLookupRetryAvailable.value = false;
        readerLookupSignInRequired.value = false;
        readerLookupLoading.value = true;
        readerLookupLoadingMessage.value = browserReaderTranslationAvailable() ? 'Preparing Chrome translation…' : 'Translating…';
        readerPhoneticLoading.value = !/\s/.test(text);
      },
      suppressListening: shouldResumeReadingSpeech ? () => {
        readingSpeechSuppressedForLookup = true;
        sherpaReadingTranscriber?.suspend();
        moonshineReadingTranscriber?.mute(true);
        readingSpeechLevel.value = 0;
        readingSpeechFlow.value = 0;
        readingSpeechHearing.value = false;
        readingSpeechMeter = createReaderVoiceMeter();
        resetSherpaReadingFragment();
        readingSpeechMessage.value = 'Translation has priority. Listening will continue automatically.';
      } : undefined,
      pronounce: speakImmediately ? () => { void speakReaderText(text, false); } : undefined,
      lookup: async () => {
        const browserLookup = await browserLookupPromise;
        if (requestId !== readerLookupRequestId) return;
        if (browserLookup) {
          readerLookup.value = browserLookup;
          readerLookupLoading.value = false;
          if (!/\s/.test(text)) void loadReaderPhonetic(text, requestId);
          await interactionRecord;
          await saveReaderLookup(browserLookup, requestId);
          return;
        }
        const cachedLookup = await findReaderVocabularyLookup(appStore.studentId, text).catch(() => null);
        if (requestId !== readerLookupRequestId) return;
        if (cachedLookup) {
          readerLookup.value = cachedLookup;
          readerPhonetic.value = cachedLookup.phonetic;
          readerLookupLoading.value = false;
          if (!cachedLookup.phonetic && !/\s/.test(text)) void loadReaderPhonetic(text, requestId);
          await interactionRecord;
          await saveReaderLookup(cachedLookup, requestId);
          return;
        }
        if (!/\s/.test(text)) void loadReaderPhonetic(text, requestId);
        readerLookupLoadingMessage.value = 'Translating with MyMemory…';
        try {
          const lookup = await fetchReaderTextLookup(text);
          if (requestId !== readerLookupRequestId) return;
          readerLookup.value = lookup;
          readerLookupLoading.value = false;
          if (lookup.translation) {
            await interactionRecord;
            await saveReaderLookup(lookup, requestId);
          }
        } catch (error) {
          if (requestId === readerLookupRequestId) showReaderLookupError(error);
        } finally {
          if (requestId === readerLookupRequestId) readerLookupLoading.value = false;
        }
      },
    });
  } catch (error) {
    if (requestId === readerLookupRequestId) showReaderLookupError(error);
  } finally {
    if (requestId === readerLookupRequestId && readingSpeechSuppressedForLookup) {
      readingSpeechSuppressedForLookup = false;
      sherpaReadingTranscriber?.resume();
      moonshineReadingTranscriber?.mute(false);
      if (readingSpeechActive.value) readingSpeechMessage.value = 'Read aloud. Recognition is ready.';
    }
  }
}

function getReaderLookupContext(selectedText: string, wordIndex: number | null) {
  if (wordIndex !== null) {
    const tokens = readerTokens.value;
    const selectedTokenIndex = readerWordTokenPositions.value[wordIndex] ?? -1;
    if (selectedTokenIndex >= 0) {
      let start = selectedTokenIndex;
      let end = selectedTokenIndex;
      while (start > 0 && !/[.!?]/.test(tokens[start - 1]?.text ?? '')) start -= 1;
      while (end + 1 < tokens.length) {
        end += 1;
        if (/[.!?]/.test(tokens[end]?.text ?? '')) break;
      }
      return normalizeReaderSelection(tokens.slice(start, end + 1).map((token) => token.text).join(''));
    }
  }
  const selection = window.getSelection();
  const paragraph = selection?.anchorNode instanceof Element
    ? selection.anchorNode.closest('p')
    : selection?.anchorNode?.parentElement?.closest('p');
  const paragraphText = normalizeReaderSelection(paragraph?.textContent ?? '');
  if (!paragraphText) return undefined;
  const selectedIndex = paragraphText.toLocaleLowerCase('en').indexOf(selectedText.toLocaleLowerCase('en'));
  if (selectedIndex < 0) return paragraphText;
  const before = paragraphText.slice(0, selectedIndex);
  const after = paragraphText.slice(selectedIndex + selectedText.length);
  const start = Math.max(before.lastIndexOf('.'), before.lastIndexOf('!'), before.lastIndexOf('?')) + 1;
  const followingStops = [after.indexOf('.'), after.indexOf('!'), after.indexOf('?')].filter((index) => index >= 0);
  const end = selectedIndex + selectedText.length + (followingStops.length ? Math.min(...followingStops) + 1 : after.length);
  return normalizeReaderSelection(paragraphText.slice(start, end));
}
function showReaderLookupError(error: unknown) {
  readerLookupSignInRequired.value = error instanceof ReaderTranslationSignInRequiredError;
  const message = error instanceof Error ? error.message : '';
  if (readerLookupSignInRequired.value) {
    readerLookupError.value = message;
    readerLookupRetryAvailable.value = false;
  } else if (/HTTP 5\d\d\b/.test(message)) {
    readerLookupError.value = 'Translation failed on the server. This may be a temporary service problem or a translation provider limit. Please try again later; signing in again will not help.';
    readerLookupRetryAvailable.value = true;
  } else if (error instanceof TypeError) {
    readerLookupError.value = 'Could not connect to the translation service. Check your internet connection and try again.';
    readerLookupRetryAvailable.value = true;
  } else {
    readerLookupError.value = message || 'Translation is unavailable right now. Please try again later.';
    readerLookupRetryAvailable.value = false;
  }
}
function retryReaderTranslation() {
  if (!selectedReaderText.value) return;
  void selectReaderText(selectedReaderText.value, false, selectedReaderWordIndex.value, false);
}
function requestReaderGoogleSignIn() {
  window.dispatchEvent(new Event('mentor-ai:request-google-sign-in'));
}
function retryReaderTranslationAfterSignIn() {
  if (!readerLookupSignInRequired.value || !selectedReaderText.value) return;
  void selectReaderText(selectedReaderText.value, false, selectedReaderWordIndex.value, false);
}
async function loadReaderPhonetic(text: string, requestId: number) {
  try {
    const phonetic = await fetchReaderPhonetic(text);
    if (requestId === readerLookupRequestId) {
      readerPhonetic.value = phonetic;
      if (phonetic && readerLookup.value?.translation) {
        await saveReaderLookup({ ...readerLookup.value, phonetic }, requestId);
      }
    }
  } catch {
    // Phonetic lookup is optional.
  } finally {
    if (requestId === readerLookupRequestId) readerPhoneticLoading.value = false;
  }
}
async function saveReaderLookup(lookup: ReaderTextLookup, requestId: number) {
  const book = selectedBook.value;
  if (!book || requestId !== readerLookupRequestId) return;
  await enrichReaderVocabularyLookup({
    studentId: appStore.studentId,
    bookId: book.id,
    chapterId: selectedBookPages.value[currentBookChapterIndex.value]?.chapterId,
    lookup: { ...lookup, phonetic: readerPhonetic.value ?? lookup.phonetic },
  });
}
async function speakReaderText(text: string, recordInteraction = true) {
  const book = selectedBook.value;
  if (recordInteraction && book) {
    void recordReaderVocabularyInteraction({
      studentId: appStore.studentId,
      bookId: book.id,
      chapterId: selectedBookPages.value[currentBookChapterIndex.value]?.chapterId,
      text,
      pronunciationRequested: true,
    }).catch(showAnalyticsStorageWarning);
  }
  const microphoneTracks = readingSpeechStream?.getAudioTracks() ?? [];
  const muteMicrophone = () => {
    microphoneTracks.forEach((track) => { track.enabled = false; });
  };
  const restoreMicrophone = () => {
    microphoneTracks.forEach((track) => { if (track.readyState === 'live') track.enabled = true; });
  };
  let fallbackStarted = false;
  const playFallback = async () => {
    if (fallbackStarted) return;
    fallbackStarted = true;
    restoreMicrophone();
    const played = await speakWithPreferredVoice(text, {
      mediaTitle: `Book: ${selectedBook.value?.title ?? 'selected text'}`,
      temporary: true,
    });
    if (!played) Notify.create({ type: 'warning', message: 'Pronunciation is unavailable right now.' });
  };
  const systemVoiceStarted = speakWithSystemVoice(text, {
    onStart: () => {
      muteMicrophone();
    },
    onEnd: restoreMicrophone,
    onError: () => { void playFallback(); },
  });
  if (systemVoiceStarted) return;
  await playFallback();
}
function clearReaderLookup() {
  readerLookupRequestId += 1;
  readingSpeechSuppressedForLookup = false;
  selectedReaderText.value = '';
  selectedReaderWordIndex.value = null;
  readerLookup.value = null;
  readerLookupLoading.value = false;
  readerPhonetic.value = undefined;
  readerPhoneticLoading.value = false;
  readerLookupError.value = '';
  readerLookupSignInRequired.value = false;
  readerLookupRetryAvailable.value = false;
}
function readerMarkerKey(bookId: string) { return `mentor-ai:personal-book-marker:${bookId}`; }
function readerStopHistoryKey(bookId: string) { return `mentor-ai:personal-book-stop-history:${bookId}`; }
function readReaderStopHistory(bookId: string) {
  if (typeof localStorage === 'undefined') return [];
  return parseReadingStopHistory(localStorage.getItem(readerStopHistoryKey(bookId)));
}
function getReaderWord(wordIndex: number) {
  return readerReferenceWords.value[wordIndex] ?? `Word ${wordIndex + 1}`;
}
function formatReaderStopTime(savedAt: string) {
  return new Date(savedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}
async function goToReaderStop(entry: ReadingStopHistoryEntry) {
  stableReaderWordPosition = entry.wordIndex;
  setResumeHighlight(entry.wordIndex);
  readerMarkerWordIndex.value = entry.wordIndex;
  await repaginateReader({ wordPosition: entry.wordIndex });
}
function readReaderMarker(bookId: string): number | null {
  if (typeof localStorage === 'undefined') return null;
  const stored = localStorage.getItem(readerMarkerKey(bookId));
  if (stored === null) return null;
  const value = Number(stored);
  return Number.isInteger(value) && value >= 0 ? value : null;
}
function toggleReaderMarker() {
  const book = selectedBook.value;
  const wordIndex = selectedReaderWordIndex.value;
  if (!book || wordIndex === null || typeof localStorage === 'undefined') return;
  if (readerMarkerWordIndex.value === wordIndex) {
    readerMarkerWordIndex.value = null;
    localStorage.removeItem(readerMarkerKey(book.id));
    Notify.create({ message: 'Reading marker removed.', icon: 'bookmark_remove' });
    return;
  }
  readerMarkerWordIndex.value = wordIndex;
  localStorage.setItem(readerMarkerKey(book.id), String(wordIndex));
  Notify.create({ type: 'positive', message: 'Your reading place is marked.', icon: 'bookmark' });
}
async function saveReaderStopHere() {
  const book = selectedBook.value;
  if (!book || readerStopSaving.value) return;
  const highlightedWordIndex = currentReaderHighlightWordIndex.value;
  const wordIndex = chooseReaderStopWordIndex({
    currentPageIndex: currentBookPageIndex.value,
    highlightedWordIndex,
    highlightedWordPageIndex: getReaderWordPageIndex(highlightedWordIndex),
    pageWordIndex: getStableReaderWordPosition(),
  });
  const updatedAt = new Date().toISOString();

  readerStopSaving.value = true;
  stableReaderWordPosition = wordIndex;
  setResumeHighlight(wordIndex);
  readerMarkerWordIndex.value = wordIndex;
  let localBackupSaved = false;
  if (typeof localStorage !== 'undefined') {
    try {
      const entry: ReadingStopHistoryEntry = {
        id: crypto.randomUUID(),
        wordIndex,
        word: getReaderWord(wordIndex),
        savedAt: updatedAt,
      };
      readerStopHistory.value = addReadingStopHistoryEntry(readerStopHistory.value, entry);
      localStorage.setItem(readerMarkerKey(book.id), String(wordIndex));
      localStorage.setItem(readerStopHistoryKey(book.id), JSON.stringify(readerStopHistory.value));
      persistBookProgress(updatedAt);
      localBackupSaved = true;
    } catch {
      // IndexedDB remains available when the small localStorage backup fails.
    }
  }

  try {
    await persistReaderNavigationProgress(wordIndex, updatedAt);
    Notify.create({ type: 'positive', icon: 'bookmark', message: 'Reading place saved on this device. Automatic cloud backup runs once a day. Use Send to sync now.' });
  } catch {
    Notify.create(localBackupSaved
      ? { type: 'warning', icon: 'cloud_off', message: 'Reading place saved on this device. Cloud sync will retry when available.' }
      : { type: 'negative', icon: 'error_outline', message: 'Could not save the reading place. Please try again.' });
  } finally {
    readerStopSaving.value = false;
  }
}
async function toggleReadingSpeech() {
  if (readingSpeechTransitioning.value) return;
  readingSpeechTransitioning.value = true;
  if (readingSpeechActive.value) {
    stopReadingSpeech('paused');
    readingSpeechMessage.value = 'Your highlighted words are kept. Tap Start listening when you are ready.';
    await nextTick();
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    readingSpeechTransitioning.value = false;
    return;
  }
  readingSpeechPermissionBlocked.value = false;
  readingSpeechCaptureUnavailable.value = false;
  await startReadingSpeech();
  if (readingSpeechStatus.value !== 'requesting') readingSpeechTransitioning.value = false;
}
async function startReadingSpeech() {
  if (readingSpeechRecognition || readingSpeechStream || !readingMode.value) return;
  const sessionId = ++readingSpeechSessionId;
  readingSpeechSherpaStopping = false;
  // Reading needs streaming results to keep word highlighting responsive.
  // Whisper Base remains the lesson recognizer; use the bundled streaming
  // reader model here rather than waiting for downloaded batch recognition.
  const useSherpaRecognition = readingRecognitionEngine.value === 'sherpa';
  const useMoonshineRecognition = readingRecognitionEngine.value.startsWith('moonshine');
  const useBrowserRecognition = !useSherpaRecognition && !useMoonshineRecognition && readingRecognitionEngine.value !== 'whisper' && isSpeechRecognitionAvailable();
  const useLocalRecognition = readingRecognitionEngine.value === 'whisper' || (!useSherpaRecognition && !useMoonshineRecognition && !useBrowserRecognition);
  activeReaderWordIndexes.value = new Set();
  resetReadingSpeechPace();
  loadReadingPageSpeech(currentBookPageIndex.value);
  const visibleWordIndex = getVisibleReaderWordAnchor();
  readingSpeechAnchor.value = chooseReaderSpeechStartAnchor({
    currentPageIndex: currentBookPageIndex.value,
    currentAnchor: readingSpeechAnchor.value,
    currentAnchorPageIndex: getReaderWordPageIndex(readingSpeechAnchor.value),
    selectedWordIndex: selectedReaderWordIndex.value ?? -1,
    selectedWordPageIndex: getReaderWordPageIndex(selectedReaderWordIndex.value ?? -1),
    visibleWordIndex,
  });
  readingSpeechAnchor.value = readingPageSpeech?.nextIndex ?? readingSpeechAnchor.value;
  resetSherpaReadingFragment();
  moonshineProcessedWordCount = 0;
  readingDiagnosticStartedAt = performance.now();
  readingDiagnosticLastPartialAt = -Infinity;
  readingDiagnosticActiveRun = {
    model: readingRecognitionEngine.value,
    book: selectedBook.value?.title ?? '',
    startedAt: new Date().toISOString(),
    dailyWordsAtStart: dailyReadingWords.value,
    events: [],
  };
  readingDiagnosticRuns.value.push(readingDiagnosticActiveRun);
  if (readingDiagnosticRuns.value.length > 16) readingDiagnosticRuns.value.shift();
  logReadingDiagnostic('start', { reference: getReadingPageWords(currentBookPageIndex.value).map((word) => word.text).slice(0, 500) });
  if (useMoonshineRecognition) {
    readingSpeechStatus.value = 'requesting';
    readingSpeechMessage.value = 'Loading Moonshine speech model…';
    const moonshineEngine = readingRecognitionEngine.value === 'moonshine-medium' ? 'moonshine-medium' : 'moonshine-small';
    const modelName = readingRecognitionEngine.value === 'moonshine-medium' ? 'Medium' : 'Small';
    if (!crossOriginIsolated) {
      logReadingDiagnostic('error', { text: 'Browser is not cross-origin isolated.' });
      readingSpeechStatus.value = 'error';
      readingSpeechMessage.value = 'Moonshine needs a current Chrome or Edge desktop browser. Reload this page there and try again.';
      readingSpeechTransitioning.value = false;
      return;
    }
    const moduleUrl = '/moonshine/index.js';
    const moonshineModule = await import(/* @vite-ignore */ moduleUrl).catch((error: unknown) => {
      if (sessionId === readingSpeechSessionId) {
        logReadingDiagnostic('error', { text: microphoneErrorDetails(error) });
        stopReadingSpeech('error');
        readingSpeechMessage.value = `Moonshine could not load: ${microphoneErrorDetails(error)}`;
        readingSpeechTransitioning.value = false;
      }
      return null;
    }) as typeof import('@moonshine-ai/moonshine-wasm') | null;
    if (!moonshineModule || sessionId !== readingSpeechSessionId) return;
    const { MicTranscriber: MoonshineMicTranscriber, ModelArch } = moonshineModule;
    const mic = new MoonshineMicTranscriber()
      .language('en')
      .modelArch(modelName === 'Medium' ? ModelArch.MediumStreaming : ModelArch.SmallStreaming)
      .audioConstraints({ echoCancellation: true, noiseSuppression: true })
      .onText((transcript) => {
        if (sessionId !== readingSpeechSessionId || !shouldProcessReadingTranscript(readingSpeechSuppressedForLookup)) return;
        logReadingDiagnostic('partial', { text: transcript });
        updateReadingSpeechPace(transcript);
        const interim = immediateReadingInterimWords(
          transcript,
          moonshineProcessedWordCount,
          readerReferenceWords.value[readingSpeechAnchor.value] ?? '',
        );
        moonshineProcessedWordCount = interim.processedWordCount;
        if (interim.words.length) handleReadingSpeechTranscript(interim.words.join(' '), moonshineEngine);
      })
      .onLine((line) => {
        if (sessionId !== readingSpeechSessionId) return;
        logReadingDiagnostic('final', { text: line.text });
        if (shouldProcessReadingTranscript(readingSpeechSuppressedForLookup)) {
          const words = tokenizeReadingSpeech(line.text);
          const remaining = words.slice(moonshineProcessedWordCount);
          if (remaining.length) handleReadingSpeechTranscript(remaining.join(' '), moonshineEngine);
        }
        moonshineProcessedWordCount = 0;
      })
      .onProgress((fraction) => {
        if (sessionId === readingSpeechSessionId) {
          readingSpeechMessage.value = `Loading Moonshine ${modelName}… ${Math.round(fraction * 100)}%`;
          logReadingDiagnostic('progress', { text: `${Math.round(fraction * 100)}%` });
        }
      })
      .onError((error) => {
        if (sessionId !== readingSpeechSessionId) return;
        logReadingDiagnostic('error', { text: error.message });
        stopReadingSpeech('error');
        readingSpeechMessage.value = `Moonshine recognition stopped: ${error.message}`;
        readingSpeechTransitioning.value = false;
      });
    moonshineReadingTranscriber = mic;
    try {
      await mic.load();
      if (sessionId !== readingSpeechSessionId) { mic.close(); return; }
      configureCaptureAudioSession();
      await mic.start();
      if (sessionId !== readingSpeechSessionId) { await mic.stop(); mic.close(); return; }
      logReadingDiagnostic('ready');
      readingSpeechStatus.value = 'listening';
      readingSpeechMessage.value = `Moonshine ${modelName} is ready. Read naturally.`;
    } catch (error) {
      if (sessionId !== readingSpeechSessionId) return;
      logReadingDiagnostic('error', { text: microphoneErrorDetails(error) });
      stopReadingSpeech('error');
      readingSpeechMessage.value = `Moonshine could not start: ${microphoneErrorDetails(error)}`;
    } finally {
      if (sessionId === readingSpeechSessionId) readingSpeechTransitioning.value = false;
    }
    return;
  }
  if (useBrowserRecognition) {
    readingSpeechStatus.value = 'requesting';
    readingSpeechPermissionBlocked.value = false;
    readingSpeechCaptureUnavailable.value = false;
    readingSpeechMessage.value = 'Starting browser voice recognition…';
    try {
      configureCaptureAudioSession();
      readingSpeechRecognition = startContinuousSpeechRecognition({
        lang: 'en-US',
        onInterim: (transcript) => {
          if (sessionId !== readingSpeechSessionId) return;
          logReadingDiagnostic('partial', { text: transcript });
          updateReadingSpeechPace(transcript);
        },
        onFinal: (transcript) => {
          if (sessionId !== readingSpeechSessionId) return;
          logReadingDiagnostic('final', { text: transcript });
          if (!readingSpeechRecognition || !shouldProcessReadingTranscript(readingSpeechSuppressedForLookup)) return;
          handleReadingSpeechTranscript(transcript, 'browser');
        },
        onListeningChange: (listening) => {
          if (sessionId !== readingSpeechSessionId) return;
          if (!readingSpeechRecognition && !listening) return;
          readingSpeechStatus.value = listening ? 'listening' : 'requesting';
          readingSpeechMessage.value = listening ? 'Read naturally. Matching words are highlighted as you speak.' : 'Reconnecting voice recognition…';
          if (listening) readingSpeechTransitioning.value = false;
        },
        onError: (message) => {
          if (sessionId !== readingSpeechSessionId) return;
          logReadingDiagnostic('error', { text: message });
          stopReadingSpeech('error');
          readingSpeechCaptureUnavailable.value = isMicrophoneCaptureUnavailable(message);
          readingSpeechPermissionBlocked.value = !readingSpeechCaptureUnavailable.value && /not-allowed|permission|denied/i.test(message);
          readingSpeechMessage.value = readingSpeechCaptureUnavailable.value
            ? 'The microphone service is unavailable. Fully close Mentor AI, reopen it, and try again.'
            : readingSpeechPermissionBlocked.value
              ? 'Access is blocked. Tap Fix microphone access for the browser or PWA settings.'
            : `Speech recognition stopped: ${message}`;
          Notify.create({ type: 'negative', icon: 'mic', message: readingSpeechMessage.value, timeout: 6_000 });
          readingSpeechTransitioning.value = false;
        },
      });
      // Browser speech recognition owns its capture. A second stream is only
      // used for the visual meter where the device permits simultaneous input.
      if (navigator.mediaDevices?.getUserMedia) {
        void navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false }).then((stream) => {
          if (sessionId !== readingSpeechSessionId) {
            stream.getTracks().forEach((track) => track.stop());
            return;
          }
          readingSpeechStream = stream;
          void startReadingSpeechMeter(stream, sessionId);
        }).catch(() => undefined);
      }
    } catch (error) {
      if (sessionId !== readingSpeechSessionId) return;
      logReadingDiagnostic('error', { text: microphoneErrorDetails(error) });
      stopReadingSpeech('error');
      const technicalMessage = microphoneErrorDetails(error);
      readingSpeechMessage.value = `Speech recognition could not be started: ${technicalMessage}`;
      readingSpeechTransitioning.value = false;
      Notify.create({ type: 'negative', icon: 'mic', message: readingSpeechMessage.value, timeout: 8_000 });
    }
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    logReadingDiagnostic('error', { text: 'Microphone capture is unavailable in this browser.' });
    readingSpeechStatus.value = 'error';
    readingSpeechMessage.value = 'Safari does not expose microphone capture on this page.';
    readingSpeechTransitioning.value = false;
    Notify.create({ type: 'negative', icon: 'mic_off', message: readingSpeechMessage.value, timeout: 8_000 });
    return;
  }
  readingSpeechStatus.value = 'requesting';
  readingSpeechPermissionBlocked.value = false;
  readingSpeechCaptureUnavailable.value = false;
  readingSpeechMessage.value = 'Use the device prompt to allow microphone access.';
  try {
    configureCaptureAudioSession();
    const acquiredStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
    if (sessionId !== readingSpeechSessionId || !readingMode.value) {
      acquiredStream.getTracks().forEach((track) => track.stop());
      return;
    }
    readingSpeechStream = acquiredStream;
    void startReadingSpeechMeter(readingSpeechStream, sessionId);
    if (useSherpaRecognition) {
      sherpaReadingTranscriber = startSherpaReadingTranscriber(readingSpeechStream, {
        onInterim: (transcript) => {
          if (sessionId !== readingSpeechSessionId || !shouldProcessReadingTranscript(readingSpeechSuppressedForLookup)) return;
          logReadingDiagnostic('partial', { text: transcript });
          updateReadingSpeechPace(transcript);
          const interim = immediateReadingInterimWords(
            transcript,
            readingSpeechSherpaProcessedWordCount,
            readerReferenceWords.value[readingSpeechAnchor.value] ?? '',
          );
          readingSpeechSherpaProcessedWordCount = interim.processedWordCount;
          if (interim.words.length) {
            handleReadingSpeechTranscript(interim.words.join(' '), 'sherpa-onnx');
          }
        },
        onFinal: (transcript) => {
          if (sessionId !== readingSpeechSessionId) return;
          logReadingDiagnostic('final', { text: transcript });
          if (!shouldProcessReadingTranscript(readingSpeechSuppressedForLookup)) {
            resetSherpaReadingFragment();
            return;
          }
          handleSherpaFinalTranscript(transcript);
          if (readingSpeechSherpaStopping) {
            readingDiagnosticActiveRun = null;
            readingSpeechSherpaStopping = false;
            readingSpeechStatus.value = 'paused';
            readingSpeechMessage.value = 'Your highlighted words are kept. Tap Start listening when you are ready.';
          }
        },
        onReady: () => {
          if (sessionId !== readingSpeechSessionId) return;
          logReadingDiagnostic('ready');
          readingSpeechStatus.value = 'listening';
          readingSpeechMessage.value = 'Sherpa is ready. Read naturally.';
          readingSpeechTransitioning.value = false;
        },
        onProgress: (message) => {
          if (sessionId !== readingSpeechSessionId) return;
          logReadingDiagnostic('progress', { text: message });
          readingSpeechStatus.value = 'requesting';
          readingSpeechMessage.value = message;
        },
        onError: (message) => {
          if (sessionId !== readingSpeechSessionId) return;
          logReadingDiagnostic('error', { text: message });
          stopReadingSpeech('error');
          readingSpeechMessage.value = `Sherpa recognition stopped: ${message}`;
          readingSpeechTransitioning.value = false;
        },
      });
    } else if (useLocalRecognition) {
      const handleWhisperTranscript = (transcript: string) => {
        if (sessionId !== readingSpeechSessionId || !shouldProcessReadingTranscript(readingSpeechSuppressedForLookup)) {
          return;
        }
        handleReadingSpeechTranscript(transcript, 'device-whisper');
      };
      const startOfflineRecognition = () => {
        if (sessionId !== readingSpeechSessionId || !readingSpeechStream || localReadingTranscriber) return;
        localReadingTranscriber = startLocalReadingTranscriber(readingSpeechStream, {
        onTranscript: (transcript) => {
          logReadingDiagnostic('final', { text: transcript });
          handleWhisperTranscript(transcript);
        },
        onReady: () => {
          if (sessionId !== readingSpeechSessionId) return;
          logReadingDiagnostic('ready');
          readingSpeechStatus.value = 'listening';
          readingSpeechMessage.value = 'Read aloud. Recognition is ready.';
          readingSpeechTransitioning.value = false;
        },
        onProgress: (message) => {
          if (sessionId !== readingSpeechSessionId) return;
          logReadingDiagnostic('progress', { text: message });
          readingSpeechStatus.value = 'requesting';
          readingSpeechMessage.value = message;
        },
        onError: (message) => {
          if (sessionId !== readingSpeechSessionId) return;
          logReadingDiagnostic('error', { text: message });
          stopReadingSpeech('error');
          readingSpeechMessage.value = `Offline speech recognition stopped: ${message}`;
          readingSpeechTransitioning.value = false;
        },
        });
        readingSpeechStatus.value = 'requesting';
        readingSpeechMessage.value = 'Loading offline speech model…';
      };
      startOfflineRecognition();
    }
  } catch (error) {
    if (sessionId !== readingSpeechSessionId) return;
    logReadingDiagnostic('error', { text: microphoneErrorDetails(error) });
    stopReadingSpeech('error');
    readingSpeechCaptureUnavailable.value = isMicrophoneCaptureUnavailable(error);
    readingSpeechPermissionBlocked.value = !readingSpeechCaptureUnavailable.value && isMicrophonePermissionError(error);
    const technicalMessage = microphoneErrorDetails(error);
    readingSpeechMessage.value = readingSpeechCaptureUnavailable.value
      ? 'The iPad microphone service is unavailable. Fully close Mentor AI, reopen it, and try again.'
      : readingSpeechPermissionBlocked.value
        ? 'Access is blocked. Tap Fix microphone access for the PWA settings.'
      : `The microphone could not be started: ${technicalMessage}`;
    readingSpeechTransitioning.value = false;
    Notify.create({
      type: 'negative',
      icon: 'mic',
      message: `${readingSpeechMessage.value} (${technicalMessage})`,
      timeout: 10_000,
    });
  }
}
function repeatReadingSpeechPage() {
  if (readingSpeechActive.value) return;
  const words = getReadingPageWords(currentBookPageIndex.value);
  if (!words.length) return;
  readingPageSpeech = new ReadingPageSpeech(currentBookPageIndex.value, words);
  spokenReaderWordIndexes.value = new Set();
  activeReaderWordIndexes.value = new Set();
  readingSpeechAnchor.value = words[0]!.index;
  readingSpeechFurthestWordIndex = -1;
  resetSherpaReadingFragment();
  moonshineProcessedWordCount = 0;
  readingSpeechMessage.value = 'Page reset for comparison. Choose a recognizer and start reading.';
  logReadingDiagnostic('repeat-page', { reference: words.map((word) => word.text).slice(0, 500) });
}
function microphoneErrorDetails(error: unknown) {
  if (error instanceof DOMException) return `${error.name}: ${error.message || 'no details'}`;
  return error instanceof Error ? error.message : String(error);
}
function showMicrophoneAccessHelp() {
  const appleTablet = /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installedPwa = window.matchMedia('(display-mode: standalone)').matches
    || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  const message = appleTablet && installedPwa
    ? '<ol><li>Fully close the Mentor AI PWA from the iPad app switcher.</li><li>Open the same Mentor AI website in Safari.</li><li>Tap Page Menu beside the address bar → More → Website Settings → Microphone → Allow.</li><li>In iPad Settings → Apps → Safari → Microphone, choose Ask or Allow.</li><li>Reopen the Mentor AI PWA and tap Retry microphone.</li></ol>'
    : appleTablet
      ? '<ol><li>In Safari, open Mentor AI.</li><li>Tap the Page Menu beside the address bar, then More.</li><li>Open Website Settings and set Microphone to Allow.</li><li>If it is still blocked, open iPad Settings → Privacy & Security → Microphone and Speech Recognition, then allow Safari.</li><li>Return here and tap the button below.</li></ol>'
    : '<ol><li>Open this site’s permissions in your browser.</li><li>Set Microphone to Allow.</li><li>Return here and tap the button below.</li></ol>';
  Dialog.create({
    title: appleTablet && installedPwa ? 'Fix microphone in the iPad app' : appleTablet ? 'Allow microphone on iPad' : 'Allow microphone access',
    message,
    html: true,
    cancel: { label: 'Close', flat: true, noCaps: true },
    ok: { label: 'I allowed it — try again', color: 'primary', noCaps: true },
  }).onOk(() => {
    readingSpeechPermissionBlocked.value = false;
    readingSpeechCaptureUnavailable.value = false;
    void startReadingSpeech();
  });
}
function isMicrophoneCaptureUnavailable(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return /No AVAudioSessionCaptureDevice|capture device|audio input device/i.test(message);
}
function isMicrophonePermissionError(error: unknown) {
  return error instanceof DOMException
    ? error.name === 'NotAllowedError' || error.name === 'SecurityError'
    : error instanceof Error && /denied|allowed|permission/i.test(error.message);
}
function handleReadingSpeechTranscript(
  transcript: string,
  recognitionEngine: 'device-whisper' | 'browser' | 'sherpa-onnx' | 'moonshine-small' | 'moonshine-medium' = 'browser',
) {
  const whisperRecognition = recognitionEngine !== 'browser';
  const rawHeardWords = tokenizeReadingSpeech(transcript);
  if (whisperRecognition) updateReadingSpeechChunkPace(rawHeardWords.length);
  if (!rawHeardWords.length) return null;
  const confirmedWordIndexes = readingPageSpeech?.match(transcript) ?? [];
  logReadingDiagnostic('match', {
    text: transcript,
    matched: confirmedWordIndexes,
    nextWord: readerReferenceWords.value[readingPageSpeech?.nextIndex ?? readingSpeechAnchor.value] ?? '',
  });
  if (!confirmedWordIndexes.length) {
    readingSpeechStatus.value = 'noise';
    readingSpeechMessage.value = 'No matching unread word on this page. Try again.';
    return null;
  }
  readingSpeechAnchor.value = readingPageSpeech!.nextIndex;
  const nextSpoken = new Set(spokenReaderWordIndexes.value);
  confirmedWordIndexes.forEach((wordIndex) => nextSpoken.add(wordIndex));
  spokenReaderWordIndexes.value = nextSpoken;
  activeReaderWordIndexes.value = new Set(activeReadingHighlightIndexes(confirmedWordIndexes));
  const furthestMatchedWord = Math.max(...confirmedWordIndexes);
  if (furthestMatchedWord > readingSpeechFurthestWordIndex) {
    readingSpeechFurthestWordIndex = furthestMatchedWord;
  }
  readingSpeechStatus.value = 'listening';
  const nextExpectedWord = readerReferenceWords.value[readingSpeechAnchor.value];
  readingSpeechMessage.value = nextExpectedWord
    ? `Correct. Next: “${nextExpectedWord}”.`
    : 'Correct. You reached the end of the book.';
  return confirmedWordIndexes;
}

function handleSherpaFinalTranscript(transcript: string) {
  const finalWords = tokenizeReadingSpeech(transcript);
  const remainingWords = finalWords.slice(readingSpeechSherpaProcessedWordCount);
  if (remainingWords.length) handleReadingSpeechTranscript(remainingWords.join(' '), 'sherpa-onnx');
  resetSherpaReadingFragment();
}

function resetSherpaReadingFragment() {
  readingSpeechSherpaProcessedWordCount = 0;
}
function getVisibleReaderWordAnchor() {
  const viewport = readerContent.value;
  if (!viewport) return readingSpeechAnchor.value;
  const viewportBounds = viewport.getBoundingClientRect();
  const candidates = readingMode.value
    ? getReadingPageWords(currentBookPageIndex.value).map(({ index }) => readerWordElements.get(index)).filter((word): word is HTMLElement => !!word)
    : readerWordElements.values();
  let visibleWord: HTMLElement | undefined;
  for (const word of candidates) {
    const bounds = word.getBoundingClientRect();
    if (bounds.right > viewportBounds.left && bounds.left < viewportBounds.right && bounds.bottom > viewportBounds.top && bounds.top < viewportBounds.bottom) {
      visibleWord = word;
      break;
    }
  }
  const wordIndex = Number(visibleWord?.dataset.readerWordIndex);
  return Number.isInteger(wordIndex) ? wordIndex : readingSpeechAnchor.value;
}
async function startReadingSpeechMeter(stream: MediaStream, sessionId: number) {
  const AudioContextConstructor = window.AudioContext;
  if (!AudioContextConstructor) {
    return;
  }
  const context = new AudioContextConstructor();
  readingSpeechAudioContext = context;
  await context.resume().catch(() => undefined);
  if (sessionId !== readingSpeechSessionId || readingSpeechAudioContext !== context) {
    void context.close();
    return;
  }
  const analyser = context.createAnalyser();
  analyser.fftSize = 1024;
  analyser.smoothingTimeConstant = 0.35;
  context.createMediaStreamSource(stream).connect(analyser);
  const samples = new Uint8Array(analyser.fftSize);
  const frequencies = new Uint8Array(analyser.frequencyBinCount);
  const hzPerBin = context.sampleRate / analyser.fftSize;
  readingSpeechMeterStartedAt = performance.now();
  const update = () => {
    if (sessionId !== readingSpeechSessionId || readingSpeechAudioContext !== context) return;
    analyser.getByteTimeDomainData(samples);
    analyser.getByteFrequencyData(frequencies);
    let squaredSum = 0;
    for (const sample of samples) {
      const amplitude = (sample - 128) / 128;
      squaredSum += amplitude * amplitude;
    }
    const rms = Math.sqrt(squaredSum / samples.length);
    let speechEnergy = 0;
    let speechBins = 0;
    for (let bin = Math.ceil(120 / hzPerBin); bin < Math.min(frequencies.length, 3500 / hzPerBin); bin += 1) {
      speechEnergy += frequencies[bin] ?? 0;
      speechBins += 1;
    }
    const voiceBandLevel = speechEnergy / Math.max(1, speechBins);
    const now = performance.now();
    const elapsed = Math.min(100, now - (readingSpeechLastMeterAt || now));
    readingSpeechLastMeterAt = now;
    const sample = sampleReaderVoice(
      readingSpeechMeter, rms, voiceBandLevel, elapsed,
      now - readingSpeechMeterStartedAt < 400, readingSpeechSuppressedForLookup,
    );
    readingSpeechMeter = sample.state;
    if (!readerDragging.value) {
      readingSpeechLevel.value = sample.state.level;
      readingSpeechFlow.value = sample.state.flow;
      readingSpeechHearing.value = sample.hearing;
    }
  };
  readingSpeechMeterTimer = setInterval(update, 50);
}
function stopReadingSpeech(status: ReadingSpeechStatus) {
  const flushSherpaFinal = status === 'paused' && Boolean(sherpaReadingTranscriber);
  logReadingDiagnostic('stop', { text: status });
  if (!flushSherpaFinal) readingDiagnosticActiveRun = null;
  else {
    const pendingRun = readingDiagnosticActiveRun;
    window.setTimeout(() => {
      if (readingDiagnosticActiveRun === pendingRun) readingDiagnosticActiveRun = null;
    }, 3_000);
  }
  readingSpeechSherpaStopping = flushSherpaFinal;
  if (!flushSherpaFinal) readingSpeechSessionId += 1;
  readingSpeechRecognition?.stop();
  readingSpeechRecognition = null;
  localReadingTranscriber?.stop();
  localReadingTranscriber = null;
  sherpaReadingTranscriber?.stop(flushSherpaFinal);
  sherpaReadingTranscriber = null;
  if (moonshineReadingTranscriber) {
    const mic = moonshineReadingTranscriber;
    moonshineReadingTranscriber = null;
    void mic.stop().catch(() => undefined).finally(() => mic.close());
  }
  readingSpeechSuppressedForLookup = false;
  readingSpeechStream?.getTracks().forEach((track) => track.stop());
  readingSpeechStream = null;
  if (readingSpeechMeterTimer) clearInterval(readingSpeechMeterTimer);
  readingSpeechMeterTimer = null;
  void readingSpeechAudioContext?.close();
  readingSpeechAudioContext = null;
  readingSpeechLevel.value = 0;
  readingSpeechFlow.value = 0;
  readingSpeechHearing.value = false;
  readingSpeechLastMeterAt = 0;
  readingSpeechMeter = createReaderVoiceMeter();
  readingSpeechMeterStartedAt = 0;
  readingSpeechWordsPerMinute.value = 0;
  readingSpeechStatus.value = status;
  configurePlaybackAudioSession();
}

function resetReadingSpeechPace() {
  readingSpeechWordsPerMinute.value = 0;
  readingSpeechPaceWordCount = 0;
  readingSpeechPaceSampleAt = performance.now();
}

function smoothReadingSpeechPace(wordsPerMinute: number) {
  const boundedPace = Math.max(45, Math.min(240, wordsPerMinute));
  readingSpeechWordsPerMinute.value = readingSpeechWordsPerMinute.value > 0
    ? readingSpeechWordsPerMinute.value * 0.68 + boundedPace * 0.32
    : boundedPace;
}

function updateReadingSpeechPace(transcript: string) {
  const wordCount = tokenizeReadingSpeech(transcript).length;
  const now = performance.now();
  if (wordCount <= readingSpeechPaceWordCount) {
    readingSpeechPaceWordCount = wordCount;
    readingSpeechPaceSampleAt = now;
    return;
  }
  const addedWords = wordCount - readingSpeechPaceWordCount;
  const elapsedMs = now - readingSpeechPaceSampleAt;
  if (addedWords < 2 && elapsedMs < 900) return;
  smoothReadingSpeechPace(addedWords * 60_000 / Math.max(500, elapsedMs));
  readingSpeechPaceWordCount = wordCount;
  readingSpeechPaceSampleAt = now;
}

function updateReadingSpeechChunkPace(wordCount: number) {
  if (wordCount > 0) smoothReadingSpeechPace(wordCount * 15);
}

function applyReadingMode(value: boolean) {
  readingMode.value = value;
  if (typeof document === 'undefined') return;
  document.body.classList.toggle('body--book-reading-mode', value);
}
function changeReaderFontSize(change: -1 | 1) {
  const wordPosition = getReaderRestoreWordPosition();
  readerFontSize.value = Math.max(minReaderFontSize, Math.min(maxReaderFontSize, readerFontSize.value + change));
  saveBookReaderSettings();
  void repaginateReader({ wordPosition });
}
function changeReaderSidebarScale(change: -1 | 1) {
  const wordPosition = getReaderRestoreWordPosition();
  readerSidebarScale.value = Math.max(minReaderSidebarScale, Math.min(maxReaderSidebarScale, readerSidebarScale.value + change));
  saveReaderSidebarScale(readerSidebarScale.value);
  void repaginateReader({ wordPosition });
}
function saveBookReaderSettings() {
  const book = selectedBook.value;
  if (!book) return;
  persistBookReaderSettings(book.id, readerFontSize.value);
}
function handleReaderKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && readingMode.value) closeBook();
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
  if (event.key === 'ArrowLeft') goToBookPage(currentBookPageIndex.value - 1);
  if (event.key === 'ArrowRight') goToBookPage(currentBookPageIndex.value + 1);
}
function persistBookProgress(updatedAt = new Date().toISOString()) {
  const book = selectedBook.value;
  if (!book || typeof localStorage === 'undefined') return;
  const previous = readBookProgress(book.id, selectedBookPages.value.length);
  const progressRatio = getCurrentReaderProgressRatio();
  const wordPosition = chooseReaderPersistedWordIndex({
    pageWordIndex: getStableReaderWordPosition(),
    resumeWordIndex: resumeWordIndex.value,
  });
  readerFurthestWordPosition.value = Math.max(readerFurthestWordPosition.value, wordPosition);
  localStorage.setItem(bookProgressKey(book.id), JSON.stringify({
    version: 3,
    currentPageIndex: currentBookPageIndex.value,
    pageCountAtSave: readerPageCount.value,
    progressRatio,
    furthestProgressRatio: Math.max(previous.furthestProgressRatio ?? 0, progressRatio),
    chapterId: selectedBookPages.value[currentBookChapterIndex.value]?.chapterId,
    wordPosition,
    updatedAt,
  }));
  personalBookStatuses.value = {
    ...personalBookStatuses.value,
    [book.id]: personalBookReadingStatus(book, personalBookContentProgress.value[book.id], Math.max(previous.furthestProgressRatio ?? 0, progressRatio)),
  };
}
function bookProgressKey(bookId: string) { return `mentor-ai:personal-book-progress:${bookId}`; }
const dailyReadingProgressKey = 'mentor-ai:daily-reading-progress';
function readDailyReadingProgress(): DailyReadingProgress {
  const today = localReadingDate();
  if (typeof localStorage === 'undefined') return createDailyReadingProgress(today);
  try {
    const parsed = JSON.parse(localStorage.getItem(dailyReadingProgressKey) ?? 'null') as DailyReadingProgress | null;
    if (parsed?.date && parsed.books && typeof parsed.books === 'object') {
      const prepared = prepareDailyReadingProgress(parsed, today);
      localStorage.setItem(dailyReadingProgressKey, JSON.stringify(prepared));
      return prepared;
    }
  } catch {
    // A damaged daily counter safely starts again for the current day.
  }
  return createDailyReadingProgress(today);
}
function refreshReadingDay() {
  const now = new Date();
  const today = localReadingDate(now);
  if (dailyReadingProgress.value.date === today) return;
  dailyReadingProgress.value = prepareDailyReadingProgress(dailyReadingProgress.value, today);
  readingForecastToday.value = now;
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(dailyReadingProgressKey, JSON.stringify(dailyReadingProgress.value));
  }
}
function scheduleReadingDayRefresh() {
  if (readingDayTimer) clearTimeout(readingDayTimer);
  readingDayTimer = setTimeout(() => {
    refreshReadingDay();
    scheduleReadingDayRefresh();
  }, millisecondsUntilNextReadingDay() + 50);
}
function restoreDailySpokenWords(_bookId: string) {
  dailyReadingProgress.value = prepareDailyReadingProgress(dailyReadingProgress.value);
  spokenReaderWordIndexes.value = new Set();
}
async function restoreSpokenReadingProgress(bookId: string) {
  restoreDailySpokenWords(bookId);
  const progress = await loadContentProgress('reading', bookId);
  syncedReaderPositionWordIndex = Math.max(-1, Math.floor(progress?.position ?? 0) - 1);
  syncedReaderPositionUpdatedAt = progress?.updatedAt;
  const furthestWordIndex = Math.max(-1, Math.floor(progress?.furthestPosition ?? 0) - 1);
  readingSpeechFurthestWordIndex = furthestWordIndex;
  if (furthestWordIndex < 0) return;
  // The furthest position is useful for resuming, but it cannot prove that
  // every preceding word was spoken. Exact voice-confirmed indexes are restored
  // separately by restoreDailySpokenWords and are the only highlighted words.
  readingSpeechAnchor.value = furthestWordIndex + 1;
}
async function persistSpokenReadingProgress(furthestWordIndex: number) {
  const book = selectedBook.value;
  if (!book) return;
  const wordCount = readerReferenceWords.value.length;
  const saved = await saveContentProgress({
    studentId: appStore.studentId,
    category: 'reading',
    contentId: book.id,
    position: furthestWordIndex + 1,
    furthestPosition: furthestWordIndex + 1,
    duration: wordCount,
    completed: wordCount > 0 && furthestWordIndex >= wordCount - 1,
    updatedAt: new Date().toISOString(),
  });
  updateBookCalibrationProgress(book, saved);
}
async function persistReaderNavigationProgress(preferredWordIndex?: number, updatedAt = new Date().toISOString()) {
  const book = selectedBook.value;
  if (!book) return;
  const wordIndex = preferredWordIndex ?? getStableReaderWordPosition();
  if (wordIndex < 0) return;
  const wordCount = readerReferenceWords.value.length;
  const saved = await saveContentProgress({
    studentId: appStore.studentId,
    category: 'reading',
    contentId: book.id,
    position: wordIndex + 1,
    furthestPosition: wordIndex + 1,
    duration: wordCount,
    completed: wordCount > 0 && wordIndex >= wordCount - 1,
    updatedAt,
  });
  updateBookCalibrationProgress(book, saved);
}
function getReadingPageWords(pageIndex: number): ReadingPageWord[] {
  return readerPageWordCache.get(pageIndex) ?? [];
}
function loadReadingPageSpeech(pageIndex: number) {
  const book = selectedBook.value;
  if (!book) return;
  if (readingPageSpeech?.pageIndex === pageIndex) return;
  const words = getReadingPageWords(pageIndex);
  const previous = readReadingPageSummaries(appStore.studentId, book.id)[String(pageIndex)];
  const missed = new Set(Array.isArray(previous?.missedWords) ? previous.missedWords.map((word) => word.index) : []);
  const previouslyMatched = previous && previous.totalWords === words.length
    ? words.filter((word) => !missed.has(word.index)).map((word) => word.index) : [];
  readingPageSpeech = new ReadingPageSpeech(pageIndex, words, previouslyMatched);
  spokenReaderWordIndexes.value = new Set(previouslyMatched);
  readingSpeechAnchor.value = readingPageSpeech.nextIndex;
}
function saveReadingPageSpeech() {
  const book = selectedBook.value;
  if (!book || !readingPageSpeech?.attempted || typeof localStorage === 'undefined') return;
  const summary = readingPageSpeech.summary();
  saveReadingPageSummary(appStore.studentId, book.id, summary);
  persistBookAnalytics(book.id, {
    kind: 'speech', indexes: getReadingPageWords(summary.pageIndex).map((word) => word.index), missed: summary.missedWords,
  });
  if (readingSpeechFurthestWordIndex >= 0) void persistSpokenReadingProgress(readingSpeechFurthestWordIndex);
}
let analyticsStorageWarningShown = false;
function showAnalyticsStorageWarning() {
  if (analyticsStorageWarningShown) return;
  analyticsStorageWarningShown = true;
  Notify.create({ type: 'warning', message: 'Reading analytics could not be saved on this device. Check available storage.' });
}
function persistBookAnalytics(bookId: string, event: Parameters<typeof recordBookReadingAnalytics>[2]) {
  void recordBookReadingAnalytics(appStore.studentId, bookId, event).catch(showAnalyticsStorageWarning);
}
function recordCompletedReaderPage(pageIndex: number) {
  const book = selectedBook.value;
  if (!book || typeof localStorage === 'undefined') return;
  const wordIndexes = getReadingPageWords(pageIndex).map((word) => word.index);
  if (!wordIndexes.length) return;
  persistBookAnalytics(book.id, { kind: 'read', indexes: wordIndexes });
  readerFurthestWordPosition.value = Math.max(readerFurthestWordPosition.value, Math.max(...wordIndexes) + 1);
  dailyReadingProgress.value = prepareDailyReadingProgress(dailyReadingProgress.value);
  dailyReadingProgress.value = recordDailyReadWords(dailyReadingProgress.value, book.id, wordIndexes);
  localStorage.setItem(dailyReadingProgressKey, JSON.stringify(dailyReadingProgress.value));
}
interface BookReaderProgress {
  progressRatio?: number;
  furthestProgressRatio?: number;
  legacyChapterIndex?: number;
  updatedAt?: string;
  wordPosition?: number;
  currentPageIndex?: number;
  pageCountAtSave?: number;
}
function readBookProgress(bookId: string, chapterCount: number): BookReaderProgress {
  if (typeof localStorage === 'undefined') return { progressRatio: 0, furthestProgressRatio: 0 };
  try {
    const parsed = JSON.parse(localStorage.getItem(bookProgressKey(bookId)) ?? 'null') as { version?: number; currentPageIndex?: number; pageCountAtSave?: number; progressRatio?: number; furthestProgressRatio?: number; updatedAt?: string; wordPosition?: number } | null;
    if (parsed?.version === 2 || parsed?.version === 3) {
      return {
        progressRatio: clampProgressRatio(parsed.progressRatio),
        furthestProgressRatio: clampProgressRatio(parsed.furthestProgressRatio),
        updatedAt: Number.isFinite(Date.parse(parsed.updatedAt ?? '')) ? parsed.updatedAt : undefined,
        wordPosition: parsed.version === 3 && Number.isInteger(parsed.wordPosition) && Number(parsed.wordPosition) >= 0
          ? Number(parsed.wordPosition)
          : undefined,
        currentPageIndex: Number.isInteger(parsed.currentPageIndex) && Number(parsed.currentPageIndex) >= 0
          ? Number(parsed.currentPageIndex)
          : undefined,
        pageCountAtSave: Number.isInteger(parsed.pageCountAtSave) && Number(parsed.pageCountAtSave) > 0
          ? Number(parsed.pageCountAtSave)
          : undefined,
      };
    }
    return {
      furthestProgressRatio: 0,
      legacyChapterIndex: Math.max(0, Math.min(Math.max(0, chapterCount - 1), Number(parsed?.currentPageIndex) || 0)),
    };
  } catch {
    return { progressRatio: 0, furthestProgressRatio: 0 };
  }
}
function getCurrentReaderProgressRatio() {
  return readerPageCount.value <= 1 ? 0 : currentBookPageIndex.value / (readerPageCount.value - 1);
}
function getStableReaderWordPosition() {
  const pageWordIndex = readingMode.value && readerPageCount.value > 1 ? getReaderPageWordAnchor(currentBookPageIndex.value) : -1;
  const chapterWordIndex = getReaderChapterWordAnchor(currentBookChapterIndex.value);
  if (pageWordIndex >= 0) stableReaderWordPosition = pageWordIndex;
  else if (stableReaderWordPosition < 0 && chapterWordIndex >= 0) stableReaderWordPosition = chapterWordIndex;
  return Math.max(0, stableReaderWordPosition >= 0 ? stableReaderWordPosition : chapterWordIndex);
}
function getReaderRestoreWordPosition() {
  if (stableReaderWordPosition >= 0) return stableReaderWordPosition;
  if (resumeWordIndex.value >= 0) return resumeWordIndex.value;
  return Math.max(0, getReaderChapterWordAnchor(currentBookChapterIndex.value));
}
function getReaderSentenceBounds(wordIndex: number) {
  const tokens = readerTokens.value;
  const tokenIndex = readerWordTokenPositions.value[wordIndex] ?? -1;
  if (tokenIndex < 0) return { start: wordIndex, end: wordIndex };
  let start = wordIndex;
  let end = wordIndex;
  for (let index = tokenIndex - 1; index >= 0; index -= 1) {
    const token = tokens[index]!;
    if (!token.isWord && /[.!?]/.test(token.text)) break;
    if (token.wordIndex !== undefined) start = token.wordIndex;
  }
  for (let index = tokenIndex + 1; index < tokens.length; index += 1) {
    const token = tokens[index]!;
    if (token.wordIndex !== undefined) end = token.wordIndex;
    if (!token.isWord && /[.!?]/.test(token.text)) break;
  }
  return { start, end };
}
function setResumeHighlight(wordIndex: number) {
  const sentence = getReaderSentenceBounds(wordIndex);
  resumeWordIndex.value = wordIndex;
  resumeSentenceStartIndex.value = sentence.start;
  resumeSentenceEndIndex.value = sentence.end;
}
function markReadingDevicePositionChanged() {
  setResumeHighlight(getStableReaderWordPosition());
}
function startReaderPagination() {
  stopReaderPagination();
  if (typeof ResizeObserver === 'undefined' || !readerContent.value) return;
  lastReaderViewportWidth = Math.round(readerContent.value.getBoundingClientRect().width);
  lastReaderViewportHeight = Math.round(readerContent.value.getBoundingClientRect().height);
  readerResizeObserver = new ResizeObserver(([entry]) => {
    const width = Math.round(entry?.contentRect.width ?? 0);
    const height = Math.round(entry?.contentRect.height ?? 0);
    if (width === lastReaderViewportWidth && height === lastReaderViewportHeight) return;
    lastReaderViewportWidth = width;
    lastReaderViewportHeight = height;
    cancelAnimationFrame(readerResizeFrame);
    const wordPosition = getReaderRestoreWordPosition();
    readerResizeFrame = requestAnimationFrame(() => { void repaginateReader({ wordPosition }); });
  });
  readerResizeObserver.observe(readerContent.value);
}
function stopReaderPagination() {
  readerResizeObserver?.disconnect();
  readerResizeObserver = null;
  cancelAnimationFrame(readerResizeFrame);
  lastReaderViewportWidth = 0;
  lastReaderViewportHeight = 0;
  readerPaginationRequestId += 1;
}
async function repaginateReader(position: BookReaderProgress = { wordPosition: getStableReaderWordPosition(), furthestProgressRatio: 0 }) {
  const requestId = ++readerPaginationRequestId;
  await nextTick();
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  if (requestId !== readerPaginationRequestId) return;
  const viewport = readerContent.value;
  const paper = readerPaper.value;
  if (!viewport || !paper || viewport.clientWidth <= 0) return;
  const paperStyle = getComputedStyle(paper);
  const paperPaddingLeft = Number.parseFloat(paperStyle.paddingLeft);
  const paperPaddingRight = Number.parseFloat(paperStyle.paddingRight);
  const geometry = calculateReaderPaginationGeometry({
    viewportClientWidth: viewport.clientWidth,
    paperClientWidth: paper.clientWidth,
    paperPaddingLeft,
    paperPaddingRight,
  });
  const { columnGap, columnWidth, pageWidth } = geometry;
  paper.style.setProperty('--reader-column-width', `${columnWidth}px`);
  paper.style.setProperty('--reader-column-gap', `${columnGap}px`);
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  if (requestId !== readerPaginationRequestId) return;
  readerPageCount.value = calculateReaderPageCount({
    columnGap,
    pageWidth,
    paperPaddingLeft,
    paperPaddingRight,
    paperScrollWidth: paper.scrollWidth,
  });
  readerPageStride.value = pageWidth;
  saveReadingPageSpeech();
  readingPageSpeech = null;
  readerPageWordCache = new Map();
  for (const element of readerWordElements.values()) {
    const pageIndex = Math.floor((element.offsetLeft + 1) / pageWidth);
    const index = Number(element.dataset.readerWordIndex);
    if (!Number.isInteger(index) || index < 0) continue;
    const pageWords = readerPageWordCache.get(pageIndex) ?? [];
    pageWords.push({ index, text: element.dataset.readerWord ?? '' });
    readerPageWordCache.set(pageIndex, pageWords);
  }
  viewport.style.setProperty('--reader-paper-scroll-width', `${paper.scrollWidth}px`);
  viewport.style.setProperty('--reader-end-gutter', `${columnGap}px`);
  chapterPageIndexes.value = selectedBookPages.value.map((_, chapterIndex) => {
    const chapter = paper.querySelector<HTMLElement>(`[data-book-chapter-index="${chapterIndex}"]`);
    const anchor = chapter?.querySelector<HTMLElement>('[data-reader-word-index]') ?? chapter;
    return Math.max(0, Math.min(readerPageCount.value - 1, Math.floor(((anchor?.offsetLeft ?? 0) + 1) / readerPageStride.value)));
  });
  if (position.wordPosition !== undefined) {
    stableReaderWordPosition = position.wordPosition;
    const word = readerWordElements.get(position.wordPosition);
    currentBookPageIndex.value = Math.max(0, Math.min(readerPageCount.value - 1, Math.floor(((word?.offsetLeft ?? 0) + 1) / readerPageStride.value)));
    const chapterIndex = Number(word?.closest<HTMLElement>('[data-book-chapter-index]')?.dataset.bookChapterIndex);
    selectedBookChapterIndex.value = Number.isInteger(chapterIndex) ? chapterIndex : resolveBookChapterIndex(currentBookPageIndex.value);
  } else if (position.legacyChapterIndex !== undefined) {
    stableReaderWordPosition = getReaderChapterWordAnchor(position.legacyChapterIndex);
    currentBookPageIndex.value = chapterPageIndexes.value[position.legacyChapterIndex] ?? 0;
    selectedBookChapterIndex.value = position.legacyChapterIndex;
  } else {
    currentBookPageIndex.value = Math.round(clampProgressRatio(position.progressRatio) * Math.max(0, readerPageCount.value - 1));
    selectedBookChapterIndex.value = resolveBookChapterIndex(currentBookPageIndex.value);
    stableReaderWordPosition = getReaderPageWordAnchor(currentBookPageIndex.value);
  }
  scrollToReaderPage(false);
  loadReadingPageSpeech(currentBookPageIndex.value);
  sherpaReadingTranscriber?.reset();
}
function goToSyncedReaderPosition() {
  if (syncedReaderPositionWordIndex < 0 || readerPageStride.value <= 0) return;
  const word = readerWordElements.get(syncedReaderPositionWordIndex);
  if (!word) return;
  stableReaderWordPosition = syncedReaderPositionWordIndex;
  setResumeHighlight(syncedReaderPositionWordIndex);
  currentBookPageIndex.value = Math.max(0, Math.min(readerPageCount.value - 1, Math.floor((word.offsetLeft + 1) / readerPageStride.value)));
  const chapterIndex = Number(word.closest<HTMLElement>('[data-book-chapter-index]')?.dataset.bookChapterIndex);
  selectedBookChapterIndex.value = Number.isInteger(chapterIndex) ? chapterIndex : resolveBookChapterIndex(currentBookPageIndex.value);
  scrollToReaderPage(false);
  loadReadingPageSpeech(currentBookPageIndex.value);
  persistBookProgress(syncedReaderPositionUpdatedAt);
}
function getReaderPageWordAnchor(pageIndex: number) {
  return readerPageWordCache.get(pageIndex)?.[0]?.index ?? -1;
}
function getReaderWordPageIndex(wordIndex: number) {
  if (wordIndex < 0 || !readerPaper.value || readerPageStride.value <= 0) return -1;
  const word = readerWordElements.get(wordIndex);
  return word ? Math.floor((word.offsetLeft + 1) / readerPageStride.value) : -1;
}
function getReaderChapterWordAnchor(chapterIndex: number) {
  const word = readerPaper.value
    ?.querySelector<HTMLElement>(`[data-book-chapter-index="${chapterIndex}"] [data-reader-word-index]`);
  const wordIndex = Number(word?.dataset.readerWordIndex);
  return Number.isInteger(wordIndex) ? wordIndex : -1;
}
function cancelReaderScrollAnimation() {
  if (readerScrollAnimationFrame) cancelAnimationFrame(readerScrollAnimationFrame);
  readerScrollAnimationFrame = 0;
}
function animateReaderScroll(targetLeft: number) {
  const viewport = readerContent.value;
  if (!viewport) return;
  cancelReaderScrollAnimation();
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    viewport.scrollLeft = targetLeft;
    return;
  }
  const startLeft = viewport.scrollLeft;
  const distance = targetLeft - startLeft;
  if (Math.abs(distance) < 1) {
    viewport.scrollLeft = targetLeft;
    return;
  }
  const startedAt = performance.now();
  const duration = Math.max(180, Math.min(320, 190 + Math.abs(distance) / Math.max(1, readerPageStride.value) * 100));
  const step = (now: number) => {
    const progress = Math.min(1, (now - startedAt) / duration);
    const eased = 1 - Math.pow(1 - progress, 4);
    viewport.scrollLeft = startLeft + distance * eased;
    if (progress < 1) readerScrollAnimationFrame = requestAnimationFrame(step);
    else readerScrollAnimationFrame = 0;
  };
  readerScrollAnimationFrame = requestAnimationFrame(step);
}
function scrollToReaderPage(smooth = true) {
  const viewport = readerContent.value;
  if (!viewport) return;
  if (!readingMode.value) {
    const wordPosition = getReaderRestoreWordPosition();
    const word = readerWordElements.get(wordPosition);
    const chapter = readerPaper.value?.querySelector<HTMLElement>(`[data-book-chapter-index="${currentBookChapterIndex.value}"]`);
    const targetTop = word
      ? calculateReaderResumeScrollTop({
        viewportHeight: viewport.clientHeight,
        wordOffsetTop: word.offsetTop,
        scrollHeight: viewport.scrollHeight,
      })
      : chapter?.offsetTop ?? 0;
    cancelReaderScrollAnimation();
    viewport.scrollTo({ left: 0, top: targetTop, behavior: smooth ? 'smooth' : 'auto' });
    return;
  }
  const targetLeft = currentBookPageIndex.value * readerPageStride.value;
  if (smooth) animateReaderScroll(targetLeft);
  else {
    cancelReaderScrollAnimation();
    viewport.scrollTo({ left: targetLeft, top: 0, behavior: 'auto' });
  }
}
function confirmDeleteBook(book: PersonalBook) {
  Dialog.create({
    title: 'Delete this book?',
    message: `${book.title} and its local reading text will be removed from this device.`,
    cancel: true,
    persistent: true,
    ok: { label: 'Delete', color: 'negative', noCaps: true },
  }).onOk(() => { void removeBook(book); });
}
async function removeBook(book: PersonalBook) {
  try {
    await deletePersonalBook(book.id);
    localStorage.removeItem(bookProgressKey(book.id));
    localStorage.removeItem(bookReaderSettingsKey(book.id));
    localStorage.removeItem(readerMarkerKey(book.id));
    localStorage.removeItem(readerStopHistoryKey(book.id));
    personalBooks.value = await listPersonalBooks();
    await refreshPersonalBookStatuses();
    Notify.create({ type: 'positive', message: `${book.title} was removed from this device.` });
  } catch {
    Notify.create({ type: 'negative', message: 'Could not delete this book.' });
  }
}
function openStoryInSafari() {
  const story = selectedStory.value;
  if (!story) return;
  const url = new URL('/audio/stories', window.location.origin);
  url.searchParams.set('story', story.id);
  url.searchParams.set('safari-audio', '1');
  window.open(url, '_blank', 'noopener');
}
async function togglePlayback() {
  const audio = audioElement.value;
  if (!audio) return;
  if (audio.paused) {
    configurePlaybackAudioSession();
    try { await audio.play(); } catch { Notify.create({ type: 'negative', message: 'Tap play again to start this story.' }); }
  } else audio.pause();
}
function seek(value: number | null) { if (audioElement.value && value !== null) audioElement.value.currentTime = value; }
function setPlaybackRate(rate: number) { playbackRate.value = rate; if (audioElement.value) audioElement.value.playbackRate = rate; }
function handlePlay() {
  configurePlaybackAudioSession();
  playing.value = true;
  if (selectedStory.value) {
    markOfflineLessonOpened(selectedStory.value.id, 'stories');
    void savePlayedStory(selectedStory.value);
  }
  setMediaSessionPlaybackState('playing');
  listeningActivityTimer.start();
  if (selectedStory.value) void recordEngagement(selectedStory.value.id, 'started');
}
async function savePlayedStory(story: LibraryStory) {
  if (!navigator.onLine || isSaved(story) || automaticStoryDownloads.has(story.id)) return;
  automaticStoryDownloads.add(story.id);
  try {
    await saveStoryOffline(story);
    registerOfflineStory(story);
    cachedUrls.value = await getCachedStoryUrls();
  } catch {
    // Playback continues streaming; another play can retry the download.
  } finally {
    automaticStoryDownloads.delete(story.id);
  }
}
function setStoryRepeat(value: boolean) {
  repeat.value = value;
  if (selectedStory.value) localStorage.setItem(`mentor-ai:audio-repeat:${selectedStory.value.id}`, String(value));
}
function handlePause() {
  persistProgress();
  void listeningActivityTimer.stop();
  playing.value = false;
  setMediaSessionPlaybackState('paused');
}
function handleTimeUpdate() {
  const audio = audioElement.value;
  if (!audio) return;
  currentTime.value = audio.currentTime;
  duration.value = Number.isFinite(audio.duration) ? audio.duration : (selectedStory.value?.durationSeconds ?? 0);
  if (Date.now() - lastProgressSave > 5_000) persistProgress();
  updateMediaPosition();
  void listeningActivityTimer.checkpoint();
}
function handleEnded() {
  playing.value = false;
  if (selectedStory.value) {
    completedStoryIds.value = new Set([...completedStoryIds.value, selectedStory.value.id]);
    void recordEngagement(selectedStory.value.id, 'finished');
  }
  persistProgress(true);
  if (repeat.value && audioElement.value) {
    void replayCompletedAudio(audioElement.value).catch(() => {
      Notify.create({ type: 'negative', message: 'Tap play again to repeat this story.' });
    });
  }
}
function isStoryCompleted(id: string) { return completedStoryIds.value.has(id); }
async function refreshCompletedStories() {
  const progress = await Promise.all(storyLibrary.map((story) => loadContentProgress('audio', story.id)));
  completedStoryIds.value = new Set(storyLibrary.filter((_, index) => progress[index]?.completed).map((story) => story.id));
}
async function restoreProgress() {
  const story = selectedStory.value;
  const audio = audioElement.value;
  if (!story || !audio || storyProgressReady) return;
  audio.playbackRate = playbackRate.value;
  duration.value = Number.isFinite(audio.duration) ? audio.duration : story.durationSeconds;
  const progress = await loadContentProgress('audio', story.id);
  if (selectedStory.value?.id !== story.id || audioElement.value !== audio) return;
  audio.currentTime = resolveAudioResumePosition(progress?.position ?? 0, duration.value);
  currentTime.value = audio.currentTime;
  storyProgressReady = true;
}
function persistProgress(completed = false) {
  const story = selectedStory.value;
  const audio = audioElement.value;
  if (!story || !audio || !storyProgressReady || !Number.isFinite(audio.currentTime)) return;
  lastProgressSave = Date.now();
  const resolvedDuration = duration.value || story.durationSeconds;
  const position = completed ? resolvedDuration : audio.currentTime;
  void saveContentProgress({ studentId: appStore.studentId, category: 'audio', contentId: story.id, position, furthestPosition: position, duration: resolvedDuration, completed, updatedAt: new Date().toISOString() });
}
async function toggleOffline(story: LibraryStory) {
  const saved = isSaved(story);
  if (saved && !(await confirmOfflineRemoval(story.title))) return;
  busy.value = true;
  try {
    if (saved) { await deleteOfflineStory(story); forgetOfflineLesson(story.id, 'stories'); }
    else { await saveStoryOffline(story); registerOfflineStory(story); }
    cachedUrls.value = await getCachedStoryUrls();
  } catch { Notify.create({ type: 'negative', message: 'Could not update offline storage.' }); }
  finally { busy.value = false; }
}
function isSaved(story: LibraryStory) { return cachedUrls.value.has(new URL(story.sourceUrl, window.location.origin).href) || cachedUrls.value.has(story.sourceUrl); }
async function recordEngagement(id: string, type: 'started' | 'finished') {
  await recordContentEngagement({ studentId: appStore.studentId, category: 'audio', contentId: id, type });
  engagementSummaries.value = await loadContentEngagementSummaries('audio');
}
function engagementLabel(id: string) { const summary = engagementSummaries.value.get(id); return summary ? `${summary.starts} starts · ${summary.finishes} finished` : 'Not started'; }
function handleVisibilityChange() {
  persistProgress();
  if (document.visibilityState === 'visible') {
    refreshReadingDay();
    scheduleReadingDayRefresh();
    handleBookSyncWakeup();
    if (selectedBook.value) readingActivityTimer.start();
  } else {
    void readingActivityTimer.stop();
  }
}
function configureMediaSession() {
  const story = selectedStory.value;
  if (!story || !('mediaSession' in navigator)) return;
  navigator.mediaSession.metadata = new MediaMetadata({ title: story.title, artist: story.reader, album: 'Stories & Tales' });
  const usesNativeIosControls = useRecoveringMediaPlayPause(navigator.mediaSession, () => audioElement.value);
  if (usesNativeIosControls) return;
  navigator.mediaSession.setActionHandler('seekbackward', () => seek(Math.max(0, currentTime.value - 10)));
  navigator.mediaSession.setActionHandler('seekforward', () => seek(Math.min(duration.value, currentTime.value + 10)));
  navigator.mediaSession.setActionHandler('seekto', (details) => seek(details.seekTime ?? null));
}
function setMediaSessionPlaybackState(state: 'none' | 'paused' | 'playing') {
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = state;
}
function updateMediaPosition() {
  if (!('mediaSession' in navigator) || !duration.value || currentTime.value > duration.value) return;
  try { navigator.mediaSession.setPositionState({ duration: duration.value, playbackRate: playbackRate.value, position: currentTime.value }); } catch { /* Unsupported on older Safari. */ }
}
function clearMediaSession() {
  if (!('mediaSession' in navigator)) return;
  navigator.mediaSession.metadata = null;
  navigator.mediaSession.playbackState = 'none';
}
</script>
