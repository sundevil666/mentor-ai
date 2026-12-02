<template>
  <section class="lesson-supply" aria-label="Запас уроков">
    <div class="lesson-supply__heading">
      <div><h2>Запас уроков</h2><p>По доступному каталогу. Начатые показаны отдельно; список обновится после загрузки с сервера.</p></div>
      <q-icon :name="urgentRows.length ? 'notification_important' : lowRows.length ? 'inventory_2' : 'check_circle'" :color="urgentRows.length ? 'negative' : lowRows.length ? 'warning' : 'positive'" size="28px" />
    </div>
    <div class="lesson-supply__grid">
      <div v-for="row in rows" :key="row.category" class="lesson-supply__row" :class="`lesson-supply__row--${row.status}`">
        <strong><q-icon :name="row.status === 'urgent' ? 'error' : row.status === 'low' ? 'warning' : 'check_circle'" /> {{ labels[row.category] }}</strong>
        <div class="lesson-supply__counts">
          <span class="lesson-supply__count lesson-supply__count--new"><q-icon name="fiber_new" /><b>{{ row.newCount }}</b> новых</span>
          <span class="lesson-supply__count lesson-supply__count--started"><q-icon name="play_circle" /><b>{{ row.started }}</b> начато</span>
          <span class="lesson-supply__count lesson-supply__count--completed"><q-icon name="task_alt" /><b>{{ row.completed }}</b> завершено</span>
        </div>
        <div class="lesson-supply__status">
          <q-icon :name="row.status === 'urgent' ? 'error' : row.status === 'low' ? 'warning' : 'check_circle'" />
          <span v-if="row.status === 'urgent'">На завтра по текущему балансу нет нового урока</span>
          <span v-else-if="row.status === 'low'">Запас стоит пополнить</span>
          <span v-else>Запас достаточный</span>
        </div>
      </div>
    </div>
    <div v-if="lowRows.length" class="lesson-supply__alert" role="status">
      <p><strong>{{ urgentRows.length ? 'Срочно нужны новые уроки:' : 'Пора подготовить новые уроки:' }}</strong> {{ lowRows.map((row) => labels[row.category]).join(', ') }}. Завтрашний приоритет рассчитан по текущему балансу и может измениться после практики.</p>
      <q-btn color="primary" no-caps outline label="Скопировать задание для Codex" @click="copyPrompt" />
      <span v-if="copied" aria-live="polite">Задание скопировано</span>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { buildLessonSupplyPrompt, type LessonSupplyCategory, type LessonSupplyRow } from 'src/services/lesson-supply';

const props = defineProps<{ rows: LessonSupplyRow[] }>();
const labels: Record<LessonSupplyCategory, string> = { grammar: 'Grammar', listening: 'Listening', speaking: 'Speaking', vocabulary: 'Vocabulary' };
const lowRows = computed(() => props.rows.filter((row) => row.needsLessons));
const urgentRows = computed(() => props.rows.filter((row) => row.status === 'urgent'));
const copied = ref(false);
async function copyPrompt() {
  try {
    await navigator.clipboard.writeText(buildLessonSupplyPrompt(props.rows));
    copied.value = true;
  } catch { copied.value = false; }
}
</script>

<style scoped>
.lesson-supply { margin: 0 0 20px; padding: 18px; border: 1px solid var(--app-border); border-radius: 20px; background: var(--app-surface); }
.lesson-supply__heading { display: flex; justify-content: space-between; gap: 12px; align-items: start; }
.lesson-supply h2 { margin: 0; font-size: 1.15rem; }
.lesson-supply p { margin: 4px 0 0; color: var(--app-muted-strong); }
.lesson-supply__grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 235px), 1fr)); gap: 9px; margin-top: 14px; }
.lesson-supply__row { display: grid; gap: 9px; padding: 12px; border-radius: 12px; background: color-mix(in srgb, var(--q-primary) 5%, var(--app-surface)); }
.lesson-supply__row--healthy { border: 1px solid color-mix(in srgb, var(--q-positive) 55%, var(--app-border)); background: color-mix(in srgb, var(--q-positive) 10%, var(--app-surface)); }
.lesson-supply__row--low { border: 1px solid color-mix(in srgb, var(--q-warning) 65%, var(--app-border)); background: color-mix(in srgb, var(--q-warning) 17%, var(--app-surface)); }
.lesson-supply__row--urgent { border: 2px solid var(--q-negative); background: color-mix(in srgb, var(--q-negative) 13%, var(--app-surface)); animation: supply-urgent-pulse 1.8s ease-in-out infinite; }
.lesson-supply__row--healthy strong { color: var(--q-positive); }
.lesson-supply__row--low strong { color: color-mix(in srgb, var(--q-warning) 75%, black); }
.lesson-supply__row--urgent strong { color: var(--q-negative); }
.lesson-supply__counts { display: flex; flex-wrap: wrap; gap: 6px; }
.lesson-supply__count { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; padding: 5px 8px; border-radius: 8px; font-size: .82rem; font-weight: 500; background: var(--app-surface); color: var(--app-muted-strong); }
.lesson-supply__count .q-icon { font-size: 1.1rem; }
.lesson-supply__count b { font-size: 1rem; color: var(--app-text); }
.lesson-supply__count--new { background: color-mix(in srgb, var(--q-primary) 13%, var(--app-surface)); }
.lesson-supply__count--new .q-icon { color: var(--q-primary); }
.lesson-supply__count--started { background: color-mix(in srgb, var(--q-warning) 17%, var(--app-surface)); }
.lesson-supply__count--started .q-icon { color: color-mix(in srgb, var(--q-warning) 75%, black); }
.lesson-supply__count--completed { background: color-mix(in srgb, var(--q-positive) 14%, var(--app-surface)); }
.lesson-supply__count--completed .q-icon { color: var(--q-positive); }
.lesson-supply__status { display: flex; align-items: center; gap: 6px; padding: 7px 9px; border-radius: 8px; font-size: .85rem; font-weight: 600; line-height: 1.3; }
.lesson-supply__status .q-icon { flex: none; font-size: 1.15rem; }
.lesson-supply__row--healthy .lesson-supply__status { background: color-mix(in srgb, var(--q-positive) 20%, var(--app-surface)); color: var(--q-positive); }
.lesson-supply__row--low .lesson-supply__status { background: color-mix(in srgb, var(--q-warning) 29%, var(--app-surface)); color: color-mix(in srgb, var(--q-warning) 70%, black); }
.lesson-supply__row--urgent .lesson-supply__status { background: color-mix(in srgb, var(--q-negative) 22%, var(--app-surface)); color: var(--q-negative); }
.lesson-supply__alert { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--app-border); }
.lesson-supply__alert p { flex: 1 1 260px; }
@keyframes supply-urgent-pulse { 50% { box-shadow: 0 0 0 5px color-mix(in srgb, var(--q-negative) 22%, transparent); } }
@media (prefers-reduced-motion: reduce) { .lesson-supply__row--urgent { animation: none; } }
@media (min-width: 1000px) {
  .lesson-supply { margin-bottom: 0; padding: 14px; }
  .lesson-supply__grid { margin-top: 10px; gap: 7px; }
  .lesson-supply__row { padding: 7px 10px; }
  .lesson-supply__alert { margin-top: 10px; padding-top: 8px; }
}
</style>
