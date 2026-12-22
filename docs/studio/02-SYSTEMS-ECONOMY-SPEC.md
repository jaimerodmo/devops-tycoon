# 02 — Especificación de Sistemas y Economía Hardcore (`02-systems-economy`)

> **Propietario:** `02-systems-economy` (consumido por `06-engine-architect` y validado por `09-qa-playtest-lead`)  
> **Estado:** Aprobado para Fase 1 (`CURRENT_SAVE_VERSION: 6 → 7`)  
> **Principio rector:** Cero estrategias degeneradas, cero tarifas cíclicas, cero softlocks, decisiones reales cada 60 ticks.

---

## 1. Modelo Eléctrico, Térmico y Overclocking No Lineal

### 1.1 Consumo Proporcional al Uso Real (`src/engine/modifiers.ts` & `power.ts`)
- Todo equipo apagado (`!isPoweredOn`, `OFFLINE_MANUAL`, `OFFLINE_FAULT`, `OFFLINE_BROKEN`, `REBOOTING`, `THERMAL_SHUTDOWN`, `POWER_OUTAGE`, `AWAITING_INSTALL`, `INSTALLING`) consume **`0 W`**.
- Todo servidor de cómputo encendido consume proporcionalmente a su carga real `cpuLoadRatio ∈ [0, 1]`:
  $$W_{\text{max,eff}} = W_{\text{nominal}} \cdot M_{\text{OC,W}} \cdot M_{\text{inc,W}} \cdot M_{\text{eco,W}}$$
  $$W_{\text{live}} = 0.25 \cdot W_{\text{max,eff}} + 0.75 \cdot W_{\text{max,eff}} \cdot \text{cpuLoadRatio}$$
  donde `M_eco,W = 0.70` (y fuerza `OC = 0`) si `room.ecoModeActive` o `rack.ecoModeActive` está activo.
- **Térmica acoplada a vatios IT (`0.018 heatUnits/W`):**
  - En cómputo encendido: $W_{\text{term}} = (W_{\text{live}} / M_{\text{OC,W}}) \cdot M_{\text{OC,heat}} \cdot M_{\text{inc,heat}}$.
  - **Fix Fase 1 (coherencia física):** En `THERMAL_SHUTDOWN` (`0 W` reales), el servidor emite **`0` heatUnits** (se corrige el residuo standby de `thermal.ts:153`).
- **PUE Dinámico por Temperatura:** lineal entre `1.15` (`<= 24 °C`) y `1.50` (`>= 34 °C`).
  $$W_{\text{total}} = W_{\text{IT+Cooling+Cabinets}} \cdot (1 - \text{upsMaintBonus}) \cdot \text{PUE}(T)$$
- **Infraprovisionamiento Permitido:** Comprar, instalar o encender hardware nunca se bloquea por `installedMaxWatts > contractedGridWatts`. `overprovisionRatio = installedMaxWatts / contractedGridWatts`. Si `W_total > availableGridWatts` durante `4 ticks` consecutivos sin respaldo suficiente de SAIs, salta el diferencial (`isBreakerTripped = true`) hasta `RESET_BREAKER`.
- **Encendido/Apagado Individual (`TOGGLE_SERVER_POWER`):** Cooldown uniforme de `2 ticks` aplicado también si `TOGGLE_HARDWARE_POWER` apunta a una unidad `compute` (cierra el bypass detectado en auditoría). Bloquea encendido mientras `isBreakerTripped === true`.

### 1.2 Tabla Oficial de Overclocking No Lineal (`OVERCLOCK_TIERS`)
| Tier | Etiqueta UI | Mult. RPS | Mult. Vatios | Mult. Calor | Mult. Riesgo PSU/OOM | Disponibilidad |
| :-: | :--- | :-: | :-: | :-: | :-: | :--- |
| `0` | `1.0x` | `1.00x` | `1.00x` | `1.00x` | `1.00x` | Siempre (encendido) |
| `1` | `+20%` | `1.20x` | `1.50x` | `1.35x` | `1.25x` | Encendido y sin Modo Eco |
| `2` | `+40%` | `1.40x` | `2.35x` | `1.90x` | `1.65x` | Encendido y sin Modo Eco |

---

## 2. Rebalanceo Económico Hardcore y Roles de Hardware

