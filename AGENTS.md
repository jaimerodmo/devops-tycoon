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

## 4. Equipo de Agentes Especializados (`.agent/skills/`)

El repositorio incluye **6 agentes especializados persistentes** definidos en `.agent/skills/<nombre>/SKILL.md` para trabajar por dominio sin repetir contexto ni romper fronteras de arquitectura:

| # | Agente / Skill | Responsabilidad | Carpetas y Archivos Permitidos |
| :-: | :--- | :--- | :--- |
| `01` | [`01-game-designer`](.agent/skills/01-game-designer/SKILL.md) — **Game Designer & Narrativa DevOps** | Diseño de mecánicas, narrativa DevOps, incidentes realistas, contratos *data-driven* y progresión por eras. | `docs/GDD.md`, `docs/TECH_TREE.md` |
| `02` | [`02-economy-balancer`](.agent/skills/02-economy-balancer/SKILL.md) — **Economy & Systems Balancer** | Modelado económico, curvas de tráfico/térmica/burnout/SLA, datos estáticos en TypeScript puro y tests de balanceo (sin UI). | `docs/ECONOMY.md`, `src/data/` (incl. `src/data/balance.test.ts`) |
| `03` | [`03-engine-dev`](.agent/skills/03-engine-dev/SKILL.md) — **Headless Engine Developer** | Motor de simulación 100% TypeScript puro, determinista con RNG inyectable, estado JSON-serializable y tests *headless* en Vitest. | `src/engine/` |
| `04` | [`04-pixi-artist`](.agent/skills/04-pixi-artist/SKILL.md) — **PixiJS 2D Artist & Animator** | Escena 2D estilo *Jetpack Joyride* chunky (contornos `#111827`), hardware reconocible, personaje DevOps animado, optimización GPU móvil (`devicePixelRatio <= 2`) y limpieza de memoria. | `src/canvas/` |
| `05` | [`05-mobile-ui-dev`](.agent/skills/05-mobile-ui-dev/SKILL.md) — **Mobile-First UI/HUD Developer** | HUD táctil (`>= 44px`), drawers, `100dvh`, `safe-area-inset`, cero dependencia de `:hover` y configuración PWA. **Nunca modifica `src/engine/`.** | `src/ui/`, `src/index.css`, `src/App.css`, `src/App.tsx` (cableado UI), `index.html`, `public/` (PWA) |
| `06` | [`06-qa-debugger`](.agent/skills/06-qa-debugger/SKILL.md) — **QA, Simulación & Build Debugger** | Diagnóstico de builds de producción/Vercel, errores WebGL/`React.StrictMode`, Error Boundaries, simulaciones *headless* y validación en viewport móvil `390x844`. | `src/**/*.test.ts(x)`, config de build/CI (`vite.config.ts`, `tsconfig*.json`, `package.json`, `.github/workflows/`), resiliencia en `src/main.tsx`, `src/ui/ErrorBoundary.tsx` y `src/canvas/PixiCanvas.tsx` |

### Regla Obligatoria Pre-PR para Agentes de Código

- **Cualquier agente que modifique código o tests (`02` al `06`) debe ejecutar y pasar en verde antes de abrir una PR:**
  1. `npm run typecheck`
  2. `npm test`
  3. `npm run build`
- Cada agente debe respetar estrictamente sus carpetas permitidas y coordinar cambios transversales mediante *handoff* al agente propietario de cada capa.

## 5. Protocolo de Entrega (Git & PR/MR)

Este protocolo es **obligatorio** para cualquier agente de IA o desarrollador al entregar cualquier cambio en el repositorio (código, tests, configuración o documentación):

1. **Trabajar siempre en una rama nueva (nunca en `main`)**:
   - Crea siempre una rama nueva a partir de `main` con un nombre descriptivo (por ejemplo: `feat/<tema>`, `fix/<tema>`, `chore/<tema>`, `docs/<tema>`).
   - **Prohibido** hacer commits o `push` directos sobre `main`.

2. **Pasar la validación obligatoria**:
   - Antes de hacer commit/push o abrir la PR, ejecuta y verifica sin errores:
     - `npm run typecheck`
     - `npm test`
     - `npm run build`

3. **Commit, Push a `origin` y Pull Request contra `main`**:
   - Haz commit siguiendo **Conventional Commits** (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`).
   - Sube la rama al remoto: `git push -u origin <rama>`.
   - Abre siempre una **Pull Request** contra `main` (por ejemplo con `gh pr create --base main --head <rama> --title "..." --body "..."`) incluyendo un resumen claro de los cambios realizados y el resultado de las validaciones.

4. **Fallback si el sandbox impide abrir la PR**:
   - Si el entorno o sandbox no permite crear la PR mediante CLI o herramienta, sube igualmente la rama a `origin` y devuelve siempre al usuario el enlace directo para abrirla:
     - `https://github.com/jaimerodmo/devops-tycoon/pull/new/<rama>`

## 6. Comunicación Concisa (Obligatorio)

- El mensaje final de cualquier agente al terminar una tarea (y el resumen de la PR) debe tener **un máximo de 8 líneas**.
- Sin explicaciones largas ni código pegado en el chat: solo rama/enlace PR, lista breve de cambios en viñetas y confirmación de que `typecheck`, `test` y `build` pasaron.

