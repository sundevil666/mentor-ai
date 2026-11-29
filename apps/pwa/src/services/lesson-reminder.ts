import { loadLearningActivityHistory } from './learning-activity';
import { findCurrentMyShiftDay, isMyShiftConnected } from './my-shift';
import { useAppStore } from 'src/stores/app-store';
import { createCurrentActivitySuggestion } from './learning-context';
import type { WorkShift } from '@mentor-ai/shared';

const enabledKey = 'mentor-ai:lesson-reminder-enabled';
const timeKey = 'mentor-ai:lesson-reminder-time';
const shownKey = 'mentor-ai:lesson-reminder-shown';
const snoozeKey = 'mentor-ai:lesson-reminder-snooze';
const habitsKey = 'mentor-ai:lesson-reminder-habits';
let reminderCheckInProgress = false;
type Habit = { date: string; shift: WorkShift; startedMinutes?: number; snoozedMinutes: number };

export function lessonReminderSettings() {
  return {
    enabled: localStorage.getItem(enabledKey) === 'true',
  };
}

export function saveLessonReminderSettings(enabled: boolean) {
  localStorage.setItem(enabledKey, String(enabled));
  localStorage.removeItem(timeKey);
  window.dispatchEvent(new Event('mentor-ai:lesson-reminder-settings-changed'));
}

export async function snoozeLessonReminder(minutes: 10 | 30) {
  localStorage.setItem(snoozeKey, String(Date.now() + minutes * 60_000));
  const store = useAppStore();
  if (!store.isHydrated) await store.hydrate();
  const now = new Date();
  const shift = createCurrentActivitySuggestion(store.preferredWorkShift, store.activitySnapshots, now, store.myShiftActivity).workShift;
  updateHabit(localDateKey(now), shift, { snoozedMinutes: minutes });
}

export function reminderTimeForShift(shift: WorkShift): string {
  return { first: '17:00', second: '10:00', third: '17:00', off: '18:00', unknown: '19:00' }[shift];
}

export async function lessonReminderTime(now = new Date()): Promise<string> {
  const store = useAppStore();
  if (!store.isHydrated) await store.hydrate();
  const day = isMyShiftConnected() ? findCurrentMyShiftDay(store.myShiftActivity, now) : null;
  const window = day?.recommendedLearningWindows
    .filter((item) => Date.parse(item.startsAt) >= new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime())
    .sort((left, right) => right.priority - left.priority)[0];
  const shift = createCurrentActivitySuggestion(store.preferredWorkShift, store.activitySnapshots, now, store.myShiftActivity).workShift;
  let baseTime: string;
  if (window) {
    const start = new Date(window.startsAt);
    baseTime = `${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')}`;
  } else {
    baseTime = reminderTimeForShift(shift);
  }
  const [hours, minutes] = baseTime.split(':').map(Number);
  const baseMinutes = hours! * 60 + minutes!;
  const adjusted = Math.max(0, Math.min(1439, baseMinutes + habitAdjustment(shift, baseMinutes, now)));
  return `${String(Math.floor(adjusted / 60)).padStart(2, '0')}:${String(adjusted % 60).padStart(2, '0')}`;
}

function localDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function readHabits(): Habit[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(habitsKey) ?? '[]');
    return Array.isArray(value) ? value.filter((item): item is Habit =>
      typeof item?.date === 'string' && typeof item?.shift === 'string' && typeof item?.snoozedMinutes === 'number') : [];
  } catch { return []; }
}

function updateHabit(date: string, shift: WorkShift, update: { startedMinutes?: number; snoozedMinutes?: number }) {
  const habits = readHabits();
  const existing = habits.find((item) => item.date === date && item.shift === shift);
  if (existing) {
    if (update.startedMinutes !== undefined) existing.startedMinutes = Math.min(existing.startedMinutes ?? 1439, update.startedMinutes);
    existing.snoozedMinutes = Math.min(120, existing.snoozedMinutes + (update.snoozedMinutes ?? 0));
  } else habits.push({ date, shift, ...update, snoozedMinutes: update.snoozedMinutes ?? 0 });
  localStorage.setItem(habitsKey, JSON.stringify(habits.slice(-90)));
}

