import {
  type ApplicationTelemetryEvent,
  createRecommendationFromModel,
  generateLessonFromPlan,
  summarizeResults,
  type ExerciseResult,
  type GeneratedLesson,
  type LearningSessionHandoff,
  type ContentProgress,
  type ContentEngagementEvent,
  type LearningContext,
  type LearningEvent,
  type LearningActivityEvent,
  type LearningActivityTotals,
  type LevelForecastCalibration,
  type MovieLearningReport,
  learningActivityKinds,
  type PersonalReadingBookArchive,
  type ReaderVocabularyItem,
  type ReadingTranscriptChunk,
  type ReadingDeviceSession,
  type ReadingResumeSnapshot,
  type SpeechResult,
  type StatisticsSnapshot,
  type SyncStatus,
  type StudentModel,
  type SynchronizationAcknowledgement,
  type TeacherMemory,
} from '@mentor-ai/shared';
import { isDeepStrictEqual } from 'node:util';
import { config } from '../config/env.js';
import { learningStateRepository } from '../repositories/learning-state.repository.js';
import { privateLessonRepository } from '../repositories/private-lesson.repository.js';
import type { AuthenticatedUser } from './auth.service.js';
import { aiTeacherService } from './ai-teacher.service.js';

export const learningStateService = {
  async getLevelForecastCalibration(user?: AuthenticatedUser) {
    return (await learningStateRepository.readFields(['levelForecastCalibration'], user)).levelForecastCalibration;
  },

  async saveLevelForecastCalibration(input: unknown, user?: AuthenticatedUser) {
    const state = await learningStateRepository.readFields(['student', 'levelForecastCalibration'], user);
    if (!isLevelForecastCalibration(input) || input.studentId !== state.student.id) {
      throw Object.assign(new Error('Invalid level forecast calibration.'), { statusCode: 400 });
    }
    const current = state.levelForecastCalibration;
    if (current && current.reviewedAt >= input.reviewedAt) return current;
    await learningStateRepository.writeFields({ levelForecastCalibration: input }, user);
    return input;
  },

  async getLessonReview(user: AuthenticatedUser) {
    const state = await learningStateRepository.readFields(
      ['exerciseResults', 'acceptedEvents', 'statisticsSnapshots', 'speechResults'], user,
    );
    const own = <T extends { studentId: string }>(rows: T[]) => rows.filter((row) => row.studentId === user.id);
    return { source: 'authenticated-cloud', exportedAt: now(),
      results: own(state.exerciseResults), events: own(state.acceptedEvents),
      statistics: own(state.statisticsSnapshots), speech: own(state.speechResults) };
  },

  async getStudentState(user?: AuthenticatedUser) {
    const state = await learningStateRepository.readStudentOverview(user);

    return {
      student: state.student,
      studentModel: state.studentModel,
      recommendation: state.recommendations.at(-1) ?? createRecommendationFromModel(state.studentModel, now()),
      statisticsSnapshots: state.statisticsSnapshots.filter((snapshot) => snapshot.studentId === state.student.id),
    };
  },

  async getCurrentLesson(
    context: LearningContext = defaultLearningContext(),
    user?: AuthenticatedUser,
    forceRefresh = false,
  ) {
    const state = await learningStateRepository.readFields(['studentModel', 'currentLesson', 'exerciseResults'], user);

    if (!forceRefresh && state.currentLesson && isLessonSuitableForContext(state.currentLesson, context)) {
      return state.currentLesson;
    }

    const createdAt = now();
    const completedLessonIds = selectMasteredLessonIds(state.exerciseResults);
    const selectedLesson =
      context.lessonTemplateKey
        ? (await privateLessonRepository.findByTemplateKey(context.lessonTemplateKey)) ??
          generateLessonFromPlan(aiTeacherService.planLesson(state.studentModel, context, createdAt), createdAt)
        : context.mode === 'listening' || context.mode === 'speaking'
        ? (await privateLessonRepository.findNextForMode(context.mode, completedLessonIds)) ??
          generateLessonFromPlan(aiTeacherService.planLesson(state.studentModel, context, createdAt), createdAt)
        : (await privateLessonRepository.findNextForStudent(state.studentModel, completedLessonIds)) ??
          generateLessonFromPlan(aiTeacherService.planLesson(state.studentModel, context, createdAt), createdAt);
    const lesson = context.mode === 'listening' ? ensureLongListeningLesson(selectedLesson) : selectedLesson;

    await learningStateRepository.writeFields({
      ...state,
      currentLesson: lesson,
    }, user);

    return lesson;
  },

  async getRecommendations(user?: AuthenticatedUser) {
    const state = await learningStateRepository.readFields(['recommendations'], user);
    return state.recommendations;
  },

  async listSessionHandoffs(user?: AuthenticatedUser) {
    const state = await learningStateRepository.readSessionHandoffsState(user);
    return state.sessionHandoffs.filter((handoff) => handoff.studentId === state.studentId);
  },

  async listContentProgress(user?: AuthenticatedUser) {
    const state = await learningStateRepository.readContentProgressState(user);
    return state.contentProgress.filter((progress) => progress.studentId === state.studentId);
  },

  async mergeContentProgress(incoming: ContentProgress[], user?: AuthenticatedUser) {
    const state = await learningStateRepository.readContentProgressState(user);
    const merged = new Map(state.contentProgress.map((progress) => [progress.id, progress]));
    let changed = false;

    for (const candidate of incoming) {
      if (candidate.studentId !== state.studentId || !candidate.contentId || !Number.isFinite(candidate.position)) continue;
      const safe = sanitizeContentProgress(candidate);
      const current = merged.get(safe.id);
      const next = current ? mergeProgress(current, safe) : safe;
      if (!current || !isDeepStrictEqual(current, JSON.parse(JSON.stringify(next)))) {
        merged.set(safe.id, next);
        changed = true;
      }
    }

    const contentProgress = [...merged.values()];
    if (changed) await learningStateRepository.writeContentProgress(contentProgress, user);
    return contentProgress;
  },

  async getReadingResumeSnapshot(bookId: string, user?: AuthenticatedUser): Promise<ReadingResumeSnapshot> {
    const state = await learningStateRepository.readReadingResumeState(user);
    return {
      progress: state.contentProgress.find((item) => item.studentId === state.studentId && item.category === 'reading' && item.contentId === bookId),
      devices: state.readingDeviceSessions.filter((item) => item.studentId === state.studentId && item.bookId === bookId),
      serverTime: new Date().toISOString(),
    };
  },

  async upsertReadingDeviceSession(candidate: ReadingDeviceSession, user?: AuthenticatedUser): Promise<ReadingResumeSnapshot> {
    const state = await learningStateRepository.readReadingResumeState(user);
    const safe = sanitizeReadingDeviceSession(candidate, state.studentId);
    let readingDeviceSessions = state.readingDeviceSessions;
    if (safe) {
      const sessions = new Map(state.readingDeviceSessions.map((item) => [item.id, item]));
      const current = sessions.get(safe.id);
      if (!current || safe.lastSeenAt >= current.lastSeenAt) sessions.set(safe.id, safe);
      readingDeviceSessions = [...sessions.values()]
        .filter((item) => Date.now() - Date.parse(item.lastSeenAt) < 30 * 24 * 60 * 60 * 1_000);
      await learningStateRepository.writeReadingDeviceSessions(readingDeviceSessions, user);
    }
    return {
      progress: state.contentProgress.find((item) => item.studentId === state.studentId && item.category === 'reading' && item.contentId === candidate.bookId),
      devices: readingDeviceSessions.filter((item) => item.studentId === state.studentId && item.bookId === candidate.bookId),
      serverTime: new Date().toISOString(),
    };
  },

  async mergeContentEngagementEvents(incoming: ContentEngagementEvent[], user?: AuthenticatedUser) {
    const state = await learningStateRepository.readContentEngagementState(user);
    const merged = new Map(state.contentEngagementEvents.map((event) => [event.id, event]));
    let changed = false;

    for (const candidate of incoming) {
      const safe = sanitizeContentEngagementEvent(candidate, state.studentId);
      if (safe && !merged.has(safe.id)) { merged.set(safe.id, safe); changed = true; }
    }

    const contentEngagementEvents = [...merged.values()].sort((left, right) => left.createdAt.localeCompare(right.createdAt));
    if (changed) await learningStateRepository.writeContentEngagementEvents(contentEngagementEvents, user);
    return contentEngagementEvents.filter((event) => event.studentId === state.studentId);
  },

  async mergeLearningActivityEvents(
    incoming: LearningActivityEvent[],
    user?: AuthenticatedUser,
    totalsSnapshot?: Partial<LearningActivityTotals>,
  ) {
    if (incoming.length === 0) {
      const state = await learningStateRepository.readLearningActivitySummary(user);
      const totals = { ...state.learningActivityTotals };
      if (mergeActivityTotalsSnapshot(totals, totalsSnapshot)) {
        await learningStateRepository.writeLearningActivityTotals(totals, user);
      }
      return { acknowledgedIds: [], totals: summarizeLearningActivity(totals, state.contentProgress, state.statisticsSnapshots) };
    }
    const state = await learningStateRepository.readLearningActivityState(user);
    const merged = new Map(state.learningActivityEvents.map((event) => [event.id, event]));
    const learningActivityTotals = { ...state.learningActivityTotals };
    const acknowledgedIds: string[] = [];
    let changed = false;
    for (const candidate of incoming) {
      const safe = sanitizeLearningActivityEvent(candidate, state.studentId);
      if (!safe) continue;
      acknowledgedIds.push(safe.id);
      if (!merged.has(safe.id)) {
        merged.set(safe.id, safe);
        changed = true;
        learningActivityTotals[`${safe.kind}Seconds`] += safe.activeSeconds;
        learningActivityTotals.totalSeconds += safe.activeSeconds;
        if (!learningActivityTotals.updatedAt || safe.endedAt > learningActivityTotals.updatedAt) learningActivityTotals.updatedAt = safe.endedAt;
      }
    }
    changed = mergeActivityTotalsSnapshot(learningActivityTotals, totalsSnapshot) || changed;
    const learningActivityEvents = [...merged.values()]
      .sort((left, right) => left.endedAt.localeCompare(right.endedAt))
      .slice(-50_000);
    if (changed || learningActivityEvents.length !== state.learningActivityEvents.length) {
      await learningStateRepository.writeLearningActivityState(learningActivityEvents, learningActivityTotals, user);
    }
    return { acknowledgedIds, totals: summarizeLearningActivity(learningActivityTotals, state.contentProgress, state.statisticsSnapshots) };
  },

  async getLearningActivityHistory(user?: AuthenticatedUser) {
    return learningStateRepository.readLearningActivityHistory(user);
  },

  async getLearningActivityTotals(user?: AuthenticatedUser) {
    const state = await learningStateRepository.readLearningActivitySummary(user);
    return summarizeLearningActivity(state.learningActivityTotals, state.contentProgress, state.statisticsSnapshots);
  },

  async mergeStatisticsSnapshots(incoming: StatisticsSnapshot[], user?: AuthenticatedUser) {
    const state = await learningStateRepository.readStatisticsState(user);
    const merged = new Map(state.statisticsSnapshots.map((snapshot) => [snapshot.id, snapshot]));
    let changed = false;
    for (const snapshot of incoming) {
      if (snapshot?.studentId === state.studentId && snapshot.id && Number.isFinite(Date.parse(snapshot.createdAt))) {
        if (!merged.has(snapshot.id)) changed = true;
        merged.set(snapshot.id, snapshot);
      }
    }
    const statisticsSnapshots = [...merged.values()].sort((left, right) => left.createdAt.localeCompare(right.createdAt));
    if (changed) await learningStateRepository.writeStatisticsSnapshots(statisticsSnapshots, user);
    return statisticsSnapshots.filter((snapshot) => snapshot.studentId === state.studentId);
  },

  async mergeApplicationTelemetryEvents(incoming: ApplicationTelemetryEvent[], user?: AuthenticatedUser) {
    const state = await learningStateRepository.readApplicationTelemetryState(user);
    const merged = new Map(state.applicationTelemetryEvents.map((event) => [event.id, event]));
    let changed = false;
    for (const candidate of incoming) {
      const safe = sanitizeApplicationTelemetryEvent(candidate, state.studentId);
      if (safe && !merged.has(safe.id)) { merged.set(safe.id, safe); changed = true; }
    }
    const applicationTelemetryEvents = [...merged.values()]
      .sort((left, right) => left.occurredAt.localeCompare(right.occurredAt))
      .slice(-10_000);
    if (changed || applicationTelemetryEvents.length !== state.applicationTelemetryEvents.length) {
      await learningStateRepository.writeApplicationTelemetryEvents(applicationTelemetryEvents, user);
    }
    return applicationTelemetryEvents;
  },

  async mergeMovieLearningReports(incoming: MovieLearningReport[], user?: AuthenticatedUser) {
    const state = await learningStateRepository.readMovieLearningReportsState(user);
    const merged = new Map(state.movieLearningReports.map((report) => [report.id, report]));
    const accepted: MovieLearningReport[] = [];
    let changed = false;
    for (const candidate of incoming) {
      const safe = sanitizeMovieLearningReport(candidate, state.studentId);
      if (!safe) continue;
      const current = merged.get(safe.id);
      if (!current || (safe.updatedAt >= current.updatedAt && !isDeepStrictEqual(current, safe))) {
        merged.set(safe.id, safe);
        changed = true;
      }
      accepted.push(merged.get(safe.id)!);
    }
    const movieLearningReports = [...merged.values()]
      .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
      .slice(-2_000);
    if (changed || movieLearningReports.length !== state.movieLearningReports.length) {
      await learningStateRepository.writeMovieLearningReports(movieLearningReports, user);
    }
    return accepted;
  },

  async listMovieLearningReports(user?: AuthenticatedUser) {
    const state = await learningStateRepository.readMovieLearningReportsState(user);
    return state.movieLearningReports
      .filter((report) => report.studentId === state.studentId)
      .sort((left, right) => right.watchedAt.localeCompare(left.watchedAt));
  },

  async deleteMovieLearningReport(reportId: string, user?: AuthenticatedUser) {
    const safeReportId = typeof reportId === 'string' ? reportId.trim().slice(0, 180) : '';
    if (!safeReportId) return false;
    const state = await learningStateRepository.readMovieLearningReportsState(user);
    const movieLearningReports = state.movieLearningReports.filter(
      (report) => report.studentId !== state.studentId || report.id !== safeReportId,
    );
    if (movieLearningReports.length === state.movieLearningReports.length) return false;
    await learningStateRepository.writeMovieLearningReports(movieLearningReports, user);
    return true;
  },

  async mergeReaderVocabularyItems(incoming: ReaderVocabularyItem[], user?: AuthenticatedUser) {
    const state = await learningStateRepository.readFields(['student', 'studentModel', 'readerVocabularyItems'], user);
    const merged = new Map(state.readerVocabularyItems.map((item) => [item.id, item]));
    for (const candidate of incoming) {
      const safe = sanitizeReaderVocabularyItem(candidate, state.student.id);
      if (!safe) continue;
      const current = merged.get(safe.id);
      if (!current) {
        merged.set(safe.id, safe.syncMode === 'delta-v1' && safe.syncBatchId
          ? { ...safe, appliedSyncBatchIds: [safe.syncBatchId] }
          : safe);
        continue;
      }
      const appliedSyncBatchIds = current.appliedSyncBatchIds ?? (current.syncBatchId ? [current.syncBatchId] : []);
      const applyDelta = safe.syncMode === 'delta-v1'
        && Boolean(safe.syncBatchId)
        && !appliedSyncBatchIds.includes(safe.syncBatchId!);
      const retryingAppliedDelta = safe.syncMode === 'delta-v1' && !applyDelta;
      merged.set(safe.id, {
        ...current,
        ...safe,
        translation: safe.translation || current.translation,
        phonetic: safe.phonetic || current.phonetic,
        lookupCount: retryingAppliedDelta
          ? current.lookupCount
          : applyDelta
            ? current.lookupCount + safe.lookupCount
            : Math.max(current.lookupCount, safe.lookupCount),
        pronunciationCount: retryingAppliedDelta
          ? current.pronunciationCount
          : applyDelta
            ? (current.pronunciationCount ?? 0) + (safe.pronunciationCount ?? 0)
            : Math.max(current.pronunciationCount ?? 0, safe.pronunciationCount ?? 0),
        lookupDays: [...new Set([...(current.lookupDays ?? []), ...(safe.lookupDays ?? [])])].sort().slice(-30),
        contexts: retryingAppliedDelta
          ? current.contexts
          : mergeReaderVocabularyContexts(current.contexts, safe.contexts, applyDelta),
        syncMode: safe.syncMode ?? current.syncMode,
        syncBatchId: applyDelta ? safe.syncBatchId : current.syncBatchId,
        appliedSyncBatchIds: applyDelta && safe.syncBatchId
          ? [...new Set([...appliedSyncBatchIds, safe.syncBatchId])].slice(-32)
          : appliedSyncBatchIds,
        firstLookedUpAt: current.firstLookedUpAt < safe.firstLookedUpAt ? current.firstLookedUpAt : safe.firstLookedUpAt,
        lastLookedUpAt: current.lastLookedUpAt > safe.lastLookedUpAt ? current.lastLookedUpAt : safe.lastLookedUpAt,
      });
    }
    const readerVocabularyItems = [...merged.values()].sort((left, right) => right.lastLookedUpAt.localeCompare(left.lastLookedUpAt));
    const difficultyCount = (item: ReaderVocabularyItem) => item.lookupCount + (item.pronunciationCount ?? 0);
    const repeatedItems = readerVocabularyItems.filter((item) => difficultyCount(item) >= 2).slice(0, 20);
    const vocabularySignals = repeatedItems.map((item) => ({
      id: `reader-vocabulary-weakness:${item.id}`,
      skill: 'vocabulary' as const,
      description: `Repeatedly checked while reading: “${item.text}”.`,
      evidenceIds: [item.id],
      confidence: Math.min(0.95, 0.55 + difficultyCount(item) * 0.05),
      observedAt: item.lastLookedUpAt,
    }));
    const reviewPriorities = repeatedItems.slice(0, 10).map((item) => ({
      id: `reader-vocabulary-review:${item.id}`,
      skill: 'vocabulary' as const,
      target: item.text,
      reason: `Translation or pronunciation checked ${difficultyCount(item)} times while reading.`,
      dueAt: item.lastLookedUpAt,
    }));
    const studentModel = repeatedItems.length === 0 ? state.studentModel : {
      ...state.studentModel,
      version: state.studentModel.version + 1,
      knownWeaknesses: [
        ...state.studentModel.knownWeaknesses.filter((signal) => !signal.id.startsWith('reader-vocabulary-weakness:')),
        ...vocabularySignals,
      ],
      reviewPriorities: [
        ...state.studentModel.reviewPriorities.filter((priority) => !priority.id.startsWith('reader-vocabulary-review:')),
        ...reviewPriorities,
      ],
      updatedAt: now(),
    };
    await learningStateRepository.writeFields({ ...state, studentModel, readerVocabularyItems }, user);
    return readerVocabularyItems.filter((item) => item.studentId === state.student.id);
  },

  async mergePersonalReadingBooks(incoming: PersonalReadingBookArchive[], user?: AuthenticatedUser) {
    const state = await learningStateRepository.readFields(['student', 'personalReadingBooks'], user);
    const merged = new Map(state.personalReadingBooks.map((archive) => [archive.book.id, archive]));
    for (const candidate of incoming.slice(0, 50)) {
      const safe = sanitizePersonalReadingBook(candidate);
      if (!safe) continue;
      const current = merged.get(safe.book.id);
      if (!current || safe.book.updatedAt >= current.book.updatedAt) merged.set(safe.book.id, safe);
    }
    const personalReadingBooks = [...merged.values()]
      .sort((left, right) => right.book.updatedAt.localeCompare(left.book.updatedAt))
      .slice(0, 50);
    await learningStateRepository.writeFields({ ...state, personalReadingBooks }, user);
    return personalReadingBooks;
  },

  async saveReadingTranscriptChunks(candidates: ReadingTranscriptChunk[], user?: AuthenticatedUser) {
    const state = await learningStateRepository.readFields(['student', 'readingTranscriptChunks'], user);
    const safe = candidates.slice(0, 100).map((candidate) => sanitizeReadingTranscriptChunk(candidate, state.student.id));
    if (safe.some((chunk) => !chunk)) throw new Error('Invalid reading transcript.');
    const chunks = safe as ReadingTranscriptChunk[];
    const incomingIds = new Set(chunks.map((chunk) => chunk.id));
    const readingTranscriptChunks = [
      ...state.readingTranscriptChunks.filter((chunk) => !incomingIds.has(chunk.id)),
      ...chunks,
    ].sort((left, right) => left.capturedAt.localeCompare(right.capturedAt)).slice(-2_000);
    await learningStateRepository.writeFields({ ...state, readingTranscriptChunks }, user);
    return chunks;
  },

  async upsertSessionHandoff(handoff: LearningSessionHandoff, user?: AuthenticatedUser) {
    const state = await learningStateRepository.readFields(['student', 'sessionHandoffs'], user);

    if (handoff.studentId !== state.student.id) {
      throw new Error('Session handoff failed identity validation.');
    }

    const safeHandoff = sanitizeSessionHandoff(handoff);
    const previous = state.sessionHandoffs.find((item) => item.id === safeHandoff.id);
    const resolvedHandoff = previous && previous.lesson.id === safeHandoff.lesson.id
      ? mergeSessionHandoff(previous, safeHandoff)
      : safeHandoff;
    const sessionHandoffs = [
      ...state.sessionHandoffs.filter((item) => item.id !== resolvedHandoff.id),
      resolvedHandoff,
    ].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));

    await learningStateRepository.writeFields({
      ...state,
      sessionHandoffs,
    }, user);

    return resolvedHandoff;
  },

  async synchronize(
    events: LearningEvent[],
    exerciseResults: ExerciseResult[] = [],
    speechResults: SpeechResult[] = [],
    user?: AuthenticatedUser,
  ) {
    const state = await learningStateRepository.readFields(['student', 'studentModel', 'currentLesson', 'acceptedEvents', 'exerciseResults', 'speechResults', 'statisticsSnapshots', 'observations', 'teacherJournal', 'teacherMemory', 'recommendations', 'acknowledgements'], user);
    const acceptedEventIds = new Set(state.acceptedEvents.map((event) => event.id));
    const acceptedResultIds = new Set(state.exerciseResults.map((result) => result.id));
    const acceptedSpeechResultIds = new Set(state.speechResults.map((result) => result.id));
    const acknowledgements: SynchronizationAcknowledgement[] = [];
    const newEvents: LearningEvent[] = [];
    const newResults = exerciseResults
      .filter((result) => {
        if (acceptedResultIds.has(result.id) || result.studentId !== state.student.id) {
          return false;
        }

        acceptedResultIds.add(result.id);
        return true;
      })
      .map(sanitizeExerciseResult);
    const newSpeechResults = speechResults
      .filter((result) => {
        if (acceptedSpeechResultIds.has(result.id) || result.studentId !== state.student.id) {
          return false;
        }

        acceptedSpeechResultIds.add(result.id);
        return true;
      })
      .map(sanitizeSpeechResult);

    for (const event of events) {
      const status = validateLearningEvent(event, state.student.id, acceptedEventIds);
      acknowledgements.push({
        eventId: event.id,
        status,
        reason: status === 'rejected' ? 'Event failed identity or shape validation.' : undefined,
      });

      if (status === 'accepted') {
        acceptedEventIds.add(event.id);
        newEvents.push(sanitizeLearningEvent(event));
      }
    }

    const analyzedState = analyzeExerciseResults(state.student.id, state.studentModel, newResults, newSpeechResults);
    const nextRecommendations =
      analyzedState.recommendation === undefined
        ? state.recommendations
        : [...state.recommendations, analyzedState.recommendation];
    const nextObservations = [...state.observations, ...analyzedState.observations];
    const nextTeacherMemory = promoteTeacherMemory(state.teacherMemory, nextObservations, state.student.id, now());

    const finishedCurrentLesson = newEvents.some(
      (event) => event.type === 'lesson-finished' && event.lessonId === state.currentLesson?.id,
    );

    await learningStateRepository.writeFields({
      ...state,
      studentModel: analyzedState.studentModel,
      currentLesson: finishedCurrentLesson ? undefined : state.currentLesson,
      acceptedEvents: [...state.acceptedEvents, ...newEvents],
      exerciseResults: [...state.exerciseResults, ...newResults],
      speechResults: [...state.speechResults, ...newSpeechResults],
      statisticsSnapshots: [...state.statisticsSnapshots, ...analyzedState.statisticsSnapshots],
      observations: nextObservations,
      teacherJournal: [...state.teacherJournal, ...analyzedState.teacherJournal],
      teacherMemory: nextTeacherMemory,
      recommendations: nextRecommendations,
      acknowledgements: [...state.acknowledgements, ...acknowledgements],
    }, user, finishedCurrentLesson ? ['currentLesson'] : []);

    return {
      acknowledgements,
      acceptedCount: acknowledgements.filter((acknowledgement) => acknowledgement.status === 'accepted').length,
      pendingAnalysis: false,
      student: state.student,
      studentModel: analyzedState.studentModel,
      studentModelVersion: analyzedState.studentModel.version,
      currentLesson: state.currentLesson,
      recommendation: nextRecommendations.at(-1) ?? createRecommendationFromModel(analyzedState.studentModel, now()),
      recommendations: nextRecommendations,
      statisticsSnapshots: analyzedState.statisticsSnapshots,
      observations: analyzedState.observations,
      teacherJournal: analyzedState.teacherJournal,
      teacherMemoryCount: nextTeacherMemory.length,
      acceptedSpeechResults: newSpeechResults.length,
    };
  },

  async getConfiguration() {
    const lessonLibrary = await privateLessonRepository.getLibraryMetadata();

    return {
      storageMode: config.storageMode,
      supportedLanguages: ['en'],
      synchronizationProtocolVersion: 1,
      lessonSchemaVersion: 1,
      lessonLibrary,
      speech: {
        advancedPronunciationScoring: false,
      },
    };
  },
};

