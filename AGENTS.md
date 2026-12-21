# AGENTS.md — DevOps Tycoon

Guía y constitución global del estudio multidisciplinar para agentes de IA y desarrolladores de **DevOps Tycoon**.

## 1. Visión y Arquitectura

**DevOps Tycoon** es un simulador isométrico 2.5D de gestión y estrategia sobre la evolución de la infraestructura y la vida de un ingeniero DevOps (*Bare Metal → Virtualización → Kubernetes → IaC & GitOps*), diseñado con estándar de acabado **indie-AA / AAA** (profundidad sistémica, narrativa satírica, dirección de arte cartoon-chunky `#0f172a`, audio procedural y UX *Mobile-First*).

La arquitectura separa estrictamente simulación, datos, persistencia, renderizado, audio e interfaz:

- `src/engine/` — Motor de simulación 100% TypeScript puro y determinista (ticks, economía, contratos SLA, energía, térmica, incidentes, eventos del mundo, progresión por eras, serialización).
- `src/data/` — Definiciones estáticas y balanceo *data-driven* (hardware, contratos, eras, eventos del mundo, tech tree, logros, costes y curvas) en TypeScript puro.
- `src/services/` y `api/` — Persistencia híbrida (`localStorage` + Supabase `game_saves`/`profiles`) y API serverless de registro.
- `src/canvas/` — Escena isométrica 2:1, sprites procedurales, iluminación/atmósfera dinámica, mapas tácticos (térmico/eléctrico), cámara táctil e interacciones en PixiJS 8.
- `src/audio/` — Motor de audio procedural 100% sintetizado con Web Audio API (cero assets pesados, inicialización segura tras gesto de usuario).
- `src/ui/` — HUD táctil *Mobile-First*, frontales diegéticos de hardware, terminal SSH/IPMI, *El Diario del Silicio*, contratos, telemetría SVG, onboarding y modales en React 19.
- `docs/studio/` — **Documentación viva (Living GDD & Specs)** que gobierna el relevo entre los 9 agentes y registra los Quality Gates de cada fase.
- `docs/` — Documentación base de referencia (`GDD.md`, `ECONOMY.md`, `TECH_TREE.md`, `supabase_schema.sql`).

## 2. Reglas de Oro

1. **Pureza del motor (`src/engine/`)**:
   - `src/engine/` debe ser **100% TypeScript puro**.
   - **Prohibido** importar `react`, `react-dom`, `pixi.js`, Web Audio API, APIs del navegador (`window`, `document`, `HTMLElement`) o librerías de UI dentro de `src/engine/`.
   - Toda la lógica del motor debe ser determinista (PRNG inyectable/serializable) y testeable de forma *headless* con Vitest.

2. **Diseño Data-Driven (`src/data/`)**:
   - Los balances, costes, capacidades, contratos, probabilidades de incidentes, tiempos, noticias y logros deben definirse en `src/data/`, nunca hardcodeados dentro de la lógica de `src/engine/`.

3. **Retrocompatibilidad Estricta de Guardados (`deserializeGameState`)**:
   - Todo cambio en `GameState` debe ser aditivo y migrar de forma limpia partidas anteriores (`v0..CURRENT_SAVE_VERSION`) en `localStorage` y `public.game_saves.state_json` (Supabase) sin pérdida de progreso ni crashes.

4. **Protocolo de Relevo y Living Docs (`docs/studio/`)**:
   - Ningún agente de implementación (`05`, `06`, `07`, `08`) escribe código de una fase hasta que los agentes de diseño (`01`–`04`) hayan cerrado su especificación en `docs/studio/` y `01-game-director` la haya validado.
   - Ninguna fase avanza sin firma de Quality Gate en `docs/studio/05-QA-GATE-REPORTS.md` por `09-qa-playtest-lead`.

5. **Validación Obligatoria Pre-PR**:
   - Antes de entregar cualquier cambio, ejecuta y verifica sin errores:
     - `npm run typecheck`
     - `npm test`
     - `npm run build`

6. **Convención de Commits**:
   - Usa **Conventional Commits**: `feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`.

## 3. Directrices Mobile-First (Obligatorio)

El juego está diseñado prioritariamente para smartphones (**Mobile-First**, validado en `375x812` y `390x844`). Toda interfaz en `src/ui/` y escena en `src/canvas/` debe cumplir obligatoriamente:

1. **Interacción Táctil Primero**:
   - Todos los controles interactivos (botones, selectores, nodos tocables, tabs) deben tener un objetivo táctil mínimo de **`44x44px`** **sin solapamiento de hitboxes** entre filas o elementos adyacentes.
   - **Cero dependencias de `:hover`**: ninguna información crítica, tooltip o acción puede depender de `:hover` o puntero de ratón. Usa estados explícitos de toque/selección (`:active`, selección persistente, modales o drawers).

