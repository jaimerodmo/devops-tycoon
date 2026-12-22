# AGENTS.md — DevOps Tycoon

Constitución operativa y gobierno del estudio multidisciplinar AA/AAA de **DevOps Tycoon**.

---

## 1. Visión, Pilares y Arquitectura

**DevOps Tycoon** aspira a ser el **simulador isométrico 2.5D de referencia** sobre la evolución de la infraestructura tecnológica y el crecimiento de un ingeniero DevOps (*Bare Metal → Virtualización → Kubernetes → IaC & GitOps*), combinando profundidad sistémica, identidad visual profesional, humor técnico brillante, audio procedural adaptativo y excelencia táctil *Mobile-First*.

### Pilares No Negociables del Estudio (v2.0)

1. **Profundidad Estratégica, Cero Estrés Tóxico**: La tensión nace de decisiones de arquitectura, capacidad, automatización y gestión del riesgo —nunca de cuentas atrás imposibles, falta de pausa o micromanejo repetitivo sin salida.
2. **Fallo Recuperable, Nunca Castigo Destructivo**: Equivocarse debe generar drama, coste táctico y aprendizaje (rescates financieros, reestructuración, postmortems), nunca un reinicio forzoso desde cero salvo en modo *Hardcore/Ironman* explícito.
3. **Automatización como Fantasía Central**: Lo que empieza siendo trabajo manual en la Era 1 debe poder delegarse progresivamente a scripts, *runbooks*, telemetría y equipo técnico en Eras 2–4.
4. **Acabado Visual y Sensorial de Nivel Referente**: Cohesión total entre escena isométrica PixiJS, interfaz táctil *Mobile-First*, narrativa satírica y paisaje sonoro procedural no fatigante.

### Separación Arquitectónica Estricta

- `src/engine/` — Motor de simulación 100% TypeScript puro y determinista (ticks, economía, contratos SLA, energía, térmica, incidentes, automatización, equipo, eventos del mundo, progresión por eras, serialización).
- `src/data/` — Definiciones estáticas y balanceo *data-driven* (hardware, contratos, eras, eventos del mundo, tech tree, runbooks, roles de equipo, logros, costes y curvas) en TypeScript puro.
- `src/services/` y `api/` — Persistencia híbrida (`localStorage` + Supabase `game_saves`/`profiles`) y API serverless de registro.
- `src/canvas/` — Escena isométrica 2:1 en PixiJS 8 (entornos evolutivos por Era, sprites/materiales optimizados, personajes, iluminación reactiva, mapas tácticos y cámara táctil).
- `src/audio/` — Motor de audio procedural 100% sintetizado con Web Audio API (paisaje sonoro adaptativo, SFX diferenciados, mezcla segura y háptica móvil).
- `src/ui/` — Interfaz *Mobile-First* en React 19 con sistema de diseño unificado, iconografía SVG propietaria, frontales diegéticos, terminal SSH/IPMI, *El Diario del Silicio*, contratos, telemetría y onboarding.
- `docs/studio/` — **Documentación viva (Living GDD, Auditoría, Propuestas y Plan de Actuación)** que gobierna el relevo entre los 9 departamentos y certifica los Quality Gates.
- `docs/` — Documentación base de referencia (`GDD.md`, `ECONOMY.md`, `TECH_TREE.md`, `supabase_schema.sql`).

---

## 2. Reglas de Oro de Ingeniería y Producción

1. **Pureza del motor (`src/engine/`)**:
   - `src/engine/` debe ser **100% TypeScript puro**.
   - **Prohibido** importar `react`, `react-dom`, `pixi.js`, Web Audio API, APIs del navegador (`window`, `document`, `HTMLElement`), `Math.random()` o `Date.now()` dentro de `src/engine/`.
   - Toda la lógica del motor debe ser determinista (PRNG Mulberry32 inyectable/serializable) y verificable de forma *headless* con Vitest.