function isLevelForecastCalibration(value: unknown): value is LevelForecastCalibration {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<LevelForecastCalibration>;
  const percent = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 99.9;
  const days = (n: unknown) => n === null || (typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 3650);
  const checkpointValid = item.checkpointDecision === undefined
    ? item.checkpointAt === undefined && item.checkpointProgressPercent === undefined
    : ['full-exam', 'adjust-plan', 'continue-practice'].includes(item.checkpointDecision)
      && typeof item.checkpointAt === 'string' && Number.isFinite(Date.parse(item.checkpointAt))
      && Date.parse(item.checkpointAt) <= Date.now() + 60_000 && percent(item.checkpointProgressPercent);
  return typeof item.studentId === 'string' && item.studentId.length < 120
    && typeof item.reviewedAt === 'string' && Number.isFinite(Date.parse(item.reviewedAt))
    && Date.parse(item.reviewedAt) <= Date.now() + 60_000
    && ['A0', 'A1', 'A2', 'B1'].includes(item.currentLevel ?? '')
    && ['A1', 'A2', 'B1', 'B2'].includes(item.nextLevel ?? '')
    && percent(item.referenceProgressPercent) && percent(item.correctedProgressPercent)
    && days(item.referenceDaysRemaining) && days(item.correctedDaysRemaining)
    && Number.isInteger(item.referenceCheckedExercises) && (item.referenceCheckedExercises ?? -1) >= 0
    && checkpointValid
    && typeof item.reason === 'string' && item.reason.length <= 500;
}

