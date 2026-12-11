import { mkdir, readFile, stat } from 'node:fs/promises';
import type { GeneratedLesson, LearningConcept, LearningMode, LessonSummary, StudentModel } from '@mentor-ai/shared';
import { config } from '../config/env.js';
import { resolvePersonalStoragePath } from '../utils/storage-path.js';
import { getPostgresPool } from './postgres-client.js';

const lessonDirectory = resolvePersonalStoragePath('lessons');

export const privateLessonRepository = {
  async findAddedSince(since: Date): Promise<GeneratedLesson[]> {
    const pool = getPostgresPool();

    if (pool) {
      try {
        await ensurePrivateLessonsTable();
        const result = await pool.query<{ lesson: GeneratedLesson }>(
          `
            SELECT lesson
            FROM private_lessons
            WHERE is_active = true AND updated_at >= $1
            ORDER BY updated_at DESC
          `,
          [since.toISOString()],
        );
        // updated_at discovers changed content; createdAt keeps its original library date.
        const databaseLessons = result.rows.map((row) => row.lesson).filter(isGeneratedLesson);
        if (databaseLessons.length > 0) return databaseLessons;
      } catch {
        // The private environment fallback keeps lessons available while the database quota is blocked.
      }
    }

    return (await this.findAll()).filter((lesson) => Date.parse(lesson.createdAt) >= since.getTime());
  },

  async getLibraryMetadata(): Promise<{ version: string; updatedAt: string | null; lessonCount: number }> {
    const databaseMetadata = await findDatabaseLibraryMetadata().catch(() => ({ version: 'built-in', updatedAt: null, lessonCount: 0 }));

    if (databaseMetadata.lessonCount > 0) {
      return databaseMetadata;
    }

    try {
      const lessons = await this.findAll();
      const fileMetadata = await statExistingLessonLibrary();
      const updatedAt = fileMetadata.mtime.toISOString();

      return { version: toDateVersion(updatedAt), updatedAt, lessonCount: lessons.length };
    } catch (error) {
      if (!isMissingFileError(error)) {
        throw error;
      }

      return { version: 'built-in', updatedAt: null, lessonCount: 0 };
    }
  },

  async findAll(): Promise<GeneratedLesson[]> {
    const databaseLessons = await findAllDatabaseLessons().catch(() => []);

    if (databaseLessons.length > 0) {
      return databaseLessons;
    }

    const environmentLessons = readEnvironmentFallbackLessons();
    if (environmentLessons.length > 0) return environmentLessons;

    await mkdir(lessonDirectory, { recursive: true });

    const localLessons = new Map<string, GeneratedLesson>();
    const filenames = config.includeStagedLessons ? ['lessons.json', 'lesson-library.json'] : ['lessons.json'];
    for (const filename of filenames) {
      try {
        const file = await readFile(resolvePersonalStoragePath('lessons', filename), 'utf8');
        const parsed = JSON.parse(file) as unknown;
        const lessons = Array.isArray(parsed)
          ? parsed
          : parsed && typeof parsed === 'object' && Array.isArray((parsed as { lessons?: unknown }).lessons)
            ? (parsed as { lessons: unknown[] }).lessons
            : [];
        for (const lesson of lessons.filter(isGeneratedLesson)) localLessons.set(lesson.id, lesson);
      } catch (error) {
        if (!isMissingFileError(error)) throw error;
      }
    }
    return [...localLessons.values()].sort((left, right) => left.id.localeCompare(right.id));
  },

  async findByTemplateKey(templateKey: string): Promise<GeneratedLesson | null> {
    return (await this.findAll()).find((lesson) => matchesLessonCatalogKey(lesson, templateKey)) ?? null;
  },

  async findNextForStudent(model: StudentModel, completedLessonIds: Set<string>): Promise<GeneratedLesson | null> {
    const lessons = await this.findAll();
    const preferredConcept = model.teacherDecision.nextRecommendedConcept;
    const eligibleLessons = lessons.filter((lesson) => !completedLessonIds.has(lesson.id));

    return (
      findLessonByConcept(eligibleLessons, preferredConcept) ??
      eligibleLessons[0] ??
      findLessonByConcept(lessons, preferredConcept) ??
      lessons[0] ??
      null
    );
  },

  async findNextForMode(mode: LearningMode, completedLessonIds: Set<string>): Promise<GeneratedLesson | null> {
    const lessons = await this.findAll();
    const eligibleLessons = lessons.filter((lesson) => !completedLessonIds.has(lesson.id));

    return findLessonForMode(eligibleLessons, mode) ?? findLessonForMode(lessons, mode) ?? null;
  },

  async listSummaries(): Promise<LessonSummary[]> {
    return (await this.findAll()).map((lesson) => ({
      id: lesson.id,
      title: lesson.title,
      level: lesson.conceptLevel === 'foundation' ? 'beginner' : 'intermediate',
      estimatedMinutes: lesson.estimatedMinutes,
    }));
  },

  async upsertMany(lessons: GeneratedLesson[]): Promise<{ importedCount: number }> {
    const pool = getPostgresPool();

    if (!pool) {
      throw new Error('DATABASE_URL is required to import private lessons.');
    }

    await ensurePrivateLessonsTable();

    for (const lesson of lessons) {
      await pool.query(
        `
          INSERT INTO private_lessons (id, lesson, concept, concept_level, activity_type, title, is_active, updated_at)
          VALUES ($1, $2::jsonb, $3, $4, $5, $6, true, now())
          ON CONFLICT (id) DO UPDATE SET
            lesson = EXCLUDED.lesson,
            concept = EXCLUDED.concept,
            concept_level = EXCLUDED.concept_level,
            activity_type = EXCLUDED.activity_type,
            title = EXCLUDED.title,
            is_active = true,
            updated_at = now()
        `,
        [lesson.id, JSON.stringify(lesson), lesson.concept, lesson.conceptLevel, lesson.activityType, lesson.title],
      );
    }

    const stored = await this.findStoredIds(lessons.map((lesson) => lesson.id));
    if (stored.length !== new Set(lessons.map((lesson) => lesson.id)).size) {
      throw new Error('Private lesson import could not be verified in the database.');
    }

    return { importedCount: lessons.length };
  },

  async findStoredIds(ids: string[]): Promise<string[]> {
    if (ids.length === 0) return [];
    const pool = getPostgresPool();
    if (!pool) throw new Error('DATABASE_URL is required to verify private lessons.');
    const result = await pool.query<{ id: string }>(
      'SELECT id FROM private_lessons WHERE is_active = true AND id = ANY($1::text[]) ORDER BY id',
      [ids],
    );
    return result.rows.map((row) => row.id);
  },
};

