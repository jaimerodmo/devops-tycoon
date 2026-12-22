# 03 — Plan de Actuación por Fases (Hoja de Ruta Ejecutable v2.0)

**Liderado por:** `01-game-director` (en coordinación con los 9 departamentos)  
**Principio rector:** Entregar impacto perceptible desde la **Fase 1** (fin inmediato de bancarrotas destructivas y estrés tóxico), ejecutar el **salto visual AA/AAA** en Fase 2, introducir la **profundidad diferenciadora DevOps (Runbooks + Equipo + Audio Lo-Fi)** en Fase 3 y culminar el **Endgame completo Eras 3–4 y certificación Gold Master v2.0** en Fase 4.

---

## 1. Visión Secuencial de Fases y Dependencias

```text
[Fase 0: Aprobación CEO]
        │
        ▼
[Fase 1: Operación "Respiro y Solvencia"]  ──► Elimina bancarrota destructiva, bugs críticos y estrés tóxico
        │                                      (Motor v10 + Persistencia blindada + Auto-Pausa + Rescate + QA Personas)
        ▼
[Fase 2: Rediseño Visual Integral & UX]    ──► Aplica Dirección Artística ganadora en PixiJS 8 + Design System Mobile-First
        │                                      (Materiales/Sombras + 4 Escenarios Era + Iconos SVG + HUD 0 Colisiones)
        ▼
[Fase 3: Runbooks, Equipo DevOps & Audio]  ──► Sustituye el micromanejo por ingeniería estratégica + Paisaje Sonoro Lo-Fi
        │                                      (Motor v11 + Crew en sala + IF-THEN Runbooks + Postmortems + Háptica)
        ▼
[Fase 4: Endgame Eras 3–4 & Gold Master]   ──► Completa arco K8s/IaC/IA + Progreso Offline + OKRs + Certificación AAA
                                               (Motor v12 + 20-seed Soak Era 1→4 + 0 Warnings CI + Lanzamiento v2.0)
```

---

## 2. Desglose Detallado por Fase

### Fase 0 — Aprobación del CEO y Congelación de Especificaciones *(Actual — En Espera)*

- **Objetivo:** Recibir las decisiones ejecutivas del CEO sobre Dirección Artística, cartera de iniciativas y alcance, y actualizar las specs detalladas (`02-SYSTEMS-ECONOMY-SPEC.md`, `03-GAMEPLAY-NARRATIVE-UX-SPEC.md`, `04-ART-AUDIO-BIBLE.md`) antes de tocar `src/`.
- **Agentes responsables:** `01-game-director` (coordina), `02`, `03`, `04`, `05`, `07`, `08`.
- **Entregables:** Acta de decisiones CEO + actualización de las specs técnicas para Fase 1–2 + sincronización de `.agent/skills/*/SKILL.md` (eliminando referencias obsoletas del Ciclo 1).
- **Quality Gate 0:** Decisiones clave firmadas por el CEO y specs consistentes validadas por `01`.
- **PR:** PR actual `docs/studio-audit-and-proposal` (y commit/PR rápido de specs congeladas tras respuesta del CEO si requiere ajuste).

---

### Fase 1 — Operación "Respiro y Solvencia" *(Prioridad Máxima — Resolución del Feedback Real)*

- **Objetivo:** Resolver de raíz los dos dolores reportados por los jugadores (bancarrotas destructivas y estrés constante) y blindar la persistencia Supabase antes de añadir nuevas capas visuales o mecánicas.
- **Agentes responsables:**
  - **Diseño:** `02-systems-economy` (fórmulas, rescate financiero, perfiles de ritmo, error budget, rebalanceo), `03-gameplay-level` (auto-pausa, ventanas de reacción, acciones en lote), `04-narrative-world` (copy del Comité de Crisis y previsiones del Diario).
  - **Implementación:** `06-engine-architect` (motor `v10`, migración `v9→v10`, A/C inverter, fix Watchdog auto-reboot, fix softlock cable, load-shedding, bulk ops, fix Supabase throttle & `saveEpoch`), `05-ux-ui-designer` (modal de Rescate Financiero, Auto-Pausa en modales/pestaña, selector de dificultad, botón Mute rápido en HUD, controles en lote), `08-audio-juice` (fix inmediato del relé de apagón en pausa y `ssh_error` suave).
  - **Certificación:** `09-qa-playtest-lead` (nueva suite de 5 personas soak-test + tests de migración `v9→v10` + `happy-dom` / `@testing-library/react`).