export function selectMasteredLessonIds(results: ExerciseResult[]): Set<string> {
  const mastered = new Set(
    results
      .filter((result) => !result.lessonId.startsWith('personal-english-'))
      .map((result) => result.lessonId),
  );
  const strictSessions = new Map<string, ExerciseResult[]>();

  for (const result of results.filter((item) => item.lessonId.startsWith('personal-english-'))) {
    const key = `${result.lessonId}:${result.sessionId}`;
    strictSessions.set(key, [...(strictSessions.get(key) ?? []), result]);
  }

  for (const sessionResults of strictSessions.values()) {
    const lessonId = sessionResults[0]?.lessonId;
    if (!lessonId) continue;
    const uniqueExercises = new Set(sessionResults.map((result) => result.exerciseId));
    const completed = sessionResults.filter(
      (result) => result.completionState === 'completed' && !result.skipped && !result.abandoned,
    );
    const correct = completed.filter((result) => result.correct);
    const requiredAccuracy = lessonId.endsWith('strict-checkpoint') ? 1 : 0.8;

    if (
      uniqueExercises.size >= 5
      && completed.length === uniqueExercises.size
      && correct.length / completed.length >= requiredAccuracy
    ) {
      mastered.add(lessonId);
    }
  }

  return mastered;
}

