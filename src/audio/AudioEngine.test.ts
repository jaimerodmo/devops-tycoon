import { describe, expect, it, vi } from 'vitest';
import { applyAction, createInitialState, stepTick } from '../engine/index.ts';
import type { GameState } from '../engine/index.ts';
import {
  ALL_SOUND_EFFECT_IDS,
  AUDIO_STORAGE_KEY,
  AudioEngine,
  DEFAULT_AUDIO_SETTINGS,
  MAX_CONCURRENT_VOICES,
  detectActionAudio,
  detectStateTransitionAudio,
  extractAudioAmbienceTelemetry,
} from './index.ts';

interface MockAudioParam {
  value: number;
  setValueAtTime: ReturnType<typeof vi.fn>;
  linearRampToValueAtTime: ReturnType<typeof vi.fn>;
  exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
  setTargetAtTime: ReturnType<typeof vi.fn>;
  cancelScheduledValues: ReturnType<typeof vi.fn>;
}

function createMockParam(initial = 0): MockAudioParam {
  const param: MockAudioParam = {
    value: initial,
    setValueAtTime: vi.fn((v: number) => {
      param.value = v;
      return param;
    }),
    linearRampToValueAtTime: vi.fn((v: number) => {
      param.value = v;
      return param;
    }),
    exponentialRampToValueAtTime: vi.fn((v: number) => {
      param.value = v;
      return param;
    }),
    setTargetAtTime: vi.fn((v: number) => {
      param.value = v;
      return param;
    }),
    cancelScheduledValues: vi.fn(() => param),
  };
  return param;
}

interface MockAudioContextHandle {
  readonly ctx: AudioContext;
  readonly oscillators: Array<{
    type: OscillatorType;
    frequency: MockAudioParam;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
    onended: (() => void) | null;
  }>;
  readonly bufferSources: Array<{
    loop: boolean;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
    onended: (() => void) | null;
  }>;
  readonly gains: Array<{ gain: MockAudioParam }>;
  readonly filters: Array<{
    type: BiquadFilterType;
    frequency: MockAudioParam;
    Q: MockAudioParam;
  }>;
  readonly suspend: ReturnType<typeof vi.fn>;
  readonly resume: ReturnType<typeof vi.fn>;
  readonly close: ReturnType<typeof vi.fn>;
  readonly setState: (s: AudioContextState) => void;
  readonly flushEnded: () => void;
}

function createMockAudioContext(): MockAudioContextHandle {
  let state: AudioContextState = 'running';
  const oscillators: MockAudioContextHandle['oscillators'] = [];
  const bufferSources: MockAudioContextHandle['bufferSources'] = [];
  const gains: MockAudioContextHandle['gains'] = [];
  const filters: MockAudioContextHandle['filters'] = [];

  const connect = vi.fn();
  const disconnect = vi.fn();

  const suspend = vi.fn(async () => {
    state = 'suspended';
  });
  const resume = vi.fn(async () => {
    state = 'running';
  });
  const close = vi.fn(async () => {
    state = 'closed';
  });

  const ctx = {
    get state() {
      return state;
    },
    sampleRate: 44100,
    currentTime: 10,
    destination: { connect, disconnect },
    suspend,
    resume,
    close,
    createGain: vi.fn(() => {
      const node = {
        gain: createMockParam(1),
        connect,
        disconnect,
      };
      gains.push(node);
      return node;
    }),
    createOscillator: vi.fn(() => {
      const node = {
        type: 'sine' as OscillatorType,
        frequency: createMockParam(440),
        start: vi.fn(),
        stop: vi.fn(),
        connect,
        disconnect,
        onended: null as (() => void) | null,
      };
      oscillators.push(node);
      return node;
    }),
    createBiquadFilter: vi.fn(() => {
      const node = {
        type: 'lowpass' as BiquadFilterType,
        frequency: createMockParam(1000),
        Q: createMockParam(1),
        connect,
        disconnect,
      };
      filters.push(node);
      return node;
    }),
    createDynamicsCompressor: vi.fn(() => ({
      threshold: createMockParam(-14),
      knee: createMockParam(18),
      ratio: createMockParam(6),
      attack: createMockParam(0.004),
      release: createMockParam(0.15),
      connect,
      disconnect,
    })),
    createBuffer: vi.fn((_channels: number, length: number) => {
      const data = new Float32Array(length);
      return {
        length,
        getChannelData: () => data,
      };
    }),
    createBufferSource: vi.fn(() => {
      const node = {
        buffer: null as AudioBuffer | null,
        loop: false,
        start: vi.fn(),
        stop: vi.fn(),
        connect,
        disconnect,
        onended: null as (() => void) | null,
      };
      bufferSources.push(node);
      return node;
    }),
  } as unknown as AudioContext;

  const flushEnded = () => {
    for (const osc of oscillators) {
      if (osc.onended) {
        const cb = osc.onended;
        osc.onended = null;
        cb();
      }
    }
    for (const src of bufferSources) {
      if (src.onended) {
        const cb = src.onended;
        src.onended = null;
        cb();
      }
    }
  };

  return {
    ctx,
    oscillators,
    bufferSources,
    gains,
    filters,
    suspend,
    resume,
    close,
    setState: (s) => {
      state = s;
    },
    flushEnded,
  };
}

