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
- **Estado:** `PENDING` *(Requisitos: `typecheck/test/build`, retrocompatibilidad v0–v6 → v7, soak-test headless `>= 3.000 ticks` con 4 perfiles de bot sin softlocks y validación OC vs CapEx).*

## GATE 2 — Experiencia de Juego, Narrativa Satírica y UX de Referencia
- **Estado:** `PENDING` *(Requisitos: `typecheck/test/build`, migración v7 → v8, validación móvil `375x812` y `390x844` sin solapamientos ni `:hover`, 16 grabados B&N + 4 retratos monocromos, tests UI de flujos críticos).*

## GATE 3 — Dirección de Arte AAA, Iluminación, Mapa Térmico y Motor de Audio Procedural
- **Estado:** `PENDING` *(Requisitos: `typecheck/test/build`, refactor dirty-flags en PixiJS, pruebas memoria/`StrictMode`/`resolution <= 2`/pool `<= 40`, mapa térmico/eléctrico, evolución Era 1–4, tests `AudioEngine` seguro y juice).*

## GATE 4 — Certificación "Gold Master", Logros y Pulido Final
- **Estado:** `PENDING` *(Requisitos: `typecheck/test/build/lint`, migración v8 → v9 con 12 Logros DevOps, resiliencia Auth/Supabase/`ErrorBoundary`, `0` P0/P1 abiertos, soak-test integral `>= 3.000 ticks` y firma Gold Master).*