function sanitizeLearningActivityEvent(candidate: LearningActivityEvent, studentId: string): LearningActivityEvent | null {
  if (!candidate || candidate.studentId !== studentId || typeof candidate.id !== 'string'
    || !learningActivityKinds.includes(candidate.kind)
    || typeof candidate.contentId !== 'string' || candidate.contentId.length === 0
    || !Number.isFinite(candidate.activeSeconds) || candidate.activeSeconds < 1 || candidate.activeSeconds > 86_400
    || Number.isNaN(Date.parse(candidate.startedAt)) || Number.isNaN(Date.parse(candidate.endedAt))
    || typeof candidate.sourceDeviceId !== 'string') return null;
  return { ...candidate, activeSeconds: Math.round(candidate.activeSeconds) };
}

function mergeActivityTotalsSnapshot(totals: LearningActivityTotals, snapshot?: Partial<LearningActivityTotals>): boolean {
  if (!snapshot || typeof snapshot !== 'object') return false;
  let changed = false;
  for (const kind of learningActivityKinds) {
    const key = `${kind}Seconds` as const;
    const value = snapshot[key];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) continue;
    const next = Math.max(totals[key], Math.round(value));
    if (next !== totals[key]) { totals[key] = next; changed = true; }
  }
  if (snapshot.updatedAt && Number.isFinite(Date.parse(snapshot.updatedAt))
    && (!totals.updatedAt || snapshot.updatedAt > totals.updatedAt)) {
    totals.updatedAt = snapshot.updatedAt;
    changed = true;
  }
  const totalSeconds = learningActivityKinds.reduce((sum, kind) => sum + totals[`${kind}Seconds`], 0);
  if (totals.totalSeconds !== totalSeconds) { totals.totalSeconds = totalSeconds; changed = true; }
  return changed;
}