- **Dependencias:** `02`/`03` cierran tabla de constantes → `06` implementa motor y migración `v10` → `05`/`08` conectan UI y fix de audio → `09` certifica Gate 1.
- **Entregables clave:**
  1. Corrección de consumo proporcional A/C (`idlePowerDrawWatts`), fix softlock cable, fix `tech_watchdog_daemon` auto-reboot, suavizado de `/var/log` y memory leak.
  2. **Comité de Crisis Financiera** (Préstamo Puente / Ronda Puente VC / Reestructuración) + 3 perfiles de ritmo (*Cozy Ops*, *Estándar*, *Hardcore*).
  3. **Auto-Pausa Inteligente** (`visibilitychange`, modales, pausa táctica opcional) + **Acciones en Lote** + `breakerTripDelayTicks = 12` + *Auto Load-Shedding*.
  4. **Presupuesto de Error (SLA Error Budget)** y previsiones anticipadas (15–20t) en *El Diario del Silicio*.
  5. Migrador versionado `v9→v10`, fix resurrección Nueva Partida (`saveEpoch`), throttle de escritura Supabase (`30–45s`) y fix del relé de audio en pausa.
- **Quality Gate 1 (Criterios Objetivos de Salida):**
  - `0%` bancarrota destructiva en modos *Cozy* y *Estándar* sobre 20 semillas (3.000 ticks).
  - Bot *Novato Realista* (diagnóstico SSH ciego) sobrevive `>= 95%` de semillas sin softlock.
  - Bot *Rescate Financiero* supera las 3 salidas del Comité de Crisis en `100%` de casos.
  - Migración automática validada desde fixtures reales `v0..v9 → v10` sin pérdida de progreso.
  - `typecheck`, `lint`, `test` y `build` 100% en verde.
- **PRs planificadas:**
  - `PR-1A` (`feat/phase1-solvency-engine-v10`): Motor, datos, persistencia Supabase, migración `v10` y bots soak-test (`02`, `06`, `09`).
  - `PR-1B` (`feat/phase1-antistress-ux-audio-fix`): Auto-pausa, modal Rescate Financiero, perfiles de ritmo, bulk ops, botón Mute rápido, fix relé audio y tests DOM (`04`, `05`, `08`, `09`).

---

### Fase 2 — Rediseño Visual Integral y Sistema de Diseño Mobile-First

- **Objetivo:** Ejecutar la Dirección Artística seleccionada por el CEO para elevar *DevOps Tycoon* a un estándar visual AA/AAA coherente entre PixiJS 8 y React 19, resolviendo todas las colisiones móviles.
- **Agentes responsables:**
  - **Líderes:** `07-art-director-pixi` (motor de materiales pre-horneados, escenarios evolutivos, sprites, iluminación, personajes 4-direcciones) y `05-ux-ui-designer` (Design System unificado, iconos SVG propietarios, HUD depurado sin colisiones, Tienda con pestañas, Árbol I+D visual).
  - **Soporte:** `03-gameplay-level` (layout espacial de los 4 escenarios por Era), `04-narrative-world` (adaptación de micro-copy y terminal multi-Era), `09-qa-playtest-lead` (tests de geometría móvil `375x812`/`390x844`, ciclo de vida PixiJS y `prefers-reduced-motion`).
