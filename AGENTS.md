# AGENTS.md — DevOps Tycoon

Guía y reglas globales del repositorio para agentes de IA y desarrolladores.

## 1. Visión y Arquitectura

**DevOps Tycoon** es un juego 2D de gestión y estrategia sobre la evolución de la infraestructura y la vida de un ingeniero DevOps (Bare Metal → Virtualización → Kubernetes → IaC & GitOps).

La arquitectura separa estrictamente la simulación, los datos, el renderizado y la interfaz:

- `src/engine/` — Motor de simulación puro y determinista (ticks, economía, incidentes, capacidad, progresión).
- `src/data/` — Definiciones estáticas y balanceo del juego (hardware, eras, eventos, costes, SLAs) en JSON/TS.
- `src/canvas/` — Escena 2D, sprites, cámara e interacciones visuales en PixiJS.
- `src/ui/` — HUD, terminales, paneles de control y modales en React.
- `docs/` — Documentación de diseño (`GDD.md`) y decisiones de arquitectura.

## 2. Reglas de Oro

1. **Pureza del motor (`src/engine/`)**:
   - `src/engine/` debe ser **100% TypeScript puro**.
   - **Prohibido** importar `react`, `react-dom`, `pixi.js`, APIs del navegador (`window`, `document`, `HTMLElement`) o librerías de UI dentro de `src/engine/`.
   - Toda la lógica del motor debe ser testeable de forma *headless* con Vitest.

2. **Diseño Data-Driven (`src/data/`)**:
   - Los balances, costes, capacidades, probabilidades de incidentes, tiempos y eventos deben definirse en `src/data/` (TS/JSON), nunca hardcodeados dentro de la lógica de `src/engine/`.

3. **Validación Obligatoria**:
   - Antes de entregar cualquier cambio, ejecuta y verifica sin errores:
     - `npm run typecheck`
     - `npm test`
     - `npm run build`

4. **Convención de Commits**:
   - Usa **Conventional Commits**:
     - `feat:` nueva funcionalidad
     - `fix:` corrección de errores
     - `chore:` mantenimiento, dependencias, configuración
     - `docs:` documentación (`README.md`, `docs/GDD.md`, `AGENTS.md`)
     - `refactor:` refactorización sin cambio de comportamiento
     - `test:` añadir o corregir tests

## 3. Directrices Mobile-First (Obligatorio)

El juego está diseñado prioritariamente para smartphones (**Mobile-First**). Toda interfaz en `src/ui/` y escena en `src/canvas/` debe cumplir obligatoriamente estas reglas:

1. **Interacción Táctil Primero**:
   - Todos los controles interactivos (botones, selectores, nodos tocables, tabs) deben tener un objetivo táctil mínimo de **`44x44px`**.
   - **Cero dependencias de `hover`**: ninguna información crítica, tooltip o acción puede depender de `:hover` o puntero de ratón. Usa estados explícitos de toque/selección (`:active`, selección persistente, modales o drawers).

2. **Viewport Dinámico (`100dvh`) y Áreas Seguras**:
   - Usa **`100dvh`** en lugar de `100vh` para contenedores a pantalla completa, evitando recortes o saltos provocados por las barras de direcciones/navegación dinámicas en navegadores móviles.
   - Respeta las áreas seguras de dispositivos con notch o barra de inicio (`viewport-fit=cover` y `env(safe-area-inset-*)` en elementos de HUD pegados a los bordes).

3. **Prevención de Gestos Accidentales del Navegador**:
   - Aplica `touch-action: none` en el `<canvas>` de PixiJS y su contenedor para evitar scroll, *pinch-zoom* o *pull-to-refresh* durante la interacción con la escena.
   - Aplica `user-select: none` (y `-webkit-user-select: none`) y desactiva el zoom por doble toque (`touch-action: manipulation` en la UI global y viewport móvil configurado), junto con `overscroll-behavior: none` y `-webkit-tap-highlight-color: transparent`.

4. **Optimización de PixiJS para GPU Móvil**:
   - Limita siempre la densidad de píxeles del renderer con `resolution: Math.min(window.devicePixelRatio, 2)` y `autoDensity: true` para evitar sobrecalentamiento y caídas de FPS en pantallas 3x/4x.
   - Mantén un **límite estricto de partículas**, evita filtros de pantalla completa costosos en cada frame y reutiliza geometrías/texturas siempre que sea posible.