function summarizeLearningActivity(
  activityTotals: LearningActivityTotals,
  progress: ContentProgress[],
  statisticsSnapshots: StatisticsSnapshot[],
): LearningActivityTotals {
  const totals: LearningActivityTotals = {
    grammarSeconds: activityTotals.grammarSeconds ?? 0,
    listeningSeconds: activityTotals.listeningSeconds ?? 0,
    speakingSeconds: activityTotals.speakingSeconds ?? 0,
    phrasesSeconds: activityTotals.phrasesSeconds ?? 0,
    audioSeconds: activityTotals.audioSeconds ?? 0,
    readingSeconds: activityTotals.readingSeconds ?? 0,
    vocabularySeconds: activityTotals.vocabularySeconds ?? 0,
    totalSeconds: activityTotals.totalSeconds ?? 0,
    updatedAt: activityTotals.updatedAt ?? null,
  };

  // Existing synchronized resume progress provides a conservative one-time
  // baseline for activity completed before active-time tracking was released.
  const listeningBaseline = progress.filter((item) => item.category === 'audio')
    .reduce((sum, item) => sum + Math.max(0, item.furthestPosition), 0);
  const readingWords = progress.filter((item) => item.category === 'reading')
    .reduce((sum, item) => sum + Math.max(0, item.furthestPosition), 0);
  const lessonListeningBaseline = statisticsSnapshots.reduce((sum, snapshot) => sum + Math.max(0, snapshot.listeningSeconds ?? 0), 0);
  const lessonSpeakingBaseline = statisticsSnapshots.filter((snapshot) => snapshot.learningMode === 'speaking')
    .reduce((sum, snapshot) => sum + Math.max(0, snapshot.activeSeconds ?? 0), 0);
  // Legacy clients counted library audio inside listening. Only add the part of
  // the progress baseline that is not already represented there.
  totals.audioSeconds = Math.max(totals.audioSeconds, Math.round(Math.max(0, listeningBaseline - totals.listeningSeconds)));
  totals.listeningSeconds = Math.max(totals.listeningSeconds, Math.round(lessonListeningBaseline));
  totals.readingSeconds = Math.max(totals.readingSeconds, Math.round(readingWords / 200 * 60));
  totals.speakingSeconds = Math.max(totals.speakingSeconds, Math.round(lessonSpeakingBaseline));
  totals.totalSeconds = learningActivityKinds.reduce((sum, kind) => sum + totals[`${kind}Seconds`], 0);
  return totals;
}

function isLessonSuitableForContext(lesson: GeneratedLesson, context: LearningContext): boolean {
  if (context.lessonTemplateKey && (lesson.lessonTemplateKey ?? lesson.id) !== context.lessonTemplateKey) {
    return false;
  }

  if (context.selectedConcept && lesson.concept !== context.selectedConcept) {
    return false;
  }

  if (context.mode === 'speaking') {
    return isSpeakingLesson(lesson);
  }

  if (context.mode !== 'listening') {
    return lesson.lessonTemplateKey === undefined || lesson.lessonTemplateKey !== 'commute-listening';
  }

  const firstExercise = lesson.exercises[0];

  return (
    lesson.targetSkills.includes('listening') &&
    Boolean(
      firstExercise &&
        (firstExercise.type === 'listening-text' ||
          (firstExercise.targetSkill === 'listening' &&
            typeof firstExercise.audioText === 'string' &&
            firstExercise.audioText.trim().length > 0)),
    )
  );
}

function isSpeakingLesson(lesson: GeneratedLesson): boolean {
  const firstExercise = lesson.exercises[0];
  const secondExercise = lesson.exercises[1];

  return (
    !isListeningLesson(lesson) &&
    (firstExercise?.type === 'repeat-speaking' ||
      (firstExercise?.type === 'review' && secondExercise?.type === 'repeat-speaking') ||
      /\bspeaking\b/i.test(`${lesson.id} ${lesson.title} ${lesson.activityType}`))
  );
}

function isListeningLesson(lesson: GeneratedLesson): boolean {
  return lesson.exercises.some(
    (exercise) =>
      exercise.type === 'listening-text' ||
      (exercise.targetSkill === 'listening' && typeof exercise.audioText === 'string' && exercise.audioText.trim().length > 0),
  );
}