- **Dependencias:** Elección de Dirección Artística del CEO en Fase 0 + tabla compartida de Design Tokens (`07` + `05`) → implementación paralela de Canvas (`07`) y UI (`05`) → certificación visual y de rendimiento (`09`).
- **Entregables clave:**
  1. **Design System Unificado + Set SVG Propietario:** eliminación de los 4 estilos en conflicto, reemplazo de >20 emojis OS y eliminación de estilos inline en `PixiCanvas.tsx` y `ErrorBoundary.tsx`.
  2. **HUD Mobile-First 2.0:** reducción de 18 a 10 controles persistentes, banner de alerta único con contador, reubicación sin colisiones de cámara/lente/onboarding/toasts y leyenda visual del lente táctico.
  3. **Tienda por Categorías y Árbol Visual de I+D** + Syslog con código de color/filtros + Terminal SSH contextual por Era.
  4. **Renovación PixiJS 8:** texturas y sombras pre-horneadas (`RenderTexture`), iluminación ambiental y diegética, separación de dirty-flags estructurales vs telemetría (0 rebuilds por `1°C`), sprite real `hw_blade_hypervisor`, 4 escenarios físicos progresivos (Era 1–4), ingeniero 4-direcciones y respeto estricto de `prefers-reduced-motion`.
- **Quality Gate 2 (Criterios Objetivos de Salida):**
  - `0` colisiones medidas en `375x812` y `390x844` (`Onboarding`, `PixiCanvas` controls, `Toast`, `EraSheet`, `Drawers`), todos los objetivos táctiles `>= 44x44px`, `0` dependencias de `:hover`.
  - `0` reconstrucciones de `sortableLayer` ante cambios de `1°C` o `25%` carga; pool partículas `<= 40`; 0 fugas en `destroy()` / `StrictMode`.
  - `prefers-reduced-motion` verificado tanto en CSS como en efectos PixiJS.
  - Revisión visual de capturas/build por `01-game-director` y aprobación del CEO.
- **PRs planificadas:**
  - `PR-2A` (`feat/phase2-design-system-mobile-ux`): Design System, set SVG, HUD sin colisiones, Tienda con pestañas, Árbol I+D visual y tests DOM (`05`, `04`, `09`).
  - `PR-2B` (`feat/phase2-pixi-art-redesign`): Nueva Dirección Artística en PixiJS 8, materiales/sombras pre-horneadas, 4 escenarios físicos, sprite Blade, personaje 4-direcciones y refactor dirty-flag (`07`, `03`, `09`).

---

### Fase 3 — Profundidad DevOps de Referente: Runbooks, Equipo y Audio "Lo-Fi Ops"

- **Objetivo:** Implementar las grandes iniciativas diferenciadoras que transforman el bucle de juego de "apagafuegos manual" en **dirección estratégica de infraestructura**, acompañadas de un paisaje sonoro envolvente y gratificante.
- **Agentes responsables:**
  - **Sistemas & Gameplay:** `02-systems-economy` + `03-gameplay-level` (especificación de Runbooks IF-THEN, roles/salarios/turnos de Crew y economía de Postmortems).
  - **Motor:** `06-engine-architect` (motor `v11`, evaluador determinista de Runbooks, IA de múltiples ingenieros/turnos, generación de Postmortems).
  - **Visual & UI:** `07-art-director-pixi` (renderizado simultáneo de múltiples miembros del equipo en la sala con trajes/roles distintos), `05-ux-ui-designer` (constructor táctil de Runbooks, panel de Equipo/Turnos, modal de Postmortem Blameless), `04-narrative-world` (biografías satíricas de candidatos, postmortems humorísticos, arcos de clientes recurrentes).
  - **Audio & Juice:** `08-audio-juice` (capa musical procedural adaptativa *"Lo-Fi Ops"*, SFX polifónicos diferenciados, ducking en modales, espacialización estéreo y vibración háptica móvil).
  - **QA:** `09-qa-playtest-lead` (soak-tests con Runbooks + Crew, pruebas de audio `<=8` voces y migración `v10→v11`).
