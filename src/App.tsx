import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import {
  audioEngine,
  detectActionAudio,
  detectStateTransitionAudio,
  extractAudioAmbienceTelemetry,
  type AudioSettings,
  type SoundEffectId,
} from './audio/index.ts';
import { cycleTacticalViewLens, type TacticalViewLens } from './canvas/isoMath.ts';
import { PixiCanvas, type CameraFocusTarget } from './canvas/PixiCanvas.tsx';
import {
  buildVisualShowcaseState,
  resolveVisualShowcaseMode,
} from './canvas/visualShowcase.ts';
import { OFFLINE_HANDOVER_CONFIG, SIMULATION_CONFIG } from './data/index.ts';
import {
  applyAction,
  createInitialState,
  evaluateOfflineHandover,
  serializeGameState,
  stepTick,
} from './engine/index.ts';
import type { GameAction, GameState, SmartTapTarget } from './engine/index.ts';
import {
  AUTOSAVE_TIME_INTERVAL_MS,
  clearLocalSave,
  createCloudSaveThrottler,
  loadBestSave,
  saveToCloud,
  saveToLocal,
  shouldAutosaveOnTick,
} from './services/persistence.ts';
import {
  getAuthenticatedUser,
  getSupabaseClient,
  isSupabaseConfigured,
  registerWithInviteCode,
  requestPasswordReset,
  signInWithEmail,
  signOutUser,
  updateUserPassword,
} from './services/supabase.ts';
import { AuthGate } from './ui/AuthGate.tsx';
import { HudOverlay } from './ui/HudOverlay.tsx';
import type {
  AuthActionResult,
  AuthUserSummary,
  CloudSyncStatus,
} from './ui/ProfileSheet.tsx';
import {
  loadUxPreferences,
  saveUxPreferences,
  type UxPreferences,
} from './ui/uxPreferences.ts';

export interface AppProps {
  readonly initialAuthUser?: AuthUserSummary | null;
  readonly initialLoadingAuth?: boolean;
  readonly initialPasswordRecovery?: boolean;
  readonly initialGameState?: GameState;
}

function toAuthUserSummary(user: User): AuthUserSummary {
  const rawUsername = user.user_metadata?.username;
  const username =
    typeof rawUsername === 'string' && rawUsername.trim().length > 0
      ? rawUsername.trim()
      : (user.email?.split('@')[0] ?? 'Ingeniero');
  return {
    id: user.id,
    email: user.email ?? '',
    username,
  };
}

function translateSignInError(rawError?: string): string {
  const msg = (rawError ?? '').toLowerCase();
  if (msg.includes('invalid login credentials')) {
    return 'Correo o contraseña incorrectos.';
  }
  if (msg.includes('email not confirmed')) {
    return 'El correo aún no está confirmado.';
  }
  if (msg.includes('not configured') || msg.includes('disabled')) {
    return 'La autenticación con Supabase no está configurada en este entorno.';
  }
  if (msg.includes('network') || msg.includes('fetch')) {
    return 'Error de conexión. Comprueba tu red e inténtalo de nuevo.';
  }
  return rawError && rawError.length > 0
    ? rawError
    : 'No se pudo iniciar sesión.';
}

function translateRegisterError(status: number, rawError?: string): string {
  const msg = (rawError ?? '').toLowerCase();
  if (status === 403 || msg.includes('invite code')) {
    return 'Preclave incorrecta o no autorizada.';
  }
  if (status === 409) {
    if (msg.includes('username')) {
      return 'Ese nombre de usuario ya está en uso.';
    }
    return 'Ya existe una cuenta registrada con ese correo.';
  }
  if (status === 503) {
    return 'El registro en la nube no está disponible en este servidor.';
  }
  if (msg.includes('valid email')) {
    return 'Introduce un correo electrónico válido.';
  }
  if (msg.includes('password must be')) {
    return 'La contraseña debe tener entre 6 y 128 caracteres.';
  }
  if (msg.includes('username must be')) {
    return 'El usuario debe tener 3-32 caracteres (letras, números, _ o -).';
  }
  if (msg.includes('network') || status === 0) {
    return 'Error de red al conectar con el servidor.';
  }
  return rawError && rawError.length > 0
    ? rawError
    : 'No se pudo crear la cuenta.';
}