2. **Diseño 100% Data-Driven (`src/data/`)**:
   - Todo balance, coste, capacidad, contrato, probabilidad, temporizador, evento, regla de automatización, perfil de dificultad y logro se define en `src/data/`, nunca hardcodeado en `src/engine/`.

3. **Retrocompatibilidad Estricta de Guardados (`deserializeGameState`)**:
   - Todo cambio en `GameState` debe ser aditivo o versionado explícitamente (`saveVersion` migrado paso a paso `v0..CURRENT_SAVE_VERSION`) en `localStorage` y `public.game_saves.state_json` (Supabase), garantizando migración sin pérdida de progreso ni corrupción de partidas existentes.

4. **Protocolo de Relevo, Gobierno y Quality Gates (`docs/studio/`)**:
   - Ningún departamento de implementación (`05`, `06`, `07`, `08`) modifica `src/` para una fase hasta que la dirección creativa y diseño (`01`–`04`) hayan cerrado su especificación en `docs/studio/` y `01-game-director` haya validado coherencia con las decisiones aprobadas por el CEO.
   - Ninguna fase se considera cerrada sin validación objetiva y firma del Quality Gate en `docs/studio/05-QA-GATE-REPORTS.md` por `09-qa-playtest-lead` y visto bueno de `01-game-director`.

5. **Validación Obligatoria Pre-PR**:
   - Antes de entregar cualquier cambio, ejecutar y verificar en verde:
     - `npm run typecheck`
     - `npm run lint`
     - `npm test`
     - `npm run build`

6. **Convención de Commits**:
   - Usar **Conventional Commits**: `feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`.

---

## 3. Directrices Mobile-First y Accesibilidad (Obligatorio)

El juego está diseñado prioritariamente para smartphones (**Mobile-First**, certificado en `375x812` y `390x844`), escalando con limpieza a tablet y desktop:

1. **Interacción Táctil Primero**:
   - Todo control interactivo (botones, selectores, nodos, pestañas, cierres) debe tener un área táctil mínima de **`44x44px`** y **cero solapamientos** entre banners, toasts, onboarding, controles de cámara y drawers.
   - **Cero dependencias de `:hover`**: ninguna información crítica, tooltip o acción puede depender de `:hover`. Usar estados explícitos de selección, drawers o popovers táctiles.

2. **Viewport Dinámico (`100dvh`) y Áreas Seguras**:
   - Usar **`100dvh`** en contenedores a pantalla completa y respetar `viewport-fit=cover` con `env(safe-area-inset-*)` en toda la interfaz.

3. **Prevención de Gestos Accidentales del Navegador**:
   - `touch-action: none` en el `<canvas>` de PixiJS y su contenedor; `touch-action: pan-y` y `overscroll-behavior: contain` en drawers con scroll.
   - `user-select: none` (`-webkit-user-select: none`), `touch-action: manipulation`, `overscroll-behavior: none` y `-webkit-tap-highlight-color: transparent`.

4. **Rendimiento Móvil y Accesibilidad Sensorial**:
   - PixiJS 8: `resolution: Math.min(window.devicePixelRatio || 1, 2)`, `autoDensity: true`, fallback `preference: ['webgl', 'canvas']`, **pool estricto de partículas (`<= 40`)**, cero alocaciones por frame en `ticker`, texturas pre-horneadas/cacheadas y dirty-flags estructurales (nunca reconstruir la escena por cambios menores de temperatura o carga).
   - Audio procedural (`Web Audio API`): inicialización únicamente tras gesto de usuario, suspensión automática en segundo plano (`visibilitychange`), tope estricto de voces simultáneas (`<= 8`), silencio limpio en pausa (incluyendo bucles de emergencia) y control rápido de volumen/mute.
   - **Accesibilidad (`prefers-reduced-motion`)**: obligatorio respetar `prefers-reduced-motion: reduce` tanto en CSS como en efectos de PixiJS (prohibido parpadeo/estroboscopio/flicker no controlado).

---

