# 01 — Auditoría Real del Código y Hoja de Ruta Maestra (Fases 0–4)

> **Propietario:** `01-game-director` (con auditoría empírica de los dominios `02`–`09`)  
> **Commit Auditado:** `a12f31d` (HEAD de `main`, tras PR #46)  
> **Baseline Validado:** `npm run typecheck` OK · `npm test` 20 archivos / 146 tests OK · `npm run build` OK (`dist/assets/index-*.js` = 1.199 kB / 337 kB gzip)

---

## 1. Resumen Ejecutivo del Estado Actual

**DevOps Tycoon** cuenta con una base arquitectónica muy sólida: motor TypeScript puro (`src/engine/`, `CURRENT_SAVE_VERSION = 6`), persistencia híbrida (`localStorage` + Supabase `game_saves` + API serverless `/api/register`), diorama isométrico 2:1 en PixiJS 8 (`src/canvas/`) con ingeniero articulado y repartidor, terminal SSH/IPMI de diagnóstico ciego, mecánicas recientes de consumo proporcional, `TOGGLE_SERVER_POWER`, Overclock no lineal (PR #42–#43), *El Diario del Silicio* con 12 grabados SVG B&N (PR #44–#45) y feedback isométrico OFF/OC (PR #46).

Sin embargo, la auditoría exhaustiva ha identificado **brechas concretas de diseño, balance, bugs de simulación, cuellos de botella de rendimiento, problemas de layout móvil y subsistemas ausentes** que separan el proyecto de un estándar referente indie-AA/AAA.

---

## 2. Hallazgos Reales de Auditoría por Dominio

### 2.1 Sistemas y Economía (`02-systems-economy`)
| Sev | Hallazgo Real (con Evidencia en Código) | Fase Destino |
| :-: | :--- | :-: |
| **P0** | **Dominancia de Servidor Torre (`hw_tower_recycled`)**: En `src/data/hardware.ts`, la Torre ($480, 50 RPS, 75W, $0,35/t) supera a `hw_rack_1u` ($1.400, 80 RPS, 160W, $0,65/t) en **CapEx/RPS ($9,60 vs $17,50), W/RPS (1,50 vs 2,00) y OpEx/RPS**, y salta switches ToR. Con 1U inicial + 4 Torres + OC se alcanzan 392 RPS y se gana Era 1 sin 2º rack, 2U Enterprise, Grid Tier 2 ni CRAC. | **Fase 1** |
| **P0** | **Overclock Tier 2 nunca pierde dinero en picos de luz**: A 100% de carga, incluso bajo ChurroCoin `2,20x` + PUE `1,50`, el ingreso marginal de `1U` (+$4,352/t) supera su coste eléctrico marginal (-$2,904/t), anulando la decisión táctica de apagar OC durante crisis energéticas. | **Fase 1** |
| **P0** | **Riesgos de Softlock / Espiral de Muerte**: (a) En `ERA1_RACK_INITIAL_SETUP` con `rep=0` y demanda mínima 5 RPS, ingresos son `$1,089/t` frente a OpEx `$2,206/t` (`-$1,117/t`); (b) si `inc_psu_burnout` golpea al único servidor con `money < $120`, `REPLACE_PART` queda bloqueado; (c) vender el único Firewall o ToR deja `servedRps = 0`; (d) no existe `SELL_RACK_CABINET`. | **Fase 1** |
| **P0** | **Sin Sistema de Contratos de Clientes / SLA**: Solo existe un ingreso fijo plano `baseContractRevenuePerTick: $3,50/t` (`src/data/economy.ts`). Faltan contratos elegibles (Startup, E-commerce con picos, Fintech 99,9% SLA, Enterprise) con bonos y penalizaciones reales. | **Fase 1** |
| **P1** | **Tecnología muerta `tech_watchdog_daemon` ($2.000)**: `src/engine/modifiers.ts` expone `autoWatchdogDelayTicks = 10`, pero ningún módulo del motor lo lee (`incidents.test.ts:261` afirma que OOM nunca se auto-reinicia). Es prerrequisito obligatorio del Capstone sin efecto alguno. | **Fase 1** |
| **P1** | **Contención térmica duplicada**: `tech_hot_cold_aisle` ($3.000) y `tech_cold_aisle_containment` ($4.200) compiten en Tier 3 con nombres casi idénticos. | **Fase 1** |
| **P2** | **Simulador obsoleto en `src/data/balance.test.ts`**: `simulateEra1Progression()` corre un simulador sombra legacy (Torre+Switch, sin 5U, PUE, OC ni World Events) con bug de ternario en línea 486. | **Fase 1** |

### 2.2 Motor Headless y Persistencia (`06-engine-architect`)
| Sev | Hallazgo Real (con Evidencia en Código) | Fase Destino |
| :-: | :--- | :-: |
| **P0** | **Era 2 congela la partida**: Completar `tech_hypervisor_type1` fija `status = 'era_2_unlocked'` (`simulation.ts:872–886`), bloqueando `stepTick` y `applyAction`. Impide progresión continua a Era 2+ y expansión progresiva del CPD. | **Fase 1** |
| **P1** | **Desfase causal de 1 tick en `stepTick` (`simulation.ts:573–738`)**: Tráfico corre antes que Potencia/Térmica/Incidentes. En el tick exacto de salto de diferencial (`overloadTicks === 4`), el jugador cobra 100% de ingresos pagando `$0` de luz; `evaluateIncidentsStep` lee `powerOverloadActive` del tick anterior. | **Fase 1** |
| **P1** | **Bugs puntuales en `actions.ts` / `incidents.ts` / `thermal.ts`**: (1) `advanceEngineerStep` (`actions.ts:3499,3544,3600,3650,3820`) omite `room.isBreakerTripped` en `deriveHardwareStatus`; (2) `TOGGLE_HARDWARE_POWER` (`actions.ts:1036`) salta el cooldown de 2t de `TOGGLE_SERVER_POWER`; (3) `BUY_POWER_ZONE_UPGRADE` (`actions.ts:372`) cancela investigación activa sin reembolsar `$1.400`; (4) `MAINTAIN_HARDWARE` power/cooling (`actions.ts:3136–3150`) y 10 llamadas a `applyUsageToRoom` omiten recálculo de PUE/`activeWorldEvent`; (5) `incidents.ts:282–284` genera overheat sin servidores online; (6) `THERMAL_SHUTDOWN` emite calor standby (`thermal.ts:153`) pese a consumir `0W` (`modifiers.ts:342`). | **Fase 1** |
| **P1** | **Ausencia de Ring Buffer de Telemetría y Logros en `GameState`**: Solo existen escalares del último tick + `availabilityHistory` (60t) y `servedRpsHistory` (120t). | **Fase 1 / Fase 4** |
| **P2** | **Código muerto / legacy**: `src/engine/tick.ts`, `ELECTRICITY_TARIFF_SCHEDULE` y `getElectricityTariffForTick` (sin llamadores UI), `INSTALL_HARDWARE` (`AWAITING_INSTALL` ya inalcanzable), `BUY_SERVER` duplicado, y `BUY_RACK_CABINET`/`UPGRADE_COOLING_UNIT` ignoran sus propios tiempos de entrega/instalación. | **Fase 1 / Fase 4** |

### 2.3 Gameplay, Narrativa y UX Móvil (`03`, `04`, `05`)
| Sev | Hallazgo Real (con Evidencia en Código) | Fase Destino |
| :-: | :--- | :-: |
| **P0** | **Solapamiento de hitboxes y sobrecarga vertical en HUD móvil (`375x812` / `390x844`)**: `.hud-metrics` envuelve 8 pills en 3 filas con `gap: 4px`, pero `.hud-pill-btn::after` (`min-height: 44px`, `hud.css:498–517`) se solapa verticalmente ~15–16px entre filas. Junto a `.hud-top-controls`, `.hud-top` ocupa ~145–210px, colisionando banners y drawers. | **Fase 2** |
| **P0** | **Onboarding interactivo inexistente (0%)**: Nuevos jugadores aterrizan sin guía contextual para el bucle completo (instalar → energía/calor → debug SSH → contrato). | **Fase 2** |
| **P0** | **Sin UI de Contratos, Gráficas de Telemetría ni Progreso de Era**: `era2Progress` no se lee en ningún componente de `src/ui/`; faltan panel de Contratos SLA y gráficas compactas (Dinero, Vatios, Temp, SLA). | **Fase 2** |
| **P1** | **Inconsistencias y bugs de UI/UX**: (1) Tocar un rack en el canvas mientras `DebugTerminalModal` está abierto rompe el foco de cámara del escritorio (`App.tsx:488–507`); (2) el popover térmico no se cierra al abrir drawers/modales (`HudOverlay.tsx:360`); (3) LCD de SAI en `RackFrontView.tsx:1078` y `EquipmentFrontView.tsx:717` hardcodean `0/35/100%` ignorando `room.upsBatteryPercent`; (4) falta badge de conteo multi-incidente (`2 fallos`) en frontales y en `375px` los bays `1U` desalinean el rail lateral; (5) noticias solo de hardware (ej. `evt_microwave_recycle`) muestran `0%` en la pill del HUD y el toast; (6) quick-pickers de rack/A/C no muestran precio tachado durante descuentos de noticias. | **Fase 2** |
| **P1** | **Narrativa y *El Diario del Silicio***: 2ª columna usa plantillas genéricas 3×3 (`worldNewsHelpers.ts:99`), Hemeroteca solo lista 3 entradas no clicables, `tariffMeta.ts` es vestigial y duplica la pill de noticias. | **Fase 2** |
| **P2** | **Resiliencia Auth/Profile/ErrorBoundary y código muerto CSS**: `App.tsx:673` bloquea entrada si Supabase no está configurado; `AuthGate.tsx` omite bloques `catch`; `ErrorBoundary.tsx` recorta cabecera en pantallas bajas y carece de botón de reset de guardado local; `src/App.css` (185L con `&:hover`) y ~140L en `hud.css` están muertos; PWA carece de iconos PNG `180/192/512`. | **Fase 2 / Fase 4** |

### 2.4 Arte 2.5D, PixiJS y Audio Procedural (`07`, `08`)
| Sev | Hallazgo Real (con Evidencia en Código) | Fase Destino |
| :-: | :--- | :-: |
| **P0** | **Reconstrucción total del CPD en cada tick (`ServerRoomScene.ts:1868`)**: `updateState()` llama a `redrawAll()` en cada tick de simulación (hasta 4×/s), destruyendo y regenerando sala y todos los sprites; `buildIsoWallAcSprite` (`hardwareSprites.ts:2213`) crea `new TextStyle()` cada tick; `positionHeatWaves()` resetea las ondas térmicas causando salto visual (*stutter*). | **Fase 3** |
| **P0** | **Motor de Audio Procedural inexistente (0%)**: Cero Web Audio API, cero sonido ambiental o táctil, cero controles de volumen/mute. | **Fase 3** |
| **P0** | **Sin Capa Táctica (Mapa Térmico / Flujo Eléctrico) ni Evolución Visual por Era**: `currentEra` nunca se referencia en `src/canvas/` (`CPD ERA 1` hardcodeado); no existe toggle de mapa de calor ni flujo eléctrico. | **Fase 3** |
| **P1** | **Gaps visuales y juice**: `OFFLINE_FAULT` no está mapeado en `resolveIncidentVisualKind` (`hardwareSprites.ts:109`); `MAX_FX_PARTICLES = 12` se satura con A/C Turbo + OC T2 + sobrecarga; falta *camera shake* en apagones, números flotantes de economía y `webglcontextrestored` no fuerza resincronización; discrepancia menor de color `#111827` vs `#0f172a` en botones cámara. | **Fase 3** |
| **P1** | **Grabados SVG (`NewsEngravingSvg.tsx`)**: Monolítico (1.403 líneas), sin retratos B&N de clientes/contratos ni grabados para eventos adicionales. | **Fase 2** |

### 2.5 QA, Tooling y Documentación (`09`, `01`)
| Sev | Hallazgo Real (con Evidencia en Código) | Fase Destino |
| :-: | :--- | :-: |
| **P1** | **Sin Soak-Test de 3.000+ ticks ni validación multi-perfil**: `simulation.test.ts` solo corre 2 semillas y detiene la simulación al ~tick 1.000 (`era_2_unlocked`). No hay prueba headless de que OC T2 pierde margen en picos o que un jugador descuidado sufre consecuencias. | **Fase 1** |
| **P1** | **Cobertura nula en Canvas, Audio y flujos UI interactivos**: 0 tests en `src/canvas/`, 0 tests de audio, 0 tests de `ErrorBoundary` y tests UI solo via `renderToStaticMarkup`. | **Fases 2–4** |
| **P2** | **Higiene CI / TypeScript / Docs**: `.github/workflows/ci.yml` no corre `npm run lint`; `tsconfig.node.json` no activa `strict: true`; chunk principal Vite pesa 1.199 kB (recomendable code-splitting PixiJS/Supabase); `docs/GDD.md` y `docs/TECH_TREE.md` llevan desfasados desde dic 2026 (pre-PR #37–#46). | **Fase 4** |

---

## 3. Hoja de Ruta Maestra (Fases 0 → 4)

| Fase | Rama Git | Agentes Clave | Entregables Principales | Criterio de Quality Gate |
| :-: | :--- | :--- | :--- | :--- |
| **Fase 0** | `chore/studio-setup-and-gdd` | `01` lidera, `02`–`09` auditan | `AGENTS.md` + 9 skills en `.agent/skills/` + 6 Living Docs coherentes en `docs/studio/`. | Revisión de cero contradicciones entre specs, baseline `typecheck/test/build` verde, Gate 0 **`APPROVED`**. |
| **Fase 1** | `feat/phase1-economy-contracts-eras` | `02` → `06` → `09` | Rebalanceo Torre/1U/2U y OC no lineal; eliminación tarifas cíclicas legacy; Contratos SLA (4 arquetipos); Eras continuas + `roomTier`; `telemetryHistory` (120 muestras); corrección de los 7 bugs de motor + `tech_watchdog_daemon`; `CURRENT_SAVE_VERSION = 7`. | Bot soak-test headless `>= 3.000 ticks` multi-semilla (diligente, OC-abuso, pasivo), cero softlocks, retrocompatibilidad v0–v6, `typecheck/test/build` verde. |
| **Fase 2** | `feat/phase2-narrative-onboarding-ux` | `03`+`04`+`05` → `07` (SVGs) → `09` | Rediseño HUD móvil 2 filas (cero solapamiento `375x812`/`390x844`); *El Diario del Silicio* ampliado (16 noticias + editorial único + hemeroteca interactiva); retratos B&N de clientes; Onboarding interactivo 90s (`v8`); Panel Contratos + Gráficas SVG de telemetría; fixes frontales (`⏻`, `⚡ OC`, SAI LCD real, multi-incidente, Eco rack) + cola única de toasts. | Validación móvil `375x812` y `390x844`, cero solapamientos, `>= 44x44px`, tests UI flujos críticos, `typecheck/test/build` verde. |
| **Fase 3** | `feat/phase3-art-heatmap-audio-juice` | `07` + `08` + `03` → `09` | Refactor *dirty-flags* en `ServerRoomScene` (cero rebuild/tick); iluminación/atmósfera reactiva + evolución visual Era 1–4; capa táctica **Mapa Térmico / Flujo Eléctrico**; motor **Web Audio procedural** completo (`src/audio/`) + controles volumen/mute persistentes; juice (easing cinematográfico, camera shake en apagones, números flotantes de ingresos). | Verificación memoria/GPU (`resolution <= 2`, pool `<= 40`, zero leak en `StrictMode`), tests `AudioEngine` + `isoMath`/lifecycle, `typecheck/test/build` verde. |
| **Fase 4** | `feat/phase4-gold-master-achievements` | `09` lidera + `01`+`02`+`05`+`06` | 12 Logros e Hitos DevOps (`v9`) + UI celebración; auditoría integral de edge cases multi-incidente, Auth/Supabase, `ErrorBoundary` y accesibilidad; CI con `oxlint`, `strict` en `tsconfig.node.json`, code-splitting Vite, limpieza final de código muerto y certificación Gold Master. | 100% unit/integración/soak-test 3.000+t verde, cero P0/P1 abiertos, firma Gold Master en `05-QA-GATE-REPORTS.md`. |