function translatePasswordResetError(rawError?: string): string {
  const msg = (rawError ?? '').toLowerCase();
  if (msg.includes('not configured') || msg.includes('disabled')) {
    return 'La autenticación con Supabase no está configurada en este entorno.';
  }
  if (
    msg.includes('rate limit') ||
    msg.includes('too many requests') ||
    msg.includes('security purposes')
  ) {
    return 'Has realizado demasiadas solicitudes. Espera un momento e inténtalo de nuevo.';
  }
  if (msg.includes('valid email') || msg.includes('invalid email')) {
    return 'Introduce un correo electrónico válido.';
  }
  if (msg.includes('network') || msg.includes('fetch')) {
    return 'Error de conexión. Comprueba tu red e inténtalo de nuevo.';
  }
  return rawError && rawError.length > 0
    ? rawError
    : 'No se pudo enviar el enlace de recuperación.';
}

function translateUpdatePasswordError(rawError?: string): string {
  const msg = (rawError ?? '').toLowerCase();
  if (msg.includes('not configured') || msg.includes('disabled')) {
    return 'La autenticación con Supabase no está configurada en este entorno.';
  }
  if (
    msg.includes('expired') ||
    msg.includes('invalid') ||
    msg.includes('otp_expired') ||
    msg.includes('auth session missing') ||
    msg.includes('session_not_found')
  ) {
    return 'El enlace de recuperación ha caducado o no es válido. Solicita uno nuevo.';
  }
  if (
    msg.includes('different from the old password') ||
    msg.includes('same password')
  ) {
    return 'La nueva contraseña debe ser diferente a la anterior.';
  }
  if (
    msg.includes('at least 6') ||
    msg.includes('password should be') ||
    msg.includes('weak')
  ) {
    return 'La contraseña debe tener al menos 6 caracteres.';
  }
  if (msg.includes('network') || msg.includes('fetch')) {
    return 'Error de conexión. Comprueba tu red e inténtalo de nuevo.';
  }
  return rawError && rawError.length > 0
    ? rawError
    : 'No se pudo actualizar la contraseña.';
}