### 2.1 Parámetros Globales Rebalanceados (`src/data/economy.ts`)
| Parámetro | Baseline (v6) | Objetivo Fase 1 (v7) | Motivo del Cambio |
| :--- | ---: | ---: | :--- |
| `revenuePerRequest` (orgánico) | `$0.136 / req` | **`$0.105 / req`** | Reduce margen trivial para que la electricidad y los contratos SLA importen realmente. |
| `electricityCostPerKwTick` | `$5.00 / kW·t` | **`$6.50 / kW·t`** | Hace que OC Tier 2 pierda margen durante picos energéticos (`>= 1.9x`) y premia gestión activa. |
| `baseContractRevenuePerTick` | `$3.50 / t` plano | **Contrato base `ctr_starter_smb` (`$4.20/t`)** | Evita la espiral de muerte inicial a `rep = 0` mientras introduce la mecánica de Contratos desde el tick 0. |
| `startingMoney` | `$1,500` | **`$1,600`** | Permite comprar 1–2 Torres tempranas o iniciar I+D sin asfixia en los primeros 60t. |
| `overdraftLimit` | `-$500` (30t) | **`-$500` (35t)** | Mantiene presión real; permite pagar `REPLACE_PART` (`$120`) hasta `overdraftLimit` evitando softlock de PSU sin caja. |
| `ELECTRICITY_TARIFF_SCHEDULE` | Deprecated vivo | **Eliminado** | 100% sustituido por `WORLD_EVENTS` (*El Diario del Silicio*). |

### 2.2 Catálogo Rebalanceado de Cómputo y Tabla ROI (`src/data/hardware.ts`)
Cálculo a 100% carga, Rep 50, Noticia `1.0x`, PUE `1.15`, `$0.105/req`, `$6.50/kW·t`:

| Hardware ID | Rol Estratégico | CapEx | U / Límite | RPS | Peak / Idle W | W/RPS | CapEx/RPS | Maint $/t | Fail Mult | OpEx/t (1.0x) | Net/t (orgánico) | Payback Orgánico |
| :--- | :--- | ---: | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `hw_tower_recycled` | **ROI temprano agresivo**, baja densidad, tragón y frágil | `$480` | `0U` (máx 4) | `50` | `115 / 28.75 W` | `2.30` | **`$9.60`** | `$0.55` | `1.50x` | `$1.410` | `+$3.840` | **`125 t`** *(~90t con contratos)* |
| `hw_rack_1u` | **Caballo de batalla en rack 5U** (7,2× densidad vs Torre) | `$1,250` | `1U` (4/rack) | `90` | `145 / 36.25 W` | `1.61` | `$13.89` | `$0.55` | `1.00x` | `$1.634` | `+$7.816` | `160 t` *(203t con cuota rack+ToR)* |
| `hw_rack_2u_ent` | **Élite eficiente** para Fintech 99,9% y Era 2+ (8,8× densidad) | `$3,200` | `2U` (2/rack) | `220` | `250 / 62.50 W` | **`1.14`** | `$14.55` | `$1.25` | **`0.60x`** | `$3.119` | `+$19.981` | `160 t` *(201t con cuota rack+GbE)* |
| `hw_blade_hypervisor` *(Era 2)* | **Nodo Virtualización Era 2** (`tech_hypervisor_type1`) | `$5,800` | `2U` (2/rack) | `420` | `360 / 90.00 W` | **`0.86`** | `$13.81` | `$2.10` | `0.50x` | `$4.791` | `+$39.309` | `148 t` |

**Validación de Viabilidad de Overclocking vs. CapEx (`hw_rack_1u` a 100% carga):**
| Escenario de Mercado | Margen Neto OC Tier 1 (`+20%`) | Margen Neto OC Tier 2 vs T1 (`+40%`) | Decisión Óptima del Jugador |
| :--- | ---: | ---: | :--- |
| Energía Barata (`0.60x`, PUE `1.15`) | **`+$1.565 / t`** | **`+$1.337 / t`** | Activar OC T1/T2 en picos para evitar CapEx inmediato. |
| Día Normal (`1.00x`, PUE `1.15`) | **`+$1.348 / t`** | **`+$0.969 / t`** | OC T1 muy rentable frente a `$1,250` CapEx; T2 útil en ráfagas controlando calor. |
| Ola de Calor / ChurroCoin (`2.20x`, PUE `1.40`) | `+$0.439 / t` *(antes de A/C y riesgo)* | **`-$0.578 / t` (PÉRDIDA)** | **Bajar OC a `1.0x` o activar Modo Eco inmediatamente.** |

