import { Router } from 'express';
import { importPrivateLessons, listLessons, listOfflineLessons, verifyPrivateLessons } from '../controllers/lesson.controller.js';

export const lessonRouter = Router();

lessonRouter.get('/', listLessons);
lessonRouter.get('/offline', listOfflineLessons);
lessonRouter.post('/private/import', importPrivateLessons);
lessonRouter.post('/private/verify', verifyPrivateLessons);
