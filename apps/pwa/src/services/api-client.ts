import type { BookReadingAnalytics, BookReadingAnalyticsReceipt } from '@mentor-ai/shared';
import type {
  ApiResponse,
  ApplicationTelemetryEvent,
  ContentProgress,
  ContentEngagementEvent,
  ExerciseResult,
  GeneratedLesson,
  LearningContext,
  LearningActivityEvent,
  LearningActivityTotals,
  LevelForecastCalibration,
  LearningActivitySyncResult,
  MovieLearningReport,
  LearningSessionHandoff,
  LearningEvent,
  PersonalReadingBookArchive,
  Recommendation,
  ReaderTextLookup,
  ReaderVocabularyItem,
  ReadingTranscriptChunk,
  ReadingDeviceSession,
  ReadingResumeSnapshot,
  SpeechResult,
  StatisticsSnapshot,
  Student,
  StudentModel,
  SynchronizationAcknowledgement,
} from '@mentor-ai/shared';
import { getAuthToken } from './auth.js';
import type { ReadingPageSpeechUpload } from './reading-page-speech-outbox.js';

interface StudentStateResponse {
  student: Student;
  studentModel: StudentModel;
  recommendation: Recommendation;
  statisticsSnapshots?: StatisticsSnapshot[];
}

interface SynchronizationResponse {
  acknowledgements: SynchronizationAcknowledgement[];
  acceptedCount: number;
  pendingAnalysis: boolean;
  student: Student;
  studentModel: StudentModel;
  studentModelVersion: number;
  recommendation: Recommendation;
  recommendations: Recommendation[];
  statisticsSnapshots: StatisticsSnapshot[];
}

export interface AppConfiguration {
  lessonLibrary: {
    version: string;
    updatedAt: string | null;
    lessonCount: number;
  };
}

const apiBaseUrl =
  process.env.API_BASE_URL ??
  (process.env.DEV || typeof window === 'undefined' ? 'http://localhost:4000' : '');

type ApiErrorBody = {
  data?: { message?: unknown };
  error?: { message?: unknown };
  message?: unknown;
};

export async function apiErrorMessage(response: Response, fallback: string): Promise<string> {
  const body = await response.json().catch(() => null) as ApiErrorBody | null;
  return apiErrorMessageFromBody(response, body, fallback);
}

function apiErrorMessageFromBody(response: Response, body: unknown, fallback: string): string {
  const errorBody = body as ApiErrorBody | null;
  const serverMessage = errorBody?.error?.message ?? errorBody?.data?.message ?? errorBody?.message;
  const detail = typeof serverMessage === 'string' && serverMessage.trim()
    ? serverMessage.trim()
    : fallback;
  return `${detail} (HTTP ${response.status})`;
}

async function throwApiError(response: Response, fallback: string): Promise<never> {
  throw new Error(await apiErrorMessage(response, fallback));
}

export async function fetchStudentState(): Promise<StudentStateResponse> {
  const response = await fetch(`${apiBaseUrl}/api/student-state`, {
    headers: authHeaders(),
  });

  if (!response.ok) {
    await throwApiError(response, 'Student state request failed.');
  }

  const body = (await response.json()) as ApiResponse<StudentStateResponse>;
  return body.data;
}

export async function fetchLevelForecastCalibration(): Promise<LevelForecastCalibration | null> {
  const response = await fetch(`${apiBaseUrl}/api/level-forecast-calibration`, { headers: authHeaders(), cache: 'no-store' });
  if (!response.ok) await throwApiError(response, 'Could not load forecast calibration.');
  return ((await response.json()) as ApiResponse<LevelForecastCalibration | null>).data;
}

export async function saveLevelForecastCalibration(calibration: LevelForecastCalibration): Promise<LevelForecastCalibration> {
  const response = await fetch(`${apiBaseUrl}/api/level-forecast-calibration`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json', ...authHeaders() }, body: JSON.stringify(calibration),
  });
  if (!response.ok) await throwApiError(response, 'Could not save forecast calibration.');
  return ((await response.json()) as ApiResponse<LevelForecastCalibration>).data;
}

export async function fetchCloudLessonReview(): Promise<unknown> {
  const response = await fetch(`${apiBaseUrl}/api/student-state?review=1`, {
    headers: authHeaders(), cache: 'no-store',
  });
  if (!response.ok) await throwApiError(response, 'Cloud lesson review request failed.');
  return ((await response.json()) as ApiResponse<unknown>).data;
}

export async function fetchAppConfiguration(): Promise<AppConfiguration> {
  const response = await fetch(`${apiBaseUrl}/api/configuration?t=${Date.now()}`, {
    cache: 'no-store',
    headers: authHeaders(),
  });

  if (!response.ok) {
    await throwApiError(response, 'App configuration request failed.');
  }

  const body = (await response.json()) as ApiResponse<AppConfiguration>;
  return body.data;
}

