# 01 — Diagnóstico y Auditoría Integral del Estado Actual (`main @ 8c673f1`)

**Tipo de documento:** Auditoría forense interdepartamental de Pre-Producción (Ciclo 2)  
**Participantes:** Todos los departamentos (`01` a `09`)  
**Alcance:** Inspección directa del código en producción (`src/`, `api/`, `docs/`, `.github/`) sin modificaciones de `src/`.  
**Estado base auditado:** Commit `8c673f1` (post PR #51 "Phase 4 Gold Master"), `CURRENT_SAVE_VERSION = 9`, 27 archivos de test (`195` tests en Vitest).

---

## 1. Resumen Ejecutivo de la Auditoría

El repositorio cuenta con una **base técnica notablemente limpia y bien arquitecturada**: motor determinista puro en TypeScript (`src/engine/`), separación *data-driven* (`src/data/`), persistencia híbrida (`localStorage` + Supabase), renderizador isométrico PixiJS 8 y síntesis procedural Web Audio API sin assets pesados.

Sin embargo, el **diagnóstico forense del código real confirma con precisión matemática las tres grandes quejas del CEO y de los jugadores**:

1. **Por qué es tan fácil caer en bancarrota y perder todo:** No es falta de habilidad del jugador; es la combinación de un **bug real en el consumo en reposo del aire acondicionado** (`modifiers.ts:438-450`), una **espiral de cuádruple castigo económico**, un **softlock de caja de \$10 en cables desconectados** (`actions.ts:2138`), una **media alcista de picos eléctricos** (`1.114x`, hasta `4.95x` combinado) y un **Game Over único e irreversible** (`money < -500` durante `35t`) sin ningún mecanismo de rescate o reestructuración.
2. **Por qué el juego resulta estresante y exige vigilancia constante:** El bucle nunca se pausa automáticamente (ni al cambiar de pestaña ni al leer modales o depurar por SSH), **todos los servidores sufren un memory leak imparable** que provoca OOM garantizado a los `289` ticks porque **`tech_watchdog_daemon` no implementa el auto-reboot que declara en datos**, el diferencial eléctrico salta en **4 ticks (1 segundo real a 4x)**, faltan herramientas de automatización y acciones en lote, y tanto la UI como el audio (incluyendo un relé de apagón que **sigue pitando incluso en pausa**) amplifican la ansiedad.
3. **Por qué visualmente aún se percibe como prototipo indie:** La escena PixiJS se construye con polígonos planos sin materiales, gradientes ni sombras de contacto; la sala 8×8 no cambia de arquitectura en las 4 Eras; falta el sprite real del `hw_blade_hypervisor`; la UI mezcla **4 lenguajes visuales incoherentes** y más de 20 emojis del sistema operativo; y en `375x812` el onboarding **tapa físicamente** los controles de cámara.

---

## 2. Inventario Real de Mecánicas y Subsistemas Implementados

Todo lo listado abajo ha sido verificado directamente en el código fuente:

| Subsistema | Archivos Clave | Qué Existe Realmente Hoy | Huecos / Inconsistencias Detectadas |
| :--- | :--- | :--- | :--- |
| **Simulación & Ticks** | `src/engine/simulation.ts`, `src/engine/prng.ts`, `src/data/economy.ts` | Pipeline determinista de 8 pasos/tick (`1.0s` real a `1x`, velocidades `[0, 1, 2, 4]`, Mulberry32 serializable). Ciclo de facturación cada `60t`, ventana SLA `60t`, RPS sostenido `120t`. | Sin auto-pausa al cambiar de pestaña o abrir modales (`src/App.tsx:552-575`). Sin progreso offline. |
| **Economía y OPEX** | `src/data/economy.ts`, `src/engine/simulation.ts`, `src/engine/modifiers.ts` | Caja inicial `\$1.600`, ingreso orgánico `\$0.105/RPS` × bonus reputación (`0.70x–1.30x`), electricidad `\$6.50/kW·t`, mantenimiento por equipo, reembolso venta `40%`, sobregiro `-\$500` con `35t` de gracia. | `idlePowerDrawWatts` de `hardware.ts` **nunca se lee** en `modifiers.ts:438-450`. Contratos facturan doble (payout + tráfico orgánico). |
| **Hardware y Salas** | `src/data/hardware.ts`, `src/data/economy.ts`, `src/engine/actions.ts` | 1 rack 5U (`hw_rack_cabinet_5u`) + 12 equipos: 4 servidores (`hw_tower_recycled`, `hw_rack_1u`, `hw_rack_2u_ent`, `hw_blade_hypervisor`), 3 red (`hw_firewall_edge`, `hw_switch_basic`, `hw_switch_gigabit`), 3 refrigeración (Split A/C, CRAC, Chiller), 2 SAI (2U rack, suelo 4kVA). 4 `ROOM_TIERS` (4→6→8 racks). | `BUY_RACK_CABINET` y `UPGRADE_COOLING_UNIT` ignoran `deliveryTicks`/`installTicks`/`burnout` (son instantáneos). `hw_blade_hypervisor` no tiene sprite propio en canvas. |
| **Entregas e Instalación** | `src/engine/actions.ts`, `src/engine/simulation.ts` | Compra deduce caja al instante y reserva U del rack → `IN_TRANSIT` (`10–60t`) → `DELIVERED_AT_DOOR` (espera indefinida) → `START_INSTALL_DELIVERY` manual (`4–8t`, ocupa al único ingeniero). Cancelación reembolsa 100% antes de instalar. | Sin cola de instalación ni auto-instalación; si el jugador no hace clic en puerta, el equipo se queda eternamente en cajas. |
| **Térmica y Refrigeración** | `src/engine/thermal.ts`, `src/data/economy.ts` | Calor acoplado a vatios IT (`0.018 heatUnits/W`), refrigeración pasiva `4.5 u.` (= 250W), 4 bandas (`<28°C` óptimo, `28–36°C` tibio `-15%`, `36–45°C` throttling `-45%`, `>=45°C` apagado total hasta `<38°C`), filtros A/C degradan `0.15/t` hasta 50% eficacia. | A/C consume 100% vatios aunque la sala esté a `22°C`. Cero automatización de limpieza de filtros o termostato. |
| **Energía, PUE, SAI y OC** | `src/engine/power.ts`, `src/data/economy.ts` | PUE térmico (`1.15` a `<=24°C` hasta `1.50` a `>=34°C`), 4 tarifas eléctricas (`3.5kW` → `40kW`), peak-shaving de SAIs, micro-cortes desde `t=300` (`0.001/t`, `3–6t`), Modo Eco (`0.70x W`, `0.75x RPS`), Overclock 3 niveles (`1.0x / +20% / +40%`). | Diferencial salta en **`4t`** (1s a 4x). Micro-corte sin SAI suficiente tira el diferencial en **1 tick**. Sin acciones en lote para OC. |
| **Tráfico, RAM y Disco** | `src/engine/traffic.ts`, `src/data/economy.ts` | Curva orgánica logística (`15 → 395 RPS`, hasta `493.75` a rep 100) + onda `±15%` + ruido `±5%`. Embudo en 3 etapas (Demanda → Edge FW → ToR/Rack). `/var/log` crece con RPS y `3x` por HTTP 503. RAM acumula leak `+0.0018/t` tras `uptime > 150`. | Swap (`-50%` RPS) a `90%` RAM y OOM garantizado a `100%` en TODOS los servidores. `hw_tower_recycled` llena disco en `51.4t` (`<25t` con 503s). |
| **Contratos SLA** | `src/data/contracts.ts`, `src/engine/contracts.ts` | 1 contrato SMB permanente (`15 RPS`, 85% SLA, `\$4.20/t`) + 12 plantillas comerciales en 4 arquetipos (Startup, E-commerce con flash surges cada 60t, Fintech `99.5–99.9%` SLA, Enterprise Era 2). Tablón renueva 3 ofertas cada `60t`. | Rescisión automática tras `30t` por debajo de `targetSla - 10%` con multa completa (`-\$120` a `-\$2.000`). Fintech `99.9%` solo admite `0.30t` de caída total en `300t`. |
| **Incidentes & SSH/IPMI** | `src/data/incidents.ts`, `src/engine/incidents.ts`, `src/engine/actions.ts` | 6 tipos: `inc_disk_full_logs`, `inc_overheating`, `inc_psu_burnout` (`\$120`), `inc_traffic_spike` (`1.8–2.5x`, no respeta cooldown global de 50t), `inc_network_cable_unplugged` (`\$10`, 5t), `inc_memory_leak_hang`. Diagnóstico ciego vía `top`/`df`/`sensors`/`ipmi`. | Ningún fallo de servidor se auto-resuelve. Cable desconectado causa softlock con caja `< \$10`. `tech_watchdog_daemon` no auto-reinicia OOM. |
| **Ingeniero y Burnout** | `src/engine/actions.ts`, `src/data/economy.ts` | 1 único ingeniero con bandas (`0–49` fresco, `50–79` fatigado `1.4x` dur / `8%` error, `80–99` crítico `2.0x` / `20%` error, `100` lockout `20t` que pausa I+D y devuelve a `60`). Combo-stress `1.25x` en ventana de `10t`. | `DESK_QUICK_REST` (0t, `-10`, 5t CD) aplasta a `TAKE_MICRO_BREAK` (10t bloqueo, `-25`, 45t CD). `MAINTAIN_HARDWARE` (0t) aplasta a `CLEAN_LOGS` (4t). |
| **Eventos, I+D, Eras y Logros** | `src/data/worldEvents.ts`, `techTree.ts`, `eras.ts`, `achievements.ts`, `onboarding.ts` | 16 noticias en *El Diario del Silicio* (rotación `45–75t`), 16 tecnologías (13 Era 1 + 3 Era 2), avance Era 1→2 y Era 2→3, 12 logros (300 pts, puramente cosméticos), onboarding interactivo de 5 pasos. | **Era 3→4 no existe** (`getNextEraRequirement(3) === null`, 0 hardware/tech/contratos Era 3–4). Era 2→3 requiere `650 RPS` inalcanzables sin contratos perpetuos. |
| **Persistencia & API** | `src/services/persistence.ts`, `supabase.ts`, `api/register.ts`, `docs/supabase_schema.sql` | Guardado híbrido `localStorage` + Supabase `game_saves` (1 slot por usuario, RLS) y `profiles`. Autosave cada 15s, 15t y `visibilitychange`. Alta cerrada con código de invitación. | `deserializeGameState` ignora `saveVersion`; bug de resurrección de partida nueva en `resolveSaveConflict`; a `4x` dispara UPSERT a Supabase cada `3.75s`. |
| **Visuales PixiJS 8** | `src/canvas/ServerRoomScene.ts` (5.164 LOC), `hardwareSprites.ts` (3.692 LOC), `DevOpsEngineerSprite.ts`, `CourierSprite.ts`, `palette.ts` | Sala isométrica 8×8, 4 paletas por Era, 8 tipos de sprite procedural, 2 personajes, lentes tácticos térmico/eléctrico, pool 40 partículas, cámara táctil pan/pinch/focus/shake. | Polígonos planos sin materiales/sombras; sala 8×8 idéntica en todas las Eras; reconstruye sprites cada `1°C` o `25%` carga; estroboscopio/flicker ignora `prefers-reduced-motion`; exceso de pills ilegibles en móvil. |
| **UX/UI Mobile-First** | `src/ui/*` (14 componentes + 8 hojas CSS), `src/App.tsx` | AuthGate, HUD 2 filas + dock 5 botones, frontales diegéticos Rack/Equipos, Terminal CRT, Contratos, Gráficas SVG, Periódico con 16 grabados B&N, Panel Eléctrico, Era/Logros, Perfil/Audio, Onboarding. | Colisión directa Onboarding ↔ controles de cámara y Toasts; 18 botones persistentes; 4 estilos visuales inconexos; >20 emojis OS; sin Mute en HUD; Game Over de 1 sola línea; Tienda/I+D planas. |
| **Audio Procedural** | `src/audio/AudioEngine.ts` (900 LOC), `gameAudioBridge.ts` | Web Audio API 0 KB, compresor, 4 capas ambientales, 14 SFX, tope 8 voces, cooldowns, persistencia `localStorage`. | Sin capa musical/calma; relé de apagón (1150Hz square) **suena en pausa y omite `trackVoice()`**; `ssh_error` duro para cualquier clic rechazado; cero háptica móvil. |

---

## 3. Diagnóstico Forense #1 — Por Qué los Jugadores Caen en Bancarrota (`src/engine/` & `src/data/`)

**Condición exacta de derrota (`src/engine/simulation.ts:1006-1028`, `src/data/economy.ts:165-166`):**
El juego solo posee un final (`gameOverReason = 'bankruptcy'`): permanecer por debajo de `overdraftLimit = -$500` durante `bankruptcyGraceTicks = 35` ticks consecutivos. Al activarse, la partida queda bloqueada y la única opción en UI (`HudOverlay.tsx:1246-1258`) es reiniciar desde 0.

### Las 5 Causas Raíz Demostradas en el Código

1. **Bug del Aire Acondicionado "Siempre al 100%" (`src/engine/modifiers.ts:438-450`):**
   - Aunque `src/data/hardware.ts` define `idlePowerDrawWatts` para los equipos, `getHardwarePowerWatts()` **ignora ese campo por completo** y cobra el **100% de `powerDrawWatts` continuo** a todo equipo no-compute (A/C, CRAC, Chiller, Switches, Edge FW, SAIs, Racks).
   - Consecuencia matemática: un solo `hw_cooling_ac_basic` (450W) encendido en una sala fría a `22°C` consume `517.5W` de red (`PUE 1.15`) = `\$3.36/t` electricidad + `\$0.45/t` mantenimiento = **`\$3.81/t` fijos (`\$229/min`)**, más del **51%** de todo el ingreso bruto inicial del CPD (`\$7.35/t`).
   - Si además entra el evento `evt_churrocoin_mining` (`2.20x` luz) con sala caliente (`PUE 1.50`) y Turbo (`1.40x`), ese único A/C cuesta **`\$15.90/t`** — más del doble de los ingresos brutos iniciales. El jugador se arruina precisamente por haber comprado refrigeración preventivamente.

2. **Espiral de la Muerte de Cuádruple Castigo (`simulation.ts:866-1001`, `contracts.ts:326-422`):**
   Cuando cualquier fallo reduce la disponibilidad (throttling térmico `-45%`, disco lleno `-60%`, OOM `-55%/-75%`, PSU/cable/diferencial `-100%`), cuatro golpes simultáneos aplastan la caja:
   - **Golpe 1:** Los ingresos por tick (orgánicos y contratos) caen linealmente con `tickAvailability`.
   - **Golpe 2 (Ciclo 60t):** Si `rollingSla < 0.85`, `simulation.ts:958-983` descuenta **`-50%` de todo `cycleRevenue` acumulado + `\$150` de multa plana + `-15` reputación** (y reduce el multiplicador de demanda `-0.008/t` hasta `0.25x`).
   - **Golpe 3 (Contratos):** Tras solo `30` ticks bajo `targetSla - 0.10`, cada contrato se cancela automáticamente cobrando el 100% de `breachPenalty` (`-\$120` a `-\$2.000`) y `-3` a `-18` de reputación.
   - **Golpe 4 (OPEX rígido):** Mantenimiento, término fijo de red y consumo pico de A/C/red siguen drenando cada tick aunque se sirvan `0 RPS`. En menos de un ciclo, la caja cruza `-\$500` y 35 segundos después el jugador pierde toda su partida.

3. **Asfixia de CapEx Inicial frente a una Curva de Demanda Agresiva (`traffic.ts:32-72`, `economy.ts:158`):**
   - El jugador empieza con `\$1.600` y 1 servidor 1U (`90 RPS`).
   - La demanda orgánica + SMB sube a `50 RPS` en `t=60`, `75 RPS` en `t=120` y **`106 RPS` en `t=180`** (con la onda cíclica `+15%`, satura el servidor inicial ya en `t≈125`).
   - Comprar un segundo `hw_rack_1u` (`\$1.250`, 39t de espera) o un `hw_cooling_ac_basic` (`\$1.200`, 34t de espera) vacía la caja a `\$350–\$400`. Un solo incidente PSU (`\$120`) + un ciclo con SLA bajo (`-\$150` + `-50%`) empuja al jugador directo al sobregiro.

4. **Softlock de Caja en `inc_network_cable_unplugged` (`src/engine/actions.ts:2138` vs `:2498`):**
   - `APPLY_INCIDENT_FIX` (`REPLACE_PART`, `\$120`) permite operar en sobregiro hasta `-\$500` (`actions.ts:2498`), pero `RESOLVE_INCIDENT` para un cable desconectado (`\$10`) exige estrictamente `state.money >= 10` (`actions.ts:2138`).
   - Si el jugador tiene `< \$10` cuando se desconecta el cable del switch ToR o del servidor principal (`0 RPS`, `\$0` ingresos), **el juego impide enchufar el cable**, forzando vender hardware al 40% o morir en bancarrota.

5. **Sesgo Alcista y Volatilidad Extrema en Tarifas Eléctricas (`src/data/worldEvents.ts`, `power.ts`):**
   - La media real de `electricityMultiplier` entre los 16 eventos es **`1.114x`** (4 picos fuertes de `1.65x`, `1.80x`, `1.95x` y `2.20x` durante `45–75t` cada uno, sin aviso previo).
   - Al apilarse con `PUE 1.50x` (`>=34°C`) y tarifa de sobrecarga (`1.50x`), el coste eléctrico alcanza **`4.95×` el precio base (`\$32.18/kW·t`)**, destruyendo cualquier previsión financiera del jugador medio.

---

## 4. Diagnóstico Forense #2 — Por Qué el Juego Resulta Estresante y Exige Atención Constante

### Las 7 Causas Raíz Demostradas en el Código

1. **Simulación Imparable sin Ninguna Auto-Pausa (`src/App.tsx:552-575`):**
   - El `setInterval` de simulación nunca se detiene al cambiar de pestaña (`visibilitychange` en `App.tsx:256,526` solo silencia audio y guarda) ni al abrir paneles complejos (*El Diario del Silicio*, Tienda, I+D, Contratos, Terminal SSH).
   - A velocidad `4x` (4 ticks/seg), leer un artículo del periódico o consultar dos comandos en la terminal SSH consume `40–80` ticks de simulación desatendida.

2. **Memory Leak Inevitable + Automatización Watchdog Rota (`traffic.ts:796-807`, `incidents.ts:270-271`, `modifiers.ts:157-162`):**
   - Todo servidor en marcha fuga `+0.0018/t` de RAM tras `uptimeTicks > 150`. Al 100% de carga entra en **Swap (`-50%` RPS) a los `234t` (58s a 4x)** y en **OOM garantizado a los `289t`**.
   - Aunque `incidents.ts:270-271` declara `automatedByTechId: 'tech_watchdog_daemon', automatedDelayTicks: 10` y `modifiers.ts:157-162` contiene una rama muerta, **la tecnología Watchdog (`\$2.000`, `45t`) jamás implementa el auto-reinicio**. A medida que crece el CPD, el jugador queda condenado a reiniciar manualmente servidores OOM sin descanso.

3. **Tareas Repetitivas No Automatizables que Escalan con la Flota:**
   - **Disco `/var/log` (`traffic.ts:762-767`):** `hw_tower_recycled` (90 GB libres) se satura en **`51.4t`** al 100% de carga (**13 segundos a 4x**, o `<25t` si hay errores 503 `3.0x`). `tech_bash_logrotate` (`\$850`) es la única automatización funcional real de todo el juego.
   - **Filtros A/C (`thermal.ts:127-136`):** Degradan `0.15/t` hasta reducir la refrigeración al 50% en `667t`, con **cero automatización**.
   - **Entregas manuales en 2 pasos:** Todo equipo comprado se queda bloqueado en puerta hasta que el jugador hace clic manual y ocupa al único ingeniero.
   - **Cero acciones en lote:** Ante un pico eléctrico de 45–75t, el jugador tiene que abrir cada rack y pulsar OC servidor por servidor.

4. **Ventanas de Reacción Eléctricas y Térmicas Punitivas (`economy.ts:288`, `power.ts:455-513`, `thermal.ts:219-236`):**
   - `breakerTripDelayTicks = 4`: una sobrecarga tira el diferencial principal en **4 segundos a 1x (1 segundo a 4x)** dejando todo el CPD a `0 RPS`.
   - Desde `t >= 300`, cualquier micro-corte (`0.001/t`, `3–6t`) sin SAI de capacidad suficiente dispara un **apagón instantáneo en el tick 1**.
   - La refrigeración pasiva (`4.5 u.` = 250W) ya queda superada al 100% de carga por el hardware inicial (`255W`). Añadir 2 Towers alcanza `36°C` (throttling `-45%`) en `117t` y 3 Towers alcanzan `45°C` (apagón térmico) en `162t`, mientras pedir un A/C tarda `34t`.

5. **Cuello de Botella del Ingeniero Único y Burnout Punitivo (`actions.ts:3979-4598`):**
   - Un único ingeniero ejecuta entregas, reparaciones de cable y mitigación de picos; acciones separadas por `<=10t` pagan `1.25x` de estrés (*combo stress*); en fatiga/crítico las tareas tardan `1.4x–2.0x` con `8%–20%` de error humano (`+50%` extra); al llegar a `100` sufre `20t` de lockout que **congela también la investigación I+D** y al terminar lo devuelve en **`60` de burnout (aún fatigado)**.

6. **Contratos de Alta Exigencia sin "Presupuesto de Error" (`src/data/contracts.ts`):**
   - E-commerce lanza picos del `1.75x–1.85x` durante `15t` cada `60t`. Fintech exige `99.8%–99.9%` SLA sobre `300t` (`0.30–0.60` ticks de caída máxima admisible): un solo fallo aleatorio de PSU o cable destruye el contrato y aplica multas de `-\$750` a `-\$950` + `-14` rep.

7. **Amplificadores Sensoriales de Ansiedad en UI, Canvas y Audio:**
   - **Canvas:** Flicker a pantalla completa (`sin(21t)*sin(9.7t)`) en sobrecarga y estroboscopio rojo (`>1 Hz`) en apagón, **sin respetar `prefers-reduced-motion`** (`ServerRoomScene.ts:4861-4957`).
   - **UI:** 18 controles persistentes, banners rojos parpadeantes (`hud-breaker-flash`), sin botón rápido de Mute en el HUD principal.
   - **Audio (`AudioEngine.ts:513-595`):** Cero música o capa ambiental relajante; acumulación de frecuencias fatigantes (turbina `1400Hz Q=6.5`, zumbido `sawtooth` 60Hz modulado, errores `square`), y el relé de apagón (`square` 1150Hz cada 910ms) **sigue sonando incluso cuando el jugador pausa el juego**.

---

## 5. Desajustes de Economía, Progresión y Exploits de Diseño

| Desajuste | Evidencia Exacta en Código | Impacto en Jugabilidad |
| :--- | :--- | :--- |
| **Doble facturación en contratos** | `simulation.ts:866-879` suma el tráfico de contratos dentro de `servedRps` (`\$0.105/RPS`) **además** de `payoutPerTick` y el bono final. | Los contratos rinden `2.0x–2.5x` por RPS frente al tráfico orgánico; distorsiona el balance entre contratos seguros (máquinas de imprimir dinero) y Fintech (trampa mortal). |
| **Exploits instantáneos vs entregas lentas** | `BUY_RACK_CABINET` (`actions.ts:352-403`) y `UPGRADE_COOLING_UNIT` (`actions.ts:1733-1863`) montan equipos en `0t` y `0` burnout, ignorando `deliveryTicks`/`installTicks`. | Comprar un A/C básico y mejorarlo al instante a Chiller evita `55t` de entrega + `8t` de instalación + `10` burnout. |
| **Acciones instantáneas eclipsan las tácticas** | `MAINTAIN_HARDWARE` (`0t`, 2 burnout, limpia logs + `+12%` RPS) vs `CLEAN_LOGS` (`4t`, 8 burnout); `DESK_QUICK_REST` (`0t`, `-10`, 5t CD) vs `TAKE_MICRO_BREAK` (`10t`, `-25`, 45t CD). | Incentiva hacer spam-clic rápido en escritorio/servidores en vez de planificar descansos o mantenimiento real. |
| **Muro de Era 2→3 y Endgame Era 3→4 vacío** | `eras.ts` exige `650 RPS` sostenidos `240t` (el tráfico orgánico + SMB tiene techo en `508.75 RPS` a rep 100). `getNextEraRequirement(3)` devuelve `null`; 0 hardware/tech/contratos Era 3–4. | Alcanzar Era 3 obliga a encadenar contratos sin descanso; al llegar a Era 3 el juego se queda sin contenido ni objetivo. |
| **Nodos de Tech Tree redundantes o rotos** | `tech_power_zone_ups` (`\$1.400`, 20t) se salta instantáneamente con `BUY_POWER_ZONE_UPGRADE` (`\$1.400`, 0t); `tech_watchdog_daemon` (`\$2.000`, 45t) no auto-reinicia; `tech_ups_surge_protection` (`\$1.500`, 35t) solo da `-15%` fallo PSU. | Inversión de I+D percibida como injusta o confusa. |

---

## 6. Brechas Visuales (`07`), UX/UI (`05`), Narrativa (`04`) y Audio/Game Feel (`08`)

### 6.1 Brechas Visuales en PixiJS (`src/canvas/`)
- **Ausencia de materialidad y profundidad:** Todo `hardwareSprites.ts` (3.692 LOC) y `ServerRoomScene.ts` (5.164 LOC) usa polígonos planos con trazos gruesos `#0f172a`: cero gradientes, cero textura/grano metálico, cero oclusión ambiental (AO) en encuentros muro-suelo y cero sombras proyectadas entre racks. La isla flota en un vacío oscuro (`redrawBackdrop`, `L2664-2689`) sin contexto arquitectónico.
- **Evolución de Eras puramente cosmética:** `GRID_SIZE = 8` (`isoMath.ts:26`) nunca cambia; pasar de Era 1 a Era 4 solo recolorea suelo/paredes y añade 1 moldura, 3 líneas en el suelo y un rectángulo estático (`hasHolographicSloBar`, `L2895-2920`, sin datos vivos).
- **Hardware Era 2 roto visualmente:** `hw_blade_hypervisor` falta en `getShortDeliveryLabel` (muestra `'Equipo'`) y en `buildIsoRackCabinet5uSprite` (`L3512,3550`), renderizándose como un servidor 1U deformado.
- **Contaminación de etiquetas y pérdida de legibilidad móvil:** Cada máquina dibuja 1–2 pills oscuras de `9.5px` que al zoom móvil por defecto (`~0.64–0.78`) encogen a `6–7px` efectivos y se solapan; además `headerPill` duplica datos del HUD superior.
- **Reconstrucción excesiva del grafo de escena:** `buildSpritesSignature` (`L2106-2144`) incluye `Math.round(temperatureC)` y `Math.round(cpuLoadRatio * 4)`, destruyendo y recreando todas las máquinas en `sortableLayer` con cada grado centígrado o salto del 25% de carga (reinicia fases de LEDs/ventiladores y genera GC en móvil).
- **Escasa vida ambiental y rig limitado:** Sin props narrativos de CPD (pizarra, panel NOC vivo, extintor, estantería de repuestos, bandejas de cableado reales en lugar de líneas planas bajo el suelo); un único ingeniero que solo hace flip horizontal (`scale.x`) sin vista trasera ni compañeros en Eras avanzadas; partículas FX reducidas todas al mismo círculo de `5px` teñido.

### 6.2 Brechas UX/UI Mobile-First (`src/ui/`, `src/App.tsx`)
- **Colisiones físicas verificadas en `375x812` / `390x844`:**
  1. `.onboarding-card` (`onboardingOverlay.css:5-8`, `bottom: calc(68px + safe-area)`, `z-index: 50`) **cubre directamente** los botones flotantes de cámara `⌖` y `−` (`PixiCanvas.tsx:374-381`, `bottom: calc(84px + safe-area)`, `zIndex: 15`).
  2. `hud-toast-slot` (`z-index: 35`) queda oculto detrás de `.onboarding-card` y colisiona con `.era-sheet` (`position: fixed; bottom: 68px`).
  3. Apilamiento vertical superior: 2 filas HUD (~98px) + banner rojo de incidente (~56px) + banner ámbar de entregas (~58px) = **`~212px` (26% del alto móvil)**, comprimiendo la sala visible a una franja mínima al abrir un drawer (`54–65dvh`).
- **4 estilos visuales en conflicto:** Cards SaaS planas (`#334155`), frontales chunky outline (`3px #0f172a`), bloques crema de periódico (`#f4f1ea`) incrustados sobre fondo oscuro en `PowerPanelSheet` y `ContractsPanel`, y CRT verde en `DebugTerminalModal` (que además hardcodea `(Era 1 Bare Metal Linux)` en `L239` durante Eras 2–4).
- **Iconografía no profesional y estilos inline:** Más de 20 emojis nativos del SO en lugar de un set SVG propietario; estilos inline en `PixiCanvas.tsx` y `ErrorBoundary.tsx`.
- **Fricción de navegación y sobrecarga:** Tienda (5 categorías apiladas sin pestañas) e I+D (lista plana sin árbol visual de dependencias); Syslog limitado a 14 líneas grises sin color por severidad; lente táctico (`👁/🔥/⚡`) sin leyenda; botón de velocidad móvil sin affordance de ciclado; logros bloquean la cola de toasts hasta cierre manual; `AuthGate` bloquea el juego sin modo invitado si falta Supabase; Game Over reducido a una sola línea roja sin resumen de partida ni lecciones aprendidas; sin `prefers-reduced-motion` en ninguna hoja CSS.

### 6.3 Brechas de Narrativa (`04`) y Audio / Game Feel (`08`)
- **Narrativa infrautilizada como herramienta de juego:** *El Diario del Silicio* tiene 16 grabados B&N muy originales, pero las noticias llegan por sorpresa (sin avisos de previsión anticipada que permitan planificar), los clientes de contratos no tienen arco ni memoria entre firmas, y los incidentes no producen postmortems ni narrativa de recuperación.
- **Audio desbalanceado hacia el castigo:** 14 SFX mayoritariamente monofónicos (1 solo oscilador sin armónicos ni cola), sin espacialización estéreo, sin ducking al abrir modales, sin SFX específicos para ventas/ingresos/llave inglesa/café/Game Over, `ssh_error` disparándose ante cualquier clic en cooldown, duplicidad de `ssh_key` en `DebugTerminalModal`, bug del relé de apagón sonando en pausa sin `trackVoice()`, y **cero feedback háptico (`navigator.vibrate`)**.

---

## 7. Brechas de Ingeniería (`06`) y Calidad / Playtesting (`09`)

### 7.1 Riesgos de Persistencia y Motor (`src/engine/` & `src/services/`)
1. **Sin pipeline de migración versionado:** `deserializeGameState` (`serialization.ts:1728-1994`) ignora `parsed.saveVersion`, lo que impide reescalar valores o migrar estructuras limpiamente al pasar a `v10+`.
2. **14 allowlists manuales frágiles (`serialization.ts:102-237`):** Cualquier nuevo `GameAction` o estado de hardware olvidado en los `Set` se reinicia silenciosamente al recargar.
3. **Bug de Resurrección de Partida Nueva (`persistence.ts:243-248`):** `resolveSaveConflict` siempre elige el mayor `tick`. Si un jugador pulsa "Nueva Partida" (`tick = 0`) y falla/tarda el upsert cloud, la próxima carga sobreescribe la partida nueva con el guardado antiguo de la nube.
4. **Tormenta de escrituras Supabase a `4x` (`App.tsx:505-550`):** El autosave cada `15` ticks carece de *throttle* o bloqueo *in-flight*: a velocidad `4x` envía un `UPSERT` completo de `state_json` cada **3,75 segundos** (~16 escrituras/min por jugador).
5. **`updated_at` confiado al cliente (`docs/supabase_schema.sql:36-46`):** El trigger SQL solo rellena `updated_at` si es `NULL`; relojes desajustados en móviles pueden corromper la resolución de conflictos.

### 7.2 Brechas Críticas en la Suite de QA (`src/**/*.test.*`)
1. **Soak-tests ciegos al jugador real (`src/engine/soak.test.ts`):**
   - Solo cubre 4 perfiles con `1–5` semillas; el perfil "diligente" hace trampa leyendo `urgentIncident.rootCause` directamente (nunca prueba el flujo real de diagnóstico SSH), `diligent_no_oc` está declarado pero **nunca ejecutado**, y **nunca se prueba Era 3–4**.
   - El test de bancarrota (`Profile 4b`) apaga artificialmente todos los servidores a mano; **nunca simula a un jugador novato ni a un jugador distraído/AFK** — por eso los 195 tests pasaron en verde mientras los jugadores reales caían en bancarrota y estrés.
2. **Cero tests reales de DOM, móvil o ciclo de vida PixiJS:**
   - Todos los tests de UI usan `renderToStaticMarkup` + búsquedas por regex sobre archivos fuente (sin `happy-dom`, `@testing-library/react` ni Playwright). Ningún test verifica clics reales, estados React de `App.tsx`, solapamiento visual en `375x812` ni fugas de memoria/eventos de `ServerRoomScene` bajo `React.StrictMode`.
3. **Deuda técnica en tests y CI:**
   - `src/data/balance.test.ts:151-680` conserva un simulador sombra obsoleto pre-Fase 1 (`simulateEra1Progression`) que duplica reglas ya eliminadas.
   - `GoldMaster.test.tsx:140-161` no verifica ausencia de `Math.random()`/`Date.now()` en `src/engine/`.
   - Persisten **12 warnings de `oxlint`** en CI al no estar activo `--deny-warnings`, y siguen en el repo los assets starter sin uso (`src/assets/{hero.png,react.svg,vite.svg}`).
