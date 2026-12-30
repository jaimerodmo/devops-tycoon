import { useEffect, useRef, useState } from 'react';
import { Application, TextureSource } from 'pixi.js';
import type { SoundEffectId } from '../audio/index.ts';
import type { RoomWingId } from '../data/index.ts';
import type { GameState, SmartTapTarget } from '../engine/index.ts';
import {
  IconBolt,
  IconCenter,
  IconEye,
  IconFlame,
  IconTelemetryTag,
  IconZoomIn,
  IconZoomOut,
} from '../ui/DevOpsIcons.tsx';
import type { TacticalViewLens } from './isoMath.ts';
import {
  ServerRoomScene,
  type CameraFocusTarget,
} from './ServerRoomScene.ts';
import './pixiCanvas.css';

export type { CameraFocusTarget, TacticalViewLens };

interface PixiCanvasProps {
  readonly gameState: GameState;
  readonly selectedHardwareId: string | null;
  readonly selectedRackId: string | null;
  readonly focusTarget?: CameraFocusTarget | null;
  readonly isDebugging?: boolean;
  readonly viewLens?: TacticalViewLens;
  readonly showServerTelemetryLabels?: boolean;
  readonly onToggleServerTelemetryLabels?: () => void;
  readonly onCycleViewLens?: () => void;
  readonly onSceneSound?: (sfx: SoundEffectId) => void;
  readonly onSelectHardware: (id: string | null) => void;
  readonly onSelectRack: (rackId: string | null) => void;
  readonly onSmartMaintain: (target: SmartTapTarget) => void;
  readonly onStartInstallDelivery?: (deliveryId: string) => void;
  readonly onOpenPowerPanel?: () => void;
  readonly onBuyRoomWing?: (wingId: RoomWingId) => void;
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
  showServerTelemetryLabels = false,
  onToggleServerTelemetryLabels,
  onCycleViewLens,
  onSceneSound,
  onSelectHardware,
  onSelectRack,
  onSmartMaintain,
  onStartInstallDelivery,
  onOpenPowerPanel,
  onBuyRoomWing,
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
  const latestTelemetryLabelsRef = useRef<boolean>(showServerTelemetryLabels);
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
  const onBuyRoomWingRef = useRef<((wingId: RoomWingId) => void) | undefined>(
    onBuyRoomWing,
  );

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
    latestTelemetryLabelsRef.current = showServerTelemetryLabels;
    onSceneSoundRef.current = onSceneSound;
    onSelectRef.current = onSelectHardware;
    onSelectRackRef.current = onSelectRack;
    onSmartMaintainRef.current = onSmartMaintain;
    onStartInstallDeliveryRef.current = onStartInstallDelivery;
    onOpenPowerPanelRef.current = onOpenPowerPanel;
    onBuyRoomWingRef.current = onBuyRoomWing;
  }, [
    gameState,
    selectedHardwareId,
    selectedRackId,
    focusTarget,
    isDebugging,
    viewLens,
    showServerTelemetryLabels,
    onSceneSound,
    onSelectHardware,
    onSelectRack,
    onSmartMaintain,
    onStartInstallDelivery,
    onOpenPowerPanel,
    onBuyRoomWing,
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

        // Force global nearest-neighbor filtering with zero mipmaps for crisp pixel-art textures
        TextureSource.defaultOptions.scaleMode = 'nearest';
        TextureSource.defaultOptions.autoGenerateMipmaps = false;

        await app.init({
          background: '#263B52',
          width: initialWidth,
          height: initialHeight,
          antialias: false,
          roundPixels: true,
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
        canvasEl.style.imageRendering = 'pixelated';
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
          (wingId) => {
            onBuyRoomWingRef.current?.(wingId);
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
        scene.setShowServerTelemetryLabels(latestTelemetryLabelsRef.current);

        if (import.meta.env.DEV && typeof window !== 'undefined') {
          (
            window as unknown as {
              __DEVOPS_VISUAL_QA__?: {
                readonly isReady: () => boolean;
                readonly focusWorldPoint: (
                  gx: number,
                  gy: number,
                  zoom: number,
                  elevation?: number,
                ) => void;
                readonly resetCamera: () => void;
                readonly setViewLens: (lens: TacticalViewLens) => void;
                readonly setDebugMode: (active: boolean) => void;
                readonly setShowServerTelemetryLabels: (show: boolean) => void;
                readonly stagePhase3Showcase: (
                  preset: 'crew' | 'debug' | 'blackout' | 'thermal',
                ) => void;
                readonly stageWingShowcase: (
                  preset: 'chars' | 'core_plots' | 'expanded_l' | 'multi_aisle',
                ) => void;
                readonly stageNanoBananaShowcase: (
                  preset: 'full_cpd' | 'scale_check' | 'sprites_gallery' | 'wings_expansion',
                ) => void;
                readonly stagePrecisionShowcase: (
                  preset:
                    | 'racks_empty_1u_2u'
                    | 'cable_drops_firewalls'
                    | 'sharpness_office'
                    | 'full_mobile',
                ) => void;
                readonly getAtlasStats: () => {
                  readonly pages: number;
                  readonly vramBytes: number;
                  readonly spriteCount: number;
                  readonly externalCount: number;
                };
                readonly getCameraState: () => {
                  readonly x: number;
                  readonly y: number;
                  readonly zoom: number;
                  readonly defaultZoom: number;
                  readonly viewportW: number;
                  readonly viewportH: number;
                };
              };
            }
          ).__DEVOPS_VISUAL_QA__ = {
            isReady: () =>
              sceneRef.current !== null &&
              !cancelled &&
              sceneRef.current.areExternalSpritesReady(),
            focusWorldPoint: (gx, gy, zoom, elevation) => {
              sceneRef.current?.focusWorldPoint(gx, gy, zoom, elevation);
            },
            resetCamera: () => {
              sceneRef.current?.resetCamera();
            },
            setViewLens: (lens) => {
              sceneRef.current?.setViewLens(lens);
            },
            setDebugMode: (active) => {
              sceneRef.current?.setDebugMode(active);
            },
            setShowServerTelemetryLabels: (show) => {
              sceneRef.current?.setShowServerTelemetryLabels(show);
            },
            stagePhase3Showcase: (preset) => {
              sceneRef.current?.stagePhase3Showcase(preset);
            },
            stageWingShowcase: (preset) => {
              sceneRef.current?.stageWingShowcase(preset);
            },
            stageNanoBananaShowcase: (preset) => {
              sceneRef.current?.stageNanoBananaShowcase(preset);
            },
            stagePrecisionShowcase: (preset) => {
              sceneRef.current?.stagePrecisionShowcase(preset);
            },
            getAtlasStats: () =>
              sceneRef.current?.getAtlasStats() ?? {
                pages: 0,
                vramBytes: 0,
                spriteCount: 0,
                externalCount: 0,
              },
            getCameraState: () =>
              sceneRef.current?.getCameraState() ?? {
                x: 0,
                y: 0,
                zoom: 1,
                defaultZoom: 1,
                viewportW: initialWidth,
                viewportH: initialHeight,
              },
          };
        }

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
      if (import.meta.env.DEV && typeof window !== 'undefined') {
        delete (
          window as unknown as { __DEVOPS_VISUAL_QA__?: unknown }
        ).__DEVOPS_VISUAL_QA__;
      }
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

  useEffect(() => {
    sceneRef.current?.setShowServerTelemetryLabels(showServerTelemetryLabels);
  }, [showServerTelemetryLabels]);

  if (initError) {
    return (
      <div role="alert" className="pixi-error-backdrop">
        <div className="pixi-error-card">
          <strong className="pixi-error-title">
            No se pudo iniciar la escena 2D
          </strong>
          <p className="pixi-error-desc">{initError.message}</p>
          <button
            type="button"
            className="pixi-error-btn"
            onClick={() => setRetryToken((prev) => prev + 1)}
          >
            Reintentar renderizado
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="pixi-shell">
      <div ref={containerRef} className="pixi-mount" />

      {viewLens !== 'normal' ? (
        <div
          className={`pixi-lens-legend ${
            viewLens === 'thermal'
              ? 'pixi-lens-legend-thermal'
              : 'pixi-lens-legend-electrical'
          }`}
          role="status"
          aria-live="polite"
          data-testid="pixi-lens-legend"
        >
          {viewLens === 'thermal' ? (
            <>
              <span className="pixi-lens-swatch pixi-swatch-cool" />
              <span>22°C</span>
              <span className="pixi-lens-swatch pixi-swatch-warn" />
              <span>30°C</span>
              <span className="pixi-lens-swatch pixi-swatch-hot" />
              <span>38°C+</span>
            </>
          ) : (
            <>
              <span className="pixi-lens-swatch pixi-swatch-ok" />
              <span>&lt;75%</span>
              <span className="pixi-lens-swatch pixi-swatch-warn" />
              <span>75–95%</span>
              <span className="pixi-lens-swatch pixi-swatch-hot" />
              <span>&gt;95%</span>
            </>
          )}
        </div>
      ) : null}

      <div
        role="group"
        aria-label="Controles de cámara y capa táctica"
        className="pixi-camera-dock"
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
            className={`pixi-cam-btn ${
              viewLens === 'thermal'
                ? 'pixi-cam-btn-thermal'
                : viewLens === 'electrical'
                  ? 'pixi-cam-btn-electrical'
                  : 'pixi-cam-btn-lens'
            }`}
            onClick={() => {
              onSceneSoundRef.current?.('ui_click');
              onCycleViewLens();
            }}
          >
            {viewLens === 'thermal' ? (
              <IconFlame size={18} />
            ) : viewLens === 'electrical' ? (
              <IconBolt size={18} />
            ) : (
              <IconEye size={18} />
            )}
          </button>
        ) : null}
        {onToggleServerTelemetryLabels ? (
          <button
            type="button"
            data-testid="pixi-labels-toggle-btn"
            aria-label={
              showServerTelemetryLabels
                ? 'Ocultar etiquetas de telemetría sobre servidores'
                : 'Mostrar etiquetas de telemetría (RPS y ocupación) sobre servidores'
            }
            aria-pressed={showServerTelemetryLabels}
            className={`pixi-cam-btn ${
              showServerTelemetryLabels
                ? 'pixi-cam-btn-labels-on'
                : 'pixi-cam-btn-lens'
            }`}
            onClick={() => {
              onSceneSoundRef.current?.('ui_click');
              onToggleServerTelemetryLabels();
            }}
          >
            <IconTelemetryTag size={18} />
          </button>
        ) : null}
        <button
          type="button"
          aria-label="Acercar cámara"
          className="pixi-cam-btn"
          onClick={() => {
            onSceneSoundRef.current?.('ui_click');
            sceneRef.current?.zoomIn();
          }}
        >
          <IconZoomIn size={18} />
        </button>
        <button
          type="button"
          aria-label="Alejar cámara"
          className="pixi-cam-btn"
          onClick={() => {
            onSceneSoundRef.current?.('ui_click');
            sceneRef.current?.zoomOut();
          }}
        >
          <IconZoomOut size={18} />
        </button>
        <button
          type="button"
          aria-label="Centrar vista CPD"
          className="pixi-cam-btn pixi-cam-btn-lens"
          onClick={() => {
            onSceneSoundRef.current?.('ui_click');
            sceneRef.current?.resetCamera();
          }}
        >
          <IconCenter size={18} />
        </button>
      </div>
      {contextLost ? (
        <div role="status" className="pixi-context-lost-banner">
          <span>Contexto WebGL interrumpido. Recuperando escena...</span>
          <button
            type="button"
            className="pixi-context-lost-btn"
            onClick={() => setRetryToken((prev) => prev + 1)}
          >
            Reiniciar vista 2D
          </button>
        </div>
      ) : null}
    </div>
  );
}
