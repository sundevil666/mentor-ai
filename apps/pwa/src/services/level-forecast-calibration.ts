import type { LevelForecastCalibration } from '@mentor-ai/shared';
import { fetchLevelForecastCalibration, saveLevelForecastCalibration } from './api-client';
import { readAuthSession } from './auth';
import { mentorDb } from './indexed-db';

export async function loadForecastCalibration(studentId: string): Promise<LevelForecastCalibration | null> {
  const db = await mentorDb;
  const local = await db.get('level-forecast-calibration', studentId) as LevelForecastCalibration | undefined;
  if (readAuthSession()?.user.id !== studentId || !navigator.onLine) return local ?? null;
  try {
    const remote = await fetchLevelForecastCalibration();
    if (local && (!remote || local.reviewedAt > remote.reviewedAt)) {
      const saved = await saveLevelForecastCalibration(local);
      await db.put('level-forecast-calibration', saved);
      return saved;
    }
    if (remote) await db.put('level-forecast-calibration', remote);
    return remote;
  } catch {
    return local ?? null;
  }
}

export async function storeForecastCalibration(calibration: LevelForecastCalibration): Promise<{ saved: LevelForecastCalibration; synced: boolean }> {
  const db = await mentorDb;
  await db.put('level-forecast-calibration', calibration);
  if (readAuthSession()?.user.id !== calibration.studentId || !navigator.onLine) {
    return { saved: calibration, synced: false };
  }
  try {
    const saved = await saveLevelForecastCalibration(calibration);
    await db.put('level-forecast-calibration', saved);
    return { saved, synced: true };
  } catch {
    return { saved: calibration, synced: false };
  }
}