function habitAdjustment(shift: WorkShift, baseMinutes: number, now: Date): number {
  const cutoff = new Date(now); cutoff.setDate(cutoff.getDate() - 30);
  const habits = readHabits().filter((item) => item.shift === shift && item.date < localDateKey(now) && item.date >= localDateKey(cutoff)).slice(-14);
  const starts = habits.map((item) => item.startedMinutes).filter((value): value is number => value !== undefined).sort((a, b) => a - b);
  const medianStart = starts.length >= 3 ? starts[Math.floor(starts.length / 2)]! : baseMinutes;
  const practiceShift = Math.max(-45, Math.min(45, Math.round((medianStart - baseMinutes) / 3 / 5) * 5));
  const snoozeShift = Math.min(30, Math.round(habits.reduce((sum, item) => sum + item.snoozedMinutes, 0) / Math.max(3, habits.length) / 5) * 5);
  return Math.max(-45, Math.min(60, practiceShift + snoozeShift));
}

export async function checkLessonReminder(now = new Date()) {
  if (reminderCheckInProgress) return;
  reminderCheckInProgress = true;
  try {
    await performLessonReminderCheck(now);
  } finally {
    reminderCheckInProgress = false;
  }
}

async function performLessonReminderCheck(now: Date) {
  const { enabled } = lessonReminderSettings();
  if (!enabled || !('Notification' in window) || Notification.permission !== 'granted') return;
  const date = localDateKey(now);
  const events = await loadLearningActivityHistory();
  const start = new Date(now); start.setHours(0, 0, 0, 0);
  const todayEvents = events.filter((event) => event.contentId !== 'historic-device-baseline'
    && event.activeSeconds > 0 && Date.parse(event.endedAt) >= start.getTime()
    && Date.parse(event.endedAt) <= now.getTime());
  if (todayEvents.length) {
    const store = useAppStore();
    if (!store.isHydrated) await store.hydrate();
    const shift = createCurrentActivitySuggestion(store.preferredWorkShift, store.activitySnapshots, now, store.myShiftActivity).workShift;
    const firstStart = Math.min(...todayEvents.map((event) => Date.parse(event.startedAt)).filter(Number.isFinite));
    if (Number.isFinite(firstStart)) {
      const first = new Date(Math.max(start.getTime(), firstStart));
      updateHabit(date, shift, { startedMinutes: first.getHours() * 60 + first.getMinutes() });
    }
    return;
  }
  const time = await lessonReminderTime(now);
  const [hours, minutes] = time.split(':').map(Number);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes) || hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return;
  if (now.getHours() * 60 + now.getMinutes() < hours * 60 + minutes) return;
  const snoozeUntil = Number(localStorage.getItem(snoozeKey) ?? 0);
  if (snoozeUntil > now.getTime()) return;
  if (!snoozeUntil && localStorage.getItem(shownKey) === date) return;

  const registration = await navigator.serviceWorker?.getRegistration();
  const options: NotificationOptions & { actions: Array<{ action: string; title: string }> } = {
    body: 'Сегодня ещё нет записанного занятия. Открой Mentor AI и сделай короткую практику.',
    icon: '/icons/icon-192x192.png',
    tag: `mentor-ai-lesson-${date}`,
    requireInteraction: true,
    actions: [
      { action: 'snooze-10', title: 'Через 10 минут' },
      { action: 'snooze-30', title: 'Через 30 минут' },
    ],
  };
  if (registration) await registration.showNotification('Пора позаниматься английским', options);
  else new Notification('Пора позаниматься английским', options);
  localStorage.setItem(shownKey, date);
  localStorage.removeItem(snoozeKey);
}