export function matchesLessonCatalogKey(lesson: Pick<GeneratedLesson, 'id' | 'lessonTemplateKey'>, key: string): boolean {
  return (lesson.lessonTemplateKey ?? lesson.id) === key;
}

async function statExistingLessonLibrary() {
  try {
    return await stat(resolvePersonalStoragePath('lessons', 'lessons.json'));
  } catch (error) {
    if (!isMissingFileError(error)) throw error;
    if (!config.includeStagedLessons) throw error;
    return stat(resolvePersonalStoragePath('lessons', 'lesson-library.json'));
  }
}

function readEnvironmentFallbackLessons(): GeneratedLesson[] {
  if (!config.privateLessonFallbackJson) return [];
  return parsePrivateLessonFallback(config.privateLessonFallbackJson);
}

export function parsePrivateLessonFallback(value: string): GeneratedLesson[] {
  try {
    const parsed = JSON.parse(value) as unknown;
    const lessons = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { lessons?: unknown }).lessons)
        ? (parsed as { lessons: unknown[] }).lessons
        : [];
    return lessons.filter(isGeneratedLesson).sort((left, right) => left.id.localeCompare(right.id));
  } catch {
    return [];
  }
}

export async function ensurePrivateLessonsTable(): Promise<void> {
  const pool = getPostgresPool();

  if (!pool) {
    return;
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS private_lessons (
      id TEXT PRIMARY KEY,
      lesson JSONB NOT NULL,
      concept TEXT,
      concept_level TEXT,
      activity_type TEXT,
      title TEXT,
      is_active BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await pool.query('CREATE INDEX IF NOT EXISTS private_lessons_active_concept_idx ON private_lessons (is_active, concept)');
  await pool.query('CREATE INDEX IF NOT EXISTS private_lessons_updated_at_idx ON private_lessons (updated_at)');
}

async function findAllDatabaseLessons(): Promise<GeneratedLesson[]> {
  const pool = getPostgresPool();

  if (!pool) {
    return [];
  }

  await ensurePrivateLessonsTable();

  const result = await pool.query<{ lesson: GeneratedLesson }>(
    `
      SELECT lesson
      FROM private_lessons
      WHERE is_active = true
      ORDER BY id ASC
    `,
  );

  return result.rows.map((row) => row.lesson).filter(isGeneratedLesson);
}

async function findDatabaseLibraryMetadata(): Promise<{ version: string; updatedAt: string | null; lessonCount: number }> {
  const pool = getPostgresPool();

  if (!pool) {
    return { version: 'built-in', updatedAt: null, lessonCount: 0 };
  }

  await ensurePrivateLessonsTable();
  const result = await pool.query<{ updated_at: Date | string | null; lesson_count: string }>(
    `
      SELECT MAX(updated_at) AS updated_at, COUNT(*)::text AS lesson_count
      FROM private_lessons
      WHERE is_active = true
    `,
  );
  const row = result.rows[0];
  const lessonCount = Number(row?.lesson_count ?? 0);
  const updatedAt = row?.updated_at ? new Date(row.updated_at).toISOString() : null;

  return {
    version: updatedAt ? toDateVersion(updatedAt) : 'built-in',
    updatedAt,
    lessonCount,
  };
}

function toDateVersion(value: string): string {
  return value.slice(0, 10);
}

function findLessonByConcept(lessons: GeneratedLesson[], concept: LearningConcept): GeneratedLesson | undefined {
  return lessons.find((lesson) => lesson.concept === concept);
}

function findLessonForMode(lessons: GeneratedLesson[], mode: LearningMode): GeneratedLesson | undefined {
  if (mode === 'listening') {
    return lessons.find(startsWithListeningStep) ?? lessons.find(isListeningLesson);
  }

  if (mode === 'speaking') {
    return lessons.find(isSpeakingLesson);
  }

  return lessons[0];
}

function startsWithListeningStep(lesson: GeneratedLesson): boolean {
  const firstExercise = lesson.exercises[0];

  return Boolean(
    firstExercise &&
      (firstExercise.type === 'listening-text' ||
        (firstExercise.targetSkill === 'listening' &&
          typeof firstExercise.audioText === 'string' &&
          firstExercise.audioText.trim().length > 0)),
  );
}

function isListeningLesson(lesson: GeneratedLesson): boolean {
  return (
    startsWithListeningStep(lesson) ||
    lesson.exercises.some(
      (exercise) =>
        exercise.type === 'listening-text' ||
        (exercise.targetSkill === 'listening' && typeof exercise.audioText === 'string' && exercise.audioText.trim().length > 0),
    ) ||
    /\blistening\b/i.test(`${lesson.id} ${lesson.title} ${lesson.activityType}`)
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

function isGeneratedLesson(value: unknown): value is GeneratedLesson {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const lesson = value as GeneratedLesson;

  return (
    typeof lesson.id === 'string' &&
    typeof lesson.title === 'string' &&
    Array.isArray(lesson.exercises) &&
    Array.isArray(lesson.localEvaluation) &&
    typeof lesson.concept === 'string'
  );
}

function isMissingFileError(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}