- **Dependencias:** Motor `v10` estable (Fase 1) + Design System & Escenarios (Fase 2) → Spec `v11` (`02`/`03`) → Engine `v11` (`06`) → UI/Canvas/Audio (`05`/`07`/`08`) → QA (`09`).
- **Entregables clave:**
  1. **Motor de Runbooks IF-THEN (`IN-1`):** reglas desbloqueables por I+D con prioridades claras y registro de ejecuciones automáticas.
  2. **Equipo DevOps y Turnos (`IN-2`):** contratación de hasta 3–4 perfiles especializados visibles trabajando en paralelo en la sala.
  3. **Paisaje Sonoro Adaptativo "Lo-Fi Ops" + Háptica (`IN-4`):** música generativa no fatigante + SFX enriquecidos + ducking + vibración móvil opcional.
  4. **Narrativa Reactiva (`IN-7`):** *Postmortems Blameless* con recompensas de I+D/resiliencia + clientes recurrentes con nivel de confianza.
- **Quality Gate 3 (Criterios Objetivos de Salida):**
  - Bot *Jugador Distraído / AFK* sobrevive `>= 200t` sin intervención humana usando Runbooks + 1 miembro de Crew.
  - Bot *Estratega Relajado* demuestra reducción `>= 60%` de acciones manuales repetitivas en Era 2 respecto a Era 1.
  - Audio engine: `<= 8` voces concurrentes garantizadas, 0 clics en pausa/background, 0 KB assets externos.
  - Migración `v9/v10 → v11` 100% libre de pérdidas.
- **PRs planificadas:**
  - `PR-3A` (`feat/phase3-runbooks-crew-engine-v11`): Motor determinista de Runbooks, Crew multi-ingeniero, Postmortems y migración `v11` (`02`, `03`, `06`, `09`).
  - `PR-3B` (`feat/phase3-runbooks-crew-ui-canvas`): Panel táctil Runbooks, Roster de Equipo, múltiples personajes en PixiJS, Postmortems y arcos de clientes (`04`, `05`, `07`, `09`).
  - `PR-3C` (`feat/phase3-lofi-audio-juice-haptics`): Capa musical adaptativa "Lo-Fi Ops", SFX polifónicos, ducking y háptica móvil (`08`, `05`, `09`).

---

### Fase 4 — Endgame Completo (Eras 3–4), Retención Respetuosa y Certificación AAA v2.0

- **Objetivo:** Completar el arco de contenido hasta la Era 4 (Kubernetes, IaC/GitOps y cargas IA), añadir retención diaria saludable y certificar el producto final con cero deuda técnica en CI.
- **Agentes responsables:** Todos (`01` a `09`).
- **Dependencias:** Runbooks y Crew (Fase 3) + 4 escenarios (Fase 2) → contenido Eras 3–4 (`02`/`03`/`04`/`06`/`07`) → Offline Handover & OKRs (`02`/`05`/`06`) → limpieza CI y Certificación Gold Master v2.0 (`09` + `01`).
- **Entregables clave:**
  1. **Contenido Completo Eras 3 y 4 (`IN-5`):** nodos K8s con autoscaling, blueprints IaC de despliegue rápido, racks GPU/IA con refrigeración líquida, contratos Enterprise/AI globales y modo Prestigio (*Nuevo Campus*).
  2. **Progreso Offline Respetuoso ("Parte de Cambio de Turno", `IN-6`):** cálculo determinista acotado (máx. 8h) con garantía de 0 catástrofes offline y resumen visual al regresar.
  3. **OKRs de Sprint y Logros con Recompensas Reales (`IN-8`):** micro-metas opcionales de 3–5 min + cosméticos/bonos ligados a logros.
  4. **Saneamiento Total de Deuda Técnica y CI:** eliminación de `simulateEra1Progression()` legacy en `balance.test.ts`, borrado de `src/assets/` starter huérfanos, `oxlint --deny-warnings` (0 warnings), validación automática de pureza (`!Math.random`, `!Date.now`) y actualización de `docs/GDD.md`, `docs/ECONOMY.md` y `.agent/skills/`.