## 4. Constitución del Estudio Multidisciplinar AA/AAA (9 Perfiles Senior)

El estudio opera bajo **9 direcciones y perfiles senior especializados** (respaldados por `.agent/skills/<nombre>/SKILL.md`), con responsabilidades, estándares de calidad y fronteras de código estrictas:

| # | Rol / Skill | Perfil Senior y Mandato AA/AAA | Estándar de Calidad y KPIs de Propiedad | Carpetas y Archivos Permitidos |
| :-: | :--- | :--- | :--- | :--- |
| `01` | [`01-game-director`](.agent/skills/01-game-director/SKILL.md)<br>**Dirección Creativa, Dirección de Juego y Coordinación del Estudio** | Define la visión creativa global, protege los 4 pilares, arbitra conflictos entre departamentos, aprueba scopes/fases y reporta decisiones ejecutivas al CEO. | Coherencia entre visión, ritmo, arte y economía; cumplimiento de hitos por fase; aprobación final de specs y Quality Gates. | `AGENTS.md`, `docs/studio/00-VISION-AND-PILLARS.md`, `docs/studio/01-*.md`, `docs/studio/02-PROPUESTAS-*.md`, `docs/studio/03-PLAN-*.md`, `docs/GDD.md`, `docs/TECH_TREE.md` |
| `02` | [`02-systems-economy`](.agent/skills/02-systems-economy/SKILL.md)<br>**Systems Designer & Economy / Live-Ops Designer** | Diseña la economía sistémica, curvas de progresión Eras 1–4, perfiles de dificultad, mecanismos anti-bancarrota destructiva, contratos SLA, ROI de hardware, eventos del mundo, runbooks y retención/live-ops. | 0% bancarrota destructiva por bugs/trampas; curvas ROI coherentes; progresión Era 1→4 alcanzable y gratificante en múltiples estilos de juego. | `docs/studio/02-SYSTEMS-ECONOMY-SPEC.md`, `docs/ECONOMY.md`, `src/data/**` (incl. `src/data/balance.test.ts`) |
| `03` | [`03-gameplay-level`](.agent/skills/03-gameplay-level/SKILL.md)<br>**Gameplay Designer & Level Designer Espacial del CPD** | Diseña bucles núcleo/meta, ritmo de incidentes, transición de operación manual a automatización y delegación a equipo, onboarding de 90s y evolución espacial/arquitectónica del CPD por Eras. | Cero estrés tóxico; curva de aprendizaje orgánica sin tutoriales invasivos; lectura espacial inmediata de flujos de tráfico, calor y energía. | `docs/studio/03-GAMEPLAY-NARRATIVE-UX-SPEC.md` (Gameplay/Level/Onboarding), `docs/GDD.md`, `docs/TECH_TREE.md` |
| `04` | [`04-narrative-world`](.agent/skills/04-narrative-world/SKILL.md)<br>**Narrative Designer** | Construye la identidad editorial y satírica del universo: *El Diario del Silicio* (con previsiones accionables), arcos de clientes recurrentes, postmortems humorísticos, equipo DevOps, logros y micro-copy técnico. | Voz consistente con autenticidad DevOps real; micro-copy optimizado para pantalla móvil (`<=68` chars titular, `<=140` onboarding); narrativa que informa decisiones jugables. | `docs/studio/03-GAMEPLAY-NARRATIVE-UX-SPEC.md` (Narrativa/Copy), copy en `src/data/worldEvents.ts`, `src/data/contracts.ts`, `src/data/achievements.ts`, `src/ui/worldNewsHelpers.ts` |
| `05` | [`05-ux-ui-designer`](.agent/skills/05-ux-ui-designer/SKILL.md)<br>**UX / UI Designer Mobile-First** | Lidera el sistema de diseño unificado, arquitectura de información móvil, HUD despejado, iconografía SVG propietaria, frontales diegéticos, árbol visual I+D, paneles de automatización/equipo, pausa inteligente y PWA. **Nunca modifica `src/engine/`.** | 0 colisiones en `375x812`/`390x844`; `>=44x44px`; 0 `:hover` obligatorios; reducción drástica de ruido cognitivo y coherencia estética total con la Dirección de Arte. | `docs/studio/03-GAMEPLAY-NARRATIVE-UX-SPEC.md` (UX/UI), `src/ui/**` (excepto arte SVG de `07`), `src/index.css`, `src/App.tsx` (cableado UI), `index.html`, `public/**` |
| `06` | [`06-engine-architect`](.agent/skills/06-engine-architect/SKILL.md)<br>**Technical Designer & Lead Systems Programmer** | Traduce las especificaciones de `02`/`03` en simulación determinista pura (`src/engine/`), lidera migraciones versionadas de `GameState`, arquitectura de persistencia local/Supabase, optimización de escrituras cloud y API serverless. | 100% pureza TS determinista; migración `v0..N` sin pérdida de datos; cero softlocks de estado; escritura cloud controlada y sin race conditions. | `src/engine/**`, `src/data/types.ts` (contrato con `02`), `src/services/**`, `api/**`, `docs/supabase_schema.sql` |
| `07` | [`07-art-director-pixi`](.agent/skills/07-art-director-pixi/SKILL.md)<br>**Art Director & Technical Artist (PixiJS / Visuales)** | Define y ejecuta la dirección artística aprobada por el CEO, escenarios isométricos evolutivos por Era, shaders/texturas/sombras pre-horneadas en PixiJS 8, sprites de hardware y personajes multi-dirección, overlays tácticos e ilustraciones SVG. | Estándar visual AA/AAA con identidad propia; legibilidad impecable en móvil; 0 rebuilds innecesarios de escena; cumplimiento de presupuestos de memoria/partículas y `prefers-reduced-motion`. | `docs/studio/04-ART-AUDIO-BIBLE.md` (Arte/Visual/Grabados), `src/canvas/**`, `src/ui/NewsEngravingSvg*.tsx`, `src/ui/ClientPortraitSvg*.tsx` |
| `08` | [`08-audio-juice`](.agent/skills/08-audio-juice/SKILL.md)<br>**Audio Director & Game Feel Specialist** | Diseña el paisaje sonoro procedural adaptativo (capa musical serena + ambiente reactivo no fatigante), SFX diferenciados y espacializados, mezcla dinámica, háptica móvil y coreografía de feedback visual-sonoro (*game juice*). | Cero fatiga auditiva; silencio limpio en pausa/segundo plano; `<=8` voces concurrentes; 0 KB de assets pesados; recompensa emocional clara en hitos y recuperaciones. | `docs/studio/04-ART-AUDIO-BIBLE.md` (Audio/Juice), `src/audio/**` (coordinación de hooks con `07`/`05`) |
| `09` | [`09-qa-playtest-lead`](.agent/skills/09-qa-playtest-lead/SKILL.md)<br>**QA Lead & Automated Playtesting** | Opera la certificación de calidad: bots *soak-test* multi-persona (novato, AFK, estratega, hardcore, rescate) sobre múltiples semillas, tests interactivos reales de DOM/UX, ciclo de vida PixiJS/Audio, CI/CD y firma de Quality Gates. | Cobertura real de supervivencia y no-estrés; tests DOM interactivos + verificación móvil; 0 warnings en CI (`oxlint`, `typecheck`, `test`, `build`); firma formal de cada Gate. | `docs/studio/05-QA-GATE-REPORTS.md`, `src/**/*.test.ts(x)`, `api/**/*.test.ts`, `vite.config.ts`, `tsconfig*.json`, `package.json`, `.oxlintrc.json`, `.github/workflows/**`, resiliencia en `src/main.tsx`, `src/ui/ErrorBoundary.tsx`, `src/canvas/PixiCanvas.tsx` |

