# 05 — Registro Oficial de Quality Gates y Certificación QA (`09-qa-playtest-lead`)

> **Propietario:** `09-qa-playtest-lead` (ratificado por `01-game-director`)  
> **Política:** Ninguna fase avanza a la siguiente sin `typecheck`, `test`, `build` en verde, cero regresiones de `deserializeGameState` y firma **`APPROVED`** sin hallazgos `P0` abiertos.

---

## GATE 0 — Constitución del Estudio, Auditoría Real y Living GDD

- **Fecha:** 2026-12-21
- **Rama:** `chore/studio-setup-and-gdd` (desde `main` @ `a12f31d`)
- **Agentes Participantes:** `01-game-director` (orquestación), `02-systems-economy`, `03-gameplay-level`, `04-narrative-world`, `05-ux-ui-designer`, `06-engine-architect`, `07-art-director-pixi`, `08-audio-juice`, `09-qa-playtest-lead`

### 1. Matriz de Validación Técnica (Baseline + Documentación Fase 0)

| Check | Comando / Criterio | Resultado | Evidencia |
| :--- | :--- | :---: | :--- |
| **TypeScript** | `npm run typecheck` (`tsc --noEmit && tsc -p tsconfig.node.json --noEmit`) | **PASS** | `0` errores |
| **Vitest Suite** | `npm test` (`vitest run`) | **PASS** | `20` archivos / `146/146` tests en verde (`9.74s`) |
| **Lint Baseline** | `npm run lint` (`oxlint`) | **PASS (10 warn)** | `0` errores, `10` warnings (`set-state-in-effect` / `only-export-components`; tracked para Fase 4) |
| **Production Build** | `npm run build` (`tsc -b && vite build`) | **PASS** | `dist/` generado en `1.13s` (`index.js` `1,199 kB` / `337 kB` gzip; code-splitting tracked Fase 4) |
| **Estructura Estudio** | `AGENTS.md` + 9 skills en `.agent/skills/` | **PASS** | 6 skills legacy eliminados; 9 skills (`01-game-director` → `09-qa-playtest-lead`) con fronteras disjuntas cubriendo `src/`, `api/`, `docs/` |
| **Living Docs** | 6 documentos completos en `docs/studio/` | **PASS** | `00` a `05` creados con auditoría empírica real y contratos ejecutables Fases 1–4 |
| **Retrocompatibilidad** | `src/engine/serialization.test.ts` (`v0..v6`) | **PASS** | `8/8` tests en verde; esquema de migración `v6 → v7 → v8 → v9` especificado |

### 2. Auditoría de Coherencia Transversal entre Living Docs (Gate 0)

| Invariante Cruzado | Documentos Verificados | Estado |
| :--- | :--- | :---: |
| **IDs y Multiplicadores de Noticias (16 eventos, `FIG. 1–16`)** | `02-SYSTEMS` ↔ `03-GAMEPLAY-UX` ↔ `04-ART-AUDIO` | **COHERENTE** |
| **Contratos SLA (1 base + 4 arquetipos, 12 plantillas, 4 retratos B&N)** | `02-SYSTEMS` ↔ `03-GAMEPLAY-UX` ↔ `04-ART-AUDIO` | **COHERENTE** |
| **Capacidades por `roomTier` / Era (`4 → 6 → 8` racks, `2 → 3 → 4` A/C, `2..5` contratos)** | `02-SYSTEMS` ↔ `03-GAMEPLAY-UX` ↔ `04-ART-AUDIO` | **COHERENTE** |
| **Paleta Canónica (`#0f172a` escena / `#111827` tinta prensa sobre `#f4f1ea`)** | `AGENTS.md` ↔ `00-VISION` ↔ `04-ART-AUDIO` ↔ `07-skill` | **COHERENTE** |
| **Versiones de Guardado (`v6` baseline → `v7` F1 → `v8` F2 → `v9` F4)** | `01-AUDIT` ↔ `02-SYSTEMS` ↔ `03-GAMEPLAY-UX` ↔ `06-skill` | **COHERENTE** |
| **Pureza de Motor (`src/engine/` 0 browser APIs; `src/audio/` desacoplado)** | `AGENTS.md` ↔ `04-ART-AUDIO` ↔ `06-skill` ↔ `08-skill` | **COHERENTE** |
| **Presupuesto Móvil (`375x812`/`390x844`, `100dvh`, `>=44px`, `resolution <= 2`, pool `<= 40`, voces `<= 8`)** | `AGENTS.md` ↔ `03-GAMEPLAY-UX` ↔ `04-ART-AUDIO` ↔ `09-skill` | **COHERENTE** |

### 3. Hallazgos Registrados (Backlog Planificado por Fases)
- **P0 (Fase 1):** Dominancia Torre vs 1U/2U, OC T2 rentable en picos `2.20x`, espiral inicial / softlock PSU sin caja, ausencia de Contratos SLA y congelamiento en `era_2_unlocked`.
- **P0 (Fase 2):** Solapamiento de hitboxes `::after` en HUD superior móvil (`375x812`), ausencia de Onboarding, panel Contratos, Gráficas SVG y progreso de Era en UI.
- **P0 (Fase 3):** Rebuild total `redrawAll()` en cada tick en `ServerRoomScene`, ausencia de capa táctica (Mapa Térmico / Flujo Eléctrico), evolución visual por Era y motor Web Audio procedural.
- **P1/P2 (Fases 1–4):** Bugs puntuales de `stepTick`/`actions.ts`/`incidents.ts`/`thermal.ts`, `tech_watchdog_daemon` muerto, UPS LCD hardcodeado, `OFFLINE_FAULT` visual sin mapear, 10 warnings de `oxlint`, falta de `oxlint` en CI y `strict: true` en `tsconfig.node.json`.
- **Bloqueantes P0 para Gate 0:** **`0`** (Fase 0 es fase de constitución y especificación; cero cambios de runtime).

### 4. Veredicto Gate 0
- **Estado:** **`APPROVED`**
- **Firmado:** `09-qa-playtest-lead` · **Ratificado:** `01-game-director`
- **Siguiente paso autorizado:** Tras revisión y merge de `chore/studio-setup-and-gdd` en `main`, iniciar **Fase 1** (`feat/phase1-economy-contracts-eras`) con `02-systems-economy` → `06-engine-architect` → `09-qa-playtest-lead`.

---

## GATE 1 — Núcleo Sistémico, Economía Hardcore y Progresión Profunda

- **Fecha:** 2026-12-21
- **Rama:** `feat/phase1-economy-contracts-eras` (desde `main` @ `84621fe`)
- **Agentes Participantes:** `02-systems-economy` (balanceo hardcore, ROI, contratos SLA, roomTiers, OC no lineal), `06-engine-architect` (motor puro `v7`, contratos, `ADVANCE_ERA`, orden causal, migración `v0..v6 → v7`, limpieza deuda), `09-qa-playtest-lead` (regresiones, contratos, soak-test `3.000+ ticks`), `01-game-director` (ratificación Gate 1)

### 1. Matriz de Validación Técnica (Gate 1)

| Check | Comando / Criterio | Resultado | Evidencia |
| :--- | :--- | :---: | :--- |
| **TypeScript** | `npm run typecheck` (`tsc --noEmit && tsc -p tsconfig.node.json --noEmit`) | **PASS** | `0` errores |
| **Lint (`oxlint`)** | `npm run lint` (`oxlint`) | **PASS** | `0` errores, `0` warnings nuevos (`10` warnings UI preexistentes de Fase 0 en `69` archivos) |
| **Vitest Suite** | `npm test` (`vitest run`) | **PASS** | `22` archivos / `165/165` tests en verde (`8.65s`) |
| **Production Build** | `npm run build` (`tsc -b && vite build`) | **PASS** | `dist/` generado limpiamente en `1.14s` (`851` módulos) |
| **Pureza del Motor** | Auditoría estática `src/engine/` & `src/data/` | **PASS** | `0` imports de React/PixiJS/DOM/WebAudio, `0` usos de `Math.random()`/`Date.now()` |
| **Retrocompatibilidad** | `src/engine/serialization.test.ts` (`v0..v6 → v7`) | **PASS** | `9/9` tests en verde; revive partidas `v6` congeladas en `era_2_unlocked` → `running` (`Era 2`, `roomTier 2`) e hidrata `ctr_starter_smb` + ofertas + `telemetryHistory` |
| **Contratos & Regresiones** | `contracts.test.ts` + `phase1Regressions.test.ts` | **PASS** | `14/14` tests en verde (picos E-commerce `1.75x`, Fintech `99.5–99.9%`, rescisión grave, tick causal de diferencial con `$0` ingreso, `SELL_RACK_CABINET`, guardrail anti-softlock, fix doble cobro Power Zone, `tech_watchdog_daemon` `0.70x`/`0.60x`/`top`, `THERMAL_SHUTDOWN` `0` calor, `ADVANCE_ERA`, `telemetryHistory <= 120`) |
| **Soak-Test 3.000+ ticks** | `src/engine/soak.test.ts` (`5` semillas × `3.000 ticks`, `4` perfiles) | **PASS** | `4/4` suites en verde (`5.65s`); cero `NaN`/`Infinity`, cero softlocks, arrays acotados y determinismo bit-a-bit tras save/load |

### 2. Resultados del Soak-Test Headless (`src/engine/soak.test.ts`)

| Perfil de Bot | Semillas / Horizonte | Criterios Verificados | Estado |
| :--- | :--- | :--- | :---: |
| **1. Operador Diligente (OC Táctico)** | `1001, 2026, 4242, 7777, 9001` (`3.000 ticks` c/u) | `5/5` sobreviven `3.000t`, transicionan a **Era 2** (`roomTier >= 2`), completan `>= 5` contratos, `avgRollingSla >= 95%`, `maxTempC < 45°C`, caja final `> $5,000`, `totalRevenue > totalOpex`, round-trip JSON + `120t` bit-idénticos | **PASS** |
| **2. OC Táctico vs CapEx y Picos** | `505` (`65t` normal + pico `2.20x` @ `34°C`) | OC Tier 1 supera a CapEx prematuro en caja (`+$700`) y a stock en SLA (`> 95%`) e ingresos; bajo pico `2.20x` + PUE `1.50`, bajar OC `T2 → T1` preserva margen neto | **PASS** |
| **3. Abuso OC Tier 2 Permanente** | `1001, 2026, 4242` (`3.000t`) + A/B flota igual (`400t`) | Mayor % electricidad sobre ingresos (`> 1.15x` en 3.000t; `> 1.45x` en A/B igualado), mayor temperatura pico, peor rentabilidad y menor estabilidad que el operador táctico | **PASS** |
| **4. Operador Descuidado / Pasivo** | `2026` (`600t` pasivo + `600t` sobre-expandido) | Pasividad desploma SLA (`< 50%`) y reputación (`< 20`); sobre-expansión + negligencia dispara multas SLA y bancarrota real (`game_over: bankruptcy`) | **PASS** |

### 3. Hallazgos Cerrados en Fase 1 y Deuda Remanente
- **Cerrados (`P0`/`P1` Fase 1):** Dominancia Torre vs 1U/2U corregida (`115W`/`1.50x` fallo vs `145W`/`90 RPS` 1U y `250W`/`220 RPS` 2U); OC T2 marginalmente negativo bajo `2.20x` + PUE `1.40`; tarifas cíclicas y `src/engine/tick.ts` eliminados; Contratos SLA completos; progresión continua `ADVANCE_ERA` + `roomTier 1..4` + Era 2 (`hw_blade_hypervisor` y 3 techs); `tech_watchdog_daemon` funcional; orden causal `stepPower → stepIncidents → Economy`; refresco inmediato de vatios en `OFFLINE_FAULT`; guardrails anti-softlock (`REPLACE_PART` hasta `-$500`, `SELL_HARDWARE` último FW/ToR, `SELL_RACK_CABINET`, fix doble cobro Power Zone).
- **Bloqueantes `P0` abiertos para Gate 1:** **`0`**.

### 4. Veredicto Gate 1
- **Estado:** **`APPROVED`**
- **Firmado:** `09-qa-playtest-lead` · **Ratificado:** `01-game-director`
- **Siguiente paso autorizado:** Tras revisión y merge de `feat/phase1-economy-contracts-eras` en `main`, iniciar **Fase 2** (`feat/phase2-narrative-onboarding-ux`) con `03-gameplay-level` + `04-narrative-world` + `05-ux-ui-designer` → `07-art-director-pixi` (grabados B&N y retratos SVG) → `09-qa-playtest-lead`.

---

## GATE 2 — Experiencia de Juego, Narrativa Satírica y UX de Referencia

- **Fecha:** 2026-12-22
- **Rama:** `feat/phase2-narrative-onboarding-ux` (desde `main` @ `11ad872`)
- **Agentes Participantes:** `03-gameplay-level` (onboarding 90s y bloqueo foco debug), `04-narrative-world` (16 eventos satíricos, 16 columnas únicas, hemeroteca interactiva), `05-ux-ui-designer` (HUD 2 filas `<= 100px`, Operaciones 3 pestañas, Contratos, Gráficas SVG, Progreso de Era, frontales diegéticos, cola unificada de toasts, iconos PWA PNG), `06-engine-architect` (estado `onboarding` serializable `v8` y `trafficMultiplier` persistido), `07-art-director-pixi` (16 grabados B&N `FIG. 1–16` + 5 retratos monocromos `ClientPortraitSvg`), `09-qa-playtest-lead` (suite `Phase2Ui.test.tsx`, auditoría móvil CSS/PWA, certificación Gate 2), `01-game-director` (ratificación Gate 2)

### 1. Matriz de Validación Técnica (Gate 2)