function ensureLongListeningLesson(lesson: GeneratedLesson): GeneratedLesson {
  if (lesson.lessonTemplateKey && lesson.lessonTemplateKey !== 'commute-listening') {
    return lesson;
  }

  const firstExercise = lesson.exercises[0];

  if (!firstExercise || firstExercise.targetSkill !== 'listening') {
    return lesson;
  }

  const audioText = firstExercise.audioText ?? '';

  if (countWords(audioText) >= 1100) {
    return lesson;
  }

  const longListeningText = createTenMinuteListeningText();

  return {
    ...lesson,
    estimatedMinutes: Math.max(lesson.estimatedMinutes, 10),
    purpose: lesson.purpose || 'Listen to a longer practical text while reading along.',
    exercises: [
      {
        ...firstExercise,
        type: 'listening-text',
        prompt: 'Listen and read',
        microLesson: 'Follow the highlighted words while you listen. Use word and sentence controls to repeat unclear parts.',
        successTip: 'Continue when you have listened and followed the full text.',
        expectedResponse: 'listened',
        options: undefined,
        audioText: longListeningText,
      },
      ...lesson.exercises.slice(1),
    ],
  };
}

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function createTenMinuteListeningText(): string {
  const baseSentences = [
    'This morning I am going to work, and I want to use my travel time for English.',
    'I leave home with my bag, my phone, and my headphones.',
    'The street is quiet, but the bus stop is already a little busy.',
    'I check the time and I see that I have ten minutes before the bus arrives.',
    'I decide to listen to a simple English story and read the text at the same time.',
    'When I hear a new word, I do not stop immediately.',
    'First, I listen to the whole sentence and try to understand the main idea.',
    'Then I replay the sentence and look at the word again.',
    'This helps me connect the sound, the spelling, and the meaning.',
    'On the bus, I sit near the window and lower the volume a little.',
    'I can hear the voice clearly, but I can also hear the world around me.',
    'The speaker talks about a normal day, simple plans, and small choices.',
    'I hear phrases like I will take the bus, I need a coffee, and I will start work soon.',
    'These phrases are useful because I can say them in my own life.',
    'I repeat some words quietly in my head, but I do not need to speak loudly.',
    'The goal is not to understand every word perfectly.',
    'The goal is to stay with the text, catch the rhythm, and understand more each time.',
    'After two minutes, the story feels easier.',
    'I notice the same words again and again: morning, bus, work, listen, today, and later.',
    'Repeated words become friendly because my ears meet them many times.',
    'When the bus turns onto the main road, I move to the next paragraph.',
    'The text talks about a person planning a small English routine.',
    'The person listens for ten minutes in the morning and reads for five minutes in the evening.',
    'This routine is small, but it is easy to repeat.',
    'A small routine every day is stronger than a hard lesson once a month.',
    'I like this idea because I am often tired after work.',
    'If I only have a little energy, I can still listen and read.',
    'If I have more energy, I can repeat sentences and answer questions.',
    'The voice says that progress can feel slow, but listening grows quietly.',
    'One day a phrase is difficult, and later the same phrase feels normal.',
    'I look at the highlighted words and follow them with my eyes.',
    'When the highlight moves, I know exactly where the voice is.',
    'If I lose my place, I go back one sentence and listen again.',
    'If one word is unclear, I go back one word and hear it again.',
    'This makes listening active, but still calm.',
    'Near the end of the ride, I understand the story better than at the beginning.',
    'I can remember the main idea: use small moments, listen often, and read while listening.',
    'I do not need perfect grammar in my head while I listen.',
    'I need attention, patience, and a simple text that I can finish.',
    'When I arrive at work, I stop the audio and save my progress.',
    'Later, I can return to the same text and it will feel easier.',
    'The same listening text can teach me new sounds on the first day and confidence on the second day.',
    'Every replay is useful evidence because it shows what my ears are training.',
    'Today I listened, read, and stayed with English for ten minutes.',
    'That is real practice, and it counts.',
  ];

  return Array.from({ length: 4 }, (_, index) => {
    const round = index + 1;
    return `Part ${round}. ${baseSentences.join(' ')}`;
  }).join('\n\n');
}

function validateLearningEvent(event: LearningEvent, studentId: string, acceptedEventIds: Set<string>): SyncStatus {
  if (acceptedEventIds.has(event.id)) {
    return 'duplicate';
  }

  if (
    event.studentId !== studentId ||
    event.id.trim().length === 0 ||
    event.sessionId.trim().length === 0 ||
    Number.isNaN(Date.parse(event.occurredAt))
  ) {
    return 'rejected';
  }

  return 'accepted';
}

function sanitizeLearningEvent(event: LearningEvent): LearningEvent {
  const { data: _data, ...safeEvent } = event;
  void _data;
  return safeEvent;
}

function sanitizeExerciseResult(result: ExerciseResult): ExerciseResult {
  const { response: _response, ...safeResult } = result as ExerciseResult & { response?: unknown };
  void _response;
  return safeResult;
}

function sanitizeSpeechResult(result: SpeechResult): SpeechResult {
  const {
    rawAudio: _rawAudio,
    recording: _recording,
    transcript: _transcript,
    ...safeResult
  } = result as SpeechResult & {
    rawAudio?: unknown;
    recording?: unknown;
    transcript?: unknown;
  };
  void _rawAudio;
  void _recording;
  void _transcript;

  return safeResult;
}

function sanitizeSessionHandoff(handoff: LearningSessionHandoff): LearningSessionHandoff {
  return {
    ...handoff,
    events: handoff.events.map(sanitizeLearningEvent),
    results: handoff.results.map(sanitizeExerciseResult),
    speechResults: handoff.speechResults.map(sanitizeSpeechResult),
  };
}

function defaultLearningContext(): LearningContext {
  return {
    mode: 'home',
    isOffline: false,
    speechAvailable: true,
    availableMinutes: 6,
  };
}

function analyzeExerciseResults(
  studentId: string,
  studentModel: StudentModel,
  results: ExerciseResult[],
  speechResults: SpeechResult[] = [],
) {
  if (results.length === 0) {
    return {
      studentModel,
      statisticsSnapshots: [],
      observations: [],
      teacherJournal: [],
      recommendation: undefined,
    };
  }

  const baseTime = Date.now();
  let nextStudentModel = studentModel;
  const statisticsSnapshots = [];
  const observations = [];
  const teacherJournal = [];
  let recommendation;

  for (const [index, sessionResults] of groupResultsByLessonSession(results).entries()) {
    const createdAt = new Date(baseTime + index).toISOString();
    const summary = summarizeResults(sessionResults);
    const firstResult = sessionResults[0];
    const reflection = aiTeacherService.reflectOnResults(studentId, nextStudentModel, sessionResults, createdAt);
    const sessionSpeechResults = speechResults.filter((result) => result.sessionId === firstResult.sessionId);
    const pronunciationIssues = sessionSpeechResults.flatMap((result) => result.pronunciationIssues);

    nextStudentModel = reflection.studentModel;
    observations.push(...reflection.observations);
    teacherJournal.push(reflection.journalEntry);
    recommendation = reflection.recommendation;
    statisticsSnapshots.push({
      id: `statistics-${firstResult.sessionId}-${createdAt}`,
      studentId,
      sessionId: firstResult.sessionId,
      lessonId: firstResult.lessonId,
      accuracy: summary.accuracy,
      averageResponseTimeMs: summary.averageResponseTimeMs,
      attempts: summary.attempts,
      completedExercises: summary.completedExercises,
      audioReplays: 0,
      speechAttempts: sessionResults.filter((result) => result.exerciseType === 'repeat-speaking').length,
      pronunciationIssueCount: pronunciationIssues.length,
      pronunciationFocus: Array.from(new Set(pronunciationIssues.map((issue) => issue.word))).slice(0, 4),
      fatigueSignal: summary.fatigueSignal,
      createdAt,
    });
  }

  return {
    studentModel: nextStudentModel,
    statisticsSnapshots,
    observations,
    teacherJournal,
    recommendation,
  };
}

function groupResultsByLessonSession(results: ExerciseResult[]): ExerciseResult[][] {
  const groups = new Map<string, ExerciseResult[]>();

  for (const result of results) {
    const groupKey = `${result.sessionId}:${result.lessonId}`;
    const sessionResults = groups.get(groupKey) ?? [];
    sessionResults.push(result);
    groups.set(groupKey, sessionResults);
  }

  return Array.from(groups.values());
}

