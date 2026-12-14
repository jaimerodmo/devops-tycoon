import { useCallback, useEffect, useRef, useState } from 'react';
import { PixiCanvas, type CameraFocusTarget } from './canvas/PixiCanvas.tsx';
import { SIMULATION_CONFIG } from './data/index.ts';
import {
  applyAction,
  createInitialState,
  stepTick,
} from './engine/index.ts';
import type { GameAction, GameState, SmartTapTarget } from './engine/index.ts';
import {
  attachAutosaveLifecycle,
  clearLocalSave,
  loadBestSave,
  loadFromLocal,
  saveToCloud,
  saveToLocal,
  shouldAutosaveOnTick,
} from './services/persistence.ts';
import { isSupabaseConfigured } from './services/supabase.ts';
import { HudOverlay } from './ui/HudOverlay.tsx';

export function App() {
  const [gameState, setGameState] = useState<GameState>(
    () => loadFromLocal()?.state ?? createInitialState(),
  );
  const latestStateRef = useRef<GameState>(gameState);
  const lastAutosavedTickRef = useRef<number>(-1);

  useEffect(() => {
    latestStateRef.current = gameState;
  }, [gameState]);

  const [selectedHardwareId, setSelectedHardwareId] = useState<string | null>(
    () => gameState.hardware[0]?.id ?? null,
  );
  const [selectedRackId, setSelectedRackId] = useState<string | null>(
    () => gameState.racks[0]?.id ?? null,
  );
  const [nodeInspectNonce, setNodeInspectNonce] = useState(0);
  const [focusTarget, setFocusTarget] = useState<CameraFocusTarget | null>(null);

  // Hydrate newer cloud save on mount when Supabase is configured and user is signed in
  useEffect(() => {
    if (!isSupabaseConfigured()) {
      return;
    }

    let cancelled = false;
    void loadBestSave().then((resolved) => {
      if (cancelled || resolved.source !== 'cloud' || !resolved.envelope) {
        return;
      }
      const next = resolved.envelope.state;
      setGameState(next);
      setSelectedHardwareId(next.hardware[0]?.id ?? null);
      setSelectedRackId(next.racks[0]?.id ?? null);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  // Periodic time-based (15s) + visibilitychange + pagehide autosave
  useEffect(() => {
    return attachAutosaveLifecycle(() => latestStateRef.current);
  }, []);

  // Periodic tick-based autosave every 15 ticks (deduplicated per tick)
  useEffect(() => {
    if (
      !shouldAutosaveOnTick(gameState.tick) ||
      lastAutosavedTickRef.current === gameState.tick
    ) {
      return;
    }
    lastAutosavedTickRef.current = gameState.tick;
    saveToLocal(gameState);
    void saveToCloud(gameState);
  }, [gameState]);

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
  }, []);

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
      />
      <HudOverlay
        gameState={gameState}
        selectedHardwareId={selectedHardwareId}
        selectedRackId={selectedRackId}
        nodeInspectNonce={nodeInspectNonce}
        onSelectHardware={handleHudSelectHardware}
        onSelectRack={setSelectedRackId}
        onFocusChange={setFocusTarget}
        onDispatch={handleDispatch}
        onReset={handleReset}
      />
    </main>
  );
}

export default App;
