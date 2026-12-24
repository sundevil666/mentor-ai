import { Router } from 'express';
import {
  getConfiguration,
  getCurrentLesson,
  getRecommendations,
  getReadingResumeSnapshot,
  getLearningActivityTotals,
  getLearningActivityHistory,
  getStudentState,
  getLevelForecastCalibration,
  saveLevelForecastCalibration,
  listSessionHandoffs,
  listContentProgress,
  mergeContentProgress,
  mergeContentEngagementEvents,
  mergeLearningActivityEvents,
  mergeApplicationTelemetryEvents,
  mergeMovieLearningReports,
  listMovieLearningReports,
  deleteMovieLearningReport,
  replyToMovieChat,
  verifyMovieChatModelSelection,
  synchronizeLearningEvents,
  upsertSessionHandoff,
  upsertReadingDeviceSession,
} from '../controllers/learning-state.controller.js';
import { requireLearningIdentity } from '../middleware/auth-context.js';

export const learningStateRouter = Router();

learningStateRouter.post('/movie-chat', replyToMovieChat);
learningStateRouter.post('/movie-chat/verify-model', verifyMovieChatModelSelection);
learningStateRouter.use(requireLearningIdentity);

learningStateRouter.get('/student-state', getStudentState);
learningStateRouter.get('/level-forecast-calibration', getLevelForecastCalibration);
learningStateRouter.put('/level-forecast-calibration', saveLevelForecastCalibration);
learningStateRouter.get('/lessons/current', getCurrentLesson);
learningStateRouter.post('/lessons/current', getCurrentLesson);
learningStateRouter.get('/recommendations', getRecommendations);
learningStateRouter.get('/session-handoffs', listSessionHandoffs);
learningStateRouter.put('/session-handoffs', upsertSessionHandoff);
learningStateRouter.get('/content-progress', listContentProgress);
learningStateRouter.post('/content-progress-synchronize', mergeContentProgress);
learningStateRouter.get('/reading-resume', getReadingResumeSnapshot);
learningStateRouter.put('/reading-resume', upsertReadingDeviceSession);
learningStateRouter.post('/content-engagement-synchronize', mergeContentEngagementEvents);
learningStateRouter.post('/learning-activity-synchronize', mergeLearningActivityEvents);
learningStateRouter.get('/learning-activity-totals', getLearningActivityTotals);
learningStateRouter.get('/learning-activity-history', getLearningActivityHistory);
learningStateRouter.post('/application-telemetry-synchronize', mergeApplicationTelemetryEvents);
learningStateRouter.post('/movie-learning-reports-synchronize', mergeMovieLearningReports);
learningStateRouter.get('/movie-learning-reports-synchronize', listMovieLearningReports);
learningStateRouter.delete('/movie-learning-reports-synchronize', deleteMovieLearningReport);
learningStateRouter.get('/configuration', getConfiguration);
learningStateRouter.post('/synchronization', synchronizeLearningEvents);
