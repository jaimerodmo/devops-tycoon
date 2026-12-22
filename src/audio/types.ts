import type { OverclockTier } from '../data/index.ts';

/**
 * Canonical 14 procedural Web Audio SFX identifiers (04-ART-AUDIO-BIBLE.md §2.3).
 */
export type SoundEffectId =
  | 'ui_click'
  | 'ui_blocked'
  | 'power_toggle_on'
  | 'power_toggle_off'
  | 'overclock_step'
  | 'ssh_key'
  | 'ssh_ok'
  | 'ssh_error'
  | 'breaker_trip'
  | 'breaker_reset'
  | 'alarm_incident'
  | 'door_bell'
  | 'door_slide'
  | 'newspaper_rustle'
  | 'milestone_chime'
  | 'runbook_trigger'
  | 'crew_hire'
  | 'postmortem_complete';

/**
 * Persistent user audio preferences stored in localStorage (`devops_tycoon_audio_v1`).
 */
export interface AudioSettings {
  readonly muted: boolean;
  readonly masterVolume: number;
  readonly sfxVolume: number;
  readonly ambienceVolume: number;
  readonly musicVolume: number;
  readonly musicEnabled: boolean;
  readonly hapticsEnabled: boolean;
}

/**
 * Lightweight telemetry snapshot driving continuous procedural room ambience and Lo-Fi Ops music.
 */
export interface AudioAmbienceTelemetry {
  readonly poweredComputeCount: number;
  readonly avgCpuLoadRatio: number;
  readonly temperatureC: number;
  readonly acTurboActive: boolean;
  readonly maxOverclockTier: OverclockTier;
  readonly powerOverloadActive: boolean;
  readonly isBreakerTripped: boolean;
  readonly isPaused: boolean;
  readonly activeIncidentCount?: number;
}

export interface PlaySfxOptions {
  /** Optional Overclock tier (0..2) to pitch-step `overclock_step` triad. */
  readonly overclockTier?: OverclockTier;
}

export const AUDIO_STORAGE_KEY = 'devops_tycoon_audio_v1';
export const MAX_CONCURRENT_VOICES = 8;

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  muted: false,
  masterVolume: 0.7,
  sfxVolume: 0.85,
  ambienceVolume: 0.55,
  musicVolume: 0.38,
  musicEnabled: true,
  hapticsEnabled: true,
} as const;

export const ALL_SOUND_EFFECT_IDS: readonly SoundEffectId[] = [
  'ui_click',
  'ui_blocked',
  'power_toggle_on',
  'power_toggle_off',
  'overclock_step',
  'ssh_key',
  'ssh_ok',
  'ssh_error',
  'breaker_trip',
  'breaker_reset',
  'alarm_incident',
  'door_bell',
  'door_slide',
  'newspaper_rustle',
  'milestone_chime',
  'runbook_trigger',
  'crew_hire',
  'postmortem_complete',
] as const;

export const SFX_COOLDOWN_MS: Readonly<Record<SoundEffectId, number>> = {
  ui_click: 30,
  ui_blocked: 100,
  power_toggle_on: 80,
  power_toggle_off: 80,
  overclock_step: 60,
  ssh_key: 35,
  ssh_ok: 100,
  ssh_error: 120,
  breaker_trip: 500,
  breaker_reset: 300,
  alarm_incident: 1200,
  door_bell: 400,
  door_slide: 300,
  newspaper_rustle: 200,
  milestone_chime: 500,
  runbook_trigger: 350,
  crew_hire: 300,
  postmortem_complete: 300,
} as const;
