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
  loadFromLocal,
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
import { HudOverlay } from './ui/HudOverlay.tsx';
import type {
  AuthActionResult,
  AuthUserSummary,
  CloudSyncStatus,
} from './ui/ProfileSheet.tsx';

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
    return 'La sincronización en la nube no está configurada en este entorno.';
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

export function App() {
  const [gameState, setGameState] = useState<GameState>(
    () => loadFromLocal()?.state ?? createInitialState(),
  );
  const latestStateRef = useRef<GameState>(gameState);
  const lastAutosavedTickRef = useRef<number>(-1);

  const cloudConfigured = isSupabaseConfigured();
  const [authUser, setAuthUser] = useState<AuthUserSummary | null>(null);
  const authUserRef = useRef<AuthUserSummary | null>(null);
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
    setGameState(next);
    setSelectedHardwareId(next.hardware[0]?.id ?? null);
    setSelectedRackId(next.racks[0]?.id ?? null);
  }, []);

  const persistSnapshot = useCallback(
    async (state: GameState, forceCloud = false) => {
      saveToLocal(state);
      if (!authUserRef.current && !forceCloud) {
        setSyncStatus('local');
        return;
      }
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
    },
    [],
  );

  // Hydrate auth session and most recent save (local vs cloud) on mount
  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) {
      return;
    }

    let cancelled = false;

    const bootstrapSession = async () => {
      const user = await getAuthenticatedUser(client);
      if (cancelled) return;

      if (!user) {
        setAuthUser(null);
        setSyncStatus('local');
        return;
      }

      const summary = toAuthUserSummary(user);
      setAuthUser(summary);
      authUserRef.current = summary;
      setSyncStatus('syncing');

      const resolved = await loadBestSave({ client });
      if (cancelled) return;

      if (resolved.source === 'cloud' && resolved.envelope) {
        applyHydratedState(resolved.envelope.state);
        setLastCloudSaveAt(resolved.envelope.updatedAt);
        setSyncStatus('synced');
      } else if (resolved.source === 'local' && resolved.envelope) {
        const pushRes = await saveToCloud(resolved.envelope.state, { client });
        if (cancelled) return;
        if (pushRes.ok) {
          setSyncStatus('synced');
          if (pushRes.updatedAt) setLastCloudSaveAt(pushRes.updatedAt);
        } else {
          setSyncStatus(pushRes.skipped ? 'local' : 'error');
        }
      } else {
        setSyncStatus('synced');
      }
    };

    void bootstrapSession();

    const { data: authSub } = client.auth.onAuthStateChange((_event, session) => {
      if (cancelled) return;
      if (session?.user) {
        setAuthUser(toAuthUserSummary(session.user));
      } else {
        setAuthUser(null);
        setSyncStatus('local');
        setLastCloudSaveAt(null);
      }
    });

    return () => {
      cancelled = true;
      authSub.subscription.unsubscribe();
    };
  }, [applyHydratedState]);

  // Periodic time-based (15s) + visibilitychange + pagehide autosave
  useEffect(() => {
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
  }, [persistSnapshot]);

  // Periodic tick-based autosave every 15 ticks (deduplicated per tick)
  useEffect(() => {
    if (
      !shouldAutosaveOnTick(gameState.tick) ||
      lastAutosavedTickRef.current === gameState.tick
    ) {
      return;
    }
    lastAutosavedTickRef.current = gameState.tick;
    void persistSnapshot(gameState);
  }, [gameState, persistSnapshot]);

  useEffect(() => {
    if (gameState.status !== 'running' || gameState.speed <= 0) {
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
  }, [gameState.status, gameState.speed]);

  const handleDispatch = useCallback((action: GameAction) => {
    setGameState((prev) => applyAction(prev, action));
  }, []);

  const handleSmartMaintain = useCallback((target: SmartTapTarget) => {
    setGameState((prev) =>
      applyAction(prev, { type: 'SMART_MAINTAIN', target }),
    );
  }, []);

  const handleStartInstallDelivery = useCallback((deliveryId: string) => {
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
    clearLocalSave();
    const fresh = createInitialState();
    setGameState(fresh);
    setSelectedHardwareId(fresh.hardware[0]?.id ?? null);
    setSelectedRackId(fresh.racks[0]?.id ?? null);
    setFocusTarget(null);
    if (authUserRef.current && isSupabaseConfigured()) {
      void persistSnapshot(fresh, true);
    }
  }, [persistSnapshot]);

  const handleSignIn = useCallback(
    async (email: string, password: string): Promise<AuthActionResult> => {
      const res = await signInWithEmail(email, password);
      if (!res.ok || !res.user) {
        return { ok: false, error: translateSignInError(res.error) };
      }

      const summary = toAuthUserSummary(res.user);
      setAuthUser(summary);
      authUserRef.current = summary;
      setSyncStatus('syncing');

      const resolved = await loadBestSave();
      if (resolved.source === 'cloud' && resolved.envelope) {
        applyHydratedState(resolved.envelope.state);
        setLastCloudSaveAt(resolved.envelope.updatedAt);
        setSyncStatus('synced');
      } else {
        const pushRes = await saveToCloud(latestStateRef.current);
        if (pushRes.ok) {
          setSyncStatus('synced');
          if (pushRes.updatedAt) setLastCloudSaveAt(pushRes.updatedAt);
        } else {
          setSyncStatus(pushRes.skipped ? 'local' : 'error');
        }
      }

      return { ok: true };
    },
    [applyHydratedState],
  );

  const handleRegister = useCallback(
    async (payload: {
      readonly username: string;
      readonly email: string;
      readonly password: string;
      readonly inviteCode: string;
    }): Promise<AuthActionResult> => {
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
      setAuthUser(summary);
      authUserRef.current = summary;
      await persistSnapshot(latestStateRef.current, true);
      return { ok: true };
    },
    [persistSnapshot],
  );

  const handleSignOut = useCallback(async () => {
    await signOutUser();
    setAuthUser(null);
    authUserRef.current = null;
    setSyncStatus('local');
    setLastCloudSaveAt(null);
  }, []);

  const handleManualSave = useCallback(async () => {
    await persistSnapshot(latestStateRef.current, true);
  }, [persistSnapshot]);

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
        cloudConfigured={cloudConfigured}
        authUser={authUser}
        syncStatus={syncStatus}
        lastCloudSaveAt={lastCloudSaveAt}
        onSelectHardware={handleHudSelectHardware}
        onSelectRack={setSelectedRackId}
        onFocusChange={setFocusTarget}
        onDispatch={handleDispatch}
        onReset={handleReset}
        onSignIn={handleSignIn}
        onRegister={handleRegister}
        onSignOut={handleSignOut}
        onManualSave={handleManualSave}
      />
    </main>
  );
}

export default App;