function promoteTeacherMemory(
  existingMemory: TeacherMemory[],
  observations: ReturnType<typeof analyzeExerciseResults>['observations'],
  studentId: string,
  updatedAt: string,
): TeacherMemory[] {
  const memoryById = new Map(existingMemory.map((memory) => [memory.id, memory]));
  const observationsBySkill = new Map<string, typeof observations>();

  for (const observation of observations) {
    const matchingObservations = observationsBySkill.get(observation.skill) ?? [];
    matchingObservations.push(observation);
    observationsBySkill.set(observation.skill, matchingObservations);
  }

  for (const [skill, skillObservations] of observationsBySkill.entries()) {
    if (skillObservations.length < 2) {
      continue;
    }

    const memoryId = `memory-${studentId}-${skill}`;
    const existing = memoryById.get(memoryId);

    memoryById.set(memoryId, {
      id: memoryId,
      studentId,
      version: existing ? existing.version + 1 : 1,
      fact: `${skill} has repeated evidence and should inform future lesson planning.`,
      evidenceIds: Array.from(new Set(skillObservations.flatMap((observation) => observation.evidenceIds))),
      confidence: Math.min(0.9, 0.5 + skillObservations.length * 0.1),
      updatedAt,
    });
  }

  return Array.from(memoryById.values());
}

function now(): string {
  return new Date().toISOString();
}

function sanitizeContentEngagementEvent(
  event: ContentEngagementEvent,
  studentId: string,
): ContentEngagementEvent | undefined {
  const allowedTypes = new Set(['started', 'finished', 'full-play', 'feedback-selected']);
  const allowedCategories = new Set(['lesson', 'video', 'audio', 'reading', 'vocabulary']);
  const allowedFeedback = new Set([
    'clear',
    'mostly-clear',
    'needs-explanation',
    'too-difficult',
    'enjoy-listening',
    'enjoy-format',
    'not-my-format',
  ]);
  if (
    event.studentId !== studentId ||
    !event.id ||
    !event.contentId ||
    !event.sourceDeviceId ||
    !allowedCategories.has(event.category) ||
    !allowedTypes.has(event.type) ||
    !Number.isFinite(Date.parse(event.createdAt)) ||
    (event.type === 'feedback-selected' && (!event.feedback || !allowedFeedback.has(event.feedback)))
  ) return undefined;

  return {
    id: event.id.slice(0, 160),
    studentId,
    category: event.category,
    contentId: event.contentId.slice(0, 160),
    type: event.type,
    feedback: event.type === 'feedback-selected' ? event.feedback : undefined,
    sourceDeviceId: event.sourceDeviceId.slice(0, 160),
    createdAt: event.createdAt,
  };
}

function sanitizeApplicationTelemetryEvent(
  event: ApplicationTelemetryEvent,
  studentId: string,
): ApplicationTelemetryEvent | undefined {
  const allowedTypes = new Set(['app-opened', 'route-viewed', 'online', 'offline', 'runtime-error', 'unhandled-rejection']);
  const allowedSeverities = new Set(['info', 'warning', 'error', 'critical']);
  if (
    event.studentId !== studentId ||
    !event.id ||
    !event.sessionId ||
    !event.sourceDeviceId ||
    !event.appVersion ||
    !allowedTypes.has(event.type) ||
    !allowedSeverities.has(event.severity) ||
    !Number.isFinite(Date.parse(event.occurredAt))
  ) return undefined;

  return {
    id: event.id.slice(0, 160),
    studentId,
    sessionId: event.sessionId.slice(0, 160),
    sourceDeviceId: event.sourceDeviceId.slice(0, 160),
    type: event.type,
    severity: event.severity,
    route: event.route?.slice(0, 160),
    errorCode: event.errorCode?.slice(0, 160),
    appVersion: event.appVersion.slice(0, 80),
    occurredAt: event.occurredAt,
  };
}

function sanitizeMovieLearningReport(
  candidate: MovieLearningReport,
  studentId: string,
): MovieLearningReport | undefined {
  const movieTitle = typeof candidate.movieTitle === 'string' ? candidate.movieTitle.replace(/\s+/g, ' ').trim().slice(0, 160) : '';
  const report = typeof candidate.report === 'string' ? candidate.report.trim().slice(0, 20_000) : '';
  if (
    candidate.studentId !== studentId ||
    !candidate.id ||
    !candidate.sourceDeviceId ||
    !movieTitle ||
    !report ||
    !/^\d{4}-\d{2}-\d{2}$/.test(candidate.watchedAt) ||
    !Number.isFinite(Date.parse(candidate.createdAt)) ||
    !Number.isFinite(Date.parse(candidate.updatedAt))
  ) return undefined;
  return {
    id: candidate.id.slice(0, 180),
    studentId,
    movieTitle,
    watchedAt: candidate.watchedAt,
    report,
    sourceDeviceId: candidate.sourceDeviceId.slice(0, 160),
    createdAt: candidate.createdAt,
    updatedAt: candidate.updatedAt,
  };
}

function sanitizeContentProgress(progress: ContentProgress): ContentProgress {
  const duration = progress.duration && Number.isFinite(progress.duration) ? Math.max(0, progress.duration) : undefined;
  const position = Math.max(0, duration ? Math.min(progress.position, duration) : progress.position);
  return {
    ...progress,
    id: `${progress.category}:${progress.contentId}`,
    position,
    furthestPosition: Math.max(position, progress.furthestPosition || 0),
    duration,
    completed: Boolean(progress.completed),
  };
}

function sanitizeReadingDeviceSession(session: ReadingDeviceSession, studentId: string): ReadingDeviceSession | undefined {
  if (
    session.studentId !== studentId ||
    !session.bookId ||
    !session.deviceId ||
    !Number.isFinite(session.position) ||
    !Number.isFinite(Date.parse(session.progressUpdatedAt)) ||
    (session.status !== 'reading' && session.status !== 'closed')
  ) return undefined;
  const position = Math.max(0, Math.floor(session.position));
  const sentenceStartPosition = Math.max(0, Math.min(position, Math.floor(session.sentenceStartPosition || position)));
  const sentenceEndPosition = Math.max(position, Math.floor(session.sentenceEndPosition || position));
  return {
    id: `${session.deviceId.slice(0, 160)}:${session.bookId.slice(0, 160)}`,
    studentId,
    bookId: session.bookId.slice(0, 160),
    deviceId: session.deviceId.slice(0, 160),
    deviceLabel: (session.deviceLabel || 'Unknown device').replace(/\s+/g, ' ').trim().slice(0, 80),
    position,
    sentenceStartPosition,
    sentenceEndPosition,
    status: session.status,
    progressUpdatedAt: session.progressUpdatedAt,
    lastSeenAt: new Date().toISOString(),
  };
}

