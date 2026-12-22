import { useEffect, useRef, useState } from 'react';
import { Application } from 'pixi.js';
import type { SoundEffectId } from '../audio/index.ts';
import type { GameState, SmartTapTarget } from '../engine/index.ts';
import type { TacticalViewLens } from './isoMath.ts';
import {
  ServerRoomScene,
  type CameraFocusTarget,
} from './ServerRoomScene.ts';

export type { CameraFocusTarget, TacticalViewLens };

interface PixiCanvasProps {
  readonly gameState: GameState;
  readonly selectedHardwareId: string | null;
  readonly selectedRackId: string | null;
  readonly focusTarget?: CameraFocusTarget | null;
  readonly isDebugging?: boolean;
  readonly viewLens?: TacticalViewLens;
  readonly onCycleViewLens?: () => void;
  readonly onSceneSound?: (sfx: SoundEffectId) => void;
  readonly onSelectHardware: (id: string | null) => void;
  readonly onSelectRack: (rackId: string | null) => void;
  readonly onSmartMaintain: (target: SmartTapTarget) => void;
  readonly onStartInstallDelivery?: (deliveryId: string) => void;
  readonly onOpenPowerPanel?: () => void;
}

interface RendererFailure {
  readonly message: string;
}

/**
 * Mounts and manages the PixiJS 8 Application lifecycle safely under React.StrictMode,
 * with automatic WebGL -> Canvas2D fallback, ResizeObserver syncing, and mobile GPU limits.
 */
