import { useCallback, useEffect, useState } from 'react';
import { PixiCanvas } from './canvas/PixiCanvas.tsx';
import { SIMULATION_CONFIG } from './data/index.ts';
import {
  applyAction,
  createInitialState,
  stepTick,
} from './engine/index.ts';
import type { GameAction, GameState, SmartTapTarget } from './engine/index.ts';
import { HudOverlay } from './ui/HudOverlay.tsx';

export function App() {
  const [gameState, setGameState] = useState<GameState>(() =>
    createInitialState(),
  );
  const [selectedHardwareId, setSelectedHardwareId] = useState<string | null>(
    () => gameState.hardware[0]?.id ?? null,
  );
  const [selectedRackId, setSelectedRackId] = useState<string | null>(
    () => gameState.racks[0]?.id ?? null,
  );
  const [rackInspectNonce, setRackInspectNonce] = useState(0);
  const [focusedRackId, setFocusedRackId] = useState<string | null>(null);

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
      setRackInspectNonce((prev) => prev + 1);
      setFocusedRackId(rackId);
    } else {
      setFocusedRackId(null);
    }
  }, []);

  const handleReset = useCallback(() => {
    const fresh = createInitialState();
    setGameState(fresh);
    setSelectedHardwareId(fresh.hardware[0]?.id ?? null);
    setSelectedRackId(fresh.racks[0]?.id ?? null);
    setFocusedRackId(null);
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
        focusedRackId={focusedRackId}
        onSelectHardware={setSelectedHardwareId}
        onSelectRack={handleCanvasSelectRack}
        onSmartMaintain={handleSmartMaintain}
      />
      <HudOverlay
        gameState={gameState}
        selectedHardwareId={selectedHardwareId}
        selectedRackId={selectedRackId}
        rackInspectNonce={rackInspectNonce}
        onSelectHardware={setSelectedHardwareId}
        onSelectRack={setSelectedRackId}
        onRackFocusChange={setFocusedRackId}
        onDispatch={handleDispatch}
        onReset={handleReset}
      />
    </main>
  );
}

export default App;