function sanitizeReaderVocabularyItem(item: ReaderVocabularyItem, studentId: string): ReaderVocabularyItem | undefined {
  const text = typeof item.text === 'string' ? item.text.replace(/\s+/g, ' ').trim().slice(0, 500) : '';
  const translation = typeof item.translation === 'string' ? item.translation.replace(/\s+/g, ' ').trim().slice(0, 1_000) : '';
  if (
    item.studentId !== studentId ||
    !item.id ||
    !item.bookId ||
    !text ||
    !Number.isFinite(Date.parse(item.firstLookedUpAt)) ||
    !Number.isFinite(Date.parse(item.lastLookedUpAt))
  ) return undefined;
  return {
    id: item.id.slice(0, 700),
    studentId,
    bookId: item.bookId.slice(0, 160),
    chapterId: item.chapterId?.slice(0, 160),
    text,
    normalizedText: text.toLocaleLowerCase('en'),
    kind: /\s/.test(text) ? 'phrase' : 'word',
    translation,
    phonetic: item.phonetic?.replace(/\s+/g, ' ').trim().slice(0, 160) || undefined,
    lookupCount: Math.max(0, Math.min(10_000, Math.floor(item.lookupCount || 0))),
    pronunciationCount: Math.max(0, Math.min(10_000, Math.floor(item.pronunciationCount || 0))),
    lookupDays: Array.isArray(item.lookupDays)
      ? [...new Set(item.lookupDays.filter((day) => /^\d{4}-\d{2}-\d{2}$/.test(day)))].sort().slice(-30)
      : undefined,
    contexts: Array.isArray(item.contexts)
      ? item.contexts.map((context) => sanitizeReaderVocabularyContext(context, item.bookId)).filter((context) => context !== undefined).slice(0, 5)
      : undefined,
    syncMode: item.syncMode === 'delta-v1' && item.syncBatchId ? 'delta-v1' : undefined,
    syncBatchId: item.syncMode === 'delta-v1' && item.syncBatchId ? item.syncBatchId.slice(0, 160) : undefined,
    firstLookedUpAt: item.firstLookedUpAt,
    lastLookedUpAt: item.lastLookedUpAt,
  };
}

function sanitizeReaderVocabularyContext(
  context: NonNullable<ReaderVocabularyItem['contexts']>[number],
  fallbackBookId: string,
) {
  const text = typeof context?.text === 'string' ? context.text.replace(/\s+/g, ' ').trim().slice(0, 500) : '';
  if (!text || !Number.isFinite(Date.parse(context.firstLookedUpAt)) || !Number.isFinite(Date.parse(context.lastLookedUpAt))) return undefined;
  return {
    text,
    bookId: (context.bookId || fallbackBookId).slice(0, 160),
    chapterId: context.chapterId?.slice(0, 160),
    pageIndex: Number.isInteger(context.pageIndex) && (context.pageIndex ?? -1) >= 0 ? Math.min(100_000, context.pageIndex!) : undefined,
    lookupCount: Math.max(1, Math.min(10_000, Math.floor(context.lookupCount || 1))),
    firstLookedUpAt: context.firstLookedUpAt,
    lastLookedUpAt: context.lastLookedUpAt,
  };
}

function mergeReaderVocabularyContexts(
  current: ReaderVocabularyItem['contexts'],
  incoming: ReaderVocabularyItem['contexts'],
  additive: boolean,
) {
  const key = (context: NonNullable<ReaderVocabularyItem['contexts']>[number]) => [
    context.bookId,
    context.chapterId ?? '',
    context.pageIndex ?? '',
    context.text.toLocaleLowerCase('en'),
  ].join(':');
  const merged = new Map((current ?? []).map((context) => [key(context), context]));
  for (const context of incoming ?? []) {
    const previous = merged.get(key(context));
    merged.set(key(context), previous ? {
      ...previous,
      lookupCount: additive
        ? previous.lookupCount + context.lookupCount
        : Math.max(previous.lookupCount, context.lookupCount),
      firstLookedUpAt: previous.firstLookedUpAt < context.firstLookedUpAt ? previous.firstLookedUpAt : context.firstLookedUpAt,
      lastLookedUpAt: previous.lastLookedUpAt > context.lastLookedUpAt ? previous.lastLookedUpAt : context.lastLookedUpAt,
    } : context);
  }
  return [...merged.values()].sort((left, right) => right.lastLookedUpAt.localeCompare(left.lastLookedUpAt)).slice(0, 5);
}

function sanitizeReadingTranscriptChunk(item: ReadingTranscriptChunk, studentId: string): ReadingTranscriptChunk | undefined {
  const text = typeof item.text === 'string' ? item.text.replace(/\s+/g, ' ').trim().slice(0, 2_000) : '';
  if (
    item.studentId !== studentId ||
    !item.id ||
    !item.bookId ||
    !text ||
    !Number.isInteger(item.pageIndex) ||
    item.pageIndex < 0 ||
    !Number.isFinite(Date.parse(item.capturedAt)) ||
    (item.recognitionEngine !== 'device-whisper' && item.recognitionEngine !== 'browser' && item.recognitionEngine !== 'sherpa-onnx' && item.recognitionEngine !== 'moonshine-small' && item.recognitionEngine !== 'moonshine-medium')
  ) return undefined;
  return {
    id: item.id.slice(0, 180),
    studentId,
    bookId: item.bookId.slice(0, 160),
    pageIndex: item.pageIndex,
    text,
    capturedAt: item.capturedAt,
    recognitionEngine: item.recognitionEngine,
  };
}

function sanitizePersonalReadingBook(archive: PersonalReadingBookArchive): PersonalReadingBookArchive | undefined {
  if (!archive?.book?.id || !archive.source?.id || !Array.isArray(archive.chapters) || !Array.isArray(archive.pages)) return undefined;
  const book = archive.book;
  if (
    (book.format !== 'epub' && book.format !== 'fb2' && book.format !== 'txt') ||
    book.rightsConfirmed !== true ||
    book.language !== 'en' ||
    !Number.isFinite(Date.parse(book.importedAt)) ||
    !Number.isFinite(Date.parse(book.updatedAt)) ||
    archive.pages.length > 10_000 ||
    archive.chapters.length > 10_000
  ) return undefined;
  const pages = archive.pages.filter((page) => page.bookId === book.id && typeof page.text === 'string');
  const chapters = archive.chapters.filter((chapter) => chapter.bookId === book.id);
  const textSize = pages.reduce((sum, page) => sum + page.text.length, 0);
  if (pages.length !== archive.pages.length || chapters.length !== archive.chapters.length || textSize > 30 * 1024 * 1024) return undefined;
  return JSON.parse(JSON.stringify({ source: archive.source, book, chapters, pages })) as PersonalReadingBookArchive;
}

export function mergeProgress(current: ContentProgress, incoming: ContentProgress): ContentProgress {
  const furthestPosition = Math.max(current.furthestPosition, incoming.furthestPosition);
  const winner = incoming.updatedAt >= current.updatedAt ? incoming : current;
  return {
    ...winner,
    position: winner.position,
    furthestPosition,
    duration: Math.max(current.duration ?? 0, incoming.duration ?? 0) || undefined,
    completed: current.completed || incoming.completed,
    updatedAt: current.updatedAt >= incoming.updatedAt ? current.updatedAt : incoming.updatedAt,
  };
}

function mergeSessionHandoff(current: LearningSessionHandoff, incoming: LearningSessionHandoff): LearningSessionHandoff {
  if (incoming.currentExerciseIndex > current.currentExerciseIndex) return incoming;
  if (incoming.currentExerciseIndex < current.currentExerciseIndex) return current;
  if (incoming.results.length > current.results.length) return incoming;
  if (incoming.results.length < current.results.length) return current;
  return incoming.updatedAt >= current.updatedAt ? incoming : current;
}