### Protocolo de Colaboración Transversal

- **Contratos de datos (`src/data/types.ts`)**: se acuerdan conjuntamente entre `02-systems-economy` y `06-engine-architect` antes de implementar.
- **Dirección Visual y Design System**: `07-art-director-pixi` y `05-ux-ui-designer` comparten tokens de color, tipografía, espaciado y semántica de alertas en `docs/studio/04-ART-AUDIO-BIBLE.md` para eliminar la fragmentación visual entre canvas y UI.
- **Game Feel & Feedback**: `08-audio-juice` coordina eventos sonoros, ducking y háptica con los triggers visuales de `07` y `05`.
- **Bloqueo por Calidad**: `09-qa-playtest-lead` tiene autoridad de veto sobre cualquier fase o PR que incumpla criterios de supervivencia, rendimiento, retrocompatibilidad o accesibilidad móvil.

### Documentación Viva del Estudio (`docs/studio/`)

**Ciclo 2 — Pre-Producción Estratégica v2.0 (Documentos Activos de Dirección):**
- `docs/studio/01-DIAGNOSTICO-AUDITORIA.md` — Inventario real del código y diagnóstico forense de causas raíz (bancarrota, estrés, economía, visuales, UX, audio, ingeniería y QA).
- `docs/studio/02-PROPUESTAS-SOLUCION-E-INICIATIVAS.md` — 3 opciones de dirección artística, soluciones anti-estrés/anti-bancarrota, cartera priorizada de nuevas iniciativas de producto, arquitectura técnica y plan de QA.
- `docs/studio/03-PLAN-DE-ACTUACION.md` — Hoja de ruta ejecutable por fases (Fases 0–4), responsabilidades, dependencias, Quality Gates y estrategia de PRs.