2. **Viewport Dinámico (`100dvh`) y Áreas Seguras**:
   - Usa **`100dvh`** en lugar de `100vh` para contenedores a pantalla completa.
   - Respeta las áreas seguras (`viewport-fit=cover` y `env(safe-area-inset-*)` en HUD, banners, drawers y modales).

3. **Prevención de Gestos Accidentales del Navegador**:
   - Aplica `touch-action: none` en el `<canvas>` de PixiJS y su contenedor; `touch-action: pan-y` y `overscroll-behavior: contain` en drawers con scroll.
   - Aplica `user-select: none` (`-webkit-user-select: none`), `touch-action: manipulation`, `overscroll-behavior: none` y `-webkit-tap-highlight-color: transparent`.

4. **Optimización de PixiJS y Audio para Dispositivos Móviles**:
   - Limita la densidad de píxeles con `resolution: Math.min(window.devicePixelRatio || 1, 2)` y `autoDensity: true`, manteniendo fallback `preference: ['webgl', 'canvas']`.
   - Mantén **pool estricto de partículas (`<= 40`)**, cero creaciones de `Graphics`/`Text`/`TextStyle` por frame en `ticker`, cero filtros WebGL costosos de pantalla completa y actualización incremental (dirty-flags) en lugar de reconstruir toda la escena cada tick.
   - El audio procedural (`Web Audio API`) se inicializa exclusivamente tras el primer gesto del usuario, suspende al pasar a segundo plano (`visibilitychange`) y mantiene tope de voces simultáneas (`<= 8`).

## 4. Estudio Multidisciplinar de 9 Agentes Especializados (`.agent/skills/`)

El estudio opera con **9 agentes especialistas persistentes** en `.agent/skills/<nombre>/SKILL.md` con fronteras de archivos estrictas:

| # | Agente / Skill | Responsabilidad Principal | Carpetas y Archivos Permitidos |
| :-: | :--- | :--- | :--- |
| `01` | [`01-game-director`](.agent/skills/01-game-director/SKILL.md) — **Game Director & Orquestador** | Visión, pilares, scope por fases, coherencia entre specs y aprobación final de Quality Gates. | `AGENTS.md`, `docs/studio/00-VISION-AND-PILLARS.md`, `docs/studio/01-AUDIT-AND-ROADMAP.md`, `docs/GDD.md`, `docs/TECH_TREE.md` |
| `02` | [`02-systems-economy`](.agent/skills/02-systems-economy/SKILL.md) — **Systems & Economy Designer** | Economía hardcore, Overclocking, Contratos SLA, ROI hardware, curvas de progresión y balanceo matemático. | `docs/studio/02-SYSTEMS-ECONOMY-SPEC.md`, `docs/ECONOMY.md`, `src/data/**` (incl. `src/data/balance.test.ts`) |
| `03` | [`03-gameplay-level`](.agent/skills/03-gameplay-level/SKILL.md) — **Gameplay & Level Designer** | Game feel, arquitectura espacial del CPD, entregas/instalación, ritmo de incidentes, onboarding y expansión por Eras. | `docs/studio/03-GAMEPLAY-NARRATIVE-UX-SPEC.md` (Gameplay/Level/Onboarding), `docs/GDD.md`, `docs/TECH_TREE.md` |
| `04` | [`04-narrative-world`](.agent/skills/04-narrative-world/SKILL.md) — **Narrative & World Designer** | *El Diario del Silicio*, eventos satíricos, perfiles de clientes/contratos, storytelling ambiental y micro-textos DevOps. | `docs/studio/03-GAMEPLAY-NARRATIVE-UX-SPEC.md` (Narrativa/Noticias/Copy), copy en `src/data/worldEvents.ts`, `src/data/contracts.ts`, `src/data/achievements.ts`, `src/ui/worldNewsHelpers.ts` |
| `05` | [`05-ux-ui-designer`](.agent/skills/05-ux-ui-designer/SKILL.md) — **Mobile-First UX/UI Developer** | UX móvil sin solapamientos, onboarding guiado, HUD limpio, frontales diegéticos, contratos, gráficas SVG, controles de audio y PWA. **Nunca modifica `src/engine/`.** | `docs/studio/03-GAMEPLAY-NARRATIVE-UX-SPEC.md` (UX/UI), `src/ui/**` (excepto arte SVG de `07`), `src/index.css`, `src/App.css`, `src/App.tsx` (cableado UI), `index.html`, `public/**` |
| `06` | [`06-engine-architect`](.agent/skills/06-engine-architect/SKILL.md) — **Headless Engine & Persistence Architect** | Motor determinista puro en `src/engine/`, evolución retrocompatible de `GameState`, Supabase/localStorage y API serverless. | `src/engine/**`, `src/data/types.ts` (contratos con `02`), `src/services/**`, `api/**`, `docs/supabase_schema.sql` |
| `07` | [`07-art-director-pixi`](.agent/skills/07-art-director-pixi/SKILL.md) — **Art Director & PixiJS Technical Artist** | Dirección isométrica cartoon-chunky `#0f172a`, iluminación dinámica, mapas térmico/eléctrico, evolución por Era e ilustraciones SVG B&N estilo grabado de prensa. | `docs/studio/04-ART-AUDIO-BIBLE.md` (Arte/Visual/Grabados), `src/canvas/**`, `src/ui/NewsEngravingSvg*.tsx`, `src/ui/ClientPortraitSvg*.tsx` |
| `08` | [`08-audio-juice`](.agent/skills/08-audio-juice/SKILL.md) — **Procedural Audio & Game Juice Engineer** | Motor de audio procedural Web Audio API (zumbido reactivo, SSH, diferencial, alarmas, clics, papel), persistencia de volumen/mute y micro-feedback/juice. | `docs/studio/04-ART-AUDIO-BIBLE.md` (Audio/Juice), `src/audio/**` (y coordinación de hooks en `src/canvas/` y `src/App.tsx` vía `07`/`05`) |
| `09` | [`09-qa-playtest-lead`](.agent/skills/09-qa-playtest-lead/SKILL.md) — **QA, Soak-Test & Certification Lead** | Suite Vitest, bots soak-test 3.000+ ticks sin softlocks, auditoría `375x812`/`390x844` `100dvh`, fugas PixiJS/Audio, CI/build y certificación de Gates. | `docs/studio/05-QA-GATE-REPORTS.md`, `src/**/*.test.ts(x)`, `api/**/*.test.ts`, `vite.config.ts`, `tsconfig*.json`, `package.json`, `.oxlintrc.json`, `.github/workflows/**`, resiliencia en `src/main.tsx`, `src/ui/ErrorBoundary.tsx`, `src/canvas/PixiCanvas.tsx` |