| Check | Comando / Criterio | Resultado | Evidencia |
| :--- | :--- | :---: | :--- |
| **TypeScript** | `npm run typecheck` (`tsc --noEmit && tsc -p tsconfig.node.json --noEmit`) | **PASS** | `0` errores |
| **Lint (`oxlint`)** | `npm run lint` (`oxlint`) | **PASS** | `0` errores (`12` warnings en `77` archivos; `0` nuevos `set-state-in-effect`) |
| **Vitest Suite** | `npm test` (`vitest run`) | **PASS** | `23` archivos / `175/175` tests en verde (`8.77s`), incluyendo soak-test `5×3.000 ticks` |
| **Production Build** | `npm run build` (`tsc -b && vite build`) | **PASS** | `dist/` generado limpiamente en `1.26s` (`862` módulos) |
| **Pureza del Motor** | Auditoría estática `src/engine/` & `src/data/` | **PASS** | `0` imports de React/PixiJS/DOM/WebAudio |
| **Retrocompatibilidad (`v7 → v8`)** | `src/engine/serialization.test.ts` (`10/10`) | **PASS** | Partidas veteranas (`tick > 20`) autocompletan `onboarding`; nuevas (`tick <= 20`) inician paso `1/5`; `trafficMultiplier` de Black Friday (`1.25x`) round-trip sin pérdida |
| **Prensa & Arte Monocromo B&N** | `src/ui/WorldNewsModal.test.tsx` (`5/5`) | **PASS** | `16/16` grabados `NewsEngravingSvg` + `5/5` retratos `ClientPortraitSvg` 100% en paleta monocroma `#111827/#f4f1ea`; `16/16` columnas editoriales únicas; badge solo-hardware (`🛒-15%`); Hemeroteca interactiva y tarjeta `📈 Tráfico Web` |
| **UX Móvil, Frontales & PWA** | `src/ui/Phase2Ui.test.tsx` (`7/7`) + `PowerPanelSheet.test.tsx` (`8/8`) | **PASS** | HUD 2 filas sin `.hud-pill-btn::after` ni `.hud-tariff-*`, `0` selectores `:hover`, `touch-action: pan-y` + `overscroll-behavior: contain`, cola de toasts de ranura única (`z-index: 35`), Eco Rack, batería SAI real, chip multi-incidente `⚠ N fallos`, ahorro Eco con OC, bloqueo foco debug en `App.tsx`, eliminación de `src/App.css`/`src/ui/tariffMeta.ts` e iconos PNG válidos (`180/192/512`) |

### 2. Hallazgos Cerrados en Fase 2
- **Cerrados (`P0`/`P1` Fase 2):** Eliminado solapamiento de hitboxes `::after` y desborde 4-filas en HUD superior móvil (`375x812`/`390x844`) mediante barra de 2 filas (`<= 100px`) con objetivos táctiles reales `>= 44x44px` y controles de velocidad compactos/adaptativos; eliminados `src/ui/tariffMeta.ts`, `src/App.css` y ~150 líneas de CSS muerto; implementado Onboarding 90s serializable (`v8`), Operaciones 3 pestañas (`Tráfico | Contratos | Gráficas` SVG puro), `EraProgressSheet`, tienda/I+D Era 2 con límites dinámicos `ROOM_TIERS_BY_TIER`, Hemeroteca interactiva de 10 ediciones y 16 eventos satíricos, bloqueo de foco canvas durante `DebugTerminalModal` y escala canónica `z-index` (`1 → 10 → 25 → 35 → 50 → 100`).
- **Bloqueantes `P0` abiertos para Gate 2:** **`0`**.

### 3. Veredicto Gate 2
- **Estado:** **`APPROVED`**
- **Firmado:** `09-qa-playtest-lead` · **Ratificado:** `01-game-director`
- **Siguiente paso autorizado:** Tras revisión y merge de `feat/phase2-narrative-onboarding-ux` en `main`, iniciar **Fase 3** (`feat/phase3-art-lighting-audio`) con `07-art-director-pixi` + `08-audio-juice` + `03-gameplay-level` → `09-qa-playtest-lead`.

---

## GATE 3 — Dirección de Arte AAA, Iluminación, Mapa Térmico y Motor de Audio Procedural

- **Fecha:** 2026-12-22
- **Rama:** `feat/phase3-art-lighting-audio` (desde `main` @ `9bc83b4`)
- **Agentes Participantes:** `07-art-director-pixi` (refactor dirty-flags en `ServerRoomScene.ts`, 4 temas arquitectónicos Era 1–4, atmósfera reactiva térmica/sobrecarga/apagón con balizas SAI ámbar, capa táctica Mapa Térmico y Flujo Eléctrico, fix visual `OFFLINE_FAULT`, cero `new TextStyle` por rebuild, unificación `#0f172a` y auto-resync `webglcontextrestored`), `08-audio-juice` (motor procedural `src/audio/` Web Audio API `0 KB` con 14 SFX, ambiente reactivo, tope `<= 8` voces, `visibilitychange`, persistencia `devops_tycoon_audio_v1`, easing `easeInOutCubic`, camera shake amortiguado respetando `prefers-reduced-motion` y textos flotantes económicos/hitos), `03-gameplay-level` (expansión dinámica `ROOM_TIERS_BY_TIER` hasta 8 racks / 4 A/C / 4 SAI sin colisiones de torres), `05-ux-ui-designer` (toggle táctico `>= 44×44px` en canvas y popover térmico, controles de audio en `ProfileSheet`, hooks SFX en HUD/terminal/prensa), `09-qa-playtest-lead` (`AudioEngine.test.ts`, `canvasPhase3.test.tsx`, certificación Gate 3), `01-game-director` (ratificación Gate 3)

### 1. Matriz de Validación Técnica (Gate 3)

| Check | Comando / Criterio | Resultado | Evidencia |
| :--- | :--- | :---: | :--- |
| **TypeScript** | `npm run typecheck` (`tsc --noEmit && tsc -p tsconfig.node.json --noEmit`) | **PASS** | `0` errores |
| **Lint (`oxlint`)** | `npm run lint` (`oxlint`) | **PASS** | `0` errores (`12` warnings base en `84` archivos; `0` nuevos warnings) |
| **Vitest Suite** | `npm test` (`vitest run`) | **PASS** | `25` archivos / `187/187` tests en verde (`9.00s`), incl. `12` nuevos tests Fase 3 y soak-test `5×3.000t` |
| **Production Build** | `npm run build` (`tsc -b && vite build`) | **PASS** | `dist/` generado en `1.25s` (`867` módulos; `0 KB` assets externos de audio) |
| **Motor de Audio Procedural** | `src/audio/AudioEngine.test.ts` (`7/7`) | **PASS** | No-op headless seguro; cero `AudioContext` antes de `unlock()`; `suspend/resume` en `visibilitychange`; `14/14` SFX con cooldowns y tope estricto `<= 8` voces; ambiente reactivo (carga/calor/OC2/sobrecarga/apagón/pausa); persistencia `devops_tycoon_audio_v1`; puente `gameAudioBridge` validado |
| **PixiJS, Eras 1–4 y Capas Tácticas** | `src/canvas/canvasPhase3.test.tsx` (`5/5`) | **PASS** | Pool de partículas `16 + 20 + 4 = 40` (`<= 40`); dirty-flags `syncSceneIncremental`; eliminación de `positionHeatWaves` y `new TextStyle(` por rebuild; `resolution <= 2` + `preference: ['webgl', 'canvas']` + `forceResync()` en `webglcontextrestored`; unificación `#0f172a`; campo térmico `8×8` + buses eléctricos `W/%`; temas Era 1–4 y `OFFLINE_FAULT`; controles de audio en `ProfileSheet` y `0` `:hover` en `hud.css` |
| **Retrocompatibilidad & Motor Puro** | `src/engine/serialization.test.ts` (`10/10`) + `soak.test.ts` (`4/4`) | **PASS** | Esquema `v8` intacto (`0` regresiones de guardados); `src/engine/` y `src/data/` 100% libres de React/PixiJS/DOM/WebAudio |

### 2. Hallazgos Cerrados en Fase 3
- **Cerrados (`P0`/`P1` Fase 3):** Reemplazado `redrawAll()` por actualización incremental por *dirty-flags* (`syncSceneIncremental`) y desacoplado el cartel superior (`updateHeaderPill`); eliminada la fuga de `new TextStyle()` en `buildIsoWallAcSprite` y el *stutter* de `positionHeatWaves()`; acotado el pool estricto a `40` partículas y `0` asignaciones en `handleTick`; corregida la representación visual de `OFFLINE_FAULT` (LED rojo + humo/chispas `psu_burnout`); añadida evolución arquitectónica progresiva Eras 1–4, iluminación reactiva con balizas SAI ámbar en apagón, capa táctica conmutada (`👁 / 🔥 / ⚡`), recuperación automática en `webglcontextrestored`, motor de audio procedural Web Audio API (`src/audio/`) con controles en `ProfileSheet` y *juice* (`easeInOutCubic` `0.38s`, *camera shake* amortiguado con `prefers-reduced-motion`, textos flotantes).
- **Bloqueantes `P0` abiertos para Gate 3:** **`0`**.

### 3. Veredicto Gate 3
- **Estado:** **`APPROVED`**
- **Firmado:** `09-qa-playtest-lead` · **Ratificado:** `01-game-director`
- **Siguiente paso autorizado:** Tras revisión y merge de `feat/phase3-art-lighting-audio` en `main`, iniciar **Fase 4** (`feat/phase4-gold-master-achievements`) con `09-qa-playtest-lead` liderando junto a `01-game-director`, `02-systems-economy`, `05-ux-ui-designer` y `06-engine-architect`.

---

## GATE 4 — Certificación "Gold Master", Logros y Pulido Final

- **Fecha:** 2026-12-22
- **Rama:** `feat/phase4-gold-master-achievements` (desde `main` @ `68989d6`)
- **Agentes Participantes:** `09-qa-playtest-lead` (liderazgo QA, `achievements.test.ts`, `GoldMaster.test.tsx`, `npm run lint` en CI, `strict: true` en `tsconfig.node.json`, `codeSplitting` Vite 8, resiliencia `ErrorBoundary` y certificación Gold Master), `01-game-director` (ratificación Gold Master y sincronización v2.0 de `docs/GDD.md`/`docs/TECH_TREE.md`), `02-systems-economy` + `04-narrative-world` (catálogo de 12 Logros DevOps, 300 pts de prestigio, 5 rangos y citas satíricas en `src/data/achievements.ts`), `06-engine-architect` (evaluador determinista `src/engine/achievements.ts`, migración retrocompatible `v0..v8 → v9` en `serialization.ts` y evaluación atómica en `stepTick`/`applyAction`), `05-ux-ui-designer` (galería de Logros 2 pestañas en `EraProgressSheet`, toast dorado en cola única `HudOverlay`, resiliencia `AuthGate`/Supabase, exportación JSON en `ProfileSheet` y reseteo de `viewLens` al cerrar sesión), `08-audio-juice` (disparo `'milestone_chime'` en `gameAudioBridge.ts`).

### 1. Matriz de Validación Técnica (Gate 4 — Gold Master)

| Check | Comando / Criterio | Resultado | Evidencia |
| :--- | :--- | :---: | :--- |
| **TypeScript (`app` + `node strict`)** | `npm run typecheck` (`tsc --noEmit && tsc -p tsconfig.node.json --noEmit`) | **PASS** | `0` errores con `"strict": true` activado también en `tsconfig.node.json` |
| **Lint (`oxlint` + CI)** | `npm run lint` (`oxlint`) + paso añadido a `.github/workflows/ci.yml` | **PASS** | `0` errores en `88` archivos (`12` warnings advisories preexistentes; `0` nuevos warnings) |
| **Vitest Suite Completa** | `npm test` (`vitest run`) | **PASS** | `27` archivos / **`195/195` tests en verde** (`10.52s`), incl. `achievements.test.ts` (`4/4`), `GoldMaster.test.tsx` (`4/4`) y soak-test `5×3.000 ticks` (`soak.test.ts` `4/4`) |
| **Production Build & Code Splitting** | `npm run build` (`tsc -b && vite build`) | **PASS** | `dist/` generado en `916ms` (`869` módulos, **`0` warnings de tamaño de chunk**): `index.js` reducido `-85.4%` (`1,328 kB` → **`193.43 kB`** / `47.12 kB` gzip) + chunks aislados `vendor-pixi` (`561.74 kB`), `game-canvas` (`380.46 kB`), `vendor-supabase` (`218.88 kB`), `vendor-react` (`218.21 kB`), `game-engravings` (`48.23 kB`) |
| **Logros DevOps & Migración `v8 → v9`** | `src/engine/achievements.test.ts` (`4/4`) + `serialization.test.ts` (`10/10`) | **PASS** | Los 12 logros (*"Sobreviví a un apagón con SAIs"*, *"Zero-Downtime 500 ticks"*, *"Maestro del Overclock"*, *"Primer CPD Tier-III"*, etc.), 300 pts / 5 rangos, prestigio puro sin alterar balance económico, round-trip `v9`, migración `v0..v8 → v9` y saneado de IDs corruptos/duplicados |
| **Resiliencia, UX Móvil & Pureza** | `src/ui/GoldMaster.test.tsx` (`4/4`) + `AuthGate.test.tsx` (`7/7`) + `Phase2Ui.test.tsx` (`7/7`) | **PASS** | `0` selectores `:hover` reales en los 10 CSS de `src/`; `100%` pureza TS en `src/engine/` y `src/data/` (`0` imports React/PixiJS/DOM/WebAudio); `ErrorBoundary` scrollable (`minHeight: 100dvh`) con recuperación en 2 toques `Borrar guardado local y reiniciar`; `catch` explícito en los 4 flujos async de `AuthGate` y bootstrap/auth listener de `App.tsx`; exportación de backup JSON en `ProfileSheet`; `'milestone_chime'` verificado |

### 2. Resumen Ejecutivo de Cierre del Programa (Fases 0–4)