export function App({
  initialAuthUser,
  initialLoadingAuth,
  initialPasswordRecovery,
  initialGameState,
}: AppProps = {}) {
  const [showcaseMode] = useState(() =>
    import.meta.env.DEV ? resolveVisualShowcaseMode() : null,
  );
  const [gameState, setGameState] = useState<GameState>(() =>
    initialGameState ??
    (showcaseMode !== null
      ? buildVisualShowcaseState(showcaseMode)
      : createInitialState()),
  );
  const latestStateRef = useRef<GameState>(gameState);
  const lastAutosavedTickRef = useRef<number>(-1);

  const cloudConfigured = isSupabaseConfigured();
  const [authUser, setAuthUser] = useState<AuthUserSummary | null>(() =>
    initialAuthUser !== undefined
      ? initialAuthUser
      : showcaseMode !== null && showcaseMode !== 'phase4_auth'
        ? {
            id: 'visual-qa-dev',
            email: 'qa@local.dev',
            username: 'ArtDirectorQA',
          }
        : null,
  );
  const authUserRef = useRef<AuthUserSummary | null>(authUser);
  const [isLoadingAuth, setIsLoadingAuth] = useState<boolean>(() =>
    initialLoadingAuth !== undefined
      ? initialLoadingAuth
      : showcaseMode !== null
        ? false
        : initialAuthUser === undefined && getSupabaseClient() !== null,
  );
  const [isPasswordRecovery, setIsPasswordRecovery] = useState<boolean>(
    () => initialPasswordRecovery ?? false,
  );
  const isPasswordRecoveryRef = useRef<boolean>(
    initialPasswordRecovery ?? false,
  );
  const [passwordRecoveryNotice, setPasswordRecoveryNotice] = useState<
    string | null
  >(null);
  const [handoverNotice, setHandoverNotice] = useState<string | null>(null);
  const lastHandoverBaseAtRef = useRef<number>(0);
  const isHydratingAuthRef = useRef(false);
  const [syncStatus, setSyncStatus] = useState<CloudSyncStatus>('local');
  const [lastCloudSaveAt, setLastCloudSaveAt] = useState<string | null>(null);

  useEffect(() => {
    latestStateRef.current = gameState;
  }, [gameState]);

  useEffect(() => {
    authUserRef.current = authUser;
  }, [authUser]);

  const [selectedHardwareId, setSelectedHardwareId] = useState<string | null>(
    () =>
      showcaseMode === 'phase4_rack'
        ? 'qa_r2_u1'
        : showcaseMode === 'nb_rack_10u_modal'
          ? 'nb_r1_u1'
          : showcaseMode !== null
            ? null
            : (gameState.hardware[0]?.id ?? null),
  );
  const [selectedRackId, setSelectedRackId] = useState<string | null>(() =>
    showcaseMode === 'phase4_rack'
      ? 'qa_r2'
      : showcaseMode === 'nb_rack_10u_modal'
        ? 'nb_r1'
        : showcaseMode !== null
          ? null
          : (gameState.racks[0]?.id ?? null),
  );
  const [nodeInspectNonce, setNodeInspectNonce] = useState(0);
  const [powerPanelNonce, setPowerPanelNonce] = useState(0);
  const [focusTarget, setFocusTarget] = useState<CameraFocusTarget | null>(null);
  const focusTargetRef = useRef<CameraFocusTarget | null>(null);
  const [viewLens, setViewLens] = useState<TacticalViewLens>('normal');
  const [uxPrefs, setUxPrefs] = useState<UxPreferences>(() =>
    loadUxPreferences(gameState.difficulty),
  );
  const [isOverlayBlockingSim, setIsOverlayBlockingSim] = useState(false);
  const [isTabHidden, setIsTabHidden] = useState(false);
  const isAutoPaused =
    (uxPrefs.autoPauseOnTabHide && isTabHidden) ||
    (uxPrefs.autoPauseOnModals && isOverlayBlockingSim);
  const cloudThrottlerRef = useRef(createCloudSaveThrottler());
  const [audioSettings, setAudioSettings] = useState<AudioSettings>(() =>
    audioEngine.getSettings(),
  );
  const prevAudioStateRef = useRef<GameState>(gameState);
  const lastDispatchedActionRef = useRef<GameAction | null>(null);

  const handleUpdateUxPrefs = useCallback((patch: Partial<UxPreferences>) => {
    setUxPrefs((prev) => {
      const next: UxPreferences = { ...prev, ...patch };
      saveUxPreferences(next);
      return next;
    });
  }, []);

  useEffect(() => {
    focusTargetRef.current = focusTarget;
  }, [focusTarget]);

  // Procedural Web Audio API lifecycle: unlock strictly on first user gesture + suspend & auto-pause on hidden tab
  useEffect(() => {
    const unsubscribe = audioEngine.subscribeSettings(setAudioSettings);

    const handleFirstGesture = () => {
      audioEngine.unlock();
      if (audioEngine.isUnlocked()) {
        window.removeEventListener('pointerdown', handleFirstGesture);
        window.removeEventListener('keydown', handleFirstGesture);
      }
    };

    const handleVisibility = () => {
      const hidden = document.visibilityState === 'hidden';
      setIsTabHidden(hidden);
      audioEngine.setPageVisible(!hidden);
    };

    window.addEventListener('pointerdown', handleFirstGesture, { passive: true });
    window.addEventListener('keydown', handleFirstGesture, { passive: true });
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      unsubscribe();
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('keydown', handleFirstGesture);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  // Reactive CPD ambience + deterministic SFX triggers on committed state transitions
  useEffect(() => {
    const prevState = prevAudioStateRef.current;
    const dispatchedAction = lastDispatchedActionRef.current;
    lastDispatchedActionRef.current = null;
    prevAudioStateRef.current = gameState;

    if (isLoadingAuth || isPasswordRecovery || !authUser) {
      return;
    }

    audioEngine.setModalDucking(isOverlayBlockingSim);
    audioEngine.updateAmbience(
      extractAudioAmbienceTelemetry(gameState, isAutoPaused),
    );

    if (dispatchedAction !== null) {
      const actionTrigger = detectActionAudio(
        dispatchedAction,
        prevState,
        gameState,
      );
      if (actionTrigger) {
        audioEngine.playSfx(actionTrigger.id, actionTrigger.options);
      }
    }

    if (prevState !== gameState) {
      const triggers = detectStateTransitionAudio(prevState, gameState);
      for (const trigger of triggers) {
        audioEngine.playSfx(trigger.id, trigger.options);
      }
      // Optional Tactical Auto-Pause when a new critical incident or breaker trip happens
      if (
        uxPrefs.tacticalPauseOnCritical &&
        gameState.status === 'running' &&
        triggers.some(
          (t) => t.id === 'breaker_trip' || t.id === 'alarm_incident',
        )
      ) {
        setGameState((curr) =>
          curr.status === 'running' ? applyAction(curr, { type: 'PAUSE' }) : curr,
        );
      }
    }
  }, [
    authUser,
    gameState,
    isAutoPaused,
    isLoadingAuth,
    isOverlayBlockingSim,
    isPasswordRecovery,
    uxPrefs.tacticalPauseOnCritical,
  ]);

  const handleUpdateAudioSettings = useCallback(
    (patch: Partial<AudioSettings>) => {
      audioEngine.unlock();
      audioEngine.updateSettings(patch);
    },
    [],
  );

  const handlePlaySfx = useCallback((id: SoundEffectId) => {
    audioEngine.unlock();
    audioEngine.playSfx(id);
  }, []);

  const handleCycleViewLens = useCallback(() => {
    setViewLens((prev) => cycleTacticalViewLens(prev));
  }, []);

  const applyHydratedState = useCallback((next: GameState) => {
    latestStateRef.current = next;
    prevAudioStateRef.current = next;
    lastDispatchedActionRef.current = null;
    setGameState(next);
    setSelectedHardwareId(next.hardware[0]?.id ?? null);
    setSelectedRackId(next.racks[0]?.id ?? null);
  }, []);

  const persistSnapshot = useCallback(
    async (state: GameState, options?: { readonly forceCloud?: boolean }) => {
      if (showcaseMode !== null) {
        setSyncStatus('local');
        return;
      }
      const currentUser = authUserRef.current;
      if (!currentUser) {
        setSyncStatus('local');
        return;
      }

      saveToLocal(state, { userId: currentUser.id });
      if (!isSupabaseConfigured()) {
        setSyncStatus('local');
        return;
      }

      const force = options?.forceCloud ?? false;
      if (force) {
        setSyncStatus('syncing');
      }
      const result = await cloudThrottlerRef.current.save(state, { force });
      if (result.skipped) {
        return;
      }
      if (result.ok) {
        setSyncStatus('synced');
        if (result.updatedAt) {
          setLastCloudSaveAt(result.updatedAt);
        }
      } else {
        setSyncStatus('error');
      }
    },
    [showcaseMode],
  );

  const hydrateUserSave = useCallback(
    async (userId: string) => {
      setSyncStatus('syncing');
      const resolved = await loadBestSave({ userId });

      if (
        (resolved.source === 'cloud' || resolved.source === 'local') &&
        resolved.envelope
      ) {
        const parsedAt = Date.parse(resolved.envelope.updatedAt);
        const hasValidTimestamp = Number.isFinite(parsedAt) && parsedAt > 0;
        const elapsedSeconds = hasValidTimestamp
          ? Math.max(0, Math.floor((Date.now() - parsedAt) / 1000))
          : 0;
        lastHandoverBaseAtRef.current = hasValidTimestamp ? parsedAt : Date.now();
        let hydratedState = resolved.envelope.state;
        let handoverApplied = false;
        if (
          hasValidTimestamp &&
          elapsedSeconds >= OFFLINE_HANDOVER_CONFIG.minAwaySeconds
        ) {
          const handoverCheck = evaluateOfflineHandover(
            hydratedState,
            elapsedSeconds,
          );
          if (handoverCheck.ok) {
            hydratedState = applyAction(hydratedState, {
              type: 'APPLY_OFFLINE_HANDOVER',
              elapsedSeconds,
            });
            handoverApplied = Boolean(hydratedState.lastActionResult?.accepted);
            if (handoverApplied) {
              lastHandoverBaseAtRef.current = Date.now();
            }
          } else if (handoverCheck.reason !== 'pending_report') {
            setHandoverNotice(handoverCheck.message);
          }
        }
        applyHydratedState(hydratedState);
        if (handoverApplied) {
          saveToLocal(hydratedState, { userId });
        }
        if (resolved.source === 'cloud' && !handoverApplied) {
          setLastCloudSaveAt(resolved.envelope.updatedAt);
          setSyncStatus('synced');
        } else {
          const pushRes = await saveToCloud(hydratedState);
          if (pushRes.ok) {
            setSyncStatus('synced');
            if (pushRes.updatedAt) setLastCloudSaveAt(pushRes.updatedAt);
          } else {
            setSyncStatus(pushRes.skipped ? 'local' : 'error');
          }
        }
        return;
      }

      // First-time user: start a clean game state and persist initial snapshot
      const fresh = createInitialState();
      applyHydratedState(fresh);
      saveToLocal(fresh, { userId });
      const pushRes = await saveToCloud(fresh);
      if (pushRes.ok) {
        setSyncStatus('synced');
        if (pushRes.updatedAt) setLastCloudSaveAt(pushRes.updatedAt);
      } else {
        setSyncStatus(pushRes.skipped ? 'local' : 'error');
      }
    },
    [applyHydratedState],
  );

  // Hydrate auth session and most recent save (local vs cloud) on mount
  useEffect(() => {
    if (showcaseMode !== null || initialAuthUser !== undefined) {
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      authUserRef.current = null;
      return;
    }

    let cancelled = false;

    const bootstrapSession = async () => {
      isHydratingAuthRef.current = true;
      try {
        const user = await getAuthenticatedUser(client);
        if (cancelled) return;

        if (!user) {
          setAuthUser(null);
          authUserRef.current = null;
          setSyncStatus('local');
          return;
        }

        if (isPasswordRecoveryRef.current) {
          return;
        }

        const summary = toAuthUserSummary(user);
        await hydrateUserSave(user.id);
        if (cancelled || isPasswordRecoveryRef.current) return;

        lastAutosavedTickRef.current = -1;
        authUserRef.current = summary;
        setAuthUser(summary);
      } catch {
        if (!cancelled) {
          setSyncStatus('error');
        }
      } finally {
        isHydratingAuthRef.current = false;
        if (!cancelled) {
          setIsLoadingAuth(false);
        }
      }
    };

    void bootstrapSession();

    const { data: authSub } = client.auth.onAuthStateChange((event, session) => {
      if (cancelled) return;

      if (event === 'PASSWORD_RECOVERY') {
        isPasswordRecoveryRef.current = true;
        setIsPasswordRecovery(true);
        setIsLoadingAuth(false);
        return;
      }

      if (!session?.user) {
        isPasswordRecoveryRef.current = false;
        setIsPasswordRecovery(false);
        authUserRef.current = null;
        setAuthUser(null);
        setSyncStatus('local');
        setLastCloudSaveAt(null);
        setFocusTarget(null);
        setViewLens('normal');
        applyHydratedState(createInitialState());
        lastAutosavedTickRef.current = -1;
        setIsLoadingAuth(false);
        return;
      }

      if (
        isPasswordRecoveryRef.current ||
        isHydratingAuthRef.current ||
        authUserRef.current?.id === session.user.id
      ) {
        return;
      }

      const summary = toAuthUserSummary(session.user);
      void (async () => {
        isHydratingAuthRef.current = true;
        try {
          await hydrateUserSave(session.user.id);
          if (cancelled || isPasswordRecoveryRef.current) return;
          lastAutosavedTickRef.current = -1;
          authUserRef.current = summary;
          setAuthUser(summary);
        } catch {
          if (!cancelled) {
            setSyncStatus('error');
          }
        } finally {
          isHydratingAuthRef.current = false;
          if (!cancelled) {
            setIsLoadingAuth(false);
          }
        }
      })();
    });

    return () => {
      cancelled = true;
      authSub.subscription.unsubscribe();
    };
  }, [applyHydratedState, hydrateUserSave, initialAuthUser, showcaseMode]);

  // Periodic time-based (15s) + visibilitychange + pagehide autosave (only when authenticated and not in recovery)
  useEffect(() => {
    if (showcaseMode !== null || isLoadingAuth || isPasswordRecovery || !authUser) {
      return;
    }

    const flush = (forceCloud = false) => {
      void persistSnapshot(latestStateRef.current, { forceCloud });
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flush(true);
      }
    };

    const handlePageHide = () => {
      flush(true);
    };

    const timerId = window.setInterval(() => flush(false), AUTOSAVE_TIME_INTERVAL_MS);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      window.clearInterval(timerId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [authUser, isLoadingAuth, isPasswordRecovery, persistSnapshot, showcaseMode]);

  // Periodic tick-based autosave every 15 ticks (local immediate, cloud throttled)
  useEffect(() => {
    if (showcaseMode !== null || isLoadingAuth || isPasswordRecovery || !authUser) {
      return;
    }
    if (
      !shouldAutosaveOnTick(gameState.tick) ||
      lastAutosavedTickRef.current === gameState.tick
    ) {
      return;
    }
    lastAutosavedTickRef.current = gameState.tick;
    void persistSnapshot(gameState, { forceCloud: false });
  }, [authUser, gameState, isLoadingAuth, isPasswordRecovery, persistSnapshot, showcaseMode]);

  // Simulation loop: blocked while auth loading, unauthenticated, recovery, paused, crisis, or Smart Auto-Pause
  useEffect(() => {
    if (
      isLoadingAuth ||
      isPasswordRecovery ||
      !authUser ||
      isAutoPaused ||
      gameState.financialCrisis.active ||
      gameState.status !== 'running' ||
      gameState.speed <= 0
    ) {
      return;
    }

    const intervalMs = Math.max(
      100,
      Math.round((SIMULATION_CONFIG.tickDurationRealSec * 1000) / gameState.speed),
    );

    const timerId = window.setInterval(() => {
      setGameState((prev) => stepTick(prev));
    }, intervalMs);

    return () => {
      window.clearInterval(timerId);
    };
  }, [
    authUser,
    gameState.financialCrisis.active,
    gameState.speed,
    gameState.status,
    isAutoPaused,
    isLoadingAuth,
    isPasswordRecovery,
  ]);

  const handleDispatch = useCallback(
    (action: GameAction) => {
      if (!authUserRef.current || isPasswordRecoveryRef.current) return;
      audioEngine.unlock();
      lastDispatchedActionRef.current = action;
      if (
        action.type === 'APPLY_OFFLINE_HANDOVER' ||
        action.type === 'DISMISS_OFFLINE_HANDOVER'
      ) {
        const nextState = applyAction(latestStateRef.current, action);
        latestStateRef.current = nextState;
        if (action.type === 'DISMISS_OFFLINE_HANDOVER') {
          lastHandoverBaseAtRef.current = Date.now();
          setHandoverNotice(
            'Turno asumido: tu CPD sigue operando con normalidad.',
          );
        }
        setGameState(nextState);
        void persistSnapshot(nextState, { forceCloud: true });
        return;
      }
      setGameState((prev) => applyAction(prev, action));
    },
    [persistSnapshot],
  );

  const handleTriggerShiftHandover = useCallback(() => {
    if (!authUserRef.current || isPasswordRecoveryRef.current) {
      const msg = 'Inicia sesión para calcular el relevo de turno.';
      setHandoverNotice(msg);
      return { ok: false as const, message: msg };
    }
    const nowMs = Date.now();
    if (lastHandoverBaseAtRef.current <= 0) {
      lastHandoverBaseAtRef.current = nowMs;
    }
    const elapsedSeconds = Math.max(
      0,
      Math.floor((nowMs - lastHandoverBaseAtRef.current) / 1000),
    );
    const evalRes = evaluateOfflineHandover(
      latestStateRef.current,
      elapsedSeconds,
    );
    if (!evalRes.ok) {
      setHandoverNotice(evalRes.message);
      return { ok: false as const, message: evalRes.message };
    }
    audioEngine.unlock();
    const action: GameAction = {
      type: 'APPLY_OFFLINE_HANDOVER',
      elapsedSeconds,
    };
    const nextState = applyAction(latestStateRef.current, action);
    latestStateRef.current = nextState;
    lastDispatchedActionRef.current = action;
    lastHandoverBaseAtRef.current = nowMs;
    setGameState(nextState);
    void persistSnapshot(nextState, { forceCloud: true });
    const msg = `Relevo aplicado: +$${Math.round(evalRes.report.moneyEarned).toLocaleString()} en ${evalRes.report.shiftTicks}t.`;
    setHandoverNotice(msg);
    return { ok: true as const, message: msg };
  }, [persistSnapshot]);

  const handleSmartMaintain = useCallback((target: SmartTapTarget) => {
    if (!authUserRef.current || isPasswordRecoveryRef.current) return;
    audioEngine.unlock();
    const action: GameAction = { type: 'SMART_MAINTAIN', target };
    lastDispatchedActionRef.current = action;
    setGameState((prev) => applyAction(prev, action));
  }, []);

  const handleStartInstallDelivery = useCallback((deliveryId: string) => {
    if (!authUserRef.current || isPasswordRecoveryRef.current) return;
    audioEngine.unlock();
    const action: GameAction = { type: 'START_INSTALL_DELIVERY', deliveryId };
    lastDispatchedActionRef.current = action;
    setGameState((prev) => applyAction(prev, action));
  }, []);

  const handleCanvasSelectRack = useCallback((rackId: string | null) => {
    if (focusTargetRef.current?.kind === 'desk') {
      return;
    }
    setSelectedRackId(rackId);
    if (rackId !== null) {
      setNodeInspectNonce((prev) => prev + 1);
      setFocusTarget({ kind: 'rack', id: rackId });
    } else {
      setFocusTarget(null);
    }
  }, []);

  const handleCanvasSelectHardware = useCallback((hardwareId: string | null) => {
    if (focusTargetRef.current?.kind === 'desk') {
      return;
    }
    setSelectedHardwareId(hardwareId);
    if (hardwareId !== null) {
      setSelectedRackId(null);
      setNodeInspectNonce((prev) => prev + 1);
      setFocusTarget({ kind: 'hardware', id: hardwareId });
    } else {
      setFocusTarget(null);
    }
  }, []);

  const handleOpenPowerPanel = useCallback(() => {
    if (focusTargetRef.current?.kind === 'desk') {
      return;
    }
    setFocusTarget(null);
    setPowerPanelNonce((prev) => prev + 1);
  }, []);

  const handleHudSelectHardware = useCallback((hardwareId: string | null) => {
    setSelectedHardwareId(hardwareId);
    if (hardwareId !== null) {
      setSelectedRackId(null);
    }
  }, []);

  const handleReset = useCallback(() => {
    const currentUser = authUserRef.current;
    const prevState = latestStateRef.current;
    if (currentUser) {
      clearLocalSave({ userId: currentUser.id });
    }
    const fresh = createInitialState({
      difficulty: prevState.difficulty,
      saveEpoch: prevState.saveEpoch + 1,
    });
    applyHydratedState(fresh);
    setFocusTarget(null);
    lastAutosavedTickRef.current = -1;
    if (currentUser) {
      void persistSnapshot(fresh, { forceCloud: true });
    }
  }, [applyHydratedState, persistSnapshot]);

  const handleSignIn = useCallback(
    async (email: string, password: string): Promise<AuthActionResult> => {
      isHydratingAuthRef.current = true;
      try {
        const res = await signInWithEmail(email, password);
        if (!res.ok || !res.user) {
          return { ok: false, error: translateSignInError(res.error) };
        }

        const summary = toAuthUserSummary(res.user);
        await hydrateUserSave(res.user.id);
        lastAutosavedTickRef.current = -1;
        authUserRef.current = summary;
        setAuthUser(summary);

        return { ok: true };
      } finally {
        isHydratingAuthRef.current = false;
      }
    },
    [hydrateUserSave],
  );

  const handleRegister = useCallback(
    async (payload: {
      readonly username: string;
      readonly email: string;
      readonly password: string;
      readonly inviteCode: string;
    }): Promise<AuthActionResult> => {
      isHydratingAuthRef.current = true;
      try {
        const reg = await registerWithInviteCode(payload);
        if (!reg.ok) {
          return {
            ok: false,
            error: translateRegisterError(reg.status, reg.error),
          };
        }

        const signInRes = await signInWithEmail(payload.email, payload.password);
        if (!signInRes.ok || !signInRes.user) {
          return {
            ok: false,
            error: translateSignInError(signInRes.error),
          };
        }

        const summary = toAuthUserSummary(signInRes.user);
        await hydrateUserSave(signInRes.user.id);
        lastAutosavedTickRef.current = -1;
        authUserRef.current = summary;
        setAuthUser(summary);

        return { ok: true };
      } finally {
        isHydratingAuthRef.current = false;
      }
    },
    [hydrateUserSave],
  );

  const handleRequestPasswordReset = useCallback(
    async (email: string): Promise<AuthActionResult> => {
      const res = await requestPasswordReset(email);
      if (!res.ok) {
        return {
          ok: false,
          error: translatePasswordResetError(res.error),
        };
      }
      return { ok: true };
    },
    [],
  );

  const handleUpdatePassword = useCallback(
    async (password: string): Promise<AuthActionResult> => {
      isHydratingAuthRef.current = true;
      try {
        const res = await updateUserPassword(password);
        if (!res.ok) {
          return {
            ok: false,
            error: translateUpdatePasswordError(res.error),
          };
        }

        const resolvedUser = res.user ?? (await getAuthenticatedUser());
        isPasswordRecoveryRef.current = false;
        setIsPasswordRecovery(false);

        if (resolvedUser) {
          const summary = toAuthUserSummary(resolvedUser);
          await hydrateUserSave(resolvedUser.id);
          lastAutosavedTickRef.current = -1;
          authUserRef.current = summary;
          setAuthUser(summary);
        }

        setPasswordRecoveryNotice('Contraseña actualizada correctamente.');
        return { ok: true };
      } finally {
        isHydratingAuthRef.current = false;
      }
    },
    [hydrateUserSave],
  );

  useEffect(() => {
    if (!passwordRecoveryNotice) return;
    const timerId = window.setTimeout(() => {
      setPasswordRecoveryNotice(null);
    }, 6000);
    return () => {
      window.clearTimeout(timerId);
    };
  }, [passwordRecoveryNotice]);

  const handleSignOut = useCallback(async () => {
    // Pause and lock immediately before async sign-out
    isPasswordRecoveryRef.current = false;
    setIsPasswordRecovery(false);
    setPasswordRecoveryNotice(null);
    authUserRef.current = null;
    setAuthUser(null);
    setSyncStatus('local');
    setLastCloudSaveAt(null);
    setFocusTarget(null);
    applyHydratedState(createInitialState());
    lastAutosavedTickRef.current = -1;
    await signOutUser();
  }, [applyHydratedState]);

  const handleManualSave = useCallback(async () => {
    await persistSnapshot(latestStateRef.current, { forceCloud: true });
  }, [persistSnapshot]);

  const handleExportSave = useCallback(() => {
    try {
      const snapshot = latestStateRef.current;
      const json = serializeGameState(snapshot);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `devops-tycoon-save-tick-${snapshot.tick}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      // Safe no-op in headless or restricted download contexts
    }
  }, []);

  if (isLoadingAuth || isPasswordRecovery || !authUser) {
    return (
      <AuthGate
        isLoadingAuth={isLoadingAuth}
        isPasswordRecovery={isPasswordRecovery}
        cloudConfigured={cloudConfigured}
        onSignIn={handleSignIn}
        onRegister={handleRegister}
        onRequestPasswordReset={handleRequestPasswordReset}
        onUpdatePassword={handleUpdatePassword}
      />
    );
  }

  return (
    <main
      style={{
        position: 'relative',
        width: '100%',
        height: '100dvh',
        margin: 0,
        padding: 0,
        overflow: 'hidden',
      }}
    >
      <PixiCanvas
        gameState={gameState}
        selectedHardwareId={selectedHardwareId}
        selectedRackId={selectedRackId}
        focusTarget={focusTarget}
        isDebugging={focusTarget?.kind === 'desk'}
        viewLens={viewLens}
        showServerTelemetryLabels={uxPrefs.showServerTelemetryLabels}
        onToggleServerTelemetryLabels={() =>
          handleUpdateUxPrefs({
            ...uxPrefs,
            showServerTelemetryLabels: !uxPrefs.showServerTelemetryLabels,
          })
        }
        onCycleViewLens={handleCycleViewLens}
        onSceneSound={handlePlaySfx}
        onSelectHardware={handleCanvasSelectHardware}
        onSelectRack={handleCanvasSelectRack}
        onSmartMaintain={handleSmartMaintain}
        onStartInstallDelivery={handleStartInstallDelivery}
        onOpenPowerPanel={handleOpenPowerPanel}
        onBuyRoomWing={(wingId) =>
          handleDispatch({ type: 'BUY_ROOM_WING', wingId })
        }
      />
      <HudOverlay
        gameState={gameState}
        selectedHardwareId={selectedHardwareId}
        selectedRackId={selectedRackId}
        nodeInspectNonce={nodeInspectNonce}
        powerPanelNonce={powerPanelNonce}
        authUser={authUser}
        syncStatus={syncStatus}
        lastCloudSaveAt={lastCloudSaveAt}
        externalNotice={passwordRecoveryNotice ?? handoverNotice}
        onDismissExternalNotice={() => {
          setPasswordRecoveryNotice(null);
          setHandoverNotice(null);
        }}
        onTriggerShiftHandover={handleTriggerShiftHandover}
        viewLens={viewLens}
        onSetViewLens={setViewLens}
        isAutoPaused={isAutoPaused}
        uxPrefs={uxPrefs}
        onUpdateUxPrefs={handleUpdateUxPrefs}
        onOverlayBlockingChange={setIsOverlayBlockingSim}
        audioSettings={audioSettings}
        onUpdateAudioSettings={handleUpdateAudioSettings}
        onPlaySfx={handlePlaySfx}
        onExportSave={handleExportSave}
        onSelectHardware={handleHudSelectHardware}
        onSelectRack={setSelectedRackId}
        onFocusChange={setFocusTarget}
        onDispatch={handleDispatch}
        onReset={handleReset}
        onSignOut={handleSignOut}
        onManualSave={handleManualSave}
        initialOpenTab={
          import.meta.env.DEV &&
          (showcaseMode === 'phase4_rack' || showcaseMode === 'nb_rack_10u_modal')
            ? 'node'
            : null
        }
        initialOpenNews={
          import.meta.env.DEV && showcaseMode === 'phase4_news'
        }
        initialDebugSession={
          import.meta.env.DEV && showcaseMode === 'phase4_ssh'
            ? {
                incidentId: 'qa_inc_psu',
                hardwareId: 'qa_r5_u1',
                hostname: 'qa_r5-n1',
              }
            : null
        }
      />
    </main>
  );
}

export default App;
