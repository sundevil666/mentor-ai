import { loadLearningActivityHistory } from './learning-activity';

const enabledKey = 'mentor-ai:lesson-reminder-enabled';
const timeKey = 'mentor-ai:lesson-reminder-time';
const shownKey = 'mentor-ai:lesson-reminder-shown';
let reminderCheckInProgress = false;

export function lessonReminderSettings() {
  return {
    enabled: localStorage.getItem(enabledKey) === 'true',
    time: localStorage.getItem(timeKey) ?? '19:00',
  };
}

export function saveLessonReminderSettings(enabled: boolean, time: string) {
  localStorage.setItem(enabledKey, String(enabled));
  localStorage.setItem(timeKey, time);
  window.dispatchEvent(new Event('mentor-ai:lesson-reminder-settings-changed'));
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
  const { enabled, time } = lessonReminderSettings();
  if (!enabled || !('Notification' in window) || Notification.permission !== 'granted') return;
  const [hours, minutes] = time.split(':').map(Number);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes) || hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return;
  if (now.getHours() * 60 + now.getMinutes() < hours * 60 + minutes) return;
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  if (localStorage.getItem(shownKey) === date) return;
  const events = await loadLearningActivityHistory();
  const start = new Date(now); start.setHours(0, 0, 0, 0);
  if (events.some((event) => event.contentId !== 'historic-device-baseline'
    && event.activeSeconds > 0 && Date.parse(event.endedAt) >= start.getTime()
    && Date.parse(event.endedAt) <= now.getTime())) return;

  const registration = await navigator.serviceWorker?.getRegistration();
  const options: NotificationOptions = {
    body: 'Сегодня ещё нет записанного занятия. Открой Mentor AI и сделай короткую практику.',
    icon: '/icons/icon-192x192.png',
    tag: `mentor-ai-lesson-${date}`,
    requireInteraction: true,
  };
  if (registration) await registration.showNotification('Пора позаниматься английским', options);
  else new Notification('Пора позаниматься английским', options);
  localStorage.setItem(shownKey, date);
}