| Fase / Gate | PR / Rama | Resultado | Hito Principal Entregado |
| :--- | :--- | :---: | :--- |
| **Fase 0 / Gate 0** | PR `#47` (`chore/studio-setup-and-gdd`) | **MERGED · APPROVED** | Estudio de 9 agentes en `.agent/skills/`, `AGENTS.md` y Living GDD en `docs/studio/` |
| **Fase 1 / Gate 1** | PR `#48` (`feat/phase1-economy-contracts-eras`) | **MERGED · APPROVED** | Economía hardcore, OC no lineal, Contratos SLA, Eras 1–4 (`v7`) y soak-test `5×3.000t` |
| **Fase 2 / Gate 2** | PR `#49` (`feat/phase2-narrative-onboarding-ux`) | **MERGED · APPROVED** | *El Diario del Silicio* (16 grabados B&N + 5 retratos), Onboarding 90s (`v8`), HUD 2 filas móvil y Gráficas SVG |
| **Fase 3 / Gate 3** | PR `#50` (`feat/phase3-art-lighting-audio`) | **MERGED · APPROVED** | Dirty-flags PixiJS, Eras 1–4 visuales, Mapa Térmico/Eléctrico, Web Audio procedural (`0 KB`, 14 SFX) y *juice* |
| **Fase 4 / Gate 4** | `feat/phase4-gold-master-achievements` | **APPROVED (GOLD MASTER)** | 12 Logros DevOps (`v9`), galería/toast, resiliencia Auth/`ErrorBoundary`/JSON export, CI lint, strict TS y Vite code-splitting |

### 3. Hallazgos Remanentes y Certificación Final
- **Bloqueantes `P0` abiertos:** **`0`**.
- **Defectos `P1` abiertos:** **`0`**.
- **Estado:** **`APPROVED (GOLD MASTER)`**
- **Firmado:** `09-qa-playtest-lead` · **Ratificado:** `01-game-director`
- **Veredicto de Lanzamiento:** **DevOps Tycoon v2.0 Gold Master** cumple al 100% todos los pilares de diseño, balanceo económico validado por soak-test, dirección de arte `#0f172a`, audio procedural `0 KB`, directrices Mobile-First (`375×812`/`390×844`, `100dvh`, `0` `:hover`, `>= 44px`), retrocompatibilidad `v0..v9` y resiliencia de producción. Listo para revisión y merge final en `main`.

---

## CICLO 2 (v2.0) · GATE 0 — Pre-Producción Estratégica y Aprobación del CEO

- **Fecha:** 2026-12-22
- **PR / Rama:** PR `#52` (`docs/studio-audit-and-proposal`, **MERGED** en `main` @ `6dd1b09`)
- **Decisiones Ejecutivas Aprobadas por el CEO:**
  1. **Dirección Artística (Fase 2):** **Opción A — *"Tactile Neo-Industrial Diorama"*** aprobada.
  2. **Sistemas Anti-Bancarrota y Dificultad (Fase 1):** Aprobado (Comité de Crisis Financiera con 3 vías de rescate + 3 perfiles de ritmo *Cozy / Estándar / Hardcore* + Auto-Pausa Inteligente ON por defecto).
  3. **Cartera de Iniciativas de Producto:** Aprobadas las **8 iniciativas (`IN-1` a `IN-8`)**.
  4. **Orden de Fases:** Aprobado (Fase 1 Solvencia → Fase 2 Rediseño Visual & UX → Fase 3 Runbooks, Equipo & Lo-Fi Audio → Fase 4 Eras 3–4, Offline Handover & Gold Master v2.0).

---

## CICLO 2 (v2.0) · GATE 1 — Operación "Respiro y Solvencia" (Fase 1)

- **Fecha:** 2026-12-22
- **Rama:** `feat/phase1-solvency-antistress` (desde `main` @ `6dd1b09`)
- **Agentes Participantes:** `02-systems-economy` (perfiles de dificultad Cozy/Estándar/Hardcore, Comité de Crisis Financiera 3 vías, calibración A/C inverter, *Error Budget* SRE, tope anti-shock `<= 2.5x`, reequilibrio eventos/logrotate/filtros/burnout), `03-gameplay-level` (Auto Load-Shedding, Watchdog OOM auto-restart `10t`, *ride-through* parcial SAI `>= 40%`, acciones masivas *bulk*), `06-engine-architect` (motor determinista `v10`, migración explícita `v0..v9 → v10`, `saveEpoch` anti-resurrección en `persistence.ts`, *throttler* cloud `>= 35s` con guarda *in-flight*, trigger UTC en `supabase_schema.sql`), `05-ux-ui-designer` (`FinancialCrisisModal`, Auto-Pausa Inteligente `uxPreferences.ts`, botón 1-toque Mute en Fila 1, previsión 15–20t de *El Diario del Silicio*, controles de ritmo/protección/bulk en `ProfileSheet` y `PowerPanelSheet`, `prefers-reduced-motion`), `08-audio-juice` (silencio del relé de apagón en pausa, `trackVoice()` con tope de voces, SFX suave `'ui_blocked'`), `09-qa-playtest-lead` (suite `phase1Solvency.test.ts`, soak-test multi-persona 20 semillas en `soak.test.ts`, tests DOM interactivos reales en `Phase1SolvencyUi.test.tsx` con `happy-dom` + `@testing-library/react`, certificación Gate 1).

### 1. Matriz de Validación Técnica (Ciclo 2 · Gate 1)

| Check | Comando / Criterio | Resultado | Evidencia |
| :--- | :--- | :---: | :--- |
| **TypeScript (`app` + `node strict`)** | `npm run typecheck` | **PASS** | `0` errores en todo el workspace |
| **Lint (`oxlint`)** | `npm run lint` | **PASS** | `0` errores en `92` archivos (`12` warnings advisories preexistentes; `0` nuevos warnings) |
| **Vitest Suite Completa** | `npm test` (`vitest run`) | **PASS** | `29` archivos / **`215/215` tests en verde** (`14.81s`), incl. `phase1Solvency.test.ts` (`11/11`) y `Phase1SolvencyUi.test.tsx` (`5/5` DOM interactivo real) |
| **Production Build** | `npm run build` (`tsc -b && vite build`) | **PASS** | `dist/` generado en `1.04s` (`872` módulos, `0` warnings de chunk) |
| **Soak-Test Multi-Persona (20 semillas)** | `src/engine/soak.test.ts` (`8/8`) | **PASS** | **Persona 1 (Novato Realista con diagnóstico SSH/IPMI ciego y lag humano 9t, 20 semillas × 1.500t):** **`0%` bancarrotas destructivas (`0/20`)**, **`100%` supervivencia (`20/20 >= 95%`)**.<br>**Persona 2 (Distraído / AFK 200t, 5 semillas):** `5/5` sobreviven y se recuperan sin softlock.<br>**Persona 3 (Estratega Relajado Sin OC, 3 semillas × 3.000t):** `3/3` llegan a Era 2 rentables con `>= 5` contratos.<br>**Persona 4 (Táctico vs Abuso OC2 & Hardcore Permadeath):** Táctico vence a abuso OC2; negligencia en Hardcore dispara quiebra real.<br>**Persona 5 (Rescate Financiero 3 vías):** Recuperación limpia con `bridge_loan`, `vc_bridge_round` y `restructuring` sin pérdida de Era ni I+D. |
| **Retrocompatibilidad & Persistencia Cloud** | `phase1Solvency.test.ts` + `serialization.test.ts` + `persistence.test.ts` | **PASS** | Migración sin pérdidas `v0..v9 → v10`; `saveEpoch` evita resurrección tras *Nueva Partida*; `createCloudSaveThrottler` (`>= 35s`, guarda *in-flight*, `force: true`); trigger UTC autoritativo en `docs/supabase_schema.sql` |
| **UX Móvil, DOM Interactivo & Audio** | `Phase1SolvencyUi.test.tsx` (`5/5`) + `GoldMaster.test.tsx` (`4/4`) + `AudioEngine.test.ts` (`7/7`) | **PASS** | Clics reales validados en `FinancialCrisisModal` (3 rescates + Hardcore Game Over), Quick Mute 1-toque, banner Auto-Pausa, selector Cozy/Estándar/Hardcore, Auto Load-Shedding, `OC 1.0x Global` y Avance de próxima edición; **`0` selectores `:hover`** en todos los CSS; relé de apagón silenciado en pausa y `'ui_blocked'` suave verificado |

### 2. Causas Raíz Cerradas en Fase 1 (Ciclo 2)
- **Bancarrota Destructiva Eliminada en Cozy/Estándar:** Comité de Crisis Financiera con 3 estrategias jugables (*Préstamo Puente* con amortización solo sobre beneficios positivos, *Ronda Puente VC* con hito temporal de SLA, *Reestructuración* con rescisión 0-multa y reembolso 75%), reservando *permadeath* únicamente a `hardcore`.
- **Trampas de OpEx y Softlocks Eliminados:** A/C proporcional tipo *inverter* (`180W` a `22°C`, ahorro `-310.5W` en Era 1), `inc_network_cable_unplugged` a `$0`, *Watchdog Daemon* con auto-reinicio OOM real tras `10t` (con reset de `uptimeTicks: 0`), fuga de RAM solo bajo carga `>= 70%` y `> 240t`, *Error Budget* SRE (`2.5%`), tope combinado eléctrico `<= 2.5x`, `breakerTripDelayTicks: 12` + Auto Load-Shedding ON por defecto + *ride-through* parcial SAI `>= 40%`.
- **Estrés y Fricción Reducidos:** Auto-Pausa Inteligente (ON por defecto en modales/cambio de pestaña + pausa táctica opcional), botón 1-toque de silencio en Fila 1, previsión 15–20t de noticias económicas, y acciones masivas (`INSTALL_ALL_DELIVERIES`, `RESET_ALL_OVERCLOCK`, `MAINTAIN_RACK`).
- **Persistencia Endurecida:** `saveEpoch` anti-resurrección, `createCloudSaveThrottler` (`>= 35s`) y `handle_game_saves_updated_at()` autoritativo en servidor.
- **Bloqueantes `P0`/`P1` abiertos para Gate 1:** **`0`**.

### 3. Veredicto Gate 1 (Ciclo 2)
- **Estado:** **`APPROVED`**
- **Firmado:** `09-qa-playtest-lead` · **Ratificado:** `01-game-director`
- **Siguiente paso autorizado:** Tras revisión y merge de `feat/phase1-solvency-antistress` en `main`, iniciar **Fase 2 — Rediseño Visual "Tactile Neo-Industrial Diorama" & UX Mobile-First (`Opción A`)** con `07-art-director-pixi` y `05-ux-ui-designer`.

---

## CICLO 2 (v2.0) · GATE 2 — Rediseño Visual Integral (*Opción A*) & Sistema de Diseño Mobile-First 2.0 (Fase 2)

- **Fecha:** 2026-12-22
- **Rama:** `feat/phase2-neo-industrial-visual-ux` (desde `main` @ `abcff63`)
- **Agentes Participantes:** `07-art-director-pixi` (Biblia Opción A *Tactile Neo-Industrial Diorama* en `04-ART-AUDIO-BIBLE.md`, `materialTextures.ts`, `palette.ts` `#131822` y dioramas Eras 1–4, sprite `blade2u` en `hardwareSprites.ts`, rig 4-direcciones en `DevOpsEngineerSprite.ts`, AO pared-suelo + narrativa arquitectónica Eras 1–4 + FX vectoriales diferenciados + `updateWallEraPlaque` + `computeStructuralSpritesSignature` + guardas `prefersReducedMotion` en `ServerRoomScene.ts`), `05-ux-ui-designer` (tokens `--dt-*` en `src/index.css`, 27 iconos SVG propietarios en `DevOpsIcons.tsx`, extracción CSS sin inline styles en `ErrorBoundary`/`PixiCanvas`, dock cámara top-right safe-zone + leyenda táctil térmica/eléctrica, Barra Inteligente Única de Alertas con ciclo `+N`, Tienda por pestañas, Árbol Visual I+D 4 ramas con conectores SVG, Syslog filtrable por severidad, Terminal SSH multi-Era 1–4 y armonización cromática `#131822` en paneles oscuros), `09-qa-playtest-lead` (suites `Phase2VisualUx.test.tsx`, `canvasPhase2Redesign.test.ts`, barrido `0` `:hover` ampliado a 14 CSS y firma Gate 2), `01-game-director` (ratificación Gate 2).
- **Límite de Fase Verificado:** `git diff --stat src/engine/ src/data/` vacío (**0 modificaciones** en simulación, economía o esquema de guardados `v10`).

### 1. Matriz de Validación Técnica (Ciclo 2 · Gate 2)

| Check | Comando / Criterio | Resultado | Evidencia |
| :--- | :--- | :---: | :--- |
| **TypeScript (`app` + `node strict`)** | `npm run typecheck` | **PASS** | `0` errores en todo el workspace |
| **Lint (`oxlint`)** | `npm run lint` | **PASS** | `0` errores en `97` archivos (`12` warnings advisories preexistentes; `0` nuevos warnings) |
| **Vitest Suite Completa** | `npm test` (`vitest run`) | **PASS** | `31` archivos / **`226/226` tests en verde** (`14.59s`), incl. `Phase2VisualUx.test.tsx` (`6/6` DOM interactivo real) y `canvasPhase2Redesign.test.ts` (`5/5`) |
| **Production Build** | `npm run build` (`tsc -b && vite build`) | **PASS** | `dist/` generado en `1.04s` (`878` módulos, `0` warnings de chunk): `index.js` `211.90 kB` (`51.91 kB` gzip), `game-canvas.js` `410.98 kB` (`112.85 kB` gzip), `vendor-pixi.js` `561.75 kB` (`161.21 kB` gzip) |
| **Dirty-Flag Estructural (0 Rebuilds en Telemetría)** | `computeStructuralSpritesSignature()` en `canvasPhase2Redesign.test.ts` | **PASS** | Firma `100%` invariante ante cambios de `temperatureC` (`+1°C`/`+5°C`), `cpuLoadRatio` (`+0.25`/`+0.50`), `dropped503Rps`, `networkDroppedRps` y `rateLimitRemainingTicks` (**0 rebuilds** de `sortableLayer`); invalida correctamente ante selección, apagón, encendido/apagado o incidente |
| **Unificación Opción A & Rig 4-Direcciones** | `canvasPhase2Redesign.test.ts` + `canvasPhase3.test.tsx` | **PASS** | `#131822` unificado en `PALETTE.bgDeep`, `src/index.css` y `PixiCanvas.tsx` (eliminado `#111827`); 4 `scenarioName` y `floorZoneA` distintos; `resolveIsoFacing()` validado en 4 cuadrantes (vista trasera 3/4 con `backHairCap` + `backBackpackOverlay` pre-alocados); sprite dedicado `blade2u` sin `new TextStyle(`; `createMaterialTextureAtlas()` headless-safe con `.destroy()`; pool estricto `<= 40` partículas |
| **UX Móvil, Cero `:hover` & `prefers-reduced-motion`** | `GoldMaster.test.tsx` (`4/4`) + `Phase2VisualUx.test.tsx` (`6/6`) | **PASS** | **`0` selectores `:hover`** en los **14 archivos CSS** de `src/`; `ErrorBoundary` migrado a `errorBoundary.css` (`100dvh`, `align-items: flex-start`); `.pixi-camera-dock` reubicado a zona segura superior derecha (`calc(116px + env(safe-area-inset-top))`); `prefers-reduced-motion` aplicado en CSS y guardas estroboscópicas de sobrecarga/apagón en `ServerRoomScene.ts` |
| **Flujos Interactivos DOM Reales (`happy-dom`)** | `Phase2VisualUx.test.tsx` (`6/6`) | **PASS** | Barra Inteligente Única de Alertas (`RESET_BREAKER` + ciclo `+N`), Tienda por pestañas (`Servidores`, `Red`, `Clima`, `Energía`, `Racks`), Árbol I+D de 4 ramas con conectores SVG (`START_RESEARCH`), Syslog filtrable (`ALL`/`INFO`/`WARN`/`ERR`), Terminal SSH multi-Era 1–4 y leyenda `pixi-lens-legend` |