export async function fetchReaderTextLookup(text: string): Promise<ReaderTextLookup> {
  const response = await fetch(`${apiBaseUrl}/api/reader/lookup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ text }),
  });
  if (!response.ok) {
    if (response.status === 401) {
      throw new ReaderTranslationSignInRequiredError();
    }
    await throwApiError(response, 'Translation is unavailable right now.');
  }
  const result = ((await response.json()) as ApiResponse<ReaderTextLookup>).data;
  if (result.translation && typeof localStorage !== 'undefined') {
    const usage = readMyMemoryUsage();
    localStorage.setItem('mentor-ai:mymemory-usage:v1', JSON.stringify({ day: usage.day, characters: usage.characters + Array.from(text).length }));
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('translation-usage-updated'));
  }
  return result;
}

export function readMyMemoryUsage(now = new Date()): { day: string; characters: number } {
  const day = now.toISOString().slice(0, 10);
  if (typeof localStorage === 'undefined') return { day, characters: 0 };
  try {
    const stored = JSON.parse(localStorage.getItem('mentor-ai:mymemory-usage:v1') ?? 'null') as { day?: string; characters?: number } | null;
    return { day, characters: stored?.day === day ? Math.max(0, Math.floor(stored.characters ?? 0)) : 0 };
  } catch {
    return { day, characters: 0 };
  }
}

export class ReaderTranslationSignInRequiredError extends Error {
  constructor() {
    super('Sign in with Google to use the reader translation. Then tap the word again.');
    this.name = 'ReaderTranslationSignInRequiredError';
  }
}

export async function fetchReaderPhonetic(text: string): Promise<string | undefined> {
  const response = await fetch(`${apiBaseUrl}/api/reader/phonetic`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ text }),
  });
  if (!response.ok) return undefined;
  const body = (await response.json()) as ApiResponse<{ text: string; phonetic?: string }>;
  return body.data.phonetic;
}

export async function synchronizeReadingPageSpeech(pages: ReadingPageSpeechUpload[]): Promise<ReadingPageSpeechUpload[]> {
  const response = await fetch(`${apiBaseUrl}/api/reader/page-speech`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ pages }),
  });
  if (!response.ok) await throwApiError(response, 'Reading page synchronization failed.');
  return ((await response.json()) as ApiResponse<ReadingPageSpeechUpload[]>).data;
}

export async function synchronizeReaderVocabulary(items: ReaderVocabularyItem[]): Promise<ReaderVocabularyItem[]> {
  const response = await fetch(`${apiBaseUrl}/api/reader/vocabulary-synchronize`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ items }),
  });
  if (!response.ok) await throwApiError(response, 'Reader vocabulary synchronization failed.');
  return ((await response.json()) as ApiResponse<ReaderVocabularyItem[]>).data;
}

export async function synchronizePersonalReadingBooks(books: PersonalReadingBookArchive[]): Promise<PersonalReadingBookArchive[]> {
  const exchange = async (payload: unknown) => {
    const response = await fetch(`${apiBaseUrl}/api/reader/books-synchronize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify(payload),
    });
    if (!response.ok) await throwApiError(response, 'Book synchronization failed.');
    return (await response.json()).data;
  };
  const remote = await exchange({ manifest: true }) as Record<string, string>;
  // Older deployments return an array; don't upload the full library to them.
  if (!remote || Array.isArray(remote)) throw new Error('Book synchronization requires the latest server version.');
  const knownBooks = Object.fromEntries(books.map((archive) => [archive.book.id, archive.book.updatedAt]));
  const changed = books.filter((archive) => !remote[archive.book.id] || archive.book.updatedAt > remote[archive.book.id]);
  if (!changed.length && Object.entries(remote).every(([id, version]) => knownBooks[id] === version)) return [];
  return await exchange({ books: changed, knownBooks }) as PersonalReadingBookArchive[];
}

export async function fetchCurrentLesson(context: LearningContext, forceRefresh = false): Promise<GeneratedLesson> {
  const response = await fetch(`${apiBaseUrl}/api/lessons/current`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
    },
    body: JSON.stringify({ context, forceRefresh }),
  });

  if (!response.ok) {
    await throwApiError(response, 'Current lesson request failed.');
  }

  const body = (await response.json()) as ApiResponse<GeneratedLesson>;
  return body.data;
}

