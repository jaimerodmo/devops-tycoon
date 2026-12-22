import {
  AUDIO_STORAGE_KEY,
  DEFAULT_AUDIO_SETTINGS,
  MAX_CONCURRENT_VOICES,
  SFX_COOLDOWN_MS,
} from './types.ts';
import type {
  AudioAmbienceTelemetry,
  AudioSettings,
  PlaySfxOptions,
  SoundEffectId,
} from './types.ts';

type AudioContextCtor = new () => AudioContext;

export interface AudioEngineDependencies {
  readonly createAudioContext?: () => AudioContext | null;
  readonly storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  readonly now?: () => number;
  readonly vibrate?: (pattern: number | number[]) => boolean;
}

function clampUnit(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(1, value));
}

function getDefaultAudioContextCtor(): AudioContextCtor | null {
  if (typeof globalThis === 'undefined') return null;
  const g = globalThis as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return g.AudioContext ?? g.webkitAudioContext ?? null;
}

function getDefaultStorage(): Pick<Storage, 'getItem' | 'setItem'> | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
      return globalThis.localStorage;
    }
  } catch {
    // Private browsing or blocked storage
  }
  return null;
}

function readStoredSettings(
  storage: Pick<Storage, 'getItem' | 'setItem'> | null,
): AudioSettings {
  if (!storage) return { ...DEFAULT_AUDIO_SETTINGS };
  try {
    const raw = storage.getItem(AUDIO_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AUDIO_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AudioSettings>;
    return {
      muted:
        typeof parsed.muted === 'boolean'
          ? parsed.muted
          : DEFAULT_AUDIO_SETTINGS.muted,
      masterVolume: clampUnit(
        typeof parsed.masterVolume === 'number'
          ? parsed.masterVolume
          : DEFAULT_AUDIO_SETTINGS.masterVolume,
        DEFAULT_AUDIO_SETTINGS.masterVolume,
      ),
      sfxVolume: clampUnit(
        typeof parsed.sfxVolume === 'number'
          ? parsed.sfxVolume
          : DEFAULT_AUDIO_SETTINGS.sfxVolume,
        DEFAULT_AUDIO_SETTINGS.sfxVolume,
      ),
      ambienceVolume: clampUnit(
        typeof parsed.ambienceVolume === 'number'
          ? parsed.ambienceVolume
          : DEFAULT_AUDIO_SETTINGS.ambienceVolume,
        DEFAULT_AUDIO_SETTINGS.ambienceVolume,
      ),
      musicVolume: clampUnit(
        typeof parsed.musicVolume === 'number'
          ? parsed.musicVolume
          : DEFAULT_AUDIO_SETTINGS.musicVolume,
        DEFAULT_AUDIO_SETTINGS.musicVolume,
      ),
      musicEnabled:
        typeof parsed.musicEnabled === 'boolean'
          ? parsed.musicEnabled
          : DEFAULT_AUDIO_SETTINGS.musicEnabled,
      hapticsEnabled:
        typeof parsed.hapticsEnabled === 'boolean'
          ? parsed.hapticsEnabled
          : DEFAULT_AUDIO_SETTINGS.hapticsEnabled,
    };
  } catch {
    return { ...DEFAULT_AUDIO_SETTINGS };
  }
}

/**
 * 100% Procedural Web Audio API synthesizer for DevOps Tycoon (0 KB external audio assets).
 *
 * Mobile-safe lifecycle invariants:
 * - Never instantiates AudioContext before explicit `unlock()` after user gesture.
 * - Gracefully degrades to silent no-op in headless Node/Vitest or unsupported browsers.
 * - Suspends automatically when tab goes hidden (`setPageVisible(false)`).
 * - Strict cap of <= 8 concurrent SFX voices (`MAX_CONCURRENT_VOICES`) + per-SFX cooldowns.
 * - Routes `[Ambience Bus] + [Music Bus] + [SFX Bus] -> DynamicsCompressorNode -> MasterGain -> destination`.
 */
export class AudioEngine {
  private readonly createCtxFn: () => AudioContext | null;
  private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null;
  private readonly nowFn: () => number;
  private readonly vibrateFn: ((pattern: number | number[]) => boolean) | null;

  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private sfxBus: GainNode | null = null;
  private ambienceBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;

  // Continuous ambience synthesis nodes
  private humOscA: OscillatorNode | null = null;
  private humOscB: OscillatorNode | null = null;
  private humFilter: BiquadFilterNode | null = null;
  private humGain: GainNode | null = null;

  private airSource: AudioBufferSourceNode | null = null;
  private airFilter: BiquadFilterNode | null = null;
  private airGain: GainNode | null = null;

  private ocWhineFilter: BiquadFilterNode | null = null;
  private ocWhineGain: GainNode | null = null;

  private overloadOsc: OscillatorNode | null = null;
  private overloadLfo: OscillatorNode | null = null;
  private overloadLfoGain: GainNode | null = null;
  private overloadGain: GainNode | null = null;

  private noiseBuffer: AudioBuffer | null = null;
  private relayTimerId: number | null = null;
  private musicTimerId: number | null = null;
  private musicStepIndex = 0;
  private modalDucked = false;

  private settings: AudioSettings;
  private lastTelemetry: AudioAmbienceTelemetry | null = null;
  private pageVisible = true;
  private disposed = false;

  private activeVoices = 0;
  private readonly lastPlayedAt = new Map<SoundEffectId, number>();
  private readonly listeners = new Set<(settings: AudioSettings) => void>();
  private rngStep = 13;

  constructor(deps: AudioEngineDependencies = {}) {
    this.createCtxFn =
      deps.createAudioContext ??
      (() => {
        const Ctor = getDefaultAudioContextCtor();
        if (!Ctor) return null;
        try {
          return new Ctor();
        } catch {
          return null;
        }
      });
    this.storage =
      deps.storage !== undefined ? deps.storage : getDefaultStorage();
    this.nowFn = deps.now ?? (() => Date.now());
    this.vibrateFn =
      deps.vibrate !== undefined
        ? deps.vibrate
        : typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function'
          ? (pattern) => navigator.vibrate(pattern)
          : null;
    this.settings = readStoredSettings(this.storage);
  }

  public isUnlocked(): boolean {
    return this.ctx !== null && !this.disposed;
  }

  public getActiveVoiceCount(): number {
    return this.activeVoices;
  }

  public isModalDucked(): boolean {
    return this.modalDucked;
  }

  public isLoFiLoopRunning(): boolean {
    return this.musicTimerId !== null;
  }

  public getSettings(): AudioSettings {
    return this.settings;
  }

  public subscribeSettings(
    listener: (settings: AudioSettings) => void,
  ): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public setModalDucking(ducked: boolean): void {
    this.modalDucked = Boolean(ducked);
    this.applyBusVolumes();
  }

  public triggerHaptic(pattern: number | number[]): boolean {
    if (
      this.disposed ||
      this.settings.muted ||
      !this.settings.hapticsEnabled ||
      !this.vibrateFn
    ) {
      return false;
    }
    try {
      return Boolean(this.vibrateFn(pattern));
    } catch {
      return false;
    }
  }

  public updateSettings(patch: Partial<AudioSettings>): AudioSettings {
    const next: AudioSettings = {
      muted: patch.muted !== undefined ? Boolean(patch.muted) : this.settings.muted,
      masterVolume:
        patch.masterVolume !== undefined
          ? clampUnit(patch.masterVolume, this.settings.masterVolume)
          : this.settings.masterVolume,
      sfxVolume:
        patch.sfxVolume !== undefined
          ? clampUnit(patch.sfxVolume, this.settings.sfxVolume)
          : this.settings.sfxVolume,
      ambienceVolume:
        patch.ambienceVolume !== undefined
          ? clampUnit(patch.ambienceVolume, this.settings.ambienceVolume)
          : this.settings.ambienceVolume,
      musicVolume:
        patch.musicVolume !== undefined
          ? clampUnit(patch.musicVolume, this.settings.musicVolume)
          : this.settings.musicVolume,
      musicEnabled:
        patch.musicEnabled !== undefined
          ? Boolean(patch.musicEnabled)
          : this.settings.musicEnabled,
      hapticsEnabled:
        patch.hapticsEnabled !== undefined
          ? Boolean(patch.hapticsEnabled)
          : this.settings.hapticsEnabled,
    };
    this.settings = next;
    this.persistSettings(next);
    this.applyBusVolumes();

    if (this.ctx) {
      if (next.muted || !this.pageVisible) {
        this.stopEmergencyRelayLoop();
        this.stopLoFiLoop();
        void this.safeSuspend();
      } else {
        void this.safeResume();
        if (!next.musicEnabled) {
          this.stopLoFiLoop();
        } else if (this.lastTelemetry) {
          this.applyAmbience(this.lastTelemetry);
        }
      }
    }

    for (const listener of this.listeners) {
      listener(next);
    }
    return next;
  }

  public toggleMute(): AudioSettings {
    return this.updateSettings({ muted: !this.settings.muted });
  }

  /**
   * Must be called inside a user gesture handler (`pointerdown` / `keydown`).
   * Lazily initializes the Web Audio graph and starts the continuous room soundscape.
   */
  public unlock(): boolean {
    if (this.disposed) return false;
    if (!this.ctx) {
      const created = this.createCtxFn();
      if (!created) return false;
      this.ctx = created;
      this.buildGraph(created);
      if (this.lastTelemetry) {
        this.applyAmbience(this.lastTelemetry);
      }
    }
    if (!this.settings.muted && this.pageVisible) {
      void this.safeResume();
    }
    return true;
  }

  /**
   * Suspends AudioContext when the page moves to background and resumes cleanly on return.
   */
  public setPageVisible(visible: boolean): void {
    this.pageVisible = visible;
    if (!this.ctx || this.disposed) return;
    if (!visible) {
      this.stopEmergencyRelayLoop();
      this.stopLoFiLoop();
      void this.safeSuspend();
    } else {
      if (!this.settings.muted) {
        void this.safeResume();
      }
      if (this.lastTelemetry) {
        this.applyAmbience(this.lastTelemetry);
      }
    }
  }

  /**
   * Smoothly modulates room hum, airflow turbines, OC resonance, and overload/blackout ambience.
   */
  public updateAmbience(telemetry: AudioAmbienceTelemetry): void {
    this.lastTelemetry = telemetry;
    if (!this.ctx || this.disposed) return;
    this.applyAmbience(telemetry);
  }

  /**
   * Synthesizes a procedural SFX while enforcing mute state, per-SFX cooldowns, and <= 8 voices.
   */
  public playSfx(id: SoundEffectId, options?: PlaySfxOptions): boolean {
    if (this.disposed || this.settings.muted || !this.pageVisible) {
      return false;
    }
    const ctx = this.ctx;
    const sfxBus = this.sfxBus;
    if (!ctx || !sfxBus) {
      return false;
    }

    const nowMs = this.nowFn();
    const minCooldown = SFX_COOLDOWN_MS[id];
    const prevMs = this.lastPlayedAt.get(id) ?? -Infinity;
    if (nowMs - prevMs < minCooldown) {
      return false;
    }
    if (this.activeVoices >= MAX_CONCURRENT_VOICES) {
      return false;
    }

    this.lastPlayedAt.set(id, nowMs);
    const t0 = ctx.currentTime;

    switch (id) {
      case 'ui_click':
        this.synthUiClick(ctx, sfxBus, t0);
        break;
      case 'ui_blocked':
        this.synthUiBlocked(ctx, sfxBus, t0);
        break;
      case 'power_toggle_on':
        this.synthPowerToggle(ctx, sfxBus, t0, true);
        this.triggerHaptic(18);
        break;
      case 'power_toggle_off':
        this.synthPowerToggle(ctx, sfxBus, t0, false);
        this.triggerHaptic(14);
        break;
      case 'overclock_step':
        this.synthOverclockStep(ctx, sfxBus, t0, options?.overclockTier ?? 1);
        this.triggerHaptic(16);
        break;
      case 'ssh_key':
        this.synthSshKey(ctx, sfxBus, t0);
        break;
      case 'ssh_ok':
        this.synthDualTone(ctx, sfxBus, t0, 523.25, 783.99, 0.065, 0.14, 'triangle', 0.16);
        break;
      case 'ssh_error':
        this.synthErrorBuzz(ctx, sfxBus, t0);
        break;
      case 'breaker_trip':
        this.synthBreakerTrip(ctx, sfxBus, t0);
        this.triggerHaptic([45, 30, 60]);
        break;
      case 'breaker_reset':
        this.synthBreakerReset(ctx, sfxBus, t0);
        this.triggerHaptic(32);
        break;
      case 'alarm_incident':
        this.synthDualTone(ctx, sfxBus, t0, 880, 660, 0.09, 0.22, 'sine', 0.14);
        break;
      case 'door_bell':
        this.synthDualTone(ctx, sfxBus, t0, 659.25, 523.25, 0.11, 0.34, 'sine', 0.18);
        break;
      case 'door_slide':
        this.synthDoorSlide(ctx, sfxBus, t0);
        break;
      case 'newspaper_rustle':
        this.synthNewspaperRustle(ctx, sfxBus, t0);
        break;
      case 'milestone_chime':
        this.synthMilestoneChime(ctx, sfxBus, t0);
        this.triggerHaptic([20, 40, 28]);
        break;
      case 'runbook_trigger':
        this.synthRunbookTrigger(ctx, sfxBus, t0);
        break;
      case 'crew_hire':
        this.synthCrewHire(ctx, sfxBus, t0);
        this.triggerHaptic([16, 25, 22]);
        break;
      case 'postmortem_complete':
        this.synthPostmortemComplete(ctx, sfxBus, t0);
        this.triggerHaptic(22);
        break;
    }
    return true;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopEmergencyRelayLoop();
    this.stopLoFiLoop();
    const stopSafe = (node: { stop?: () => void; disconnect?: () => void } | null) => {
      if (!node) return;
      try {
        node.stop?.();
      } catch {
        // Ignore already-stopped nodes
      }
      try {
        node.disconnect?.();
      } catch {
        // Ignore disconnect errors
      }
    };
    stopSafe(this.humOscA);
    stopSafe(this.humOscB);
    stopSafe(this.airSource);
    stopSafe(this.overloadOsc);
    stopSafe(this.overloadLfo);
    if (this.ctx) {
      try {
        void this.ctx.close();
      } catch {
        // Ignore close errors
      }
      this.ctx = null;
    }
    this.masterGain = null;
    this.compressor = null;
    this.sfxBus = null;
    this.ambienceBus = null;
    this.musicBus = null;
    this.musicFilter = null;
    this.activeVoices = 0;
  }

  private buildGraph(ctx: AudioContext): void {
    this.masterGain = ctx.createGain();
    this.compressor = ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -16;
    this.compressor.knee.value = 18;
    this.compressor.ratio.value = 4;
    this.compressor.attack.value = 0.004;
    this.compressor.release.value = 0.12;

    this.sfxBus = ctx.createGain();
    this.ambienceBus = ctx.createGain();
    this.musicBus = ctx.createGain();
    this.musicFilter = ctx.createBiquadFilter();
    this.musicFilter.type = 'lowpass';
    this.musicFilter.frequency.value = 2400;
    this.musicFilter.Q.value = 0.6;

    this.sfxBus.connect(this.compressor);
    this.ambienceBus.connect(this.compressor);
    this.musicBus.connect(this.musicFilter);
    this.musicFilter.connect(this.compressor);
    this.compressor.connect(this.masterGain);
    this.masterGain.connect(ctx.destination);

    // Reusable 2-second procedural pink-ish noise buffer (single allocation!)
    this.noiseBuffer = this.createPinkNoiseBuffer(ctx);

    // 1. Server Room Hum: 2 slightly detuned oscillators (100Hz + 201.5Hz) -> 280Hz LP
    this.humFilter = ctx.createBiquadFilter();
    this.humFilter.type = 'lowpass';
    this.humFilter.frequency.value = 280;
    this.humFilter.Q.value = 0.8;

    this.humGain = ctx.createGain();
    this.humGain.gain.value = 0.0001;

    this.humOscA = ctx.createOscillator();
    this.humOscA.type = 'triangle';
    this.humOscA.frequency.value = 100;

    this.humOscB = ctx.createOscillator();
    this.humOscB.type = 'sine';
    this.humOscB.frequency.value = 201.5;

    this.humOscA.connect(this.humFilter);
    this.humOscB.connect(this.humFilter);
    this.humFilter.connect(this.humGain);
    this.humGain.connect(this.ambienceBus);
    this.humOscA.start();
    this.humOscB.start();

    // 2. Airflow / Cooling Fans + OC Tier 2 subtle turbine whine
    this.airSource = ctx.createBufferSource();
    this.airSource.buffer = this.noiseBuffer;
    this.airSource.loop = true;

    this.airFilter = ctx.createBiquadFilter();
    this.airFilter.type = 'bandpass';
    this.airFilter.frequency.value = 320;
    this.airFilter.Q.value = 1.1;

    this.airGain = ctx.createGain();
    this.airGain.gain.value = 0.0001;

    this.ocWhineFilter = ctx.createBiquadFilter();
    this.ocWhineFilter.type = 'bandpass';
    this.ocWhineFilter.frequency.value = 1400;
    this.ocWhineFilter.Q.value = 6.5;

    this.ocWhineGain = ctx.createGain();
    this.ocWhineGain.gain.value = 0.0001;

    this.airSource.connect(this.airFilter);
    this.airFilter.connect(this.airGain);
    this.airGain.connect(this.ambienceBus);

    this.airSource.connect(this.ocWhineFilter);
    this.ocWhineFilter.connect(this.ocWhineGain);
    this.ocWhineGain.connect(this.ambienceBus);
    this.airSource.start();

    // 3. Electrical Overload 60Hz modulated buzz
    this.overloadOsc = ctx.createOscillator();
    this.overloadOsc.type = 'sawtooth';
    this.overloadOsc.frequency.value = 60;

    const overloadLp = ctx.createBiquadFilter();
    overloadLp.type = 'lowpass';
    overloadLp.frequency.value = 210;

    this.overloadGain = ctx.createGain();
    this.overloadGain.gain.value = 0;

    this.overloadLfo = ctx.createOscillator();
    this.overloadLfo.type = 'sine';
    this.overloadLfo.frequency.value = 6.5;
    this.overloadLfoGain = ctx.createGain();
    this.overloadLfoGain.gain.value = 0.025;

    this.overloadOsc.connect(overloadLp);
    overloadLp.connect(this.overloadGain);
    this.overloadGain.connect(this.ambienceBus);
    this.overloadLfo.connect(this.overloadLfoGain);
    this.overloadLfoGain.connect(this.overloadGain.gain);

    this.overloadOsc.start();
    this.overloadLfo.start();

    this.applyBusVolumes();
  }

  private createPinkNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const sampleRate = Math.max(8000, ctx.sampleRate || 44100);
    const length = Math.min(sampleRate * 2, 88200);
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const channel = buffer.getChannelData(0);
    // Paul Kellet pink-noise approximation using deterministic PRNG
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = this.nextRand() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      channel[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.09;
      b6 = white * 0.115926;
    }
    return buffer;
  }

  private applyBusVolumes(): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || !this.sfxBus || !this.ambienceBus) return;
    const t = ctx.currentTime;
    const masterTarget = this.settings.muted ? 0 : this.settings.masterVolume;
    this.masterGain.gain.setTargetAtTime(masterTarget, t, 0.04);
    this.sfxBus.gain.setTargetAtTime(this.settings.sfxVolume, t, 0.04);
    this.ambienceBus.gain.setTargetAtTime(this.settings.ambienceVolume, t, 0.08);
    if (this.musicBus) {
      const duckMult = this.modalDucked ? 0.42 : 1.0;
      const musicTarget =
        !this.settings.musicEnabled || this.settings.muted
          ? 0
          : this.settings.musicVolume * duckMult;
      this.musicBus.gain.setTargetAtTime(musicTarget, t, 0.12);
    }
    if (this.musicFilter) {
      const cutoff = this.modalDucked ? 720 : 2400;
      this.musicFilter.frequency.setTargetAtTime(cutoff, t, 0.15);
    }
  }

  private applyAmbience(tel: AudioAmbienceTelemetry): void {
    const ctx = this.ctx;
    if (
      !ctx ||
      !this.humGain ||
      !this.airFilter ||
      !this.airGain ||
      !this.ocWhineGain ||
      !this.overloadGain
    ) {
      return;
    }
    const t = ctx.currentTime;
    const tau = 0.25;
    // Attenuate -12 dB (~0.25x) when paused
    const pauseMult = tel.isPaused ? 0.25 : 1.0;

    if (tel.isBreakerTripped) {
      this.humGain.gain.setTargetAtTime(0.0001, t, 0.18);
      this.airGain.gain.setTargetAtTime(0.004 * pauseMult, t, 0.2);
      this.ocWhineGain.gain.setTargetAtTime(0.0001, t, 0.12);
      this.overloadGain.gain.setTargetAtTime(0, t, 0.12);
      this.stopLoFiLoop();
      if (tel.isPaused) {
        this.stopEmergencyRelayLoop();
      } else {
        this.startEmergencyRelayLoop();
      }
      return;
    }

    this.stopEmergencyRelayLoop();
    if (
      !tel.isPaused &&
      this.pageVisible &&
      !this.settings.muted &&
      this.settings.musicEnabled
    ) {
      this.startLoFiLoop();
    } else {
      this.stopLoFiLoop();
    }

    const serverFactor = Math.min(1, tel.poweredComputeCount / 8);
    const loadFactor = clampUnit(tel.avgCpuLoadRatio, 0);
    const humLevel =
      tel.poweredComputeCount > 0
        ? (0.032 + serverFactor * 0.045 + loadFactor * 0.038) * pauseMult
        : 0.006 * pauseMult;
    this.humGain.gain.setTargetAtTime(humLevel, t, tau);

    const tempNorm = clampUnit((tel.temperatureC - 20) / 24, 0);
    const ocBoost = tel.maxOverclockTier === 2 ? 0.35 : tel.maxOverclockTier === 1 ? 0.15 : 0;
    const turboBoost = tel.acTurboActive ? 0.3 : 0;
    const airFreq = 280 + Math.min(1, tempNorm * 0.72 + ocBoost + turboBoost) * 670;
    const airLevel =
      (0.025 + tempNorm * 0.055 + (tel.acTurboActive ? 0.035 : 0)) * pauseMult;

    this.airFilter.frequency.setTargetAtTime(airFreq, t, tau);
    this.airGain.gain.setTargetAtTime(airLevel, t, tau);

    const ocWhineLevel =
      tel.maxOverclockTier === 2 && tel.poweredComputeCount > 0
        ? 0.022 * pauseMult
        : 0.0001;
    this.ocWhineGain.gain.setTargetAtTime(ocWhineLevel, t, tau);

    const overloadLevel = tel.powerOverloadActive ? 0.042 * pauseMult : 0;
    this.overloadGain.gain.setTargetAtTime(overloadLevel, t, 0.14);
  }

  private startLoFiLoop(): void {
    if (this.musicTimerId !== null || typeof window === 'undefined') return;
    // Play a gentle Lo-Fi Ops chord beat every 1.9s (~63 BPM half-bar feel)
    this.musicTimerId = window.setInterval(() => {
      this.playLoFiStep();
    }, 1900);
  }

  private stopLoFiLoop(): void {
    if (this.musicTimerId !== null && typeof window !== 'undefined') {
      window.clearInterval(this.musicTimerId);
      this.musicTimerId = null;
    }
    if (this.ctx && this.musicBus) {
      this.musicBus.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
    }
  }

  /**
   * Plays one warm electric-piano chord step of the adaptive "Lo-Fi Ops" progression
   * (Cmaj9 -> Am9 -> Fmaj9 -> G6/9). Strictly reserves 2 voices for UI/alert SFX.
   */
  public playLoFiStep(): boolean {
    if (
      this.disposed ||
      this.settings.muted ||
      !this.settings.musicEnabled ||
      !this.pageVisible ||
      this.lastTelemetry?.isPaused ||
      this.lastTelemetry?.isBreakerTripped ||
      !this.ctx ||
      !this.musicBus
    ) {
      return false;
    }
    // Always preserve at least 2 voices of headroom for critical SFX & alarms
    if (this.activeVoices >= MAX_CONCURRENT_VOICES - 2) {
      return false;
    }
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const chords: readonly (readonly number[])[] = [
      [261.63, 329.63, 392.0, 493.88], // Cmaj7
      [220.0, 261.63, 329.63, 392.0], // Am7
      [174.61, 220.0, 261.63, 329.63], // Fmaj7
      [196.0, 246.94, 293.66, 329.63], // G6
    ];
    const barIdx = this.musicStepIndex % chords.length;
    const chord = chords[barIdx];
    this.musicStepIndex += 1;

    // Gentle root + color note (2 oscillators max -> light on mobile CPU/voices)
    const highNote = chord[(barIdx % 2 === 0 ? 2 : 3)];
    const freqs =
      (this.lastTelemetry?.avgCpuLoadRatio ?? 0) >= 0.65
        ? [chord[0] * 0.5, highNote] // Add warm sub-octave movement under high load
        : [chord[0], highNote];

    for (let i = 0; i < freqs.length; i++) {
      if (this.activeVoices >= MAX_CONCURRENT_VOICES - 1) break;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freqs[i], t0);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(i === 0 ? 0.14 : 0.08, t0 + 0.18);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.75);
      osc.connect(gain);
      gain.connect(this.musicBus);
      this.trackVoice(osc);
      osc.start(t0);
      osc.stop(t0 + 1.8);
    }
    return true;
  }

  private startEmergencyRelayLoop(): void {
    if (this.relayTimerId !== null || typeof window === 'undefined') return;
    // 1.1 Hz subtle dry mechanical relay click during active (unpaused) blackout
    this.relayTimerId = window.setInterval(() => {
      if (
        this.disposed ||
        this.settings.muted ||
        !this.pageVisible ||
        this.lastTelemetry?.isPaused ||
        this.activeVoices >= MAX_CONCURRENT_VOICES ||
        !this.ctx ||
        !this.ambienceBus
      ) {
        return;
      }
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(880, t);
      osc.frequency.exponentialRampToValueAtTime(320, t + 0.018);
      gain.gain.setValueAtTime(0.032, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.024);
      osc.connect(gain);
      gain.connect(this.ambienceBus);
      this.trackVoice(osc);
      osc.start(t);
      osc.stop(t + 0.028);
    }, 910);
  }

  private stopEmergencyRelayLoop(): void {
    if (this.relayTimerId !== null && typeof window !== 'undefined') {
      window.clearInterval(this.relayTimerId);
      this.relayTimerId = null;
    }
  }

  private trackVoice(node: OscillatorNode | AudioBufferSourceNode): void {
    this.activeVoices++;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    };
    node.onended = release;
  }

  private synthUiBlocked(ctx: AudioContext, dest: GainNode, t0: number): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, t0);
    osc.frequency.exponentialRampToValueAtTime(165, t0 + 0.045);
    gain.gain.setValueAtTime(0.08, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.055);
    osc.connect(gain);
    gain.connect(dest);
    this.trackVoice(osc);
    osc.start(t0);
    osc.stop(t0 + 0.06);
  }

  private synthUiClick(ctx: AudioContext, dest: GainNode, t0: number): void {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1850, t0);
    osc.frequency.exponentialRampToValueAtTime(920, t0 + 0.014);
    filter.type = 'bandpass';
    filter.frequency.value = 1800;
    filter.Q.value = 1.4;
    gain.gain.setValueAtTime(0.14, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.018);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    this.trackVoice(osc);
    osc.start(t0);
    osc.stop(t0 + 0.02);
  }

  private synthPowerToggle(
    ctx: AudioContext,
    dest: GainNode,
    t0: number,
    turningOn: boolean,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    if (turningOn) {
      osc.frequency.setValueAtTime(140, t0);
      osc.frequency.exponentialRampToValueAtTime(420, t0 + 0.18);
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.16, t0 + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2);
      osc.connect(gain);
      gain.connect(dest);
      this.trackVoice(osc);
      osc.start(t0);
      osc.stop(t0 + 0.21);
    } else {
      osc.frequency.setValueAtTime(360, t0);
      osc.frequency.exponentialRampToValueAtTime(90, t0 + 0.22);
      gain.gain.setValueAtTime(0.16, t0);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.24);
      osc.connect(gain);
      gain.connect(dest);
      this.trackVoice(osc);
      osc.start(t0);
      osc.stop(t0 + 0.25);
    }
  }

  private synthOverclockStep(
    ctx: AudioContext,
    dest: GainNode,
    t0: number,
    tier: 0 | 1 | 2,
  ): void {
    const baseFreq = tier === 2 ? 783.99 : tier === 1 ? 587.33 : 440;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(baseFreq * 0.85, t0);
    osc.frequency.exponentialRampToValueAtTime(baseFreq, t0 + 0.055);
    gain.gain.setValueAtTime(0.15, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.14);
    osc.connect(gain);
    gain.connect(dest);
    this.trackVoice(osc);
    osc.start(t0);
    osc.stop(t0 + 0.15);
  }

  private synthSshKey(ctx: AudioContext, dest: GainNode, t0: number): void {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 2400 + this.nextRand() * 1200;
    filter.Q.value = 2.4;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.22, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.018);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    this.trackVoice(src);
    src.start(t0, this.nextRand() * 0.5, 0.022);
  }

  private synthDualTone(
    ctx: AudioContext,
    dest: GainNode,
    t0: number,
    f1: number,
    f2: number,
    stepDelaySec: number,
    totalDurationSec: number,
    type: OscillatorType,
    peakGain: number,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f1, t0);
    osc.frequency.setValueAtTime(f2, t0 + stepDelaySec);
    gain.gain.setValueAtTime(peakGain, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + totalDurationSec);
    osc.connect(gain);
    gain.connect(dest);
    this.trackVoice(osc);
    osc.start(t0);
    osc.stop(t0 + totalDurationSec + 0.01);
  }

  private synthErrorBuzz(ctx: AudioContext, dest: GainNode, t0: number): void {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(165, t0);
    osc.frequency.setValueAtTime(130, t0 + 0.085);
    filter.type = 'lowpass';
    filter.frequency.value = 540;
    gain.gain.setValueAtTime(0.14, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    this.trackVoice(osc);
    osc.start(t0);
    osc.stop(t0 + 0.19);
  }

  private synthBreakerTrip(ctx: AudioContext, dest: GainNode, t0: number): void {
    // Low thump (70Hz -> 32Hz) + electric arc burst
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(120, t0);
    osc.frequency.exponentialRampToValueAtTime(36, t0 + 0.42);
    gain.gain.setValueAtTime(0.28, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.45);
    osc.connect(gain);
    gain.connect(dest);
    this.trackVoice(osc);
    osc.start(t0);
    osc.stop(t0 + 0.46);

    if (this.noiseBuffer && this.activeVoices < MAX_CONCURRENT_VOICES) {
      const arc = ctx.createBufferSource();
      arc.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1250, t0);
      bp.frequency.exponentialRampToValueAtTime(380, t0 + 0.22);
      bp.Q.value = 1.6;
      const arcGain = ctx.createGain();
      arcGain.gain.setValueAtTime(0.26, t0);
      arcGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.24);
      arc.connect(bp);
      bp.connect(arcGain);
      arcGain.connect(dest);
      this.trackVoice(arc);
      arc.start(t0, 0, 0.26);
    }
  }

  private synthBreakerReset(ctx: AudioContext, dest: GainNode, t0: number): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(110, t0);
    osc.frequency.exponentialRampToValueAtTime(310, t0 + 0.3);
    gain.gain.setValueAtTime(0.2, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.32);
    osc.connect(gain);
    gain.connect(dest);
    this.trackVoice(osc);
    osc.start(t0);
    osc.stop(t0 + 0.34);
  }

  private synthDoorSlide(ctx: AudioContext, dest: GainNode, t0: number): void {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(600, t0);
    filter.frequency.exponentialRampToValueAtTime(1200, t0 + 0.24);
    filter.Q.value = 2.2;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, t0);
    gain.gain.linearRampToValueAtTime(0.18, t0 + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.26);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    this.trackVoice(src);
    src.start(t0, 0.1, 0.28);
  }

  private synthNewspaperRustle(
    ctx: AudioContext,
    dest: GainNode,
    t0: number,
  ): void {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2200;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, t0);
    gain.gain.linearRampToValueAtTime(0.18, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.03, t0 + 0.075);
    gain.gain.linearRampToValueAtTime(0.15, t0 + 0.1);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16);
    src.connect(hp);
    hp.connect(gain);
    gain.connect(dest);
    this.trackVoice(src);
    src.start(t0, 0.2, 0.18);
  }

  private synthMilestoneChime(
    ctx: AudioContext,
    dest: GainNode,
    t0: number,
  ): void {
    // Warm C5-E5-G5-C6 arpeggio (single voice pitch-stepped to keep voice count minimal)
    const notes = [523.25, 659.25, 783.99, 1046.5];
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    for (let i = 0; i < notes.length; i++) {
      osc.frequency.setValueAtTime(notes[i], t0 + i * 0.075);
    }
    gain.gain.setValueAtTime(0.18, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.45);
    osc.connect(gain);
    gain.connect(dest);
    this.trackVoice(osc);
    osc.start(t0);
    osc.stop(t0 + 0.47);
  }

  private synthRunbookTrigger(
    ctx: AudioContext,
    dest: GainNode,
    t0: number,
  ): void {
    // Crisp soft two-note automation blip (E5 -> B5)
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(659.25, t0);
    osc.frequency.setValueAtTime(987.77, t0 + 0.045);
    gain.gain.setValueAtTime(0.09, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.14);
    osc.connect(gain);
    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = 0.22;
      gain.connect(panner);
      panner.connect(dest);
    } else {
      gain.connect(dest);
    }
    this.trackVoice(osc);
    osc.start(t0);
    osc.stop(t0 + 0.15);
  }

  private synthCrewHire(
    ctx: AudioContext,
    dest: GainNode,
    t0: number,
  ): void {
    // Warm ascending major triad (D5-F#5-A5)
    const notes = [587.33, 739.99, 880.0];
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    for (let i = 0; i < notes.length; i++) {
      osc.frequency.setValueAtTime(notes[i], t0 + i * 0.06);
    }
    gain.gain.setValueAtTime(0.14, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.34);
    osc.connect(gain);
    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = -0.18;
      gain.connect(panner);
      panner.connect(dest);
    } else {
      gain.connect(dest);
    }
    this.trackVoice(osc);
    osc.start(t0);
    osc.stop(t0 + 0.36);
  }

  private synthPostmortemComplete(
    ctx: AudioContext,
    dest: GainNode,
    t0: number,
  ): void {
    // Calm resolving chime (A4 -> E5 -> A5)
    const notes = [440, 659.25, 880];
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    for (let i = 0; i < notes.length; i++) {
      osc.frequency.setValueAtTime(notes[i], t0 + i * 0.08);
    }
    gain.gain.setValueAtTime(0.16, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.48);
    osc.connect(gain);
    gain.connect(dest);
    this.trackVoice(osc);
    osc.start(t0);
    osc.stop(t0 + 0.5);
  }

  private persistSettings(next: AudioSettings): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(AUDIO_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota / security errors
    }
  }

  private async safeResume(): Promise<void> {
    if (!this.ctx || this.ctx.state === 'running') return;
    try {
      await this.ctx.resume();
    } catch {
      // Ignore autoplay policy restrictions until next user gesture
    }
  }

  private async safeSuspend(): Promise<void> {
    if (!this.ctx || this.ctx.state === 'suspended') return;
    try {
      await this.ctx.suspend();
    } catch {
      // Ignore suspend errors
    }
  }

  private nextRand(): number {
    this.rngStep = (this.rngStep * 1664525 + 1013904223) >>> 0;
    return this.rngStep / 0x100000000;
  }
}

export const audioEngine = new AudioEngine();
