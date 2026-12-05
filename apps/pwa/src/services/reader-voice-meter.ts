export type ReaderVoiceMeter = {
  noiseFloor: number;
  voiceFrames: number;
  voiceHoldMs: number;
  level: number;
  flow: number;
};

export function createReaderVoiceMeter(): ReaderVoiceMeter {
  return { noiseFloor: 0.008, voiceFrames: 0, voiceHoldMs: 0, level: 0, flow: 0 };
}

export function sampleReaderVoice(
  state: ReaderVoiceMeter,
  rms: number,
  voiceBandLevel: number,
  elapsedMs: number,
  calibrating = false,
  suppressed = false,
): { state: ReaderVoiceMeter; hearing: boolean } {
  const elapsed = Math.max(0, Math.min(100, elapsedMs));
  const candidate = !calibrating && !suppressed
    && rms > Math.max(0.014, state.noiseFloor * 2.4)
    && voiceBandLevel > 18;
  const noiseFloor = calibrating || !candidate
    ? state.noiseFloor + (rms - state.noiseFloor) * (calibrating ? 0.3 : 0.04)
    : state.noiseFloor;
  const voiceFrames = candidate ? Math.min(5, state.voiceFrames + 1) : 0;
  const confirmed = voiceFrames >= 2;
  const voiceHoldMs = suppressed ? 0 : confirmed ? 220 : Math.max(0, state.voiceHoldMs - elapsed);
  const hearing = confirmed || voiceHoldMs > 0;
  const targetLevel = confirmed ? Math.min(1, Math.max(0, (rms - noiseFloor) / 0.045)) : 0;
  const smoothingMs = targetLevel > state.level ? 170 : 300;
  const level = state.level + (targetLevel - state.level) * (1 - Math.exp(-elapsed / smoothingMs));
  const flow = Math.max(0, Math.min(1, state.flow + (hearing ? elapsed / 2200 : -elapsed / 900)));
  return { state: { noiseFloor, voiceFrames, voiceHoldMs, level, flow }, hearing };
}