export async function fetchOfflineLessons(since: string): Promise<GeneratedLesson[]> {
  const response = await fetch(`${apiBaseUrl}/api/lessons?offline=1&since=${encodeURIComponent(since)}&t=${Date.now()}`, {
    cache: 'no-store',
    headers: authHeaders(),
  });
  if (!response.ok) await throwApiError(response, 'Offline lesson update request failed.');
  return ((await response.json()) as ApiResponse<GeneratedLesson[]>).data;
}

export async function fetchSessionHandoffs(): Promise<LearningSessionHandoff[]> {
  const response = await fetch(`${apiBaseUrl}/api/session-handoffs`, {
    headers: authHeaders(),
  });

  if (!response.ok) {
    await throwApiError(response, 'Session handoffs request failed.');
  }

  const body = (await response.json()) as ApiResponse<LearningSessionHandoff[]>;
  return body.data;
}

export async function upsertSessionHandoff(handoff: LearningSessionHandoff): Promise<LearningSessionHandoff> {
  const response = await fetch(`${apiBaseUrl}/api/session-handoffs`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
    },
    body: JSON.stringify(handoff),
  });

  if (!response.ok) {
    await throwApiError(response, 'Session handoff update failed.');
  }

  const body = (await response.json()) as ApiResponse<LearningSessionHandoff>;
  return body.data;
}

export async function synchronizeContentProgress(progress: ContentProgress[]): Promise<ContentProgress[]> {
  const response = await fetch(`${apiBaseUrl}/api/synchronization`, {
    method: 'POST',
    keepalive: true,
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ progress }),
  });
  if (!response.ok) await throwApiError(response, 'Content progress synchronization failed.');
  return ((await response.json()) as ApiResponse<ContentProgress[]>).data;
}

export async function fetchReadingResumeSnapshot(bookId: string): Promise<ReadingResumeSnapshot> {
  const response = await fetch(`${apiBaseUrl}/api/reading-resume?bookId=${encodeURIComponent(bookId)}`, {
    headers: authHeaders(),
    cache: 'no-store',
  });
  if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
    await throwApiError(response, 'Reading device synchronization is temporarily unavailable.');
  }
  return ((await response.json()) as ApiResponse<ReadingResumeSnapshot>).data;
}

export async function updateReadingDeviceSession(session: ReadingDeviceSession): Promise<ReadingResumeSnapshot> {
  const response = await fetch(`${apiBaseUrl}/api/reading-resume`, {
    method: 'PUT',
    keepalive: true,
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify(session),
  });
  if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
    await throwApiError(response, 'Reading device synchronization update failed.');
  }
  return ((await response.json()) as ApiResponse<ReadingResumeSnapshot>).data;
}

export async function synchronizeContentEngagement(
  engagementEvents: ContentEngagementEvent[],
): Promise<ContentEngagementEvent[]> {
  const response = await fetch(`${apiBaseUrl}/api/synchronization`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ engagementEvents }),
  });
  if (!response.ok) await throwApiError(response, 'Content engagement synchronization failed.');
  return ((await response.json()) as ApiResponse<ContentEngagementEvent[]>).data;
}

export async function synchronizeLearningActivity(
  activityEvents: LearningActivityEvent[],
  activityTotalsSnapshot?: LearningActivityTotals,
): Promise<LearningActivitySyncResult> {
  const response = await fetch(`${apiBaseUrl}/api/synchronization`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ activityEvents, activityTotalsSnapshot }),
  });
  if (!response.ok) await throwApiError(response, 'Learning activity synchronization failed.');
  return ((await response.json()) as ApiResponse<LearningActivitySyncResult>).data;
}

export async function fetchLearningActivityTotals(): Promise<LearningActivityTotals> {
  const response = await fetch(`${apiBaseUrl}/api/learning-activity-totals`, { headers: authHeaders() });
  if (!response.ok) await throwApiError(response, 'Learning activity totals request failed.');
  return ((await response.json()) as ApiResponse<LearningActivityTotals>).data;
}

export async function synchronizeStatisticsSnapshots(statisticsSnapshots: StatisticsSnapshot[]): Promise<StatisticsSnapshot[]> {
  const response = await fetch(`${apiBaseUrl}/api/synchronization`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ statisticsSnapshots }),
  });
  if (!response.ok) await throwApiError(response, 'Statistics synchronization failed.');
  return ((await response.json()) as ApiResponse<StatisticsSnapshot[]>).data;
}

export async function synchronizeApplicationTelemetry(
  telemetryEvents: ApplicationTelemetryEvent[],
): Promise<ApplicationTelemetryEvent[]> {
  const response = await fetch(`${apiBaseUrl}/api/application-telemetry-synchronize`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ telemetryEvents }),
  });
  if (!response.ok) await throwApiError(response, 'Application telemetry synchronization failed.');
  return ((await response.json()) as ApiResponse<ApplicationTelemetryEvent[]>).data;
}