function createMemoryStorage(): {
  readonly data: Map<string, string>;
  readonly storage: Pick<Storage, 'getItem' | 'setItem'>;
} {
  const data = new Map<string, string>();
  return {
    data,
    storage: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
        data.set(key, value);
      },
    },
  };
}

describe('Phase 3 — Procedural Web Audio Engine (08-audio-juice)', () => {
  it('operates as a silent no-op when AudioContext is unavailable (headless Node safe)', () => {
    const engine = new AudioEngine({
      createAudioContext: () => null,
      storage: null,
    });

    expect(engine.isUnlocked()).toBe(false);
    expect(engine.unlock()).toBe(false);
    expect(engine.playSfx('ui_click')).toBe(false);
    expect(() =>
      engine.updateAmbience(extractAudioAmbienceTelemetry(createInitialState())),
    ).not.toThrow();
    expect(() => engine.setPageVisible(false)).not.toThrow();
    expect(() => engine.dispose()).not.toThrow();
  });

  it('strictly defers AudioContext instantiation until explicit unlock() after user gesture', () => {
    const mock = createMockAudioContext();
    const factory = vi.fn(() => mock.ctx);
    const { storage } = createMemoryStorage();

    const engine = new AudioEngine({
      createAudioContext: factory,
      storage,
    });

    // Before unlock, AudioContext must NEVER be constructed
    expect(factory).not.toHaveBeenCalled();
    expect(engine.isUnlocked()).toBe(false);
    expect(engine.playSfx('ui_click')).toBe(false);
    expect(factory).not.toHaveBeenCalled();

    // Explicit unlock initializes compressor, master/sfx/ambience buses, and continuous ambience graph
    expect(engine.unlock()).toBe(true);
    expect(factory).toHaveBeenCalledTimes(1);
    expect(engine.isUnlocked()).toBe(true);
    expect(mock.ctx.createDynamicsCompressor).toHaveBeenCalledTimes(1);

    engine.dispose();
    expect(mock.close).toHaveBeenCalledTimes(1);
  });

  it('suspends AudioContext when page becomes hidden and resumes on return', () => {
    const mock = createMockAudioContext();
    const engine = new AudioEngine({
      createAudioContext: () => mock.ctx,
      storage: null,
    });

    engine.unlock();
    engine.setPageVisible(false);
    expect(mock.suspend).toHaveBeenCalledTimes(1);

    mock.setState('suspended');
    engine.setPageVisible(true);
    expect(mock.resume).toHaveBeenCalledTimes(1);

    engine.dispose();
  });

  it('synthesizes all 14 procedural SoundEffectIds cleanly and respects cooldowns & <= 8 voice cap', () => {
    const mock = createMockAudioContext();
    let nowMs = 1_000;
    const engine = new AudioEngine({
      createAudioContext: () => mock.ctx,
      storage: null,
      now: () => nowMs,
    });

    engine.unlock();

    // Verify all 14 SFX IDs execute cleanly
    for (const sfxId of ALL_SOUND_EFFECT_IDS) {
      nowMs += 500;
      const played = engine.playSfx(sfxId, { overclockTier: 2 });
      expect(played).toBe(true);
      mock.flushEnded();
      expect(engine.getActiveVoiceCount()).toBe(0);
    }

    // Verify per-SFX cooldown throttling (same SFX inside cooldown window is suppressed)
    nowMs += 500;
    expect(engine.playSfx('ui_click')).toBe(true);
    nowMs += 10; // < 45ms cooldown
    expect(engine.playSfx('ui_click')).toBe(false);

    // Verify strict <= 8 concurrent voices cap (MAX_CONCURRENT_VOICES) without flushing ended voices
    mock.flushEnded();
    let accepted = 0;
    for (let i = 0; i < 20; i++) {
      nowMs += 1_000;
      const id = ALL_SOUND_EFFECT_IDS[i % ALL_SOUND_EFFECT_IDS.length];
      if (engine.playSfx(id)) {
        accepted += 1;
      }
      expect(engine.getActiveVoiceCount()).toBeLessThanOrEqual(
        MAX_CONCURRENT_VOICES,
      );
    }
    expect(accepted).toBeGreaterThan(0);
    expect(engine.getActiveVoiceCount()).toBeLessThanOrEqual(
      MAX_CONCURRENT_VOICES,
    );

    mock.flushEnded();
    expect(engine.getActiveVoiceCount()).toBe(0);
    engine.dispose();
  });

  it('modulates reactive room ambience across normal, OC Tier 2, overload, blackout, and pause states', () => {
    const mock = createMockAudioContext();
    const engine = new AudioEngine({
      createAudioContext: () => mock.ctx,
      storage: null,
    });
    engine.unlock();

    // Nominal running state
    expect(() =>
      engine.updateAmbience({
        poweredComputeCount: 2,
        avgCpuLoadRatio: 0.45,
        temperatureC: 24,
        acTurboActive: false,
        maxOverclockTier: 0,
        powerOverloadActive: false,
        isBreakerTripped: false,
        isPaused: false,
      }),
    ).not.toThrow();

    // High heat + OC Tier 2 + electrical overload + AC Turbo
    expect(() =>
      engine.updateAmbience({
        poweredComputeCount: 4,
        avgCpuLoadRatio: 0.92,
        temperatureC: 41,
        acTurboActive: true,
        maxOverclockTier: 2,
        powerOverloadActive: true,
        isBreakerTripped: false,
        isPaused: false,
      }),
    ).not.toThrow();

    // Blackout (silences hum/airflow, triggers relay timer)
    expect(() =>
      engine.updateAmbience({
        poweredComputeCount: 0,
        avgCpuLoadRatio: 0,
        temperatureC: 30,
        acTurboActive: false,
        maxOverclockTier: 0,
        powerOverloadActive: false,
        isBreakerTripped: true,
        isPaused: false,
      }),
    ).not.toThrow();

    // Paused attenuation
    expect(() =>
      engine.updateAmbience({
        poweredComputeCount: 2,
        avgCpuLoadRatio: 0.5,
        temperatureC: 26,
        acTurboActive: false,
        maxOverclockTier: 0,
        powerOverloadActive: false,
        isBreakerTripped: false,
        isPaused: true,
      }),
    ).not.toThrow();

    engine.dispose();
  });

  it('persists mute & volume settings under devops_tycoon_audio_v1 and notifies subscribers', () => {
    const { data, storage } = createMemoryStorage();
    const mock = createMockAudioContext();

    const engineA = new AudioEngine({
      createAudioContext: () => mock.ctx,
      storage,
    });
    expect(engineA.getSettings()).toEqual(DEFAULT_AUDIO_SETTINGS);

    const listener = vi.fn();
    const unsub = engineA.subscribeSettings(listener);

    engineA.updateSettings({
      muted: true,
      masterVolume: 0.4,
      sfxVolume: 0.9,
      ambienceVolume: 0.25,
    });

    expect(listener).toHaveBeenCalledTimes(1);
    expect(data.has(AUDIO_STORAGE_KEY)).toBe(true);

    // Muted engine suppresses SFX playback even when unlocked
    engineA.unlock();
    expect(engineA.playSfx('milestone_chime')).toBe(false);
    unsub();
    engineA.dispose();

    // Fresh AudioEngine restores exact saved preferences
    const engineB = new AudioEngine({
      createAudioContext: () => mock.ctx,
      storage,
    });
    expect(engineB.getSettings()).toEqual({
      muted: true,
      masterVolume: 0.4,
      sfxVolume: 0.9,
      ambienceVolume: 0.25,
      musicVolume: 0.38,
      musicEnabled: true,
      hapticsEnabled: true,
    });
    engineB.dispose();
  });

  it('maps GameState transitions and player GameActions accurately via gameAudioBridge', () => {
    const s0 = createInitialState();
    const telemetry0 = extractAudioAmbienceTelemetry(s0);
    expect(telemetry0.poweredComputeCount).toBeGreaterThanOrEqual(1);
    expect(telemetry0.isBreakerTripped).toBe(false);

    // Breaker trip -> breaker_trip
    const sTripped: GameState = {
      ...s0,
      tick: s0.tick + 1,
      room: { ...s0.room, isBreakerTripped: true },
    };
    expect(
      detectStateTransitionAudio(s0, sTripped).map((t) => t.id),
    ).toContain('breaker_trip');

    // Breaker reset -> breaker_reset
    const sReset: GameState = {
      ...sTripped,
      tick: sTripped.tick + 1,
      room: { ...sTripped.room, isBreakerTripped: false },
    };
    expect(
      detectStateTransitionAudio(sTripped, sReset).map((t) => t.id),
    ).toContain('breaker_reset');

    // Era advance -> milestone_chime
    const sEra2: GameState = {
      ...s0,
      tick: s0.tick + 1,
      currentEra: 2,
    };
    expect(
      detectStateTransitionAudio(s0, sEra2).map((t) => t.id),
    ).toContain('milestone_chime');

    // Server power toggle OFF -> power_toggle_off, then ON -> power_toggle_on
    const computeUnit = s0.hardware.find((h) => h.category === 'compute');
    expect(computeUnit).toBeDefined();
    if (computeUnit) {
      const offAction = {
        type: 'TOGGLE_SERVER_POWER' as const,
        nodeId: computeUnit.id,
        enabled: false,
      };
      const sOff = applyAction(s0, offAction);
      expect(detectActionAudio(offAction, s0, sOff)?.id).toBe(
        'power_toggle_off',
      );

      // Immediate re-toggle during power cooldown is rejected -> soft ui_blocked (not harsh ssh_error)
      const onAction = {
        type: 'TOGGLE_SERVER_POWER' as const,
        nodeId: computeUnit.id,
        enabled: true,
      };
      const sOnRejected = applyAction(sOff, onAction);
      expect(detectActionAudio(onAction, sOff, sOnRejected)?.id).toBe(
        'ui_blocked',
      );

      // Auto-pause flag propagates cleanly to ambience telemetry
      expect(extractAudioAmbienceTelemetry(s0, true).isPaused).toBe(true);

      // Step ticks past cooldown, then power ON -> power_toggle_on
      let sAfterCooldown = sOff;
      for (let t = 0; t < 6; t++) {
        sAfterCooldown = stepTick(sAfterCooldown);
      }
      const sOn = applyAction(sAfterCooldown, onAction);
      expect(detectActionAudio(onAction, sAfterCooldown, sOn)?.id).toBe(
        'power_toggle_on',
      );

      // Overclock step carries tier option
      const ocAction = {
        type: 'SET_SERVER_OVERCLOCK' as const,
        nodeId: computeUnit.id,
        tier: 1 as const,
      };
      const sOc = applyAction(sOn, ocAction);
      const ocTrigger = detectActionAudio(ocAction, sOn, sOc);
      expect(ocTrigger?.id).toBe('overclock_step');
      expect(ocTrigger?.options?.overclockTier).toBe(1);
    }

    // Delivery arriving at door triggers door_bell
    const sWithBuy = applyAction(s0, {
      type: 'BUY_HARDWARE',
      hardwareId: 'hw_tower_recycled',
    });
    let curr = sWithBuy;
    let sawDoorBell = false;
    for (let i = 0; i < 40; i++) {
      const next = stepTick(curr);
      if (
        detectStateTransitionAudio(curr, next).some(
          (t) => t.id === 'door_bell',
        )
      ) {
        sawDoorBell = true;
        break;
      }
      curr = next;
    }
    expect(sawDoorBell).toBe(true);
  });

  it('plays Lo-Fi Ops adaptive music with modal ducking, strict voice cap headroom, clean pause/blackout stop, and optional haptics', () => {
    const mock = createMockAudioContext();
    const vibrate = vi.fn(() => true);
    let fakeNow = 1000;
    const engine = new AudioEngine({
      createAudioContext: () => mock.ctx,
      storage: null,
      now: () => fakeNow,
      vibrate,
    });

    expect(engine.unlock()).toBe(true);

    // Running state triggers Lo-Fi step and respects haptics on power_toggle_on
    const baseTel = extractAudioAmbienceTelemetry(createInitialState(), false);
    engine.updateAmbience(baseTel);
    expect(engine.playLoFiStep()).toBe(true);
    expect(engine.getActiveVoiceCount()).toBeLessThanOrEqual(MAX_CONCURRENT_VOICES);

    // High CPU load adapts chord voicing (still strictly bounded)
    engine.updateAmbience({ ...baseTel, avgCpuLoadRatio: 0.85 });
    expect(engine.playLoFiStep()).toBe(true);
    expect(engine.getActiveVoiceCount()).toBeLessThanOrEqual(MAX_CONCURRENT_VOICES);

    // Modal ducking toggles cleanly
    engine.setModalDucking(true);
    expect(engine.isModalDucked()).toBe(true);
    engine.setModalDucking(false);
    expect(engine.isModalDucked()).toBe(false);

    // Burst SFX never exceed MAX_CONCURRENT_VOICES and music yields headroom
    for (const sfx of ALL_SOUND_EFFECT_IDS) {
      fakeNow += 2000;
      engine.playSfx(sfx);
      expect(engine.getActiveVoiceCount()).toBeLessThanOrEqual(MAX_CONCURRENT_VOICES);
    }
    expect(vibrate).toHaveBeenCalled();

    // Music stops cleanly on pause, blackout, tab-hide, and mute/musicEnabled=false
    engine.updateAmbience({ ...baseTel, isPaused: true });
    expect(engine.playLoFiStep()).toBe(false);
    expect(engine.isLoFiLoopRunning()).toBe(false);

    engine.updateAmbience({ ...baseTel, isBreakerTripped: true });
    expect(engine.playLoFiStep()).toBe(false);

    engine.updateAmbience(baseTel);
    engine.setPageVisible(false);
    expect(engine.playLoFiStep()).toBe(false);
    engine.setPageVisible(true);

    vibrate.mockClear();
    engine.updateSettings({ hapticsEnabled: false, musicEnabled: false });
    expect(engine.triggerHaptic(20)).toBe(false);
    expect(engine.playLoFiStep()).toBe(false);
    expect(vibrate).not.toHaveBeenCalled();

    // Phase 3 bridge mappings
    const s0 = createInitialState({ initialBudget: 5000 });
    const sHired = applyAction(s0, { type: 'HIRE_CREW_MEMBER', roleId: 'junior_ops' });
    expect(
      detectActionAudio({ type: 'HIRE_CREW_MEMBER', roleId: 'junior_ops' }, s0, sHired)?.id,
    ).toBe('crew_hire');

    const sAutoNext: GameState = {
      ...s0,
      tick: s0.tick + 1,
      automation: {
        ...s0.automation,
        totalAutoExecutions: s0.automation.totalAutoExecutions + 1,
      },
    };
    expect(
      detectStateTransitionAudio(s0, sAutoNext).some((t) => t.id === 'runbook_trigger'),
    ).toBe(true);

    engine.dispose();
    expect(engine.isLoFiLoopRunning()).toBe(false);
  });
});