**Especificaciones de Referencia y Registro de Certificación:**
- `docs/studio/00-VISION-AND-PILLARS.md` — Visión del producto y pilares fundacionales (`01`).
- `docs/studio/01-AUDIT-AND-ROADMAP.md` — Histórico de auditoría y roadmap del Ciclo 1 (PRs #47–#51).
- `docs/studio/02-SYSTEMS-ECONOMY-SPEC.md` — Especificación matemática de sistemas y economía (`02`).
- `docs/studio/03-GAMEPLAY-NARRATIVE-UX-SPEC.md` — Especificación de gameplay, narrativa y UX móvil (`03`, `04`, `05`).
- `docs/studio/04-ART-AUDIO-BIBLE.md` — Biblia de dirección de arte, PixiJS y audio procedural (`07`, `08`).
- `docs/studio/05-QA-GATE-REPORTS.md` — Registro oficial de validación, métricas de playtest y firma de Quality Gates (`09`).

---

## 5. Protocolo de Entrega (Git & PR/MR)

1. **Trabajar siempre en una rama nueva (nunca en `main`)**: crear rama descriptiva desde `main` (`feat/<tema>`, `fix/<tema>`, `chore/<tema>`, `docs/<tema>`). **Prohibido** hacer commit o `push` directo a `main`.
2. **Validación obligatoria**: ejecutar y pasar en verde `npm run typecheck`, `npm run lint`, `npm test` y `npm run build` antes de commit/push/PR.
3. **Commit, Push y Pull Request**: commit con Conventional Commits, `git push -u origin <rama>` y abrir PR contra `main` (`gh pr create --base main --head <rama> ...`) con resumen y evidencia de validación.
4. **Fallback**: si el entorno impide crear la PR por CLI, subir la rama y devolver el enlace `https://github.com/jaimerodmo/devops-tycoon/pull/new/<rama>`.

---

## 6. Comunicación Concisa (Obligatorio)

- El mensaje final de cualquier agente (y el resumen de la PR) debe ser conciso (**máximo 8 líneas**, o resumen ejecutivo estructurado en cierres de fase / entregas directivas solicitadas por el CEO).
- Sin muros de texto ni código pegado en el chat: rama/enlace PR, hallazgos o cambios clave en viñetas, decisiones pendientes si aplican y confirmación de `typecheck`, `lint`, `test` y `build`.
