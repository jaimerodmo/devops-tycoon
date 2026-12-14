import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { PixiCanvas, type CameraFocusTarget } from './canvas/PixiCanvas.tsx';
import { SIMULATION_CONFIG } from './data/index.ts';
import {
  applyAction,
  createInitialState,
  stepTick,
} from './engine/index.ts';
import type { GameAction, GameState, SmartTapTarget } from './engine/index.ts';
import {
  AUTOSAVE_TIME_INTERVAL_MS,
  clearLocalSave,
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
  signInWithEmail,
  signOutUser,
} from './services/supabase.ts';
import { AuthGate } from './ui/AuthGate.tsx';
import { HudOverlay } from './ui/HudOverlay.tsx';
import type {
  AuthActionResult,
  AuthUserSummary,
  CloudSyncStatus,
} from './ui/ProfileSheet.tsx';

export interface AppProps {
  readonly initialAuthUser?: AuthUserSummary | null;
  readonly initialLoadingAuth?: boolean;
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

export function App({
  initialAuthUser,
  initialLoadingAuth,
  initialGameState,
}: AppProps = {}) {
  const [gameState, setGameState] = useState<GameState>(
    () => initialGameState ?? createInitialState(),
  );
  const latestStateRef = useRef<GameState>(gameState);
  const lastAutosavedTickRef = useRef<number>(-1);

  const cloudConfigured = isSupabaseConfigured();
  const [authUser, setAuthUser] = useState<AuthUserSummary | null>(
    () => initialAuthUser ?? null,
  );
  const authUserRef = useRef<AuthUserSummary | null>(initialAuthUser ?? null);
  const [isLoadingAuth, setIsLoadingAuth] = useState<boolean>(
    () =>
      initialLoadingAuth ?? (initialAuthUser === undefined ? true : false),
  );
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
    () => gameState.hardware[0]?.id ?? null,
  );
  const [selectedRackId, setSelectedRackId] = useState<string | null>(
    () => gameState.racks[0]?.id ?? null,
  );
  const [nodeInspectNonce, setNodeInspectNonce] = useState(0);
  const [focusTarget, setFocusTarget] = useState<CameraFocusTarget | null>(null);

  const applyHydratedState = useCallback((next: GameState) => {
    latestStateRef.current = next;
    setGameState(next);
    setSelectedHardwareId(next.hardware[0]?.id ?? null);
    setSelectedRackId(next.racks[0]?.id ?? null);
  }, []);

  const persistSnapshot = useCallback(async (state: GameState) => {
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

    setSyncStatus('syncing');
    const result = await saveToCloud(state);
    if (result.ok) {
      setSyncStatus('synced');
      if (result.updatedAt) {
        setLastCloudSaveAt(result.updatedAt);
      }
    } else if (result.skipped) {
      setSyncStatus('local');
    } else {
      setSyncStatus('error');
    }
  }, []);