**Validación en `hw_tower_recycled` (50 RPS, 115 W):**
- OC T1 normal (`1.0x`, PUE `1.15`): `+$1.050 - $0.430 = +$0.620/t`.
- OC T2 en Ola de Calor (`1.95x`, PUE `1.35`): `+$1.050 - $1.673 = -$0.623/t` + riesgo PSU `1.50 × 1.65 = 2.475x`. La Torre ya no puede "romper" Era 1 con OC permanente.

### 2.3 Escalado de CapEx, I+D y Limpieza del Tech Tree (`src/data/techTree.ts`)
- **Fix `tech_watchdog_daemon` (`$2,000`, 45t):** Deja de ser un *no-op*. Efecto real y compatible con SSH ciego:
  1. Reduce la penalización de RPS durante `inc_memory_leak_hang` (OOM) de `0.25x–0.45x` a **`0.70x`** (reinicio automático de workers secundarios mientras persiste la fuga raíz).
  2. Reduce la probabilidad estocástica de OOM en `-40%` (`0.60x`) y **pre-puebla automáticamente la pista de `top`** al aparecer el incidente.
- **Diferenciación de Contención Térmica:**
  - `tech_hot_cold_aisle` (`$2,600`, Tier 2/3, prereq `tech_basic_monitoring`): *"Pasillos Caliente/Frío (Flujo)"* → `-15%` vatios de climatización y `+20%` capacidad pasiva de A/C.
  - `tech_cold_aisle_containment` (`$4,400`, Tier 3, prereq `tech_crac_precision_cooling` + `tech_hot_cold_aisle`): *"Cerramiento Hermético de Pasillo Frío"* → `+35%` eficiencia de refrigeración y desbloquea la cubierta acristalada en el CPD.
- **Nuevas Tecnologías Era 2 (progresión post-Capstone, Fase 1):**
  - `tech_vm_live_migration` (`$11,500`, 75t, Era 2, prereq `tech_hypervisor_type1`): reduce el impacto en RPS de incidentes de cómputo en `-25%` por migración en caliente.
  - `tech_room_expansion_tier2` (`$8,500`, 50t, Era 2, prereq `tech_hypervisor_type1`): expande la sala a `roomTier = 2` (`6` armarios 5U, `3` slots A/C, `3` slots SAI suelo, `3` contratos activos).
  - `tech_k8s_orchestration` (`$24,000`, 110t, Capstone Era 2→3, prereq `tech_vm_live_migration` + `tech_room_expansion_tier2`): habilita salto a Era 3 (`roomTier = 3`, `8` armarios 5U, `4` contratos activos).
- **Guardrails Anti-Softlock en Acciones (`src/engine/actions.ts`):**
  - Añadir `SELL_RACK_CABINET` (solo si el armario está vacío, reembolso 40%).
  - Impedir vender el último `hw_firewall_edge` o el último ToR operativo si el jugador no tiene fondos + salvamento para comprar uno de reemplazo (error descriptivo en `ActionResult`).
  - Permitir `APPLY_INCIDENT_FIX (REPLACE_PART)` hasta `overdraftLimit` (`-$500`) para evitar bloqueo por PSU sin efectivo.
  - Reembolsar los `$1,400` si `BUY_POWER_ZONE_UPGRADE` se ejecuta mientras `tech_power_zone_ups` está en curso.

---

## 3. Eventos del Mundo (*El Diario del Silicio*) — Sin Tarifas Cíclicas

Se mantienen los **12 eventos actuales** en `src/data/worldEvents.ts` (rotación cada `45–75 ticks`, sin repetir consecutivo, historial de `10` ediciones) y se amplía el catálogo a **16 eventos** (4 nuevos equilibrando categorías):

