import { openDB } from 'idb';

export const mentorDb = openDB('mentor-ai', 22, {
  upgrade(db, oldVersion) {
    if (!db.objectStoreNames.contains('level-forecast-calibration')) {
      db.createObjectStore('level-forecast-calibration', { keyPath: 'studentId' });
    }
    if (!db.objectStoreNames.contains('book-reading-analytics')) {
      db.createObjectStore('book-reading-analytics', { keyPath: 'id' });
    }

    if (!db.objectStoreNames.contains('lessons')) {
      db.createObjectStore('lessons', { keyPath: 'id' });
    }
    if (!db.objectStoreNames.contains('lesson-upload-outbox')) {
      db.createObjectStore('lesson-upload-outbox', { keyPath: 'id' });
    }

    if (oldVersion > 0 && oldVersion < 3 && db.objectStoreNames.contains('statistics')) {
      db.deleteObjectStore('statistics');
    }

    if (!db.objectStoreNames.contains('statistics')) {
      db.createObjectStore('statistics', { keyPath: 'id' });
    }

    if (!db.objectStoreNames.contains('speech-results')) {
      db.createObjectStore('speech-results', { keyPath: 'id' });
    }

    if (!db.objectStoreNames.contains('sync-queue')) {
      db.createObjectStore('sync-queue', { keyPath: 'id' });
    }

    if (!db.objectStoreNames.contains('student-models')) {
      db.createObjectStore('student-models', { keyPath: 'id' });
    }

    // Store keys distinguish the active session from every locally paused
    // lesson. Each value's `id` remains the learning-session analytics id.
    if (oldVersion > 0 && oldVersion < 9 && db.objectStoreNames.contains('learning-sessions')) {
      db.deleteObjectStore('learning-sessions');
    }

    if (!db.objectStoreNames.contains('learning-sessions')) {
      db.createObjectStore('learning-sessions');
    }

    if (!db.objectStoreNames.contains('concept-evidence')) {
      db.createObjectStore('concept-evidence', { keyPath: 'id' });
    }

    if (!db.objectStoreNames.contains('reading-sources')) {
      db.createObjectStore('reading-sources', { keyPath: 'id' });
    }

    if (!db.objectStoreNames.contains('reading-books')) {
      db.createObjectStore('reading-books', { keyPath: 'id' });
    }

    if (!db.objectStoreNames.contains('reading-chapters')) {
      db.createObjectStore('reading-chapters', { keyPath: 'id' });
    }

    if (!db.objectStoreNames.contains('reading-pages')) {
      db.createObjectStore('reading-pages', { keyPath: 'id' });
    }

    if (!db.objectStoreNames.contains('reading-attempts')) {
      db.createObjectStore('reading-attempts', { keyPath: 'id' });
    }

    if (!db.objectStoreNames.contains('vocabulary-practice-items')) {
      db.createObjectStore('vocabulary-practice-items', { keyPath: 'id' });
    }

    if (!db.objectStoreNames.contains('update-notifications')) {
      db.createObjectStore('update-notifications', { keyPath: 'id' });
    }

    if (!db.objectStoreNames.contains('activity-snapshots')) {
      db.createObjectStore('activity-snapshots', { keyPath: 'id' });
    }

    if (!db.objectStoreNames.contains('auth-sessions')) {
      db.createObjectStore('auth-sessions', { keyPath: 'id' });
    }

    if (!db.objectStoreNames.contains('content-progress')) {
      db.createObjectStore('content-progress', { keyPath: 'id' });
    }

    if (!db.objectStoreNames.contains('content-engagement')) {
      db.createObjectStore('content-engagement', { keyPath: 'id' });
    }

    if (!db.objectStoreNames.contains('application-telemetry')) {
      db.createObjectStore('application-telemetry', { keyPath: 'id' });
    }

    if (!db.objectStoreNames.contains('my-shift-cache')) {
      db.createObjectStore('my-shift-cache', { keyPath: 'id' });
    }

    if (!db.objectStoreNames.contains('learning-activity-outbox')) {
      db.createObjectStore('learning-activity-outbox', { keyPath: 'id' });
    }

    if (!db.objectStoreNames.contains('learning-activity-summary')) {
      db.createObjectStore('learning-activity-summary', { keyPath: 'id' });
    }

    if (!db.objectStoreNames.contains('reading-transcript-outbox')) {
      db.createObjectStore('reading-transcript-outbox', { keyPath: 'id' });
    }

    if (!db.objectStoreNames.contains('movie-learning-reports')) {
      db.createObjectStore('movie-learning-reports', { keyPath: 'id' });
    }

    if (!db.objectStoreNames.contains('movie-chat-messages')) {
      db.createObjectStore('movie-chat-messages', { keyPath: 'id' });
    }
    if (!db.objectStoreNames.contains('movie-chats')) {
      db.createObjectStore('movie-chats', { keyPath: 'id' });
    }
  },
});
