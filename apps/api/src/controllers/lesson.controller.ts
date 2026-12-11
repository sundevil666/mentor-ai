import type { RequestHandler } from 'express';
import type { GeneratedLesson } from '@mentor-ai/shared';
import { config } from '../config/env.js';
import { lessonService } from '../services/lesson.service.js';
import { privateLessonRepository } from '../repositories/private-lesson.repository.js';

export const listLessons: RequestHandler = async (req, res, next) => {
  try {
    if (req.query.offline === '1') {
      const requestedSince = typeof req.query.since === 'string' ? Date.parse(req.query.since) : Number.NaN;
      const defaultSince = Date.now() - 30 * 86_400_000;
      res.json({ data: await lessonService.listOfflineLessons(new Date(Number.isFinite(requestedSince) ? requestedSince : defaultSince)) });
      return;
    }
    res.json({ data: await lessonService.listLessons() });
  } catch (error) {
    next(error);
  }
};

export const importPrivateLessons: RequestHandler = async (req, res, next) => {
  try {
    const authorization = req.header('authorization') ?? '';
    const expected = config.lessonImportToken;

    if (!expected || authorization !== `Bearer ${expected}`) {
      res.status(401).json({ data: { message: 'Unauthorized' } });
      return;
    }

    const lessons = Array.isArray(req.body?.lessons) ? (req.body.lessons as GeneratedLesson[]) : [];
    res.json({ data: await lessonService.importPrivateLessons(lessons) });
  } catch (error) {
    next(error);
  }
};

export const verifyPrivateLessons: RequestHandler = async (req, res, next) => {
  try {
    const expected = config.lessonImportToken;
    if (!expected || req.header('authorization') !== `Bearer ${expected}`) {
      res.status(401).json({ data: { message: 'Unauthorized' } });
      return;
    }
    const ids = Array.isArray(req.body?.ids) && req.body.ids.every((id: unknown) => typeof id === 'string')
      ? req.body.ids as string[]
      : [];
    if (ids.length === 0 || ids.length > 100) {
      res.status(400).json({ data: { message: 'Provide 1 to 100 lesson IDs.' } });
      return;
    }
    res.json({ data: { ids: await privateLessonRepository.findStoredIds(ids) } });
  } catch (error) {
    next(error);
  }
};

export const listOfflineLessons: RequestHandler = async (req, res, next) => {
  try {
    const requestedSince = typeof req.query.since === 'string' ? Date.parse(req.query.since) : Number.NaN;
    const defaultSince = Date.now() - 30 * 86_400_000;
    res.json({ data: await lessonService.listOfflineLessons(new Date(Number.isFinite(requestedSince) ? requestedSince : defaultSince)) });
  } catch (error) {
    next(error);
  }
};