| Nuevo ID | Categoría | Elec Mult | HW Mult | Tráfico Extra | Efecto Estratégico |
| :--- | :--- | :-: | :-: | :-: | :--- |
| `evt_solar_siesta_surplus` | `energy_drop` | `0.55x` | `1.00x` | `1.00x` | Ventana ideal para Overclock T1/T2 y recarga de SAIs. |
| `evt_gpu_scalper_crash` | `hardware_shift` | `0.90x` | `0.78x` | `1.00x` | Gran rebaja táctica para comprar 1U/2U y armarios. |
| `evt_silicon_tariff_war` | `hardware_shift` | `1.12x` | `1.20x` | `1.00x` | Conviene posponer CapEx y tirar de OC T1 / contratos. |
| `evt_black_friday_hype` | `energy_spike` | `1.65x` | `0.95x` | `1.25x` | Tensión simultánea de demanda viral y luz cara. |

- Rango garantizado del sistema: **electricidad `0.50x–2.20x`** (impacto fuerte), **hardware `0.78x–1.20x`** (impacto moderado/táctico).

---

## 4. Sistema de Contratos de Clientes y SLAs (`src/data/contracts.ts`)

### 4.1 Arquetipos de Clientes (4 Perfiles + Contrato Base de Supervivencia)
| Arquetipo | IDs Semilla | Demanda Adicional | Perfil de Carga | SLA Objetivo | Duración | Pago / tick | Bono Final | Multa Incumplimiento | Rep | Era Mín. |
| :--- | :--- | ---: | :--- | :-: | :-: | ---: | ---: | ---: | :-: | :-: |
| **Base SMB** | `ctr_starter_smb` | `+15 RPS` | Estable (auto-renovable, sin coste de cancelar) | `85.0%` | Continuo | `$4.20/t` | `$0` | `$0` | `0` | Era 1 |
| **Startup** | `ctr_patatacloud`, `ctr_nubelocal`, `ctr_kebabdelivery` | `+30–45 RPS` | Variable suave (`±15%`) | `92.0%` | `180 t` | `$3.20–$4.40/t` | `$240` | `-$120` | `+3 / -3` | Era 1 |
| **E-commerce** | `ctr_zapaflash`, `ctr_bazarcuantico`, `ctr_entradasya` | `+60–90 RPS` | **Picos programados `1.75x` durante `15t` cada `60t`** | `96.0%` | `240 t` | `$6.80–$9.20/t` | `$550` | `-$320` | `+5 / -6` | Era 1 |
| **Fintech** | `ctr_bancabit`, `ctr_nominazero`, `ctr_criptopago` | `+95–140 RPS` | Constante de misión crítica | **`99.5%–99.9%`** | `300 t` | `$13.50–$18.50/t` | `$1,400` | `-$750` | `+9 / -12` | Era 1 (Rep >= 60) |
| **Enterprise / Stream** | `ctr_streamflix`, `ctr_nubeestado`, `ctr_bolsaiberica` | `+180–280 RPS` | Alta carga sostenida + picos `1.4x` | `99.0%` | `360 t` | `$24.00–$36.00/t` | `$2,800` | `-$1,400` | `+12 / -15` | Era 2 |

### 4.2 Reglas de Simulación de Contratos
- **Cupo de contratos activos simultáneos** (sin contar `ctr_starter_smb`): Era 1 = `2`, Era 2 = `3`, Era 3 = `4`, Era 4 = `5`.
- **Tablero de ofertas (`availableOffers`):** `3` ofertas disponibles, rotan cada `60 ticks` (o al aceptar/rechazar).
- **Cálculo de SLA por contrato:** Cada tick activo acumula `availabilitySum += tickAvailability` y `samples += 1`. `currentSla = availabilitySum / samples`.
  - Si durante el contrato el `currentSla` tras `>= 30 ticks` cae por debajo de `targetSla - 0.10`, el cliente cancela por **incumplimiento grave** (cobra `breachPenalty` y penaliza reputación).
  - Al llegar `remainingTicks === 0`: si `currentSla >= targetSla` → paga `completionBonus` + reputación positiva; si no → aplica `breachPenalty` + reputación negativa.
- **Acciones del motor (`GameAction`):** `ACCEPT_CONTRACT { offerId }`, `DECLINE_CONTRACT { offerId }`, `TERMINATE_CONTRACT { contractId }` (cobra 50% de `breachPenalty` como cláusula de rescisión).

---

## 5. Progresión Continua de Eras y Esquema `GameState` (`v7`)