- **Quality Gate 4 (Certificación Gold Master v2.0):**
  - Las **5 Personas de Soak-Test** en verde sobre **20 semillas** completando la curva completa **Era 1 → Era 4** (`0%` softlocks, `0%` bancarrota destructiva en Estándar/Cozy).
  - Migraciones encadenadas verificadas (`v0..v9 → v10 → v11 → v12`) sobre payloads reales de Supabase.
  - Suite completa (`typecheck` + `oxlint --deny-warnings` + `vitest` con DOM/Engine/Audio/Canvas/Persistence + `vite build`) 100% en verde.
  - Firma oficial en `docs/studio/05-QA-GATE-REPORTS.md` por `09-qa-playtest-lead` y aprobación ejecutiva del CEO.
- **PRs planificadas:**
  - `PR-4A` (`feat/phase4-eras34-k8s-iac-offline-v12`): Hardware/Tech/Contratos Eras 3–4, Shift Handover offline, OKRs y migración `v12` (`02`, `03`, `04`, `06`, `07`, `05`).
  - `PR-4B` (`chore/phase4-qa-certification-v2`): Suite 20-seed Era 1→4, limpieza de deuda técnica, `oxlint --deny-warnings`, sincronización de documentación y firma Gate 4 (`09`, `01`).

---

## 3. Resumen de Pull Requests Planificadas

| Fase | PR | Enfoque Principal | Migración Save | Bloquea a |
| :---: | :--- | :--- | :---: | :--- |
| **0** | `docs/studio-audit-and-proposal` | Constitución `AGENTS.md`, Auditoría, Propuestas y Plan | — | Aprobación CEO |
| **1** | `PR-1A` / `PR-1B` | Solvencia, Rescate Financiero, Auto-Pausa, Fixes Motor/Supabase/Audio | `v9 → v10` | Fase 2 y Fase 3 |
| **2** | `PR-2A` / `PR-2B` | Rediseño Visual Integral (PixiJS 8) + Design System Mobile-First | — | Fase 3 (Crew visual) |
| **3** | `PR-3A` / `PR-3B` / `PR-3C` | Runbooks IF-THEN, Equipo DevOps en Sala, Audio Lo-Fi y Narrativa Reactiva | `v10 → v11` | Fase 4 |
| **4** | `PR-4A` / `PR-4B` | Eras 3–4 (K8s/IaC/IA), Offline Handover, OKRs y Certificación v2.0 | `v11 → v12` | Lanzamiento v2.0 |

---

## 4. Decisiones Requeridas del CEO para Desbloquear la Fase 1

El equipo permanece detenido en **Fase 0** a la espera de la confirmación del CEO en estos 4 puntos:

1. **Dirección Artística (Fase 2):** Elegir entre **Opción A (*Tactile Neo-Industrial Diorama* — Recomendada)**, **Opción B (*Retro-Future Clean Tech Blueprint*)** u **Opción C (*Cyber-Craft Luminous Datacenter*)**.
2. **Modelo Anti-Bancarrota y Dificultad (Fase 1):** Confirmar si aprobamos el **Comité de Crisis Financiera (3 vías de rescate sin perder la partida)** + los **3 perfiles de ritmo (*Cozy Ops*, *Estándar*, *On-Call Hardcore*)** con *Estándar* + *Auto-Pausa* activos por defecto.
3. **Selección de Iniciativas de Producto (Fases 3–4):** Confirmar qué iniciativas de la cartera (`IN-1` a `IN-8`) entran en el roadmap aprobado y si alguna debe recortarse o adelantarse.
4. **Orden de Fases:** Confirmar la secuencia propuesta (**Fase 1 Solvencia/Anti-Estrés → Fase 2 Rediseño Visual → Fase 3 Runbooks/Crew/Audio → Fase 4 Eras 3–4/Offline/Certificación**) o indicar si prefieres priorizar el Rediseño Visual (Fase 2) antes o en paralelo a Fase 1.