### 2. Mejoras Visuales y de Experiencia Entregadas (Ciclo 2 · Fase 2)
- **Cohesión Artística *Opción A* (*Tactile Neo-Industrial Diorama*):** Unificación cromática `#131822` / `#1a2230` / `#22d3ee` / `#10b981` / `#f59e0b` / `#f43f5e` entre canvas PixiJS y paneles React (conservando el papel impreso en *El Diario del Silicio*).
- **Evolución Espacial Eras 1–4:** Ventana de garaje + haz de sol + estantería de madera (Era 1), mampara acristalada NOC con perfilería de aluminio (Era 2), bandeja aérea de fibra + marcas viales (Era 3) y lucernario + incrustaciones latón champán + barra holográfica SLO (Era 4), además de *Ambient Occlusion* pared-suelo y placa diegética de Era sin duplicar métricas del HUD (`headerPill` eliminado).
- **Legibilidad y Ergonomía Móvil:** 27 iconos SVG propietarios, cero inline styles en `ErrorBoundary`/`PixiCanvas`, reducción de ruido visual mediante Barra Inteligente Única de Alertas, descubrimiento progresivo en Tienda y Árbol Visual I+D, y filtros por severidad en Syslog.
- **Bloqueantes `P0`/`P1` abiertos para Gate 2:** **`0`**.

### 3. Veredicto Gate 2 (Ciclo 2)
- **Estado:** **`APPROVED`**
- **Firmado:** `09-qa-playtest-lead` · **Ratificado:** `01-game-director`
- **Siguiente paso autorizado:** Tras revisión y merge de `feat/phase2-neo-industrial-visual-ux` en `main`, iniciar **Fase 3 — Automatización, Runbooks, Equipo Técnico & Paisaje Sonoro Lo-Fi Adaptativo**.

---

## CICLO 2 (v2.0) · GATE 3 — Runbooks IF-THEN (`IN-1`), Equipo DevOps (`IN-2`), Postmortems Blameless & Client Trust VIP (`IN-7`) y Audio "Lo-Fi Ops" (`IN-4`) (Fase 3)

- **Fecha:** 2026-12-22
- **Rama:** `feat/phase3-runbooks-crew-lofi-audio` (desde `main` @ `fc2343c`)
- **Agentes Participantes:** `02-systems-economy` (catálogos data-driven `runbooks.ts`, `crew.ts`, `postmortems.ts` y balanceo VIP `+8%/nivel` en `02-SYSTEMS-ECONOMY-SPEC.md` §7), `06-engine-architect` (motor puro `v11`: `runbooks.ts`, `crew.ts` con auto-instalación directa, `postmortems.ts`, `contracts.ts` VIP, `simulation.ts`, `actions.ts`, migración explícita `v0..v10 → v11` en `serialization.ts` preservando `clientTrustLevel`), `07-art-director-pixi` (4 sprites pre-alocados `crewSprites` con estilos por rol y `setGridPosition()` en `DevOpsEngineerSprite.ts`/`ServerRoomScene.ts`, 0 asignaciones por frame), `08-audio-juice` (bus musical adaptativo `"Lo-Fi Ops"`, *modal ducking* `×0.42`/`720Hz`, tope `<= 8` voces con reserva para SFX, 3 nuevos SFX procedurales, háptica móvil opcional y especificación en `04-ART-AUDIO-BIBLE.md` §4), `05-ux-ui-designer` (`IconAutomation`, `IconCrew`, `RunbooksPanel`, `CrewPanel`, `PostmortemModal`, insignias VIP `★` en `ContractsPanel`, pestañas Operaciones + Smart Auto-Pause en `HudOverlay`, controles música/háptica en `ProfileSheet`), `09-qa-playtest-lead` (`phase3Automation.test.ts`, `Phase3OpsUi.test.tsx`, Gate 3A/3B en `soak.test.ts`, auditoría `0` `:hover` en 17 CSS y certificación Gate 3), `01-game-director` (ratificación Gate 3).

### 1. Matriz de Validación Técnica (Ciclo 2 · Gate 3)

| Check | Comando / Criterio | Resultado | Evidencia |
| :--- | :--- | :---: | :--- |
| **TypeScript (`app` + `node strict`)** | `npm run typecheck` | **PASS** | `0` errores en todo el workspace |
| **Lint (`oxlint`)** | `npm run lint` | **PASS** | `0` errores en `108` archivos (`490ms`; `12` warnings advisories preexistentes; `0` nuevos warnings) |
| **Vitest Suite Completa** | `npm test` (`vitest run`) | **PASS** | `33` archivos / **`237/237` tests en verde** (`15.47s`), incl. `phase3Automation.test.ts` (`4/4`), `Phase3OpsUi.test.tsx` (`4/4` DOM interactivo real), `AudioEngine.test.ts` (`8/8`) y `soak.test.ts` (`10/10`) |
| **Production Build** | `npm run build` (`tsc -b && vite build`) | **PASS** | `dist/` generado en `958ms` (`890` módulos, **`0` warnings de chunk**): `index.js` `228.52 kB` (`55.80 kB` gzip), `game-canvas.js` `442.52 kB` (`122.78 kB` gzip), `vendor-pixi.js` `561.75 kB` (`161.21 kB` gzip) |
| **Automatización & Equipo (`IN-1`, `IN-2`)** | `phase3Automation.test.ts` (`4/4`) + `soak.test.ts` (`Gate 3A`/`3B`) | **PASS** | Los 6 Runbooks IF-THEN (`rb_temp_ac_turbo`, `rb_tariff_eco_shield`, `rb_disk_auto_clean` a `>= 72%`, `rb_oom_auto_restart`, `rb_filter_preventive`, `rb_surge_rate_limit`) validados con bloqueo por tech, prioridad, cooldown y log; ciclo completo de Equipo DevOps (`junior_ops` auto-instala directo a `ONLINE`, `sre_oncall` L1 + cuadro, `thermal_hw_eng` refrigeración/filtros, `cloud_architect` `+50%` I+D). **Gate 3A:** supervivencia AFK `>= 250t` sin bancarrota destructiva. **Gate 3B:** reducción `>= 60%` de acciones manuales repetitivas (10 baseline vs automatizado). |
| **Postmortems Blameless, VIP & Migración `v10 → v11`** | `phase3Automation.test.ts` + `serialization.test.ts` (`10/10`) + `achievements.test.ts` (`4/4`) + `persistence.test.ts` (`7/7`) | **PASS** | 5 plantillas satíricas con `inc_traffic_spike` alineado al `IncidentId` real, resiliencia permanente acotada (`+4%` / tope `+20%`), lealtad VIP (`+8%/nivel` hasta nivel 3) preservada en round-trip `deserializeContracts()`; migración sin pérdidas `v0..v10 → v11` y determinismo bit-a-bit en `soak.test.ts` Profile 1 |
| **Audio "Lo-Fi Ops", Ducking & Háptica (`IN-4`)** | `AudioEngine.test.ts` (`8/8`) | **PASS** | Secuenciador adaptativo `"Lo-Fi Ops"` con reserva estricta de 2 voces bajo `MAX_CONCURRENT_VOICES <= 8`; *modal ducking* (`×0.42`, filtro LP `720Hz`); detención limpia en pausa/ocultamiento/apagón/dispose; 3 nuevos SFX (`runbook_trigger`, `crew_hire`, `postmortem_complete`); háptica móvil opcional y persistencia en `devops_tycoon_audio_v1` |
| **UX Móvil, Cero `:hover` & DOM Real** | `GoldMaster.test.tsx` (`4/4`) + `Phase3OpsUi.test.tsx` (`4/4`) | **PASS** | **`0` selectores `:hover`** en los **17 archivos CSS** de `src/` (incl. `runbooksPanel.css`, `crewPanel.css`, `postmortemModal.css`); objetivos `>= 44×44px`, Smart Auto-Pause integrado en `PostmortemModal` y controles de música/háptica en `ProfileSheet` |

### 2. Causas Raíz Corregidas Durante Certificación (Fase 3)
- **Alineación de `IncidentId` y tipos:** Unificado `'inc_traffic_spike'` en `PostmortemTriggerKind`/`postmortems.ts`/`actions.ts`/`crew.ts`, eliminado el literal muerto `'inc_ac_filter_clogged'` (`thermal_hw_eng` atiende `'inc_overheating'`), añadido `nextEntitySeq` en retorno de `stepCrewMembers()`, acotado `specs.kind === 'network'` en `rb_surge_rate_limit` y reemplazado `standTile`/`faceTile` inexistentes en `ServerRoomScene.ts` por `findAdjacentWalkableTile()`.
- **Umbral Proactivo de Disco:** Ajustado `RUNBOOKS_CONFIG.diskCleanThresholdRatio` a `0.72` para que `rb_disk_auto_clean` actúe antes del auto-logrotate `0.80` de `traffic.ts`, además de limpiar incidentes `inc_disk_full_logs`/`DISK_FULL` activos.
- **Preservación de `clientTrustLevel`:** Añadida hidratación opcional validada en `deserializeContracts()` para ofertas y contratos activos, garantizando round-trip exacto `v11`.
- **Bloqueantes `P0`/`P1` abiertos para Gate 3:** **`0`**.

### 3. Veredicto Gate 3 (Ciclo 2)
- **Estado:** **`APPROVED`**
- **Firmado:** `09-qa-playtest-lead` · **Ratificado:** `01-game-director`
- **Siguiente paso autorizado:** Tras revisión y merge de `feat/phase3-runbooks-crew-lofi-audio` en `main`, iniciar **Fase 4 — Endgame Eras 3–4, Offline Shift Handover, OKRs & Gold Master v2.0**.

---

## CICLO 2 (v2.0) · GATE 4 — Endgame Eras 3–4 (`IN-5`), Offline Shift Handover (`IN-6`), Sprint OKRs & Recompensas de Logros (`IN-8`), Saneamiento Total CI (`0` warnings) y Certificación **Gold Master v2.0** (Fase 4)