### 5.1 Capacidades por `roomTier` / Era
| `roomTier` / Era | Nombre CPD | Armarios 5U | Slots A/C Pared | Torres Suelo | SAIs Suelo | Contratos Activos | Hito de Desbloqueo |
| :-: | :--- | :-: | :-: | :-: | :-: | :-: | :--- |
| `1` (Era 1) | Sala Bare Metal | `4` | `2` | `4` | `2` | `2` | Inicio de partida |
| `2` (Era 2) | CPD Virtualización Tier-II | `6` | `3` | `4` | `3` | `3` | `tech_hypervisor_type1` + `ADVANCE_ERA` (o `tech_room_expansion_tier2`) |
| `3` (Era 3) | Data Center K8s Tier-III | `8` | `4` | `4` | `4` | `4` | `tech_k8s_orchestration` + `ADVANCE_ERA` |
| `4` (Era 4) | Hyperscale IaC & GitOps | `8` | `4` | `4` | `4` | `5` | Milestone Era 4 (`99.999%` Five Nines) |

- **Fin del bloqueo `era_2_unlocked`:** Al cumplir todos los requisitos de `ERA2_UNLOCK_REQUIREMENT` (`sustainedRps >= 300`, `rollingSla >= 98.5%`, `reputation >= 75`, `budget >= $9,500`, `tech_hypervisor_type1`), el motor marca `eraProgress.canAdvance = true` y mantiene `status = 'running'` (sin congelar `stepTick`). El jugador (o bot) ejecuta `ADVANCE_ERA` para pasar a Era 2 (`roomTier = 2`), recibiendo bonificación de hito y desbloqueando hardware/contratos de Era 2.

### 5.2 Orden Causal Corregido de `stepTick` (Fase 1)
1. Avance de entregas físicas (`pendingDeliveries`) y tareas/burnout del ingeniero (respetando `room.isBreakerTripped`).
2. Rotación de *El Diario del Silicio* (`worldEvents`) y refresco de ofertas de contratos (`contracts`).
3. Cálculo de demanda (orgánica + contratos activos + picos) y embudo de tráfico/cómputo (`traffic.ts`).
4. Termodinámica (`thermal.ts` con `0` heat en `THERMAL_SHUTDOWN`) y PUE actualizado.
5. **Simulación Eléctrica (`power.ts`) ANTES de Incidentes y Economía:** si salta el diferencial en este tick (`overloadTicks === 4`), se ponen servidores en `POWER_OUTAGE` y se anulan los ingresos de tráfico de ese mismo tick (elimina el exploit de cobrar 100% con `$0` luz).
6. Evaluación de incidentes (`incidents.ts`) leyendo `powerOverloadActive` del **tick actual** y aplicando `tech_watchdog_daemon`.
7. Economía, liquidación de ciclo de 60t, evaluación de contratos activos y chequeo de bancarrota.
8. Muestreo de `telemetryHistory` (cada 5 ticks, máx `120` entradas: `{ tick, money, watts, contractedWatts, tempC, sla, servedRps, netIncome }`), progreso de Era y (en Fase 4) evaluación de Logros.

### 5.3 Retrocompatibilidad `deserializeGameState` (`v6 → v7`)
- Saves `v0..v6` se hidratan sin errores: `contracts` inicia con `ctr_starter_smb` activo + 3 ofertas recién generadas con el PRNG; `room.roomTier` se deduce de `currentEra`; `telemetryHistory` inicia en `[]`; si una partida guardada en `v6` estaba congelada en `status: 'era_2_unlocked'`, se reactiva en `status: 'running'` con `currentEra: 2` y `roomTier: 2` para continuar jugando!

---

## 6. Criterios de Aceptación del Soak-Test (Gate 1)

`09-qa-playtest-lead` certificará en Vitest un **soak-test headless de `>= 3.000 ticks`** across `>= 5` semillas verificando 4 perfiles de bot:
1. **Operador Diligente:** Sobrevive 3.000+ ticks, transiciona a Era 2, completa múltiples contratos (Startup, E-commerce, Fintech), alcanza rentabilidad positiva sostenida y cero `NaN`/`Infinity`/desbordamientos de arrays.
2. **Operador Táctico con Overclock:** Demuestra mayor ROI en noticias normales/baratas usando OC T1 vs comprar CapEx prematuro, y mejora margen al apagar OC durante picos `>= 1.9x`.
3. **Operador que Abusa de OC T2 Permanente:** Sufre mayor tasa de fallos PSU/OOM, sobrecostes térmicos/eléctricos en olas de calor y peor estabilidad de SLA que el operador táctico.
4. **Operador Descuidado / Pasivo:** Sufre penalizaciones de SLA/contratos, caída de reputación y/o bancarrota demostrable (el juego castiga la negligencia).

