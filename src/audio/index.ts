export { AudioEngine, audioEngine } from './AudioEngine.ts';
export type { AudioEngineDependencies } from './AudioEngine.ts';
export {
  detectActionAudio,
  detectStateTransitionAudio,
  extractAudioAmbienceTelemetry,
} from './gameAudioBridge.ts';
export type { AudioTrigger } from './gameAudioBridge.ts';
export {
  ALL_SOUND_EFFECT_IDS,
  AUDIO_STORAGE_KEY,
  DEFAULT_AUDIO_SETTINGS,
  MAX_CONCURRENT_VOICES,
  SFX_COOLDOWN_MS,
} from './types.ts';
export type {
  AudioAmbienceTelemetry,
  AudioSettings,
  PlaySfxOptions,
  SoundEffectId,
} from './types.ts';