  const hydrateUserSave = useCallback(
    async (userId: string) => {
      setSyncStatus('syncing');
      const resolved = await loadBestSave({ userId });

      if (resolved.source === 'cloud' && resolved.envelope) {
        applyHydratedState(resolved.envelope.state);
        setLastCloudSaveAt(resolved.envelope.updatedAt);
        setSyncStatus('synced');
        return;
      }

      if (resolved.source === 'local' && resolved.envelope) {
        applyHydratedState(resolved.envelope.state);
        const pushRes = await saveToCloud(resolved.envelope.state);
        if (pushRes.ok) {
          setSyncStatus('synced');
          if (pushRes.updatedAt) setLastCloudSaveAt(pushRes.updatedAt);
        } else {
          setSyncStatus(pushRes.skipped ? 'local' : 'error');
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
    if (initialAuthUser !== undefined) {
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      setAuthUser(null);
      authUserRef.current = null;
      setSyncStatus('local');
      setIsLoadingAuth(false);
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

        const summary = toAuthUserSummary(user);
        await hydrateUserSave(user.id);
        if (cancelled) return;

        lastAutosavedTickRef.current = -1;
        authUserRef.current = summary;
        setAuthUser(summary);
      } finally {
        isHydratingAuthRef.current = false;
        if (!cancelled) {
          setIsLoadingAuth(false);
        }
      }
    };

    void bootstrapSession();

    const { data: authSub } = client.auth.onAuthStateChange((_event, session) => {
      if (cancelled) return;
      if (!session?.user) {
        authUserRef.current = null;
        setAuthUser(null);
        setSyncStatus('local');
        setLastCloudSaveAt(null);
        setFocusTarget(null);
        applyHydratedState(createInitialState());
        lastAutosavedTickRef.current = -1;
        setIsLoadingAuth(false);
        return;
      }

      if (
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
          if (cancelled) return;
          lastAutosavedTickRef.current = -1;
          authUserRef.current = summary;
          setAuthUser(summary);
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
  }, [applyHydratedState, hydrateUserSave, initialAuthUser]);

  // Periodic time-based (15s) + visibilitychange + pagehide autosave (only when authenticated)
  useEffect(() => {
    if (isLoadingAuth || !authUser) {
      return;
    }

    const flush = () => {
      void persistSnapshot(latestStateRef.current);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flush();
      }
    };

    const handlePageHide = () => {
      flush();
    };

    const timerId = window.setInterval(flush, AUTOSAVE_TIME_INTERVAL_MS);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      window.clearInterval(timerId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [authUser, isLoadingAuth, persistSnapshot]);

  // Periodic tick-based autosave every 15 ticks (deduplicated per tick, only when authenticated)
  useEffect(() => {
    if (isLoadingAuth || !authUser) {
      return;
    }
    if (
      !shouldAutosaveOnTick(gameState.tick) ||
      lastAutosavedTickRef.current === gameState.tick
    ) {
      return;
    }
    lastAutosavedTickRef.current = gameState.tick;
    void persistSnapshot(gameState);
  }, [authUser, gameState, isLoadingAuth, persistSnapshot]);

  // Simulation loop: strictly blocked while auth is loading or unauthenticated
  useEffect(() => {
    if (
      isLoadingAuth ||
      !authUser ||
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
  }, [authUser, gameState.speed, gameState.status, isLoadingAuth]);

  const handleDispatch = useCallback((action: GameAction) => {
    if (!authUserRef.current) return;
    setGameState((prev) => applyAction(prev, action));
  }, []);

  const handleSmartMaintain = useCallback((target: SmartTapTarget) => {
    if (!authUserRef.current) return;
    setGameState((prev) =>
      applyAction(prev, { type: 'SMART_MAINTAIN', target }),
    );
  }, []);

  const handleStartInstallDelivery = useCallback((deliveryId: string) => {
    if (!authUserRef.current) return;
    setGameState((prev) =>
      applyAction(prev, { type: 'START_INSTALL_DELIVERY', deliveryId }),
    );
  }, []);

  const handleCanvasSelectRack = useCallback((rackId: string | null) => {
    setSelectedRackId(rackId);
    if (rackId !== null) {
      setNodeInspectNonce((prev) => prev + 1);
      setFocusTarget({ kind: 'rack', id: rackId });
    } else {
      setFocusTarget(null);
    }
  }, []);

  const handleCanvasSelectHardware = useCallback((hardwareId: string | null) => {
    setSelectedHardwareId(hardwareId);
    if (hardwareId !== null) {
      setSelectedRackId(null);
      setNodeInspectNonce((prev) => prev + 1);
      setFocusTarget({ kind: 'hardware', id: hardwareId });
    } else {
      setFocusTarget(null);
    }
  }, []);

  const handleHudSelectHardware = useCallback((hardwareId: string | null) => {
    setSelectedHardwareId(hardwareId);
    if (hardwareId !== null) {
      setSelectedRackId(null);
    }
  }, []);

  const handleReset = useCallback(() => {
    const currentUser = authUserRef.current;
    if (currentUser) {
      clearLocalSave({ userId: currentUser.id });
    }
    const fresh = createInitialState();
    applyHydratedState(fresh);
    setFocusTarget(null);
    lastAutosavedTickRef.current = -1;
    if (currentUser) {
      void persistSnapshot(fresh);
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

  const handleSignOut = useCallback(async () => {
    // Pause and lock immediately before async sign-out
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
    await persistSnapshot(latestStateRef.current);
  }, [persistSnapshot]);

  if (isLoadingAuth || !authUser) {
    return (
      <AuthGate
        isLoadingAuth={isLoadingAuth}
        cloudConfigured={cloudConfigured}
        onSignIn={handleSignIn}
        onRegister={handleRegister}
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
        onSelectHardware={handleCanvasSelectHardware}
        onSelectRack={handleCanvasSelectRack}
        onSmartMaintain={handleSmartMaintain}
        onStartInstallDelivery={handleStartInstallDelivery}
      />
      <HudOverlay
        gameState={gameState}
        selectedHardwareId={selectedHardwareId}
        selectedRackId={selectedRackId}
        nodeInspectNonce={nodeInspectNonce}
        authUser={authUser}
        syncStatus={syncStatus}
        lastCloudSaveAt={lastCloudSaveAt}
        onSelectHardware={handleHudSelectHardware}
        onSelectRack={setSelectedRackId}
        onFocusChange={setFocusTarget}
        onDispatch={handleDispatch}
        onReset={handleReset}
        onSignOut={handleSignOut}
        onManualSave={handleManualSave}
      />
    </main>
  );
}

export default App;