---

## 7. Ciclo 2 · Fase 3 (`CURRENT_SAVE_VERSION: 10 → 11`): Runbooks, Equipo DevOps, Postmortems y Confianza de Clientes

### 7.1 Motor de Runbooks IF-THEN (`src/data/runbooks.ts`, `src/engine/runbooks.ts`)
- 6 reglas declarativas desbloqueables por I+D, todas `defaultEnabled: false` para preservar el balance baseline sin automatización:
  | ID | Condición (IF) | Acción (THEN) | Prerrequisito | Cooldown |
  | :--- | :--- | :--- | :--- | :-: |
  | `rb_temp_ac_turbo` | `tempC >= 30°C` (y apaga `<= 25°C`) | Conmuta A/C Turbo | Inicial (Era 1) | `6t` |
  | `rb_tariff_eco_shield` | Tarifa `>= 1.45x` (y libera `<= 1.15x`) | Modo Eco + `OC 0` | `tech_basic_monitoring` | `10t` |
  | `rb_disk_auto_clean` | Disco `>= 80%` | Limpia `/var/log` sin burnout | `tech_bash_logrotate` | `8t` |
  | `rb_oom_auto_restart` | Incidente OOM abierto | Reinicia worker / resuelve OOM | `tech_watchdog_daemon` | `10t` |
  | `rb_filter_preventive` | Filtro A/C `< 40%` | Limpieza preventiva (`$8`) | `tech_basic_monitoring` | `12t` |
  | `rb_surge_rate_limit` | Descarte `>= 15%` RPS | Activa Rate Limiting | `tech_gigabit_networking` | `15t` |

### 7.2 Equipo DevOps y Turnos (`src/data/crew.ts`, `src/engine/crew.ts`)
- Cupos por `roomTier`: Tier 1 → `2`, Tier 2 → `3`, Tier 3 → `4`, Tier 4 → `4`.
- Salario reducido al `50%` en turno `rest`. Descanso automático breve al llegar `fatigue >= 100` (cero *lockout* destructivo).
  | Role ID | Nombre | Era | CapEx | Salario / t | Especialidad |
  | :--- | :--- | :-: | ---: | ---: | :--- |
  | `junior_ops` | Alex "Ctrl+C" Vega | `1` | `$280` | `$0.45` | Auto-instala entregas en puerta (`3t`) y limpia filtros `< 65%` |
  | `sre_oncall` | Nadia "Five-Nines" K. | `1` | `$480` | `$0.85` | Rearma cuadro eléctrico (`4t`) y resuelve L1 (`4t`) |
  | `thermal_hw_eng` | Rafa "Noctua" Morales | `1` | `$420` | `$0.70` | `+12%` refrigeración pasiva, `-20%` desgaste filtros y repara PSU/fallos térmicos (`6t`) |
  | `cloud_architect` | Sofía "Terraform" Lin | `2` | `$650` | `$1.05` | `+50%` velocidad I+D (`+1t` cada `2t`) y `-15%` penalizaciones SLA |

### 7.3 Postmortems Blameless y Confianza de Clientes (`src/data/postmortems.ts`, `src/engine/postmortems.ts`)
- **Postmortem Blameless** tras incidentes graves o recuperación de apagón (`cooldownTicks: 30`), eligiendo 1 aprendizaje:
  - `hardening`: `+4%` resiliencia permanente (tope `+20%`, reduce probabilidad de incidentes).
  - `research_boost`: `-12t` en I+D activa (o subvención `+$80` si no hay investigación en curso).
  - `client_transparency`: `+3` reputación.
- **Confianza de Clientes (`clientTrust` 0..3):** `+1` nivel al cumplir contrato, `-1` al incumplir; cada nivel aporta **`+8%` payout/tick y `+8%` completionBonus** (hasta `+24%` VIP).

