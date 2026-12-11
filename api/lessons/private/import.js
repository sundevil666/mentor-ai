const { handleError, readJsonBody, sendJson } = require('../../_shared');

module.exports = async (request, response) => {
  try {
    const [{ config }, { lessonService }, { privateLessonRepository }] = await Promise.all([
      import('../../../apps/api/src/config/env.js'),
      import('../../../apps/api/src/services/lesson.service.js'),
      import('../../../apps/api/src/repositories/private-lesson.repository.js'),
    ]);
    const expected = config.lessonImportToken;

    if (!expected || request.headers.authorization !== `Bearer ${expected}`) {
      sendJson(response, 401, { message: 'Unauthorized' });
      return;
    }

    const body = await readJsonBody(request);
    if (body?.action === 'verify') {
      const ids = body.ids;
      if (!Array.isArray(ids) || ids.length < 1 || ids.length > 100 || ids.some((id) => typeof id !== 'string')) {
        sendJson(response, 400, { message: 'Provide 1 to 100 lesson IDs.' });
        return;
      }
      sendJson(response, 200, { ids: await privateLessonRepository.findStoredIds(ids) });
      return;
    }
    const lessons = Array.isArray(body?.lessons) ? body.lessons : [];
    sendJson(response, 200, await lessonService.importPrivateLessons(lessons));
  } catch (error) {
    handleError(response, error);
  }
};