export function PixiCanvas({
  gameState,
  selectedHardwareId,
  selectedRackId,
  focusTarget = null,
  isDebugging = false,
  viewLens = 'normal',
  onCycleViewLens,
  onSceneSound,
  onSelectHardware,
  onSelectRack,
  onSmartMaintain,
  onStartInstallDelivery,
  onOpenPowerPanel,
}: PixiCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasElRef = useRef<HTMLCanvasElement | null>(null);
  const sceneRef = useRef<ServerRoomScene | null>(null);
  const latestStateRef = useRef<GameState>(gameState);
  const latestSelectedRef = useRef<string | null>(selectedHardwareId);
  const latestSelectedRackRef = useRef<string | null>(selectedRackId);
  const latestFocusTargetRef = useRef<CameraFocusTarget | null>(focusTarget);
  const latestIsDebuggingRef = useRef<boolean>(isDebugging);
  const latestViewLensRef = useRef<TacticalViewLens>(viewLens);
  const onSceneSoundRef = useRef<((sfx: SoundEffectId) => void) | undefined>(
    onSceneSound,
  );
  const onSelectRef = useRef<(id: string | null) => void>(onSelectHardware);
  const onSelectRackRef = useRef<(rackId: string | null) => void>(onSelectRack);
  const onSmartMaintainRef =
    useRef<(target: SmartTapTarget) => void>(onSmartMaintain);
  const onStartInstallDeliveryRef = useRef<((deliveryId: string) => void) | undefined>(
    onStartInstallDelivery,
  );
  const onOpenPowerPanelRef = useRef<(() => void) | undefined>(onOpenPowerPanel);

  const [initError, setInitError] = useState<RendererFailure | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [retryToken, setRetryToken] = useState(0);

  useEffect(() => {
    latestStateRef.current = gameState;
    latestSelectedRef.current = selectedHardwareId;
    latestSelectedRackRef.current = selectedRackId;
    latestFocusTargetRef.current = focusTarget;
    latestIsDebuggingRef.current = isDebugging;
    latestViewLensRef.current = viewLens;
    onSceneSoundRef.current = onSceneSound;
    onSelectRef.current = onSelectHardware;
    onSelectRackRef.current = onSelectRack;
    onSmartMaintainRef.current = onSmartMaintain;
    onStartInstallDeliveryRef.current = onStartInstallDelivery;
    onOpenPowerPanelRef.current = onOpenPowerPanel;
  }, [
    gameState,
    selectedHardwareId,
    selectedRackId,
    focusTarget,
    isDebugging,
    viewLens,
    onSceneSound,
    onSelectHardware,
    onSelectRack,
    onSmartMaintain,
    onStartInstallDelivery,
    onOpenPowerPanel,
  ]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let initialized = false;
    let resizeObserver: ResizeObserver | null = null;
    let canvasEl: HTMLCanvasElement | null = null;

    const app = new Application();

    const handleContextLost = (event: Event): void => {
      event.preventDefault();
      if (!cancelled) {
        setContextLost(true);
      }
    };

    const handleContextRestored = (): void => {
      if (!cancelled) {
        setContextLost(false);
        sceneRef.current?.forceResync();
      }
    };

    const syncSize = (): void => {
      if (cancelled || !initialized) return;
      const nextWidth = Math.max(
        1,
        Math.round(container.clientWidth || window.innerWidth || 390),
      );
      const nextHeight = Math.max(
        1,
        Math.round(container.clientHeight || window.innerHeight || 844),
      );
      app.renderer.resize(nextWidth, nextHeight);
      sceneRef.current?.resize(nextWidth, nextHeight);
    };

    const initPixi = async (): Promise<void> => {
      try {
        const initialWidth = Math.max(
          1,
          Math.round(container.clientWidth || window.innerWidth || 390),
        );
        const initialHeight = Math.max(
          1,
          Math.round(container.clientHeight || window.innerHeight || 844),
        );

        await app.init({
          background: '#0f172a',
          width: initialWidth,
          height: initialHeight,
          antialias: true,
          preference: ['webgl', 'canvas'],
          resolution: Math.min(window.devicePixelRatio || 1, 2),
          autoDensity: true,
        });

        if (cancelled) {
          try {
            app.destroy(true, { children: true });
          } catch {
            // Safe cleanup if aborted during React.StrictMode double mount
          }
          return;
        }

        initialized = true;
        canvasEl = app.canvas;
        canvasElRef.current = canvasEl;
        canvasEl.style.display = 'block';
        canvasEl.style.width = '100%';
        canvasEl.style.height = '100%';
        canvasEl.style.touchAction = 'none';
        canvasEl.setAttribute(
          'aria-label',
          `Sala de servidores Era ${latestStateRef.current.currentEra}`,
        );

        canvasEl.addEventListener('webglcontextlost', handleContextLost, false);
        canvasEl.addEventListener(
          'webglcontextrestored',
          handleContextRestored,
          false,
        );

        container.replaceChildren(canvasEl);

        const scene = new ServerRoomScene(
          app,
          (id) => {
            onSelectRef.current(id);
          },
          (target) => {
            onSmartMaintainRef.current(target);
          },
          (rackId) => {
            onSelectRackRef.current(rackId);
          },
          (deliveryId) => {
            onStartInstallDeliveryRef.current?.(deliveryId);
          },
          () => {
            onOpenPowerPanelRef.current?.();
          },
          (sfx) => {
            onSceneSoundRef.current?.(sfx);
          },
        );
        sceneRef.current = scene;
        scene.resize(initialWidth, initialHeight);
        scene.updateState(
          latestStateRef.current,
          latestSelectedRef.current,
          latestSelectedRackRef.current,
        );
        scene.setFocusTarget(latestFocusTargetRef.current);
        scene.setDebugMode(latestIsDebuggingRef.current);
        scene.setViewLens(latestViewLensRef.current);

        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver(() => {
            syncSize();
          });
          resizeObserver.observe(container);
        }
        window.addEventListener('resize', syncSize);
        setInitError(null);
        setContextLost(false);
      } catch (err) {
        if (cancelled) return;
        const message =
          err instanceof Error
            ? err.message
            : 'No se pudo inicializar el renderizador 2D (WebGL/Canvas).';
        console.error('[DevOps Tycoon] PixiJS initialization failed:', err);
        setInitError({ message });
      }
    };

    void initPixi();

    return () => {
      cancelled = true;
      window.removeEventListener('resize', syncSize);
      resizeObserver?.disconnect();
      if (canvasEl) {
        canvasEl.removeEventListener('webglcontextlost', handleContextLost);
        canvasEl.removeEventListener(
          'webglcontextrestored',
          handleContextRestored,
        );
      }
      canvasElRef.current = null;
      if (sceneRef.current) {
        sceneRef.current.destroy();
        sceneRef.current = null;
      }
      if (initialized) {
        try {
          app.destroy(true, { children: true });
        } catch {
          // Ignore teardown errors if WebGL context was already lost
        }
      }
    };
  }, [retryToken]);

  useEffect(() => {
    sceneRef.current?.updateState(gameState, selectedHardwareId, selectedRackId);
    if (canvasElRef.current) {
      canvasElRef.current.setAttribute(
        'aria-label',
        `Sala de servidores Era ${gameState.currentEra}`,
      );
    }
  }, [gameState, selectedHardwareId, selectedRackId]);

  useEffect(() => {
    sceneRef.current?.setFocusTarget(focusTarget);
  }, [focusTarget]);

  useEffect(() => {
    sceneRef.current?.setDebugMode(isDebugging);
  }, [isDebugging]);

  useEffect(() => {
    sceneRef.current?.setViewLens(viewLens);
  }, [viewLens]);

  if (initError) {
    return (
      <div
        role="alert"
        style={{
          width: '100%',
          height: '100dvh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '20px',
          backgroundColor: '#0f172a',
          color: '#f8fafc',
        }}
      >
        <div
          style={{
            maxWidth: '420px',
            backgroundColor: '#1e293b',
            border: '1px solid #f59e0b',
            borderRadius: '12px',
            padding: '18px',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
          }}
        >
          <strong style={{ fontSize: '16px' }}>
            No se pudo iniciar la escena 2D
          </strong>
          <p style={{ margin: 0, fontSize: '13px', color: '#cbd5e1' }}>
            {initError.message}
          </p>
          <button
            type="button"
            onClick={() => setRetryToken((prev) => prev + 1)}
            style={{
              minHeight: '44px',
              padding: '10px 16px',
              borderRadius: '8px',
              border: '1px solid #38bdf8',
              backgroundColor: '#0284c7',
              color: '#f8fafc',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Reintentar renderizado
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        touchAction: 'none',
      }}
    >
      <div
        ref={containerRef}
        style={{
          width: '100%',
          height: '100%',
          overflow: 'hidden',
          touchAction: 'none',
        }}
      />
      <div
        role="group"
        aria-label="Controles de cámara y capa táctica"
        style={{
          position: 'absolute',
          right: 'max(10px, env(safe-area-inset-right))',
          bottom: 'calc(84px + env(safe-area-inset-bottom))',
          display: 'flex',
          flexDirection: 'column',
          gap: '6px',
          zIndex: 15,
          pointerEvents: 'auto',
        }}
      >
        {onCycleViewLens ? (
          <button
            type="button"
            aria-label={
              viewLens === 'thermal'
                ? 'Capa táctica: Mapa Térmico (toca para cambiar a Eléctrico)'
                : viewLens === 'electrical'
                  ? 'Capa táctica: Flujo Eléctrico (toca para volver a Normal)'
                  : 'Capa táctica: Vista Normal (toca para abrir Mapa Térmico)'
            }
            aria-pressed={viewLens !== 'normal'}
            onClick={() => {
              onSceneSoundRef.current?.('ui_click');
              onCycleViewLens();
            }}
            style={{
              minWidth: '44px',
              minHeight: '44px',
              borderRadius: '10px',
              border: `2px solid ${
                viewLens === 'thermal'
                  ? '#f97316'
                  : viewLens === 'electrical'
                    ? '#f59e0b'
                    : '#0f172a'
              }`,
              backgroundColor:
                viewLens === 'thermal'
                  ? 'rgba(154, 52, 18, 0.94)'
                  : viewLens === 'electrical'
                    ? 'rgba(120, 53, 15, 0.94)'
                    : 'rgba(15, 23, 42, 0.92)',
              color:
                viewLens === 'thermal'
                  ? '#fed7aa'
                  : viewLens === 'electrical'
                    ? '#fde68a'
                    : '#38bdf8',
              fontWeight: 800,
              fontSize: '16px',
              lineHeight: 1,
              cursor: 'pointer',
              boxShadow: '0 3px 0 #0f172a',
            }}
          >
            {viewLens === 'thermal'
              ? '🔥'
              : viewLens === 'electrical'
                ? '⚡'
                : '👁'}
          </button>
        ) : null}
        <button
          type="button"
          aria-label="Acercar cámara"
          onClick={() => {
            onSceneSoundRef.current?.('ui_click');
            sceneRef.current?.zoomIn();
          }}
          style={{
            minWidth: '44px',
            minHeight: '44px',
            borderRadius: '10px',
            border: '2px solid #0f172a',
            backgroundColor: 'rgba(30, 41, 59, 0.92)',
            color: '#f8fafc',
            fontWeight: 800,
            fontSize: '18px',
            lineHeight: 1,
            cursor: 'pointer',
            boxShadow: '0 3px 0 #0f172a',
          }}
        >
          +
        </button>
        <button
          type="button"
          aria-label="Alejar cámara"
          onClick={() => {
            onSceneSoundRef.current?.('ui_click');
            sceneRef.current?.zoomOut();
          }}
          style={{
            minWidth: '44px',
            minHeight: '44px',
            borderRadius: '10px',
            border: '2px solid #0f172a',
            backgroundColor: 'rgba(30, 41, 59, 0.92)',
            color: '#f8fafc',
            fontWeight: 800,
            fontSize: '18px',
            lineHeight: 1,
            cursor: 'pointer',
            boxShadow: '0 3px 0 #0f172a',
          }}
        >
          −
        </button>
        <button
          type="button"
          aria-label="Centrar vista CPD"
          onClick={() => {
            onSceneSoundRef.current?.('ui_click');
            sceneRef.current?.resetCamera();
          }}
          style={{
            minWidth: '44px',
            minHeight: '44px',
            borderRadius: '10px',
            border: '2px solid #0f172a',
            backgroundColor: 'rgba(15, 23, 42, 0.92)',
            color: '#38bdf8',
            fontWeight: 800,
            fontSize: '15px',
            lineHeight: 1,
            cursor: 'pointer',
            boxShadow: '0 3px 0 #0f172a',
          }}
        >
          ⌖
        </button>
      </div>
      {contextLost ? (
        <div
          role="status"
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: 'rgba(15, 23, 42, 0.85)',
            color: '#f8fafc',
            padding: '20px',
            textAlign: 'center',
          }}
        >
          <div>
            <p style={{ margin: '0 0 12px', fontWeight: 600 }}>
              Contexto WebGL interrumpido. Recuperando escena...
            </p>
            <button
              type="button"
              onClick={() => setRetryToken((prev) => prev + 1)}
              style={{
                minHeight: '44px',
                padding: '10px 16px',
                borderRadius: '8px',
                border: '1px solid #38bdf8',
                backgroundColor: '#0284c7',
                color: '#f8fafc',
                fontWeight: 600,
              }}
            >
              Reiniciar vista 2D
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
