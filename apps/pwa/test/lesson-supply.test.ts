import assert from 'node:assert/strict';
import test from 'node:test';
import { buildLessonSupplyPrompt, summarizeLessonSupply } from '../src/services/lesson-supply.js';

test('lesson supply treats started lessons separately and requests a refill before exhaustion', () => {
  const rows = summarizeLessonSupply([
    { templateKey: 'g1', category: 'grammar', state: 'new' },
    { templateKey: 'g2', category: 'grammar', state: 'started' },
    { templateKey: 'g3', category: 'grammar', state: 'completed' },
    { templateKey: 's1', category: 'speaking', state: 'new' },
    { templateKey: 's2', category: 'speaking', state: 'new' },
  ]);
  assert.deepEqual(rows.find((row) => row.category === 'grammar'), {
    category: 'grammar', total: 3, newCount: 1, started: 1, completed: 1, needsLessons: true,
  });
  assert.equal(rows.find((row) => row.category === 'speaking')?.needsLessons, false);
  const prompt = buildLessonSupplyPrompt(rows);
  assert.match(prompt, /grammar: всего 3, новых 1/);
  assert.match(prompt, /результаты упражнений во всех разделах/);
});
