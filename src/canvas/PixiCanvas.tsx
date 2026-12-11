import { useEffect, useRef } from 'react';
import { Application } from 'pixi.js';

export function PixiCanvas() {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let initialized = false;
    const app = new Application();

    void app
      .init({
        background: '#0f172a',
        resizeTo: container,
        antialias: true,
        resolution: Math.min(window.devicePixelRatio || 1, 2),
        autoDensity: true,
      })
      .then(() => {
        if (cancelled) {
          app.destroy(true, { children: true });
          return;
        }
        initialized = true;
        app.canvas.style.touchAction = 'none';
        container.appendChild(app.canvas);
      });

    return () => {
      cancelled = true;
      if (initialized) {
        app.destroy(true, { children: true });
      }
    };
  }, []);

  return (
    <div
      ref={containerRef}
      style={{
        width: '100%',
        height: '100dvh',
        overflow: 'hidden',
        touchAction: 'none',
      }}
    />
  );
}
