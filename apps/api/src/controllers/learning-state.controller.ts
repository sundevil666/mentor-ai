import type { RequestHandler } from 'express';
import type { ApplicationTelemetryEvent, ContentEngagementEvent, ContentProgress, ExerciseResult, LearningActivityEvent, LearningContext, LearningEvent, LearningSessionHandoff, MovieLearningReport, ReadingDeviceSession, SpeechResult, StatisticsSnapshot } from '@mentor-ai/shared';
import { learningStateService } from '../services/learning-state.service.js';
import { sendData } from './http-response.js';
import { createMovieChatReply, verifyMovieChatModel, type MovieChatMessage } from '../services/movie-chat.service.js';

export const getStudentState: RequestHandler = sendData((req) => learningStateService.getStudentState(req.authUser));

export const getLevelForecastCalibration: RequestHandler = sendData((req) => learningStateService.getLevelForecastCalibration(req.authUser));
export const saveLevelForecastCalibration: RequestHandler = sendData((req) => learningStateService.saveLevelForecastCalibration(req.body, req.authUser));

export const getCurrentLesson: RequestHandler = sendData((req) =>
  learningStateService.getCurrentLesson(
    req.body?.context as LearningContext | undefined,
    req.authUser,
    req.body?.forceRefresh === true,
  ),
);

export const getRecommendations: RequestHandler = sendData((req) => learningStateService.getRecommendations(req.authUser));

export const listSessionHandoffs: RequestHandler = sendData((req) => learningStateService.listSessionHandoffs(req.authUser));

export const upsertSessionHandoff: RequestHandler = sendData((req) =>
  learningStateService.upsertSessionHandoff(req.body as LearningSessionHandoff, req.authUser),
);

export const listContentProgress: RequestHandler = sendData((req) => learningStateService.listContentProgress(req.authUser));

export const mergeContentProgress: RequestHandler = sendData((req) =>
  learningStateService.mergeContentProgress(Array.isArray(req.body?.progress) ? req.body.progress as ContentProgress[] : [], req.authUser),
);

export const getReadingResumeSnapshot: RequestHandler = sendData((req) =>
  learningStateService.getReadingResumeSnapshot(String(req.query.bookId ?? ''), req.authUser),
);

export const upsertReadingDeviceSession: RequestHandler = sendData((req) =>
  learningStateService.upsertReadingDeviceSession(req.body as ReadingDeviceSession, req.authUser),
);

export const mergeContentEngagementEvents: RequestHandler = sendData((req) =>
  learningStateService.mergeContentEngagementEvents(
    Array.isArray(req.body?.engagementEvents) ? req.body.engagementEvents as ContentEngagementEvent[] : [],
    req.authUser,
  ),
);

export const mergeLearningActivityEvents: RequestHandler = sendData((req) =>
  learningStateService.mergeLearningActivityEvents(
    Array.isArray(req.body?.activityEvents) ? req.body.activityEvents as LearningActivityEvent[] : [],
    req.authUser,
  ),
);

export const getLearningActivityTotals: RequestHandler = sendData((req) =>
  learningStateService.getLearningActivityTotals(req.authUser),
);

export const mergeApplicationTelemetryEvents: RequestHandler = sendData((req) =>
  learningStateService.mergeApplicationTelemetryEvents(
    Array.isArray(req.body?.telemetryEvents) ? req.body.telemetryEvents as ApplicationTelemetryEvent[] : [],
    req.authUser,
  ),
);

export const mergeMovieLearningReports: RequestHandler = sendData((req) =>
  learningStateService.mergeMovieLearningReports(
    Array.isArray(req.body?.reports) ? req.body.reports as MovieLearningReport[] : [],
    req.authUser,
  ),
);

export const listMovieLearningReports: RequestHandler = sendData((req) =>
  learningStateService.listMovieLearningReports(req.authUser),
);

export const deleteMovieLearningReport: RequestHandler = sendData((req) =>
  learningStateService.deleteMovieLearningReport(
    typeof req.body?.reportId === 'string' ? req.body.reportId : '',
    req.authUser,
  ),
);

export const replyToMovieChat: RequestHandler = sendData((req) =>
  createMovieChatReply(
    Array.isArray(req.body?.messages) ? req.body.messages as MovieChatMessage[] : [],
    typeof req.body?.prompt === 'string' ? req.body.prompt : '',
    typeof req.body?.memory === 'string' ? req.body.memory : '',
    fetch,
    typeof req.body?.model === 'string' ? req.body.model : undefined,
  ),
);

export const verifyMovieChatModelSelection: RequestHandler = sendData((req) =>
  verifyMovieChatModel(typeof req.body?.model === 'string' ? req.body.model : ''),
);

export const synchronizeLearningEvents: RequestHandler = async (req, res, next) => {
  try {
    if (Array.isArray(req.body?.progress)) {
      res.json({ data: await learningStateService.mergeContentProgress(req.body.progress as ContentProgress[], req.authUser) });
      return;
    }
    if (Array.isArray(req.body?.engagementEvents)) {
      res.json({ data: await learningStateService.mergeContentEngagementEvents(req.body.engagementEvents as ContentEngagementEvent[], req.authUser) });
      return;
    }
    if (Array.isArray(req.body?.activityEvents)) {
      res.json({ data: await learningStateService.mergeLearningActivityEvents(
        req.body.activityEvents as LearningActivityEvent[],
        req.authUser,
        req.body?.activityTotalsSnapshot,
      ) });
      return;
    }
    if (Array.isArray(req.body?.statisticsSnapshots)) {
      res.json({ data: await learningStateService.mergeStatisticsSnapshots(req.body.statisticsSnapshots as StatisticsSnapshot[], req.authUser) });
      return;
    }
    const events = Array.isArray(req.body?.events) ? (req.body.events as LearningEvent[]) : [];
    const exerciseResults = Array.isArray(req.body?.exerciseResults)
      ? (req.body.exerciseResults as ExerciseResult[])
      : [];
    const speechResults = Array.isArray(req.body?.speechResults) ? (req.body.speechResults as SpeechResult[]) : [];

    res.json({ data: await learningStateService.synchronize(events, exerciseResults, speechResults, req.authUser) });
  } catch (error) {
    next(error);
  }
};

export const getConfiguration: RequestHandler = sendData(() => learningStateService.getConfiguration());

export const getLearningActivityHistory: RequestHandler = sendData((req) =>
  learningStateService.getLearningActivityHistory(req.authUser),
);