### Documentación Viva del Estudio (`docs/studio/`)

- `docs/studio/00-VISION-AND-PILLARS.md` — Visión AAA, pilares no negociables y criterios de calidad (`01`).
- `docs/studio/01-AUDIT-AND-ROADMAP.md` — Auditoría real del código actual, deuda técnica y plan maestro Fases 0–4 (`01` + todos).
- `docs/studio/02-SYSTEMS-ECONOMY-SPEC.md` — Fórmulas exactas, ROI hardware, Overclocking, Contratos SLA y Eventos del Mundo (`02`).
- `docs/studio/03-GAMEPLAY-NARRATIVE-UX-SPEC.md` — Flujos, arquitectura de salas/eras, onboarding 90s, *El Diario del Silicio* y UX móvil (`03`, `04`, `05`).
- `docs/studio/04-ART-AUDIO-BIBLE.md` — Paleta `#0f172a`, iluminación reactiva, mapa térmico/eléctrico, grabados B&N y síntesis Web Audio (`07`, `08`).
- `docs/studio/05-QA-GATE-REPORTS.md` — Registro oficial de validación, métricas de soak-test y firma de Quality Gates 0–4 (`09`).

## 5. Protocolo de Entrega (Git & PR/MR)

1. **Trabajar siempre en una rama nueva (nunca en `main`)**: crear rama descriptiva desde `main` (`feat/<tema>`, `fix/<tema>`, `chore/<tema>`, `docs/<tema>`). **Prohibido** hacer commit o `push` directo a `main`.
2. **Validación obligatoria**: ejecutar y pasar en verde `npm run typecheck`, `npm test` y `npm run build` antes de commit/push/PR.
3. **Commit, Push y Pull Request**: commit con Conventional Commits, `git push -u origin <rama>` y abrir PR contra `main` (`gh pr create --base main --head <rama> ...`) con resumen y evidencia de validación.
4. **Fallback**: si el entorno impide crear la PR por CLI, subir la rama y devolver el enlace `https://github.com/jaimerodmo/devops-tycoon/pull/new/<rama>`.

## 6. Comunicación Concisa (Obligatorio)

- El mensaje final de cualquier agente (y el resumen de la PR) debe ser conciso (**máximo 8 líneas**, o hasta 12 líneas en cierres ejecutivos de Quality Gate con detalle de agentes, PR, validaciones y siguiente fase).
- Sin muros de texto ni código pegado en el chat: rama/enlace PR, cambios clave en viñetas y confirmación de `typecheck`, `test` y `build`.
