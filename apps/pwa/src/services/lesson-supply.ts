import type { LessonProgressState } from './lesson-category-progress';

export const lessonSupplyCategories = ['grammar', 'listening', 'speaking', 'vocabulary'] as const;
export type LessonSupplyCategory = typeof lessonSupplyCategories[number];

export interface LessonSupplyItem {
  templateKey: string;
  category: LessonSupplyCategory;
  state: LessonProgressState;
}

export interface LessonSupplyRow {
  category: LessonSupplyCategory;
  total: number;
  newCount: number;
  started: number;
  completed: number;
  needsLessons: boolean;
  status: 'healthy' | 'low' | 'urgent';
}

export function summarizeLessonSupply(items: LessonSupplyItem[], tomorrowCategory: LessonSupplyCategory | null = null): LessonSupplyRow[] {
  return lessonSupplyCategories.map((category) => {
    const categoryItems = items.filter((item) => item.category === category);
    const newCount = categoryItems.filter((item) => item.state === 'new').length;
    return {
      category,
      total: categoryItems.length,
      newCount,
      started: categoryItems.filter((item) => item.state === 'started').length,
      completed: categoryItems.filter((item) => item.state === 'completed').length,
      needsLessons: newCount < 3,
      status: newCount === 0 && category === tomorrowCategory ? 'urgent' : newCount < 3 ? 'low' : 'healthy',
    };
  });
}

export function buildLessonSupplyPrompt(rows: LessonSupplyRow[]): string {
  const inventory = rows.map((row) => `${row.category}: всего ${row.total}, новых ${row.newCount}, начатых ${row.started}, завершённых ${row.completed}`).join('\n');
  const low = rows.filter((row) => row.needsLessons).map((row) => row.category).join(', ');
  return `Пополнить мои персональные уроки Mentor AI. Текущий запас по разделам:\n${inventory}\n\nРазделы с запасом менее трёх новых уроков: ${low || 'пока нет'}. Проверь актуальный каталог, завершения и результаты упражнений во всех разделах; не считай начатый урок новым. Найди повторяющиеся трудности, отдельно оцени подсказки, повторы и самостоятельные правильные ответы. Сначала выбери основную потребность каждого раздела с малым запасом, затем естественно используй трудные слова или конструкции из других разделов как повторение. Не дублируй недавние примеры и не создавай урок ради количества. Определи размер партии по темпу прохождения и доступному времени, чтобы запас не закончился до следующего пополнения. Перед созданием персональных уроков прочитай .ai/private/README_ENGLISH_LESSON_WORKFLOW.md и выполни его последовательность; сохрани приватные данные вне Git. Объясни, какие наблюдения подтверждают выбранные темы и какие данные отсутствуют.`;
}