- **Fecha:** 2026-12-22
- **Rama:** `feat/phase4-endgame-offline-okrs-goldmaster-v2` (desde `main` @ `01741d9`, PR #55 merged)
- **Agentes Participantes:** `02-systems-economy` (`ERA4_UNLOCK_REQUIREMENT`, `IAC_BLUEPRINT_CONFIG`, `PRESTIGE_CONFIG`, hardware Eras 3–4, 6 techs Eras 3–4, 3 contratos globales Enterprise/AI, `offline.ts`, `okrs.ts`, recompensas/insignias en `achievements.ts` y §8 en `02-SYSTEMS-ECONOMY-SPEC.md`), `06-engine-architect` (motor puro `v12`: `offline.ts`, `okrs.ts`, `getAchievementPassiveBonuses`, `getPrestigeBonuses`, 6 acciones `DEPLOY_IAC_BLUEPRINT`/`PRESTIGE_NEW_CAMPUS`/`APPLY_OFFLINE_HANDOVER`/`DISMISS_OFFLINE_HANDOVER`/`CLAIM_OKR_REWARD`/`SKIP_OKR`, `VALID_ACTION_TYPES` completo y migración encadenada `v0..v11 → v12`), `07-art-director-pixi` (etiquetas y paletas Neo-Industrial 2U para `hw_k8s_worker_node` y `hw_gpu_ai_cluster` en `hardwareSprites.ts`), `08-audio-juice` (mapeo SFX en `gameAudioBridge.ts`), `05-ux-ui-designer` (`ShiftHandoverModal`, `SprintOkrCard`, `PRESTIGE_NEW_CAMPUS` e insignias en `EraProgressSheet`, Blueprints IaC y badges Eras 3–4 en Tienda, Smart Auto-Pause offline y saneamiento total de los 12 warnings `oxlint` extrayendo `rackTelemetryHelpers.ts`, `useEngravingPatternIds.ts` y `debugTerminalHelpers.ts`), `09-qa-playtest-lead` (`phase4Endgame.test.ts`, `Phase4EndgameUi.test.tsx`, Gate 4 20-seed Era 1→4 en `soak.test.ts`, eliminación `simulateEra1Progression()`, `src/assets/` borrado, `oxlint --deny-warnings`, pureza `Math.random`/`Date.now`/`new Date`, `0` `:hover` en 19 CSS y certificación Gold Master v2.0), `01-game-director` (ratificación final Gold Master v2.0 y sincronización de `docs/GDD.md`, `docs/ECONOMY.md`, `docs/TECH_TREE.md`).

### 1. Matriz de Validación Técnica (Ciclo 2 · Gate 4 — Gold Master v2.0)

| Check | Comando / Criterio | Resultado | Evidencia |
| :--- | :--- | :---: | :--- |
| **TypeScript (`app` + `node strict`)** | `npm run typecheck` | **PASS** | `0` errores en todo el workspace |
| **Lint Estricto (`--deny-warnings`)** | `npm run lint` (`oxlint --deny-warnings`) | **PASS** | **`0` warnings y `0` errores** en `119` archivos (`503ms`, `116` reglas) |
| **Vitest Suite Completa** | `npm test` (`vitest run`) | **PASS** | **`35/35` archivos · `245/245` tests en verde** (`15.97s`), incl. `phase4Endgame.test.ts` (`6/6`), `Phase4EndgameUi.test.tsx` (`4/4` DOM real), `balance.test.ts` (`16/16` sin simulador sombra) y `soak.test.ts` (`11/11`) |
| **Production Build** | `npm run build` (`tsc -b && vite build`) | **PASS** | `dist/` generado en `990ms` (`901` módulos, **`0` warnings de chunk**): `index.js` `235.85 kB` (`58.93 kB` gzip), `game-canvas.js` `465.80 kB` (`129.35 kB` gzip), `vendor-pixi.js` `561.75 kB` (`161.21 kB` gzip) |
| **Endgame Eras 3–4 & Prestigio (`IN-5`)** | `phase4Endgame.test.ts` (`6/6`) + `soak.test.ts` (`Gate 4`) | **PASS** | Transición continua Era 1 → 2 → 3 → 4 (`roomTier 4`, `+$8.000`), Blueprints IaC (`-10%` coste en lote, envío `2x`, armario + 3 entregas atómicas), Prestigio *Nuevo Campus* (`+10%` ingresos/I+D permanente, conserva logros, `saveEpoch + 1`). **Gate 4 (20 semillas Era 1→4):** `0%` softlocks, `0%` bancarrota destructiva y round-trip `v12` exacto |
| **Offline Shift Handover & OKRs (`IN-6`, `IN-8`)** | `phase4Endgame.test.ts` + `Phase4EndgameUi.test.tsx` (`4/4`) | **PASS** | Ausencia `< 120s` ignorada; tope `8h` (`28.800s` / `480t`); `>= $0` ingresos netos, progreso/cierre I+D y **`0` incidentes/apagones/pérdida SLA**; OKRs de Sprint (`CLAIM_OKR_REWARD`, `SKIP_OKR` sin penalización) y bonos pasivos modestos de logros (`0` en tick 0) |
| **Migraciones Encadenadas (`v0..v11 → v12`)** | `phase4Endgame.test.ts` + `serialization.test.ts` + `phase3Automation.test.ts` + `achievements.test.ts` | **PASS** | Payloads `v0, v6, v8, v9, v10, v11` migran sin pérdida de dinero, ticks, racks, I+D ni logros a `CURRENT_SAVE_VERSION = 12` |
| **Pureza, Deuda & UX Móvil** | `GoldMaster.test.tsx` (`4/4`) | **PASS** | **`0` selectores `:hover`** en los **19 archivos CSS** de `src/`; `0` `Math.random(`, `0` `Date.now(`, `0` `new Date(` en todo `src/engine/` y `src/data/`; `src/assets/` huérfanos eliminados; `simulateEra1Progression()` eliminado |

### 2. Resumen Ejecutivo del Ciclo 2 (v2.0 Gold Master)

| Fase / Gate | PR / Rama | Resultado | Hito Principal Entregado |
| :--- | :--- | :---: | :--- |
| **Fase 0 / Gate 0** | PR `#52` (`docs/studio-audit-and-proposal`) | **MERGED · APPROVED** | Auditoría forense, Constitución AA/AAA 9 roles, Propuestas `IN-1..IN-8` y Plan |
| **Fase 1 / Gate 1** | PR `#53` (`feat/phase1-solvency-antistress`) | **MERGED · APPROVED** | Solvencia, Comité Crisis 3 vías, Cozy/Estándar/Hardcore, Auto-Pausa, `saveEpoch` (`v10`) |
| **Fase 2 / Gate 2** | PR `#54` (`feat/phase2-neo-industrial-visual-ux`) | **MERGED · APPROVED** | *Tactile Neo-Industrial Diorama* (`#131822`), rig 4-dir, dirty-flags y Design System 2.0 |
| **Fase 3 / Gate 3** | PR `#55` (`feat/phase3-runbooks-crew-lofi-audio`) | **MERGED · APPROVED** | 6 Runbooks IF-THEN, 4 Crew DevOps, Postmortems, VIP y Audio `"Lo-Fi Ops"` (`v11`) |
| **Fase 4 / Gate 4** | `feat/phase4-endgame-offline-okrs-goldmaster-v2` | **APPROVED (GOLD MASTER v2.0)** | Eras 3–4 (K8s/IaC/IA), Offline Handover, OKRs, Prestigio, `0`-warning CI (`v12`) |

### 3. Veredicto Gate 4 (Ciclo 2 — Gold Master v2.0)
- **Bloqueantes `P0`/`P1` abiertos:** **`0`**.
- **Warnings `oxlint --deny-warnings`:** **`0`**.
- **Estado:** **`APPROVED (GOLD MASTER v2.0)`**
- **Firmado:** `09-qa-playtest-lead` · **Ratificado:** `01-game-director`
- **Veredicto de Lanzamiento:** **DevOps Tycoon v2.0 Gold Master** cumple integralmente todas las directrices del CEO: rediseño visual *Opción A*, erradicación de bancarrota destructiva en Cozy/Estándar, cero estrés tóxico con automatización completa Runbooks+Crew, Endgame Eras 1–4 con Prestigio, progreso offline respetuoso, OKRs, `0` warnings CI, `35/35` archivos (`245/245` tests) y migraciones `v0..v12`.

---

## REFACTOR VISUAL v3.0 · ART & QUALITY GATE 1 — Fundación Pixel-Art & Arquitectura de Sala (`10×10`)

- **Fecha:** 2026-12-28
- **Rama:** `feat/visual-v3-phase1-foundation` (desde `main`, PR #59 merged)
- **Resoluciones CEO aplicadas:** D1 (tipografía híbrida), D2 (dock 5 botones `66×56px`), D3 (logo pixel en AuthGate/Pausa/Eras), D4 (densidad adaptativa por Era, Era 2 referente), D5 (Pixel Bakery procedural → Texture Atlases `nearest` con hook PNG externo).
- **Agentes Participantes:** `07-art-director-pixi` (`PixelBuffer`, `PixelAtlas`, `roomBakery`, paleta v3.0, muros con grosor, bandejas aéreas y 4 temas de Era), `03-gameplay-level` (grid arquitectónico `10×10`, pasillos, Oficina DevOps y slots sin solapamientos), `09-qa-playtest-lead` (`pixelArtFoundation.test.ts`, validación móvil/VRAM/regresiones y firma Gate 1), `01-game-director` (ratificación Gate 1).

### 1. Matriz de Validación Técnica (v3.0 · Gate 1)

| Check | Comando / Criterio | Resultado | Evidencia |
| :--- | :--- | :---: | :--- |
| **TypeScript (`app` + `node strict`)** | `npm run typecheck` | **PASS** | `0` errores |
| **Lint Estricto (`--deny-warnings`)** | `npm run lint` (`oxlint --deny-warnings`) | **PASS** | **`0` warnings y `0` errores** en `125` archivos (`513ms`, `116` reglas) |
| **Vitest Suite Completa** | `npm test` (`vitest run`) | **PASS** | **`37/37` archivos · `255/255` tests en verde** (`19.46s`), incl. `pixelArtFoundation.test.ts` (`5/5`), `canvasPhase2Redesign.test.ts` (`5/5`), `canvasPhase3.test.tsx` (`5/5`), `Phase2VisualUx.test.tsx` (`6/6`) |
| **Production Build** | `npm run build` (`tsc -b && vite build`) | **PASS** | `dist/` generado en `971ms` (`905` módulos): `index.js` `237.44 kB` (`59.48 kB` gzip), `game-canvas.js` `485.76 kB` (`136.05 kB` gzip), `vendor-pixi.js` `561.78 kB` (`161.23 kB` gzip) |
| **Invariante Motor & Guardados** | `git diff --stat main -- src/engine src/data src/services api` | **PASS** | **`0` archivos modificados**; `CURRENT_SAVE_VERSION` y Supabase 100% intactos |
| **Pixel Bakery & Presupuesto VRAM** | `src/canvas/pixelArt/pixelArtFoundation.test.ts` | **PASS** | `PixelBuffer` puro con *hue-shifting* azul/pizarra (nunca `#000000`) y *sel-out* 1px `#18222D`; `PixelAtlas` headless `<= 4 MB` VRAM (`0` solapamientos de rects); hook `registerExternalTexture` operativo |
| **Renderer Pixel-Perfect & Grid `10×10`** | `PixiCanvas.tsx` + `pixiCanvas.css` + `isoMath.ts` | **PASS** | `scaleMode = 'nearest'`, `antialias: false`, `roundPixels: true`, `image-rendering: pixelated; crisp-edges`, fondo `#263B52`; round-trip exacto `100` tiles (`64×32`); BFS alcanza Oficina DevOps con 8 racks bloqueados |
| **Arquitectura de Sala & Auto-Fade** | `ServerRoomScene.ts` | **PASS** | `roomTileLayer` (baldosas técnicas, rejillas perforadas reales, suelo cálido Oficina), `floorConduitLayer`, muros con `wallCapTop`, fixtures pixel (`EXIT`, reloj, extintor, extractores, cuadro eléctrico), `overheadTrayLayer` multicolor con auto-fade (`alpha 0.25`) y `pixelAtlas.destroy()` |

### 2. Veredicto Art & Quality Gate 1 (v3.0)
- **Bloqueantes `P0`/`P1` abiertos:** **`0`**.
- **Estado:** **`APPROVED — PENDIENTE DE REVISIÓN DEL CEO (DEPLOY PREVIEW MÓVIL) ANTES DE FASE 2`**
- **Firmado:** `07-art-director-pixi` · `09-qa-playtest-lead` · **Ratificado:** `01-game-director`

### 3. Gate 1 — Revisión 2 (5 Correcciones CEO)
- **Sala ampliada `14×14` (`isoMath.ts` + `ServerRoomScene.ts`):** `GRID_SIZE = 14`, pasillo frío de 2 baldosas (`gy = 4..5`), SAIs/Generadores con margen `>= 1` baldosa en todos los bordes (0 desbordamiento), Oficina DevOps (`gx = 9..13, gy = 10..13`) separada con tabique cutaway, ventanal y puerta, `MIN_ZOOM = 0.32` / `MAX_ZOOM = 2.0`.
- **Bandejas escalerilla metálicas reales (`overheadTrayLayer`):** sombra proyectada, tirantes verticales, cubierta metálica `#3f4e5e`, travesaños perpendiculares (`rungCount`), rieles biselados `#95A3B0`/`#5F6E7D` con contorno `#18222D` y collarines de bajada tras cada rack.
- **Pasillo Frío acristalado pixel-art:** alineado estrictamente entre filas (`gx = 3.5..10.5, gy = 3.55..5.45`), perfil de acero, doble puerta corredera transparente, cristal sutil (`alpha 0.09..0.10`) y sin pill flotante permanente.
- **Etiquetas despejadas y placa de Era sin colisión:** placa corta `ERA X · <escenario>` reubicada arriba-izquierda (`gx = -0.4, gy = 2.2`) lejos de `+ / -`; `updateMachineBadgeVisibility()` muestra badges solo al acercar zoom, seleccionar/enfocar o ante incidente/estado offline; `ZONA ENERGÍA` reducida a 1 etiqueta.
- **Re-verificación:** `npm run typecheck` **PASS** (0 errores) · `npm run lint` **PASS** (0 warnings / 0 errores en 125 archivos) · `npm test` **PASS** (`37/37` archivos · `255/255` tests, incl. certificación de contención interior `14×14` en `pixelArtFoundation.test.ts` y `196` tiles en `canvasPhase3.test.tsx`) · `npm run build` **PASS** (`905` módulos en `1.17s`) · **0 cambios** en `src/engine/`, `src/data/`, `src/services/` y `api/`.

---

## REFACTOR VISUAL v3.0 · ART & QUALITY GATE 2 — Catálogo de Hardware, Contención y Oficina DevOps en Pixel Art HD

- **Fecha:** 2026-12-29
- **Rama:** `feat/visual-v3-phase2-hardware-catalog` (desde `main`, PR #60 merged)
- **Agentes Participantes:** `07-art-director-pixi` (`hardwareBakery.ts`, `officeBakery.ts`, migración pixel-art de `hardwareSprites.ts`, contención de pasillo frío pixel-art), `03-gameplay-level` (disposición progresiva Era 1–4 de Oficina DevOps sin bloquear BFS), `09-qa-playtest-lead` (`hardwareOfficeCatalog.test.ts`, verificación VRAM `<= 4 MB`, estados y firma Gate 2), `01-game-director` (ratificación Gate 2).

### 1. Matriz de Validación Técnica (v3.0 · Gate 2)

| Check | Comando / Criterio | Resultado | Evidencia |
| :--- | :--- | :---: | :--- |
| **TypeScript (`app` + `node strict`)** | `npm run typecheck` | **PASS** | `0` errores |
| **Lint Estricto (`--deny-warnings`)** | `npm run lint` (`oxlint --deny-warnings`) | **PASS** | **`0` warnings y `0` errores** en `128` archivos (`547ms`, `116` reglas) |
| **Vitest Suite Completa** | `npm test` (`vitest run`) | **PASS** | **`38/38` archivos · `261/261` tests en verde** (`22.24s`), incl. `hardwareOfficeCatalog.test.ts` (`4/4`), `pixelArtFoundation.test.ts` (`7/7`), `canvasPhase2Redesign.test.ts` (`5/5`), `canvasPhase3.test.tsx` (`5/5`) |
| **Production Build** | `npm run build` (`tsc -b && vite build`) | **PASS** | `dist/` generado en `1.12s` (`907` módulos): `index.js` `237.44 kB` (`59.48 kB` gzip), `game-canvas.js` `489.17 kB` (`136.95 kB` gzip), `vendor-pixi.js` `561.78 kB` (`161.23 kB` gzip) |
| **Invariante Motor & Guardados** | `git diff --stat main -- src/engine src/data src/services api` | **PASS** | **`0` archivos modificados**; `CURRENT_SAVE_VERSION` y Supabase 100% intactos |
| **Modularidad & Deuda Eliminada** | `hardwareBakery.ts` + `officeBakery.ts` + `hardwareSprites.ts` | **PASS** | `ServerRoomScene.ts` solo `+80` líneas; `hardwareSprites.ts` **`-2.850` líneas netas** (`0` llamadas a `drawIsoBox(`, `0` `new TextStyle(`) |
| **Catálogo, Estados & VRAM (`<= 4 MB`)** | `src/canvas/pixelArt/hardwareOfficeCatalog.test.ts` | **PASS** | `ALL_HARDWARE` + `5U` + contención + oficina horneados en `<= 3` páginas `512×512` (`<= 3 MB <= 4 MB` VRAM), `0` solapamientos, `0` píxeles `#000000` opacos, sel-out `#18222D` y `destroy()` limpio; variantes `ON/OFF/OC1/OC2/FAULT` (+ `BATTERY` en generador amarillo) 100% distintas |
| **Oficina Progresiva & Colisiones BFS** | `OFFICE_PROP_PLACEMENTS` (Decision D4) | **PASS** | 7 props escalados de Era 1 a Era 4 estrictamente dentro de `OFFICE_BOUNDS`, sin colisiones con `DESK_TILE`, doorway ni slots hardware; BFS llega intacto a `DESK_STAND_TILE` |
| **Ticker Cero Alocaciones** | `ServerRoomScene.ts` (`m.animatedSprites`) | **PASS** | Ventiladores de torres y doble ventilador de `CRAC`/`Chiller`/`DTC` animados por intercambio de `Texture` pre-horneada respetando `prefers-reduced-motion` |

### 2. Veredicto Art & Quality Gate 2 (v3.0)
- **Bloqueantes `P0`/`P1` abiertos:** **`0`**.
- **Estado:** **`APPROVED — PENDIENTE DE REVISIÓN DEL CEO (DEPLOY PREVIEW MÓVIL) ANTES DE FASE 3`**
- **Firmado:** `07-art-director-pixi` · `09-qa-playtest-lead` · **Ratificado:** `01-game-director`

### 3. Bucle Autónomo de Auto-Verificación Visual en Navegador Móvil (`390×844` @ 2x)
- **Harness dev-only:** `?visualShowcase=era2|era3` ([`visualShowcase.ts`](../../src/canvas/visualShowcase.ts), solo `import.meta.env.DEV`, omite `AuthGate` sin tocar `localStorage`/Supabase) + [`scripts/visual-qa.mjs`](../../scripts/visual-qa.mjs) (Chrome headless CDP → `tmp/visual-qa/`, ignorado en `.gitignore`).
- **Capturas inspeccionadas por `07-art-director-pixi` contra referencia oficial (`1798459764141.jpg`):** `mobile-era2-full.png`, `mobile-era3-full.png`, `zoom-racks-and-aisle.png`, `zoom-generators-and-office.png` (**0 errores** de consola/runtime en las 3 rondas).

| Ronda | Hallazgos Visuales Detectados (`07-art-director-pixi`) | Correcciones Aplicadas | Rúbrica (5 puntos) |
| :---: | :--- | :--- | :---: |
| **Ronda 1** | (1) Tabiques cutaway de la Oficina DevOps invisibles (dibujados en `roomLayer`, detrás de `roomTileLayer`). (2) Pizarra blanca inclinada 90° mal respecto al muro trasero `gy = 9.5`. (3) Solo 1 escritorio en oficina. (4) Generador `SAI · OFF` viraba a morado por `hueShiftShade`. (5) Unidades `CRAC`/`Chiller`/`DTC` flotando sobre la pared con brackets vectoriales legacy detrás. (6) Puerta del pasillo frío inclinada en dirección opuesta (`+floor(u/2)`). (7) Encuadre móvil `defaultZoom = 0.44` demasiado alejado. (8) Banner rojo de incidente solapaba el dock de cámara. | Movidos muros 3D cutaway a `sortableLayer` por baldosa (`addOfficeCutawayWallsToSortableLayer`) con puerta entreabierta, marcos de madera, zócalo y ventanales acristalados; corregida pendiente de pizarra (`fillIsoLeftQuad` + elevación `-12px`); añadido `office:secondary_desk` (Era 2+); paleta ocre-marrón desaturada para `SAI · OFF`; `CRAC`/`Chiller`/`DTC` aterrizados en `elevation = 4` con sombra y brackets legacy eliminados; corregida pendiente de `hw:containment:door` (`-floor(u/2)`) y limpiadas líneas vectoriales dobles; `currentEra` añadido a `computeStructuralSpritesSignature()`; `activeIncidents: []` en showcase manteniendo `OFFLINE_FAULT` en hardware. | **2/5 PASS** (Oficina, Cámara y Depth Sorting FAIL) |
| **Ronda 2** | Muros cutaway, ventanales, puerta, 2 escritorios, pizarra, sillas, generadores amarillos (`ON`/`BAT`/`OFF` ocre), climatización y puerta de pasillo frío quedaron limpios y alineados. Único defecto menor: a `zoom = 0.567` se recortaba ligeramente la esquina izquierda y parte de la pill `SAI · BAT` en `390×844`. | Ajustado `resetCamera()` móvil a `fitW = usableW / 760`, `fitH = usableH / 520`, tope `0.54` (`zoom = 0.50` real en `390×844`), `camY = topSafe + usableH * 0.49 - 175 * zoom`. | **4/5 PASS** (Encuadre móvil borde izq. FAIL) |
| **Ronda 3** | Las 4 capturas verificadas sin recortes ni solapes: generadores amarillos + `SAI · BAT`/`SAI · OFF` 100% visibles, racks/torres/clima/pasillo frío pixel-art nítido sin vectores legacy, Oficina DevOps completa y bien ordenada, encuadre móvil lleno y equilibrado. | Sin cambios pendientes. | **5/5 PASS** |

- **Rúbrica Binaria Final (`390×844`):** Generadores amarillos pixel-art **`PASS`** · Racks/torres/clima pixel-art nítido **`PASS`** · Oficina DevOps completa (tabiques cutaway, ventanal, puerta, 2 escritorios, sillas, cafetera, pizarra, expendedora) **`PASS`** · Encuadre móvil `390×844` **`PASS`** · Depth sorting limpio **`PASS`**.
- **Invariante estricto verificado:** **`0` cambios** en `src/engine/`, `src/data/`, `src/services/` y `api/`.

---

## Art & Quality Gate 3 — Refactor Visual v3.0 Fase 3 (Personajes Pixel-Art, Globos Diegéticos, VFX, Atmósfera y Lentes Tácticas)

- **Rama:** `feat/visual-v3-phase3-characters-vfx` (desde `main`)
- **Fecha:** 2026-12-29
- **Estado:** **`APPROVED`** — pendiente de revisión del CEO antes de arrancar Fase 4 (Rediseño UI React v3.0)
- **Firmas:** `07-art-director-pixi` · `08-audio-juice` · `03-gameplay-level` · `09-qa-playtest-lead` · `01-game-director`

### Entregables Certificados
- `src/canvas/pixelArt/characterBakery.ts`: Personajes pixel-art HD 4-dir (`se`, `sw`, `ne`, `nw`) con paletas indexadas, *hue-shifting* (cero `#000000`) y *sel-out* `1px` `#18222D` para Ingeniero Principal (`idle`, `walk_0..3`, `carry_0..1`, `laptop_0..1`, `wrench_0..1`, `coffee_0..1`, `sit_debug_0..1`, `lockout`), 4 roles de `CREW_ROLES` con accesorios propios (`junior_ops` gorra/lanyard, `sre_oncall` pager/laptop verde, `thermal_hw_eng` gafas/chaleco reflectante/llave, `cloud_architect` gafas/ultrabook) y `Courier` empujando carro/plataforma azul con 2 cajas o vacío.
- `src/canvas/pixelArt/vfxBakery.ts`: Globos diegéticos `#F8FAFC` con borde `1px` `#18222D` y puntero inferior (`alert_warn`, `alert_danger`, `wrench`, `disk`, `cable`, `check`, `income_sm`, `income_lg`), partículas pixeladas (`flame_0..3`, `smoke_0..2`, `spark_0..1`, `heat_0..1`, `heat_wave_0..1`, `steam_0..1`, `cool_0..1`, `dust_0..1`, `star_0`, `code_0..1`, `beacon_red`, `beacon_amber`, `arc_burst`) y tiles térmicos isométricos `64×32` con tramado Bayer 2×2.
- Reescritura completa de `src/canvas/DevOpsEngineerSprite.ts` y `src/canvas/CourierSprite.ts` (eliminación total de rigs vectoriales legacy; `0` `new Graphics()` y `0` alocaciones en `update()`).
- `src/canvas/ServerRoomScene.ts`, `src/canvas/hardwareSprites.ts`, `src/canvas/tacticalOverlay.ts`, `src/canvas/isoMath.ts`: atlas único `1024×1024`, pool estricto `<= 40` partículas (`16 + 20 + 4 = 40`), globos anti-solape, llamas/humo/chispas en fallos, vapor de café, balizas ámbar filtradas estrictamente a generadores amarillos (`hw_ups_floor`), cámara *integer-snapped* tras *easing/shake*, lente térmica pixel-perfect con auto-fade `alpha 0.25` de bandejas y `DESK_SEAT_TILE` alineado a `(11.18, 11.65)`.

### Registro del Bucle Autónomo de Auto-Inspección Visual (`390×844`, `DPR 2`)

| Ronda | Hallazgos de `07-art-director-pixi` | Correcciones Aplicadas | Resultado |
| :-: | :--- | :--- | :-: |
| **Ronda 1** | `phase3-crew-and-bubbles.png` ya excelente (Courier con carro, Crew, globos `+$150`/`+$450`/`!`/llave). Detectados 3 ajustes clave: (1) `monitorGlow` flotaba alto sobre los monitores y `chairBack` algo desplazado en `phase3-zoom-office-debug.png`; (2) 2 balizas ámbar de apagón caían sobre racks (2U UPS internos) en lugar de solo generadores amarillos; (3) pills térmicas algo juntas en `phase3-thermal-lens.png` y `walk_3` igual a `walk_1`. | `glowSp.position.set(0, -31)` + `chairBack` alineado a `(chairPos.x - 1, chairPos.y + 1)`; filtro de `upsWorldPoints` solo a `hw_ups_floor`; `blackoutOverlay` alpha `0.40`; top 4 hotspots térmicos escalonados; `walk_3` diferenciado (`bob = -2`); `+$150`/`+$450` ajustados sobre racks; `process.exit()` limpio en `scripts/visual-qa.mjs`. | **3/5 PASS** |
| **Ronda 2** | Debug Desk **perfecto** (DevOps sentado en silla con glow cian flush en monitores y rostro + `0`/`1` pixelados), apagón **perfecto** (3 balizas ámbar clavadas en los 3 generadores amarillos + llama/humo en R5). Único detalle: borde derecho de `+4.8u · 38°C` ligeramente tocado por `+1.5u · 35°C`. | Umbral horizontal anti-solape de badges térmicos ampliado de `62px` a `86px`. | **4/5 PASS** |
| **Ronda 3** | Las 4 capturas limpias, nítidas y sin solapes (`+1.5u · 35°C`, `+4.8u · 38°C`, `+6.4u · 40°C`, `+2.0u · 31°C` 100% legibles). `0` errores de consola/runtime en navegador. | Sin cambios pendientes. | **5/5 PASS** |

### Rúbrica Binaria Final (`390×844`)
- [x] **PASS** — DevOps, 4 roles de Crew y Repartidor con carro en Pixel Art HD proporcionado (cero sprites vectoriales antiguos y ojos bien separados).
- [x] **PASS** — DevOps en modo Debug sentado correctamente frente a los monitores sin solapes rotos con silla o mesa.
- [x] **PASS** — Globos diegéticos (`+$150`, `+$450`, `!`, llave) nítidos, estilo pixel-art y sin amontonarse.
- [x] **PASS** — Llamas/humo/partículas pixeladas, atmósfera de apagón (con generadores amarillos protagonistas) y lente térmica Bayer 2×2 se leen limpias y nítidas en `390×844`.
- [x] **PASS** — *Depth sorting* impecable (personajes detrás/delante de racks, oficinas, respaldo de silla y bandejas).

### Métricas Técnicas Verificadas
- **PixelAtlas VRAM:** `1` página `1024×1024` = **`4,194,304 bytes` (`4.00 MB <= 4 MB`)**, `431` sprites empaquetados, `0` solapes.
- **Pool de partículas:** `MAX_TRAFFIC_PARTICLES (16) + MAX_FX_PARTICLES (20) + MAX_CODE_PARTICLES (4) = 40 <= 40`.
- **Invariante core:** **`0` archivos modificados** en `src/engine/`, `src/data/`, `src/services/` y `api/`.
- **Validación pre-PR:** `npm run typecheck` **PASS** · `npm run lint` (`oxlint --deny-warnings`, 133 files) **PASS** · `npm test` (**39/39 suites, 266/266 tests PASS**) · `npm run build` (**1.07s PASS**).

---

## Art & Quality Gate 4 — Refactor Visual v3.0 Fase 4 (UI/UX *Slate-Steel Pixel Bevel* & Certificación Gold Master)

- **Rama:** `feat/visual-v3-phase4-ui-gold-master` (desde `main`)
- **Fecha:** 2026-12-29
- **Estado:** **`APPROVED — GOLD MASTER v3.0 CERTIFICADO`**
- **Firmas:** `07-art-director-pixi` · `05-ux-ui-designer` · `08-audio-juice` · `09-qa-playtest-lead` · `01-game-director`

### Entregables Certificados (Resoluciones D1–D5)
- **Design System v3.0 (*Slate-Steel Pixel Bevel*):** tokens unificados en `src/index.css` (`#1e3145`, `#263b52`, `#2c435c`, `#365270`, `#426487`, `#19293a`, `#698eb2`, `#1c2e41`, `#121d29`, dorado `#ffd24d`/`#f2aa24`/`#b97510`), `theme-color` y `manifest.webmanifest` actualizados a `#1e3145`.
- **Tipografía Híbrida (D1):** fuente pixel `Silkscreen` (`400` y `700`, `latin` y `latin-ext`, ~21 KB, licencia SIL OFL 1.1) auto-alojada en `public/fonts/` para PWA offline sin CDN externo; `sans` en descripciones/contratos; `mono` de alto contraste en `DebugTerminalModal`; `serif` editorial B&N en `WorldNewsModal`.
- **Iconos Pixel Art `16×16` (`DevOpsIcons.tsx`):** iconos multicolor nítidos con `viewBox="0 0 16 16"` y `shapeRendering="crispEdges"` (+ `IconGear`, `IconSpeed`, `IconPause`, `IconPlay`, `IconClipboard`).
- **Logo Pixel-Art `devops Tycoon` (D3):** `DevOpsPixelLogo.tsx` + `pixelLogo.css` con placa de circuito y tipografía blanco/ámbar, presente exclusivamente en `AuthGate`, `ProfileSheet` (menú de Pausa/Ajustes), `EraProgressSheet` y el banner de transición de Era (ausente del HUD de partida).
- **Top HUD, OKR y Dock Chunky de 5 Botones (D2):** 2 filas compactas *Slate-Steel* (`103px` alto total), insignia hexagonal de Era, `$ + /t`, controles agrupados (`>= 44px`), potencia/SLA/temperatura/prensa, tarjeta flotante compacta `SprintOkrCard` (`variant="hud"`) sin solapes con el dock de cámara, barra inferior chunky (`TIENDA`, `I+D`, `OPS`, `LOGS`, `CAFÉ`, `minDockBtn = 56px`) y callout dorado flotante **`¡MEJORA!`**.
- **Superficies Migradas:** `RackFrontView`, `EquipmentFrontView`, `DebugTerminalModal` (carcasa industrial + pantalla monospace limpia), `WorldNewsModal` (marco *Slate-Steel* + periódico clásico B&N `#f4f1ea`/`#111827`), `PowerPanelSheet`, `TechTreePanel`, `ContractsPanel`, `CrewPanel`, `RunbooksPanel`, `TelemetryCharts`, `EraProgressSheet`, `ProfileSheet`, `OnboardingOverlay`, `PostmortemModal`, `ShiftHandoverModal`, `FinancialCrisisModal` y `ErrorBoundary`.

### Registro del Bucle Autónomo de Auto-Inspección Visual (`375×812` & `390×844`, `DPR 2`)

| Ronda | Hallazgos de `07-art-director-pixi` y `05-ux-ui-designer` | Correcciones Aplicadas | Resultado |
| :-: | :--- | :--- | :-: |
| **Ronda 1** | `phase4-gameplay-375.png` y `phase4-authgate-logo.png` sobresalientes (estética fiel a referencia, `¡MEJORA!` dorado nítido, logo PCB limpio). Detectado defecto de `z-index`: `.pixi-camera-dock` se dibujaba encima del botón `×` de `RackFrontView`, `DebugTerminalModal` y `WorldNewsModal`. Además, titular de *El Diario del Silicio* justo en `375px` y `visual-qa.mjs` medía botones `display: none`. | Aislado stacking context en `.hud-root`/`.pixi-shell`, refinada insignia hexagonal `[2]` en `<560px`, ajustado titular de prensa a `20px` y filtrado `r.width > 0 && r.height > 0` en `scripts/visual-qa.mjs`. | **3/5 PASS** |
| **Ronda 2** | Las 5 capturas limpias y sin solapes (`78.7%` canvas libre en `375×812`, `79.5%` en `390×844`, `0` errores). Al retirar `z-index: 20` de `.hud-root` para respetar el invariante de `Phase2Ui.test.tsx`, `.pixi-shell` (`z-index: 1`) pasó a cubrir el HUD. | Eliminado `z-index: 1` de `.pixi-shell` y `z-index: 15` de `.pixi-camera-dock`/`.pixi-lens-legend` para que ningún contenedor atrape el orden de pintado y los modales del HUD queden siempre por encima. | **4/5 PASS** *(ajuste invariante)* |
| **Ronda 3** | Las 5 capturas confirmadas visualmente: Rack 5U, Terminal SSH (`ipmitool sel`) y *El Diario del Silicio* 100% despejados, botones `×` totalmente accesibles, **78.7%** de canvas libre en `375×812` (**79.5%** en `390×844`), `0` errores de consola/runtime. | Sin cambios pendientes. | **5/5 PASS** |

### Rúbrica Binaria Final (`375×812` & `390×844`)
- [x] **PASS** — HUD, dock de 5 botones chunky y paneles comparten el estilo *Slate-Steel Pixel Bevel* coherente con referencia y canvas.
- [x] **PASS** — En `375×812`: `0` desbordes horizontales, `0` textos cortados, `0` solapes entre HUD/OKR/zoom/modales y **78.7%** de canvas visible (`>70%`).
- [x] **PASS** — Callout dorado `¡MEJORA!` e iconos pixel `16×16` nítidos (`nearest`/`pixelated`) y con alto contraste.
- [x] **PASS** — Logo pixel-art `devops Tycoon` luce en `AuthGate` sin invadir el HUD de partida.
- [x] **PASS** — Terminal SSH (mono) y *El Diario del Silicio* (serif B&N) cómodos y legibles en móvil.

### Métricas Técnicas Verificadas (Gold Master v3.0)
- **PixelAtlas VRAM:** `1` página `1024×1024` = **`4,194,304 bytes` (`4.00 MB <= 4 MB`)**, `431` sprites empaquetados, `0` solapes.
- **Invariante core:** **`0` archivos modificados** en `src/engine/`, `src/data/`, `src/services/` y `api/` (100% compatibilidad Supabase y Relevo de Turno).
- **Auditoría CSS:** **`0` selectores `:hover`** en los **20 archivos CSS** de `src/` (incl. `pixelLogo.css`).
- **Validación pre-PR:** `npm run typecheck` **PASS** (`0` errores) · `npm run lint` (`oxlint --deny-warnings`) **PASS** (`0` warnings / `0` errores) · `npm test` (**39/39 suites, 267/267 tests PASS**) · `npm run build` (**912 módulos, 1.44s PASS**).

---

## Autonomous Visual QA & CPD Expansions Overhaul (`feat/cpd-expansions-and-visual-overhaul`)

- **Viewport Certificado:** `390×844` (`deviceScaleFactor: 2`, móvil)
- **Atlas PixiJS 8:** `1` página · `4,194,304` bytes (`4 MB` VRAM, dentro de presupuesto) · `433` sprites empaquetados sin solapamiento
- **Auditoría de Layout Móvil (`390×844`):** `overflowX: false` · `topHudH: 103px` · `bottomDockH: 70px` · `freeCanvasPct: 79.5%` · `okrOverlapsCam: false` · `okrOverlapsTop: false` · `camOverlapsTop: false` · `minDockBtn: 56px` · `minHudBtn: 44px` · `0` errores de consola/runtime

### Registro del Bucle Autónomo de Auto-Verificación Visual (3 Rondas)

| Ronda | Hallazgos Detectados | Correcciones Aplicadas | Estado |
| :-: | :--- | :--- | :-: |
| **Ronda 1** | (1) Cuadro eléctrico parcialmente oculto tras bandeja aérea; (2) píldora `DEVOPS DESK` visible con etiquetas OFF; (3) generadores amarillos con stubs flotantes en el lateral derecho y silueta algo corta; (4) `hasWallMoldings` seguía activo en Era 2. | Se incluyó `deskHandle` en `updateMachineBadgeVisibility()`; se rediseñó `buildGeneratorUpsBuffer` con proporciones horizontales fieles a la referencia (dos rejillas oscuras, silenciador bajo, base skid, sin stubs flotantes); se desactivó `hasWallMoldings` en Era 2 (`palette.ts`); se ajustó el encuadre de zoom en `scripts/visual-qa.mjs`. | 4/7 PASS |
| **Ronda 2** | Generadores amarillos, etiquetas limpias por defecto (sin `DEVOPS DESK`) y Firewalls Edge con risers verticales pasaron, pero en Nivel 3 (`16×16`) el cuadro eléctrico desplazado a `gx = 2.85, elev = 36` quedaba oculto detrás del rack/contención en proyección isométrica. | Se recalculó con `tsx` + `isoToScreen` el hueco libre del muro Back-Right para todos los niveles `0..3` y se fijó `fixture:elec_panel` en `(0.95, -0.44, 40)`, además de restablecer el botón toggle real en el Shot 4 de `scripts/visual-qa.mjs`. | 6/7 PASS |
| **Ronda 3** | Verificación completa de las 5 capturas (`fix-tier0-compact.png`, `fix-tier3-expanded-clean.png`, `fix-tier3-labels-on.png`, `fix-zoom-wall-fw-breaker.png`, `fix-zoom-office-generators.png`) frente a la referencia oficial `1798459764141.jpg`: cuadro eléctrico visible y alineado 2:1, sin píldoras residuales en vista limpia, toggle operativo, generadores alargados nítidos, oficina y puerta sin clipping. | Ninguna corrección adicional requerida. | **7/7 PASS** |

### Rúbrica Binaria Final (`07-art-director-pixi` + `09-qa-playtest-lead`)

- [x] **PASS** — Eliminadas canaletas pegadas a paredes, líneas neón del rodapié y agujero con rayos verdes.
- [x] **PASS** — Cuadro eléctrico ("fusible") alineado 2:1 sobre el muro Back-Right (`0.95, -0.44, 40`) sin solapar extractores ni A/C.
- [x] **PASS** — Firewalls Edge visibles en muro de demarcación Back-Left con risers/bandejas aéreas naciendo directamente de ellos.
- [x] **PASS** — DevOps y Crew respetan los tabiques de la oficina y solo cruzan por la puerta exacta (verificado visualmente y por tests BFS en niveles `0..3`).
- [x] **PASS** — Cero texto/píldoras tapando hardware y sin banner `ERA 3` cortado por defecto (`showServerTelemetryLabels: false`); el botón toggle (`44×44px`, `data-testid="pixi-labels-toggle-btn"`) activa/oculta RPS y ocupación limpiamente.
- [x] **PASS** — Expansiones comprables (`roomExpansionLevel: 0..3`, `10×10 → 16×16`) amplían físicamente el CPD desde `TIENDA` con migración automática sin pérdida en `deserializeGameState`.
- [x] **PASS** — Generadores industriales amarillos rectangulares alargados, racks, suelo técnico perforado y bandejas metálicas aéreas alcanzan la nitidez y coherencia visual de la referencia oficial.

### Evidencia Automatizada de Calidad

- **Tests añadidos:** `src/engine/roomExpansionAndCollision.test.ts` (`BUY_ROOM_EXPANSION` `0→3`, migración legacy sin `roomExpansionLevel`, BFS de tabiques de oficina en niveles `0..3`, persistencia de `showServerTelemetryLabels`).
- **Tests actualizados:** `canvasPhase3.test.tsx`, `phase1Regressions.test.ts`, `Phase2Ui.test.tsx`, `hardwareOfficeCatalog.test.ts`, `pixelArtFoundation.test.ts`.

---

## ORDEN DEL CEO · Rediseño Anatómico de Personajes + Alas Adyacentes 2×2 (Zero-Shift) + Pasillos Fríos Dinámicos

- **Fecha:** 2026-12-30
- **Rama:** `feat/adjacent-wings-and-character-polish` (desde `main`)
- **Referencia Oficial Archivada:** `docs/studio/official-reference-cpd.jpg`
- **Agentes Participantes:** `01-game-director`, `02-systems-economy`, `03-gameplay-level`, `05-ux-ui-designer`, `06-engine-architect`, `07-art-director-pixi`, `09-qa-playtest-lead`
- **Atlas VRAM Verificado:** `1` página (`1024×1024`, `433` sprites, `4,194,304` bytes `<= 4 MB` VRAM)
- **Auditoría de Layout Móvil (`390×844`):** `overflowX: false` · `topHudH: 103px` · `bottomDockH: 70px` · `freeCanvasPct: 79.5%` · `okrOverlapsCam: false` · `okrOverlapsTop: false` · `camOverlapsTop: false` · `minDockBtn: 56px` · `minHudBtn: 44px` · `0` errores de consola/runtime

### Registro del Bucle Autónomo de Auto-Verificación Visual (3 Rondas)

| Ronda | Hallazgos Detectados | Correcciones Aplicadas | Estado |
| :-: | :--- | :--- | :-: |
| **Ronda 1** | (1) `wing-character-closeup.png` solo mostraba al DevOps porque `crewSprites` se ocultaban en tick cuando `state.crew.members` estaba vacío; (2) en `wing-core-with-buyable-plots.png` las puntas exteriores de las parcelas discontinuas tocaban el borde de `390px`. | Se poblaron los 4 roles de Crew en `wing_chars` (`visualShowcase.ts`); se amplió el encuadre `onlyCore` en `resetCamera()` (`spanGx/spanGy = 23.2`, `center = 9.6`); se reagruparon los 5 personajes en los 4 cuadrantes (`se`, `sw`, `ne`, `nw`). | 4/5 PASS |
| **Ronda 2** | Parcelas discontinuas estilo *Cities: Skylines* (`+ ALA ESTE · $4,500`, `+ ALA SUR · $6,500`) 100% encuadradas, expansión L sin desplazamiento, múltiples pasillos fríos con contención acristalada y bandejas aéreas verificados; en `wing-character-closeup.png` `cloud_architect` pisaba el generador `SAI-2` (`4.4, 9.2`). | Se desplazó `cloud_architect` a `(6.0, 8.5)` en baldosa despejada y se re-capturó. | 4/5 PASS |
| **Ronda 3** | Las 5 capturas (`wing-character-closeup.png`, `wing-core-with-buyable-plots.png`, `wing-expanded-zero-shift.png`, `wing-multi-aisle-containment.png`, `wing-zoom-new-aisle.png`) muestran anatomía estilizada con brazos anclados a los hombros en las 4 direcciones, parcelas nítidas, invariante Zero-Shift, espaciado exacto de 2 baldosas y contención acristalada en todos los clústeres activos. | Ninguna corrección adicional requerida. | **5/5 PASS** |

### Rúbrica Binaria Final (`07-art-director-pixi` + `09-qa-playtest-lead`)

- [x] **PASS** — Personajes con proporciones estilizadas (`8×8` cabeza redondeada, cuello claro, torso esbelto `8×10`) y **brazos unidos a los hombros** en las 4 direcciones (`SE`, `SW`, `NE`, `NW`) sin aspecto bloque ni brazos sobre la espalda.
- [x] **PASS** — Alas bloqueadas renderizadas como parcelas adyacentes discontinuas comprables estilo *Cities: Skylines*; al desbloquearlas **ningún objeto existente se desplaza de coordenada** (invariante Zero-Shift certificada en ambos órdenes `E→S→SE` y `S→E→SE`).
- [x] **PASS** — Todos los `AisleCluster` respetan exactamente `2` baldosas de pasillo frío (`frontRowGy - backRowGy === 3`) y `>= 2` baldosas libres de separación entre bloques y respecto a la Oficina DevOps.
- [x] **PASS** — La contención acristalada en dos capas (*depth sorting* por clúster) y las bandejas metálicas aéreas se generan automáticamente en **todos** los pasillos nuevos conforme se pueblan.
- [x] **PASS** — El BFS inter-alas atraviesa sin bloqueos las aperturas entre alas (incluyendo forma en L con Sureste bloqueado) manteniendo intactas las colisiones de los tabiques de la Oficina DevOps.

### Evidencia Automatizada de Calidad

- **Tests nuevos / ampliados:** `src/engine/roomExpansionAndCollision.test.ts` (invariante Zero-Shift en `E→S→SE` y `S→E→SE`, geometría y contención dinámica de los 4 `AisleCluster`, migración Supabase `v12 → v13` `roomExpansionLevel → unlockedWings` sin pérdida de hardware, BFS inter-alas y colisiones de Oficina).
- **Tests actualizados:** `achievements.test.ts`, `phase4Endgame.test.ts`, `pixelArtFoundation.test.ts`, `officeBakery.ts` (compatibilidad de snapshots legacy).
- **Validación Pre-PR:** `npm run typecheck`, `npm run lint`, `npm test` (273/273 en verde) y `npm run build` — **0 errores, 0 warnings**.


---

## Gate Report — Pipeline de Sprites Nano Banana + Escala Realista 10U + Hileras a lo Ancho + Eliminación de Cristal

- **Fecha:** 2026-12-30
- **Rama:** `feat/nano-banana-sprites-10u-wide-aisles` (desde `main`)
- **Referencia Oficial:** `docs/studio/official-reference-cpd.jpg`
- **Agentes Participantes:** `01-game-director`, `02-systems-economy`, `03-gameplay-level`, `05-ux-ui-designer`, `06-engine-architect`, `07-art-director-pixi`, `09-qa-playtest-lead`
- **Overrides Externos en `PixelAtlas`:** `34` texture IDs activos (`scaleMode: 'nearest'`, `roundPixels: true`, fallback headless seguro en Vitest)
- **Auditoría de Layout Móvil (`390×844` / `375×812`):** `overflowX: false` · `topHudH: 103px` · `bottomDockH: 70px` · `freeCanvasPct: 79.5%` · `okrOverlapsCam: false` · `okrOverlapsTop: false` · `camOverlapsTop: false` · `minDockBtn: 56px` · `minHudBtn: 44px` · `0` errores de consola/runtime

### Inventario de Sprites Normalizados (`scripts/process-sprites.mjs` → `public/assets/sprites/`)

Parámetros del normalizador: flood-fill chroma `#FF00FF` desde los 4 bordes + eliminación de bolsillos interiores + despill radial `2px` pre y post-resize + `Image.LANCZOS` + binarización alpha (`>= 140 → 255`, `< 140 → 0`) + verificación estricta de `0` píxeles magenta.

| Archivo | Canvas | BBox Visible | Peso (KB) | Magenta | Fuente |
| :--- | :---: | :---: | :---: | :---: | :--- |
| `rack_10u.png` | `58×72` | `41×66` | `4.69` | `0` | Nano Banana (`nb_rack_10u`) |
| `generator_ups.png` | `80×58` | `53×54` | `5.17` | `0` | Nano Banana (`nb_generator_ups`) |
| `ac_crac.png` | `56×62` | `52×53` | `5.06` | `0` | Nano Banana (`nb_ac_crac`) |
| `tower_server.png` | `44×52` | `28×44` | `1.99` | `0` | Nano Banana (`nb_tower_server`) |
| `firewall_edge.png` | `48×58` | `30×52` | `3.13` | `0` | Nano Banana (`nb_firewall_edge`, `flipX: true`) |
| `devops_front.png` | `38×50` | `16×46` | `1.81` | `0` | Nano Banana (`nb_devops_front`) |
| `devops_front_sw.png` | `38×50` | `16×46` | `1.81` | `0` | Espejo `flipX` de `devops_front` |
| `devops_back.png` | `38×50` | `18×46` | `2.04` | `0` | Nano Banana (`nb_devops_back`) |
| `devops_back_nw.png` | `38×50` | `18×46` | `2.05` | `0` | Espejo `flipX` de `devops_back` |
| `devops_laptop.png` | `38×50` | `28×46` | `2.25` | `0` | Nano Banana (`nb_devops_laptop`) |
| `devops_laptop_ne.png` | `38×50` | `28×46` | `2.25` | `0` | Espejo `flipX` de `devops_laptop` |
| `office_desk.png` | `68×64` | `57×54` | `4.31` | `0` | Nano Banana (`nb_office_desk`) |
| `office_whiteboard.png` | `56×44` | `30×38` | `2.39` | `0` | Nano Banana (`nb_office_whiteboard`) |
| *`office:vending_machine`* | — | — | — | — | Fallback procedural (cuota Nano Banana agotada en la 11ª imagen) |

- **Peso total de assets externos:** `38.95 KB` (`13` PNGs).
- **Proporción Rack 10U / DevOps:** `66 / 46 = 1.435×` (dentro del rango obligatorio **`1.35× – 1.50×`**).

### Registro del Bucle Autónomo de Auto-Verificación Visual (2 Rondas)

| Ronda | Hallazgos Detectados | Correcciones Aplicadas | Estado |
| :-: | :--- | :--- | :-: |
| **Ronda 1** | Las 5 capturas cargaron `34` overrides externos, `0` halos magenta y `0` pasillos acristalados; la escala `1.435×` coincidió con la referencia. Se detectaron 3 ajustes finos: (1) overlay `10U` del frontal SE `~4px` alto sobre el borde del techo del rack; (2) encuadre `full_cpd` y `sprites_gallery` algo alejado; (3) `generator_ups` podía verse más robusto y el switcher R1..R8 necesitaba scroll horizontal táctil en `375px`. | Se recalibró el overlay `10U` (`slotTopY0 = -height + 7.5`, `slotStepY = 3.45`, `faceX0 = 3`, `faceX1 = 18`); se ajustó el aterrizaje de `tray:drop:*` (`roofLanding.y - 2`); se acercaron las cámaras de `full_cpd` (`zoom = 0.72`) y `sprites_gallery` (`zoom = 0.92`); se re-escaló `generator_ups.png` a `80×58` (`53×54` bbox); se añadió `overflow-x: auto` táctil en `.rfv-rack-switcher`. | 4/5 PASS |
| **Ronda 2** | Las 5 capturas (`nb-full-cpd-wide-aisles.png`, `nb-scale-rack-vs-devops.png`, `nb-sprites-gallery.png`, `nb-rack-10u-modal.png`, `nb-wings-expansion.png`) cumplen toda la rúbrica visual con nitidez pixel-perfect, overlays encajados en las 10 bahías, cero cristal, hileras a lo ancho en las 4 alas y modal `10U` ergonómico en `375×812`. | Ninguna corrección adicional requerida. | **5/5 PASS** |

### Rúbrica Binaria Final (`07-art-director-pixi` + `05-ux-ui-designer` + `09-qa-playtest-lead`)

- [x] **PASS** — Racks orientados en **hileras a lo ancho** (eje perpendicular `gy`, `frontRowGx - backRowGx === 3`) con pasillos despejados de 2 baldosas y bandejas aéreas metálicas alineadas (`gx` spines + `gy` row branches).
- [x] **PASS** — Pasillos acristalados eliminados al **100%** del canvas (mantenido el bono térmico `+35%` en I+D como *Flujo Térmico Subsuelo / Suelo Perforado Pro*, representado únicamente con rejillas perforadas a ras de suelo).
- [x] **PASS** — Escala del Rack `10U` respecto al Ingeniero DevOps medida en **`1.435×`** (rango objetivo `1.35× – 1.50×`).
- [x] **PASS** — Sprites generados con Nano Banana nítidos, integrados en `PixelAtlas` con `scaleMode: 'nearest'`, `0` halos magenta y `38.95 KB` totales.
- [x] **PASS** — Armarios ampliados a **`10U` reales** (`1U ToR + 9U payload`) en `src/data/`, `src/engine/` (migración retrocompatible `v13 → v14` conservando servidores instalados en slots `0..4`) y `RackFrontView` móvil (`375×812`).

---

## Gate Report — Reajuste de Precisión Visual v3 (Racks Pegados `0px`, Armarios Vacíos `1U`/`2U`, Nitidez Pixel-Perfect y Anclaje Dinámico de Cables)

- **Fecha:** 2026-12-30
- **Rama:** `feat/visual-v3-rack-precision-and-sharpness` (desde `main`)
- **Agentes Participantes:** `07-art-director-pixi`, `03-gameplay-level`, `06-engine-architect`, `09-qa-playtest-lead`
- **Compatibilidad Supabase:** 100% preservada (sin cambios en `src/engine/` ni en el esquema de guardados).
- **Auditoría de Layout Móvil (`390×844`):** `overflowX: false` · `topHudH: 103px` · `bottomDockH: 70px` · `freeCanvasPct: 79.5%` · `okrOverlapsCam: false` · `okrOverlapsTop: false` · `camOverlapsTop: false` · `minDockBtn: 56px` · `minHudBtn: 44px` · `atlas pages: 1` · `spriteCount: 433` · `externalCount: 24` · `0` errores de consola/runtime.

### Registro del Bucle Autónomo de Auto-Verificación Visual (`scripts/visual-qa.mjs`, 2 Rondas)

| Ronda | Hallazgos Detectados | Correcciones Aplicadas | Estado |
| :-: | :--- | :--- | :-: |
| **Ronda 1** | (1) Los racks de cada hilera quedaron pegados con `0px` de separación y los Edge Firewalls quedaron nítidos y anclados al techo. (2) **FAIL en frontales `1U`/`2U`**: `hardwareSprites.ts` consultaba `hw:module:${kind}:${state}` en vez de `hw:bay:${kind}:${state}`, dejando solo los LEDs flotantes sobre el chasis vacío. (3) En `rowEndGy` (R4/R8), la curva superior de `tray:drop:*` sobresalía `~2px` del endcap; el `alertBadge` de R4 se desplazaba sobre R3; el ingeniero tapaba parcialmente R2. | Se corrigió el lookup a `hw:bay:${kind}:${state}`; se centró `alertBadge` sobre su propio rack; se enderezó la salida superior de `buildOverheadDropChuteBuffer` y se extendió `endcapGyTex` a `rowEndGy + 0.14`; se recolocó el ingeniero y se encuadraron R1–R4 completos (`zoom = 2.25`). | 2/4 PASS |
| **Ronda 2** | Las 4 capturas (`precision-racks-empty-1u-2u.png`, `precision-cable-drops-firewalls.png`, `precision-sharpness-office.png`, `precision-full-mobile.png`) verifican: racks pegados lado a lado (`0px`), **Rack 1 vacío (`0/10U`)** con interior hueco/raíles y `0` LEDs, **Rack 2 (`2×1U`)**, **Rack 3 (`2×2U + 1×1U`)**, **Rack 4 (`10/10U` con `ON/OC1/OC2/OFF/FAULT`)**, nitidez pixel-art (`<= 25` colores, alpha binario, contorno `1px` `#18222D`) en oficina/firewalls/racks, y `100%` de bajantes y risers conectados físicamente al techo con `0px` de hueco. | Ninguna corrección adicional requerida. | **4/4 PASS** |

### Rúbrica Binaria Final (`07-art-director-pixi` + `09-qa-playtest-lead`)

- [x] **PASS** — Los racks de cada hilera están pegados lado a lado sin huecos vacíos (`0px` de separación lateral entre flancos; pasillos fríos de 2 baldosas e invariante **Zero-Shift** intactos).
- [x] **PASS** — Un rack recién comprado (`0/10U`) se ve claramente vacío (raíles visibles, `0` LEDs) y cada servidor instalado se refleja con su número exacto y distinción nítida `1U` (`5px`) vs `2U` (`10px` unificado) y estados `ON/OFF/OC1/OC2/FAULT`.
- [x] **PASS** — Racks, Edge Firewalls y mobiliario de oficina (pizarra, escritorios, estantería, librería) igualan la nitidez pixel-art de suelo y bandejas (`scaleMode: 'nearest'`, `autoGenerateMipmaps: false`, `roundPixels: true`, alpha binario `128`, paleta `<= 25` colores, contorno `1px` `#18222D`).
- [x] **PASS** — Todas las bajantes de cableado (Firewalls Edge y Racks `10U`) se anclan dinámicamente mediante `getRoofGrommetAnchor` y conectan físicamente al techo del equipo sin colgar en el aire (`0px`).

### Tests Automatizados Añadidos

- `src/canvas/pixelArt/rackPrecisionAndAnchors.test.ts` — valida `computeAdjacentRackFlankGapPx === 0` en las 4 alas, `getRoofGrommetAnchor` (`0px` de distancia en racks/firewalls y `spriteMetrics`), chasis vacío sin LEDs, ocupación exacta `0U`/`2×1U`/`2×2U+1×1U`/`10/10U` (`ON/OC1/OC2/OFF/FAULT`), y auditoría de alpha binario/paleta (`<= 32` colores) sobre todos los PNGs de `public/assets/sprites/`.

