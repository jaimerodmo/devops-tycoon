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
