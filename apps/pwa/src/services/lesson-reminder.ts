import { loadLearningActivityHistory } from './learning-activity';
import { findCurrentMyShiftDay, isMyShiftConnected } from './my-shift';
import { useAppStore } from 'src/stores/app-store';
import { createCurrentActivitySuggestion } from './learning-context';
import type { WorkShift } from '@mentor-ai/shared';

const enabledKey = 'mentor-ai:lesson-reminder-enabled';
const timeKey = 'mentor-ai:lesson-reminder-time';
const shownKey = 'mentor-ai:lesson-reminder-shown';
const snoozeKey = 'mentor-ai:lesson-reminder-snooze';
let reminderCheckInProgress = false;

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

export function snoozeLessonReminder(minutes: 10 | 30) {
  localStorage.setItem(snoozeKey, String(Date.now() + minutes * 60_000));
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
  if (window) {
    const start = new Date(window.startsAt);
    return `${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')}`;
  }
  const shift = createCurrentActivitySuggestion(store.preferredWorkShift, store.activitySnapshots, now, store.myShiftActivity).workShift;
  return reminderTimeForShift(shift);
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
  const time = await lessonReminderTime(now);
  const [hours, minutes] = time.split(':').map(Number);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes) || hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return;
  if (now.getHours() * 60 + now.getMinutes() < hours * 60 + minutes) return;
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const snoozeUntil = Number(localStorage.getItem(snoozeKey) ?? 0);
  if (snoozeUntil > now.getTime()) return;
  if (!snoozeUntil && localStorage.getItem(shownKey) === date) return;
  const events = await loadLearningActivityHistory();
  const start = new Date(now); start.setHours(0, 0, 0, 0);
  if (events.some((event) => event.contentId !== 'historic-device-baseline'
    && event.activeSeconds > 0 && Date.parse(event.endedAt) >= start.getTime()
    && Date.parse(event.endedAt) <= now.getTime())) return;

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