export async function synchronizeMovieLearningReports(
  reports: MovieLearningReport[],
): Promise<MovieLearningReport[]> {
  const response = await fetch(`${apiBaseUrl}/api/movie-learning-reports-synchronize`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ reports }),
  });
  if (!response.ok) await throwApiError(response, 'Movie learning report synchronization failed.');
  return ((await response.json()) as ApiResponse<MovieLearningReport[]>).data;
}

export async function synchronizeLocalLessons(lessons: GeneratedLesson[]): Promise<string[]> {
  const response = await fetch(`${apiBaseUrl}/api/lessons/local-sync`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ lessons }),
  });
  if (!response.ok) await throwApiError(response, 'Local lesson synchronization failed.');
  const ids = ((await response.json()) as ApiResponse<{ ids: string[] }>).data?.ids;
  if (!Array.isArray(ids) || !ids.every((id) => typeof id === 'string')) {
    throw new Error('Local lesson synchronization returned no database verification.');
  }
  return ids;
}

export async function fetchMovieLearningReports(): Promise<MovieLearningReport[]> {
  const response = await fetch(`${apiBaseUrl}/api/movie-learning-reports-synchronize`, {
    headers: authHeaders(),
  });
  if (!response.ok) await throwApiError(response, 'Movie learning reports could not be loaded.');
  return ((await response.json()) as ApiResponse<MovieLearningReport[]>).data;
}

export async function deleteMovieLearningReportFromCloud(reportId: string): Promise<boolean> {
  const response = await fetch(`${apiBaseUrl}/api/movie-learning-reports-synchronize`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ reportId }),
  });
  if (!response.ok) await throwApiError(response, 'Movie learning report could not be deleted.');
  return ((await response.json()) as ApiResponse<boolean>).data;
}

export async function requestMovieChatReply(
  messages: Array<{ role: 'user' | 'assistant'; content: string }>,
  prompt: string,
  memory: string,
  model?: string,
): Promise<{ reply: string; model: string }> {
  const response = await fetch(`${apiBaseUrl}/api/movie-chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ messages, prompt, memory, model }),
  });
  const body = await response.json().catch(() => null) as ApiResponse<{ reply: string; model: string }> | { error?: { message?: string } } | null;
  if (!response.ok || !body || !('data' in body)) {
    throw new Error(apiErrorMessageFromBody(response, body, 'Movie chat is unavailable.'));
  }
  return body.data;
}

export async function verifyMovieChatModel(model: string): Promise<{ model: string }> {
  const response = await fetch(`${apiBaseUrl}/api/movie-chat/verify-model`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ model }),
  });
  const body = await response.json().catch(() => null) as ApiResponse<{ model: string }> | { error?: { message?: string } } | null;
  if (!response.ok || !body || !('data' in body)) {
    throw new Error(apiErrorMessageFromBody(response, body, 'Model check is unavailable.'));
  }
  return body.data;
}

export async function saveReadingTranscripts(chunks: ReadingTranscriptChunk[]): Promise<ReadingTranscriptChunk[]> {
  const response = await fetch(`${apiBaseUrl}/api/reader/reading-transcripts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ chunks }),
  });
  if (!response.ok) await throwApiError(response, 'Reading transcript could not be saved.');
  return ((await response.json()) as ApiResponse<ReadingTranscriptChunk[]>).data;
}

export async function synchronizeLearningEvidence(
  events: LearningEvent[],
  exerciseResults: ExerciseResult[],
  speechResults: SpeechResult[],
): Promise<SynchronizationResponse> {
  const response = await fetch(`${apiBaseUrl}/api/synchronization`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
    },
    body: JSON.stringify({ events, exerciseResults, speechResults }),
  });

  if (!response.ok) {
    await throwApiError(response, 'Synchronization failed.');
  }

  const body = (await response.json()) as ApiResponse<SynchronizationResponse>;
  return body.data;
}

function authHeaders(): Record<string, string> {
  const token = getAuthToken();

  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function fetchLearningActivityHistory(): Promise<LearningActivityEvent[]> {
  const response = await fetch(`${apiBaseUrl}/api/learning-activity-history`, { headers: authHeaders() });
  if (!response.ok) throw new Error('Could not load practice history');
  return ((await response.json()) as ApiResponse<LearningActivityEvent[]>).data;
}


export async function synchronizeBookReadingAnalytics(books: BookReadingAnalytics[]): Promise<BookReadingAnalyticsReceipt[]> {
  const response = await fetch(`${apiBaseUrl}/api/reader/book-analytics`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ books }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) await throwApiError(response, 'Book reading analytics synchronization failed.');
  return ((await response.json()) as ApiResponse<BookReadingAnalyticsReceipt[]>).data;
}
