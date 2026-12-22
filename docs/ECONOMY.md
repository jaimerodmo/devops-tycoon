# Modelo Económico y Balanceo de Sistemas — Era 1 (Bare Metal)

> **Estado:** v1.0 — Especificación matemática verificada y traducida 1:1 a [`src/data/`](../src/data/).  
> **Documentos base:** [`docs/GDD.md`](./GDD.md) · [`docs/TECH_TREE.md`](./TECH_TREE.md)  
> **Principio rector:** Cero constantes mágicas en `src/engine/`. Todas las fórmulas descritas aquí consumen los parámetros exportados por `src/data/economy.ts`, `src/data/hardware.ts`, `src/data/incidents.ts`, `src/data/techTree.ts` y `src/data/eras.ts`.

---

## 1. Unidad de Tiempo y Ritmo de Progresión

La simulación avanza en pasos discretos y deterministas (`advanceTick`).

| Parámetro (`SIMULATION_CONFIG`) | Valor | Unidad | Propósito |
| :--- | :---: | :---: | :--- |
| `tickDurationRealSec` | `1.0` | s/tick | A velocidad `1x`, **1 tick = 1 segundo real**. |
| `speedMultipliers` | `[0, 1, 2, 4]` | x | Controles de UI (`Pause`, `1x`, `2x`, `4x`). |
| `billingCycleTicks` | `60` | ticks | **1 ciclo de facturación = 1 minuto** a `1x` (cierre de SLA, bonos/multas y reputación). |
| `slaRollingWindowTicks` | `60` | ticks | Ventana móvil para calcular `rollingSla`. |
| `sustainedRpsWindowTicks` | `120` | ticks | Ventana móvil (1 ciclo completo de onda de tráfico) para evaluar el hito sostenido de `>= 300 req/s`. |
| `era1TargetDurationMinTicks` | `600` | ticks | Límite inferior del arco objetivo de Era 1 (**10 min** a `1x`). |
| `era1TargetDurationMaxTicks` | `1050` | ticks | Límite superior del arco objetivo de Era 1 (**17.5 min** a `1x` tras el rebalanceo de costes y noticias). |
| `initialRackUnits` | `12` | U | Capacidad física del armario rack inicial. |
| `initialMaxPowerWatts` | `3500` | W | Acometida inicial `3.5 kW Monofásica` (ampliable mediante `UPGRADE_GRID_TIER` a `8 kW`, `18 kW` y `40 kW`). |
| `maxConcurrentResearchEra1` | `1` | slot | Solo 1 investigación activa a la vez en Era 1 (ruta crítica obligatoria: `345 ticks`; con Pasillo Frío/Caliente: `395 ticks`). |

### Duración Objetivo de la Era 1 (Verificada por Simulación)

Con la curva calibrada de tráfico, el rol temprano del Servidor Torre y la nueva escala de precios e I+D (`$2,500 → $9,000 → $25,000+`):
- **Jugador óptimo (apertura Torre / Rack 1U / Logrotate):** desbloquea **Era 2** alrededor de **`920 – 980 ticks` (`15.3 – 16.3 min`)** a velocidad `1x` (o `~3.9 min` a `4x`), sin entrar nunca en descubierto (`minBudget > $0`) y manteniendo `SLA >= 96%`.
- **Jugador bajo presión de incidentes** (coste adicional medio de `~$1.20/tick` en repuestos/averías): desbloquea **Era 2** por debajo de **`1050 ticks` (`17.5 min`)**, frenando la acumulación excesiva de dinero.

---

## 2. Curva de Tráfico (`ERA1_TRAFFIC_CONFIG`)

El tráfico entrante combina cinco componentes: crecimiento orgánico logístico normalizado, modulación por reputación, **multiplicador dinámico de retención por SLA** ($M_{\text{sla}}(t)$), onda rítmica periódica, ruido acotado determinista (PRNG) y picos virales.

### 2.1 Fórmula Exacta

Sea la función logística estándar:

$$L(t) = \frac{1}{1 + e^{-k (t - t_0)}}, \qquad S(t) = \frac{L(t) - L(0)}{1 - L(0)}$$

donde $S(0) = 0$ exactamente y $\lim_{t \to \infty} S(t) = 1$. El tráfico base orgánico modulado por reputación es:

$$R_{\text{base}}(t, \text{rep}) = \Bigl(R_0 + (R_{\text{cap}} - R_0) \cdot S(t)\Bigr) \cdot M_{\text{rep}}^{\text{traffic}}(\text{rep})$$

$$M_{\text{rep}}^{\text{traffic}}(\text{rep}) = 1 + \beta_{\text{rep}} \cdot \frac{\text{rep} - 50}{50}$$

El tráfico efectivo del tick $t$ incorpora el multiplicador dinámico por SLA $M_{\text{sla}}(t) \in [0.25, 1.0]$ (Sección 3.3), la onda sinusoidal de demanda, ruido determinista $\eta(t) \in [-\sigma, +\sigma]$ y el multiplicador de pico viral $M_{\text{spike}}(t)$:

$$\text{incomingRps}(t) = \max\Biggl(R_{\text{floor}},\; R_{\text{base}}(t, \text{rep}) \cdot M_{\text{sla}}(t) \cdot \biggl(1 + A_{\text{cycle}} \sin\Bigl(\frac{2\pi t}{P_{\text{cycle}}}\Bigr)\biggr) \cdot \bigl(1 + \eta(t)\bigr) \cdot M_{\text{spike}}(t)\Biggr)$$

| Parámetro | Símbolo | Valor | Descripción |
| :--- | :---: | :---: | :--- |
| `initialBaseRps` | $R_0$ | `15` req/s | Demanda en $t=0$ con $\text{rep}=50$ y $M_{\text{sla}}=1.0$ (`30%` de carga sobre una torre de `50 req/s` o `18.75%` sobre el 1U inicial). |
| `asymptoticCapRps` | $R_{\text{cap}}$ | `395` req/s | Techo orgánico base de Era 1 a reputación neutra (hasta `~494 req/s` con `rep = 100`, permaneciendo bajo el techo de `600 req/s` del Firewall Edge). |
| `floorRps` | $R_{\text{floor}}$ | `5` req/s | Mínimo absoluto de tráfico entrante (garantiza que siempre haya tráfico evaluable para recuperar SLA). |
| `logisticSlope` | $k$ | `0.006` $\text{tick}^{-1}$ | Pendiente logística suave que evita inanición en minutos 0–2 y muros verticales en minutos 4–6. |
| `logisticMidpointTick` | $t_0$ | `320` ticks | Punto de inflexión (`5.3 min`), coincidiendo con la transición a Red Gigabit. |
| `reputationTrafficSensitivity` | $\beta_{\text{rep}}$ | `0.25` | Rango de `[0.75x .. 1.25x]` según reputación (`0 .. 100`). Actúa como *rubber-banding* suave si el jugador sufre una crisis. |
| `SLA_CONFIG.*TrafficMultiplier` | $M_{\text{sla}}(t)$ | `[0.25 .. 1.00]` | Multiplicador dinámico por SLA (inicia en `1.00`). Un SLA bajo reduce clientes e ingresos; un SLA alto los recupera (Sección 3.3). |
| `cycleAmplitude` | $A_{\text{cycle}}$ | `0.15` | Olas rítmicas de demanda de `±15%`. |
| `cyclePeriodTicks` | $P_{\text{cycle}}$ | `120` ticks | 1 ciclo completo cada 2 minutos (`1x`). |
| `noiseMaxAmplitude` | $\sigma$ | `0.05` | Ruido PRNG acotado de `±5%` por tick. |
| `inc_traffic_spike` | $M_{\text{spike}}$ | `1.8x – 2.5x` | Evento viral ("Efecto Slashdot") durante `35 – 50 ticks`, activo tras `t >= 120` con cooldown de `200 ticks`. |

### 2.2 Hitos de Demanda Esperados (Curva de Referencia)

| Tiempo | Tick | Reputación ref. | $R_{\text{base}}(\text{rep}=50)$ | $R_{\text{base}}(\text{rep})$ | Pico de onda (`+15%`) | Pico viral (`2.0x`) | Hito de infraestructura asociado |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `0 min` | `0` | `50` | `15.0` | `15.0` | `17.3` | — | Arranque seguro (Servidor 1U `80 req/s`, ToR FE `350 req/s`). |
| `1 min` | `60` | `53` | `34.9` | `35.5` | `40.8` | — | Primera rotación de noticia del mundo; llega 1.ª Torre (`$480`, `50 req/s`). |
| `2 min` | `120` | `56` | `60.1` | `61.9` | `71.2` | `123.9` | Se habilitan picos virales; Torres + Overclocking cubren picos sin CapEx de 1U. |
| `3 min` | `180` | `59` | `90.7` | `94.8` | `109.0` | `189.5` | Expansión económica con Torres de suelo (hasta `4× = 200 req/s`) + 1.er A/C. |
| `4 min` | `240` | `62` | `125.8` | `133.4` | `153.4` | `266.8` | Suelo de Torres cerca del límite (`4 baldosas`); prepara transición a **1U/2U** y **Switch Gigabit (`800 req/s`)**. |
| `6 min` | `360` | `68` | `203.2` | `221.4` | `254.7` | `442.9` | Consolidación en Rack 5U; gestión de luz con noticias (`ON/OFF`, Eco y Overclock). |
| `8 min` | `480` | `74` | `274.4` | `307.3` | `353.4` | `614.6` | Cruza `300 req/s`; salto a **Rack 2U Enterprise + 8 kW Trifásica**. |
| `9 min` | `540` | `77` | `303.1` | `344.1` | `395.7` | `688.1` | Media móvil (`120t`) supera `300 req/s` e inicia conteo de `180 ticks`. |
| `14 min` | `840` | `86` | `376.6` | `444.4` | `511.0` | `888.7` | Completa I+D Tier 3 (`$3,800`) y reúne `$9,000` para **Capstone**. |
| `15.5 min` | `930` | `89` | `386.4` | `461.7` | `531.0` | `923.4` | Completa `tech_hypervisor_type1` (`90 ticks`) → **Era 2 desbloqueada**. |

> **Nota sobre la ventana sostenida (`120 ticks`):** Dado que la onda sinusoidal tiene periodo `120 ticks`, evaluar `sustainedRpsThreshold >= 300` sobre la media móvil de `120 ticks` (un periodo exacto) impide que un valle cíclico de `-15%` o el ruido de `-5%` reinicien injustamente una racha de `179 ticks`.

---

## 3. Economía, Ingresos y Sistema de SLA (`ECONOMY_CONFIG` & `SLA_CONFIG`)

### 3.1 Enrutamiento y Capacidad Efectiva por Tick

1. **Techo de red (Switch):**
   $$\text{routedRps} = \min\bigl(\text{incomingRps},\; \text{switchMaxRps}\bigr)$$
   $$\text{networkDroppedRps} = \text{incomingRps} - \text{routedRps}$$

2. **Capacidad efectiva por servidor $i$:**
   $$\text{effectiveRps}_i = \begin{cases} 0 & \text{si } \neg\text{isPoweredOn}_i \\[4pt] \text{nominalRps}_i \cdot M_{\text{oc}}^{\text{rps}}(k_i^{\text{eff}}) \cdot (1 - \text{cpuOverhead}) \cdot F_{\text{ram}, i} \cdot F_{\text{thermal}} \cdot F_{\text{incident}, i} \cdot M_{\text{eco}}^{\text{rps}} & \text{si } \text{isPoweredOn}_i \end{cases}$$
   donde `cpuOverhead = 0.02` si `tech_bash_logrotate` está activo (`0.00` en caso contrario) y $k_i^{\text{eff}} = 0$ si el Modo Eco está activo.

3. **Peticiones servidas y disponibilidad del tick:**
   $$\text{servedRps} = \min\biggl(\text{routedRps},\; \sum_i \text{effectiveRps}_i\biggr), \qquad \text{droppedRps} = \text{incomingRps} - \text{servedRps}$$
   $$\text{tickAvailability} = \begin{cases} \dfrac{\text{servedRps}}{\text{incomingRps}} & \text{si } \text{incomingRps} > 0 \\[6pt] 1.0 & \text{si } \text{incomingRps} = 0 \end{cases}$$

### 3.2 Ingresos y Costes Operativos por Tick

$$\text{M}_{\text{rep}}^{\text{rev}}(\text{rep}) = 1 + 0.30 \cdot \frac{\text{rep} - 50}{50} \in [0.70,\; 1.30]$$

$$\text{tickRevenue} = \Bigl(R_{\text{contract}} \cdot \text{tickAvailability} \cdot M_{\text{sla}}(t) + \text{servedRps} \cdot P_{\text{req}}\Bigr) \cdot M_{\text{rep}}^{\text{rev}}(\text{rep})$$

$$\text{tickOpex} = \sum_{j \in \text{hardware}} \text{maintenanceCostPerTick}_j + C_{\text{grid,fixed}}(\text{tier}) + \left(\frac{P_{\text{grid}}(t)}{1000}\right) \cdot C_{\text{kW}} \cdot M_{\text{event}}^{\text{elec}}(t) \cdot M_{\text{overload}}(t)$$

$$\text{netTickIncome} = \text{tickRevenue} - \text{tickOpex}$$

| Parámetro (`ECONOMY_CONFIG`) | Valor | Calibración Rebalanceada |
| :--- | :---: | :--- |
| `initialBudget` | `$1,000` | Permite comprar una **Torre (`$480`)** de inmediato o ahorrar para un **Rack 1U (`$1,400`)**. |
| `baseContractRevenuePerTick` ($R_{\text{contract}}$) | `$3.50` / tick | Cuota fija de contrato SLA proporcional a `tickAvailability * M_sla(t)`. Sostiene el arranque temprano y se contrae orgánicamente ante caídas de SLA. |
| `revenuePerRequest` ($P_{\text{req}}$) | **`$0.136`** / req·tick | **`-20%` respecto a `$0.17`**: frena la acumulación excesiva de dinero en mid/late Era 1 y obliga a optimizar CAPEX, overclocking y noticias. |
| `electricityCostPerKwTick` ($C_{\text{kW}}$) | **`$5.00`** / kW·tick | Calibrado para que overclockear con luz normal (`1.0x`) o barata (`0.50x–0.65x`) sea mucho más barato que comprar un servidor nuevo, volviéndose punitivo cuando una noticia dispara la luz (`1.80x–2.20x`) o el PUE sube (`1.50`). |
| `salvageRefundRate` | `40%` (`0.40`) | Reembolso al desmontar hardware obsoleto sobre el coste base de catálogo. |
| `overdraftLimit` | `-$500` | Límite de deuda operativa; excederlo `30 ticks` consecutivos dispara **Bancarrota** (única condición de Game Over). |

**Verificación en $t = 0$ — Arranque con `ERA1_RACK_INITIAL_SETUP` ($M_{\text{sla}}(0) = 1.0$, Noticia inicial `evt_quiet_day` `1.0x`, PUE `1.15` a `22 °C`):**
- Zona de entrada: `1× hw_firewall_edge` (`0U`, `600 req/s` techo perimetral).
- Espacio en Armario #1 (`5U`): bahía superior ToR `1/1U` (`hw_switch_basic`) + bahías inferiores `1/4U` (`hw_rack_1u`) = **`2U / 5U`** (`3U` libres inmediatos).
- Potencia IT en `t = 0` (`15 req/s`, carga CPU `18.75%`): `25 W` (Armario 5U) + `50 W` (`hw_firewall_edge`) + `62.5 W` (`hw_rack_1u` dinámico: `40 + 120 * 0.1875`) + `35 W` (`hw_switch_basic`) = **`172.5 W`** → con **PUE `1.15`** = **`198.4 W`**.
- Ingreso bruto: `($3.50 * 1.0 * 1.0 + 15 * $0.136) * 1.0 = $5.54 / tick` (`$332.4 / min`).
- OPEX: `$1.15` (mantenimiento: `0.25 + 0.15 + 0.10 + 0.65`) + `$0.15` (fijo acometida `3.5 kW`) + `$0.992` (electricidad variable `0.1984 kW * $5.00 * 1.0x`) = **`$2.292 / tick`**.
- **Flujo neto inicial:** **`+$3.25 / tick`** (`+$195 / min`) y calor en `t = 0` de `3.78 heatUnits <= 4.5` (`22.0 °C` Óptimo).

### 3.3B Sistema Eléctrico Estratégico y Eventos del Mundo / Noticias (`WORLD_EVENTS` & `POWER_CONFIG`)

1. **Consumo proporcional al % de uso e Encendido/Apagado (`TOGGLE_SERVER_POWER`, cooldown `2 ticks`):**
   - Si `isPoweredOn === false`: el servidor consume **`0 W`**, aporta **`0 RPS`**, genera `0` calor y **no dispara nuevos incidentes** mientras permanezca apagado; el tráfico entrante se redistribuye entre los servidores encendidos.
   - Si `isPoweredOn === true`: sus vatios efectivos máximos son $P_{\text{effMax}, i} = P_{\text{peak}, i} \cdot M_{\text{oc}}^{\text{power}}(k_i^{\text{eff}}) \cdot M_{\text{eco}, i}$, y su consumo real escala linealmente desde un reposo del **25%** ($P_{\text{idle}, i} = 0.25 \cdot P_{\text{effMax}, i}$) hasta el **100%** según su ratio de carga real (`assignedRps / effectiveMaxRps`):
     $$P_{\text{srv}, i}(t) = P_{\text{idle}, i} + \bigl(P_{\text{effMax}, i} - P_{\text{idle}, i}\bigr) \cdot \text{cpuLoad}_i(t)$$
   - Cuando el **Modo Eco** está activo (global en sala o por armario `rackId`), $M_{\text{eco}} = 0.70$ (**`-30%` consumo eléctrico**), la capacidad máxima se limita a `0.75x` (**`-25%` RPS máximos**) y **el overclocking queda suspendido** ($k_i^{\text{eff}} = 0$).

2. **Infraprovisionamiento eléctrico (`installedMaxWatts` y `overprovisionRatio`):**
   - Está permitido comprar e instalar equipos aunque `installedMaxWatts` supere la acometida contratada (`contractedGridWatts`, i.e., `overprovisionRatio > 1.0`), evaluando la sobrecarga únicamente frente a los vatios reales consumidos en cada tick ($P_{\text{total}}(t) > P_{\text{grid,max}}$).
   $$\text{overprovisionRatio} = \frac{\text{installedMaxWatts}}{\text{contractedGridWatts}}$$

3. **Overclocking con rendimiento lineal y consumo no lineal (`SET_SERVER_OVERCLOCK`):**

| Tier (`overclockTier`) | Perfil | RPS (`rpsMultiplier`) | Vatios (`powerMultiplier`) | Calor (`heatMultiplier`) | Riesgo Incidente (`incidentRiskMultiplier`) |
| :---: | :--- | :---: | :---: | :---: | :---: |
| **`0`** | **Stock** (por defecto) | `1.00x` | `1.00x` | `1.00x` | `1.00x` (`+0%`) |
| **`1`** | **OC +20%** | `1.20x` (`+20%` lineal) | `1.45x` (`+45%` no lineal) | `1.30x` (`+30%`) | `1.15x` (`+15%` relativo) |
| **`2`** | **OC Extremo +40%** | `1.40x` (`+40%` lineal) | `2.10x` (`+110%` no lineal) | `1.75x` (`+75%`) | `1.35x` (`+35%` relativo) |

4. **PUE térmico dinámico (acoplamiento Temperatura → Vatios):**
   $$\text{PUE}(T) = \begin{cases} 1.15 & \text{si } T \le 24\,^\circ\text{C} \\ 1.15 + 0.35 \cdot \dfrac{T - 24}{10} & \text{si } 24\,^\circ\text{C} < T < 34\,^\circ\text{C} \\ 1.50 & \text{si } T \ge 34\,^\circ\text{C} \end{cases}$$
   $$P_{\text{total}}(t) = P_{\text{IT+Cooling}}(t) \cdot \text{PUE}(T_t)$$

| Equipo (`ID`) | Montaje (`U`) | $P_{\text{idle}}$ (`W`) | $P_{\text{peak}}$ (`W`) | `W / RPS` (Pico) | Factura Elec. Pico Base (`$/tick` @ `1.0x`) | Factura Elec. Pico Base (`$/ciclo 60t`) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **`hw_rack_cabinet_5u`** (Armario 5U) | Suelo (`1U ToR + 4U`) | `25 W` | `25 W` | — (`0 req/s`) | `$0.1250` | `$7.50` |
| **`hw_tower_recycled`** (Torre) | Suelo (`0U`, máx. `4`) | `18.75 W` (`25%`) | **`75 W`** | **`1.50 W/RPS`** | `$0.3750` | `$22.50` |
| **`hw_rack_1u`** (Servidor 1U) | Rack Payload (`1U`) | `40 W` (`25%`) | `160 W` | `2.00 W/RPS` | `$0.8000` | `$48.00` |
| **`hw_rack_2u_ent`** (Servidor 2U) | Rack Payload (`2U`) | `65 W` (`25%`) | `260 W` | **`1.30 W/RPS`** (`-35.0%`) | `$1.3000` | `$78.00` |
| **`hw_firewall_edge`** (Firewall Perimetral) | Entrada (`0U`) | `30 W` | `50 W` | `0.08 W/RPS` | `$0.2500` | `$15.00` |
| **`hw_switch_basic`** (Switch ToR FE) | Rack ToR (`1U`) | `20 W` | `35 W` | `0.10 W/RPS` (`350 req/s`) | `$0.1750` | `$10.50` |
| **`hw_switch_gigabit`** (Switch ToR GbE) | Rack ToR (`1U`) | `35 W` | `65 W` | `0.08 W/RPS` (`800 req/s`) | `$0.3250` | `$19.50` |
| **`hw_cooling_ac_basic`** (A/C Split) | Pared (`0U`) | `180 W` | `450 W` (`382.5 W` Hot/Cold) | — | `$2.2500` | `$135.00` |
| **`hw_ups_basic`** (SAI de Rack 2000VA) | Rack Payload (`2U`) | `25 W` | `40 W` (`1,000 Wh` / `2,000 W` desc.) | — | `$0.2000` | `$12.00` |
| **`hw_ups_floor`** (SAI de Suelo 4000VA) | Zona Energía (`0U`) | `45 W` | `75 W` (`3,000 Wh` / `4,000 W` desc.) | — | `$0.3750` | `$22.50` |

5. **SAIs (UPS) como baterías activas de *Peak Shaving* y microcortes (`upsWhPerWattTick = 1/60`):**
   - `hw_ups_basic` (`2U`): **`1,000 Wh`**, descarga máx. **`2,000 W`** (`30 ticks` a plena descarga), recarga máx. **`600 W`**.
   - `hw_ups_floor` (`0U`, Zona Energía): **`3,000 Wh`**, descarga máx. **`4,000 W`** (`45 ticks` a plena descarga), recarga máx. **`1,200 W`**.
   - Si $P_{\text{total}} > P_{\text{grid,max}}$ (sobrecarga) o durante un **microcorte eléctrico** ($P_{\text{grid,avail}} = 0$), los SAIs descargan automáticamente su batería para cubrir el déficit y evitar el apagón. Cuando $P_{\text{total}} < P_{\text{grid,max}}$, se recargan gradualmente respetando el margen disponible de la acometida.

6. **Sobrecarga y Salto de Plomos (*Breaker Trip*):**
   - Si $P_{\text{total}} > P_{\text{grid,max}}$ (evaluado sobre vatios reales consumidos, nunca sobre `installedMaxWatts`) y las baterías SAI no cubren el exceso (o se agotan), se activa el recargo `overloadTariffMultiplier = 1.5x`, el riesgo `overloadPsuFailureMultiplier = 2.5x` y una cuenta atrás de **`4 ticks`** (`breakerTripDelayTicks = 4`).
   - Al agotarse, salta el cuadro (`isBreakerTripped = true`): los servidores pasan a `POWER_OUTAGE` (`0 RPS`, caída de SLA) hasta reducir carga / activar Modo Eco / apagar servidores / ampliar acometida y pulsar **`RESET_BREAKER`**.

7. **Acometidas contratables (`UPGRADE_GRID_TIER` / `GRID_TIERS`):**

| Tier (`GridTierId`) | Acometida | Potencia Contratada (`W`) | Coste Upgrade (`$`) | Coste Fijo (`$/tick`) |
| :--- | :--- | :---: | :---: | :---: |
| `grid_tier_1_mono` | **3.5 kW Monofásica** (inicial) | `3,500 W` | `$0` | `$0.15` |
| `grid_tier_2_tri` | **8 kW Trifásica** | `8,000 W` | `$1,500` | `$0.75` |
| `grid_tier_3_dedicated` | **18 kW Línea Dedicada** | `18,000 W` | `$4,200` | `$1.85` |
| `grid_tier_4_transformer` | **40 kW Transformador** | `40,000 W` | `$10,500` | `$4.20` |

8. **Sistema de Eventos del Mundo / Noticias (`WORLD_EVENTS` en `src/data/worldEvents.ts`):**
   - Sustituye el antiguo ciclo fijo horario por un evento activo `activeWorldEvent` que dura entre **`45` y `75` ticks** (determinado por PRNG). Al expirar, se archiva en `worldEventHistory` (últimos `10`) y se sortea un nuevo titular evitando repetir el mismo evento dos veces seguidas.
   - Cada noticia modifica el coste eléctrico por vatio/tick (`electricityMultiplier`) y los precios de compra de hardware/armarios en la tienda (`hardwarePriceMultiplier`, aplicado mediante `round(purchaseCost * hardwarePriceMultiplier)`).

| ID (`WorldEventId`) | Titular Satírico (`headline`) | Luz (`electricityMultiplier`) | Tienda (`hardwarePriceMultiplier`) |
| :--- | :--- | :---: | :---: |
| `evt_oil_roundabout` | ¡Hallan petróleo bajo una rotonda! El crudo se desploma | **`0.60x`** | `0.95x` |
| `evt_record_rainfall` | Lluvias récord llenan los embalses hasta los topes | **`0.65x`** | `1.00x` |
| `evt_intern_cold_fusion` | Un becario conecta una placa solar al revés y logra fusión fría | **`0.50x`** | `1.05x` |
| `evt_extreme_heatwave` | Ola de calor extrema: hasta las neveras piden aire acondicionado | **`1.95x`** | `1.05x` |
| `evt_churrocoin_mining` | Fiebre por minar 'ChurroCoin' usando freidoras de aire | **`2.20x`** | `1.15x` |
| `evt_goat_substation` | Una cabra muerde el cable principal de la subestación eléctrica | **`1.80x`** | `1.00x` |
| `evt_ai_bubble_pop` | Pincha la burbuja de la IA: liquidan servidores a precio de saldo | `0.85x` | **`0.80x`** |
| `evt_cargo_ship_drift` | Un portacontenedores hace un trompo y atasca el canal comercial | `1.10x` | **`1.18x`** |
| `evt_microwave_recycle` | Descubren que reciclar microondas viejos abarata las placas base | `1.00x` | **`0.85x`** |
| `evt_rack_screw_fire` | Incendio en la única fábrica mundial de tornillos para rack | `1.05x` | **`1.15x`** |
| `evt_quiet_day` | Día sospechosamente tranquilo: no se ha caído ni un solo proveedor | `1.00x` | `1.00x` |
| `evt_metaverse_auction` | Subasta concursal del metaverso: liquidan armarios y CPUs sin estrenar | `0.90x` | **`0.82x`** |

### 3.3 Evaluación de SLA, Ciclo de Facturación (`60 ticks`) y Multiplicador Dinámico de Tráfico

En cada tick se actualiza la disponibilidad media móvil:

$$\text{rollingSla}(t) = \frac{1}{W} \sum_{k=0}^{W-1} \text{tickAvailability}(t - k), \qquad W = 60$$

A partir de la banda activa de `rollingSla(t)` se evoluciona cada tick el **multiplicador dinámico de tráfico por SLA** $M_{\text{sla}}(t)$ (que escala tanto `incomingRps` como los contratos base $R_{\text{contract}}$):

$$M_{\text{sla}}(t + 1) = \operatorname{clamp}\Bigl(M_{\text{sla}}(t) + \Delta M_{\text{sla}}\bigl(\text{band}(\text{rollingSla}_t)\bigr),\; M_{\text{sla}}^{\min},\; M_{\text{sla}}^{\max}\Bigr)$$

con $M_{\text{sla}}(0) = 1.00$ (`initialTrafficMultiplier`), suelo $M_{\text{sla}}^{\min} = 0.25$ (`minTrafficMultiplier`) y techo $M_{\text{sla}}^{\max} = 1.00$ (`maxTrafficMultiplier`).

| Franja `rollingSla` | Categoría | Ajuste Económico sobre `cycleRevenue` | Multa Fija | $\Delta\text{Reputación}$ (ciclo) | $\Delta M_{\text{sla}}$ / tick (`/ ciclo`) |
| :--- | :--- | :---: | :---: | :---: | :---: |
| `>= 99.5%` | **SLA Excelente** (`excellent`) | `+15%` bono | `$0` | `+3` | `+0.005` (`+0.30`) |
| `95.0% – 99.49%` | **SLA Cumplido** (`met`) | `0%` | `$0` | `+1` | `+0.002` (`+0.12`) |
| `85.0% – 94.99%` | **Degradación Leve** (`minor_breach`) | `-25%` penalización | `$0` | `-5` | `-0.002` (`-0.12`) |
| `< 85.0%` | **Violación Crítica** (`critical_breach`) | `-50%` penalización | `-$150` | `-15` | `-0.008` (`-0.48`) |

- **Rate Limiting activo durante `inc_traffic_spike`:** reduce la penalización económica de SLA en `40%` (`50%` con `tech_gigabit_networking`) y mitiga la caída de `tickAvailability` durante el pico.
- **Sin Game Over por SLA bajo ni reputación en 0:** la única condición de derrota es la **Bancarrota** (`overdraftTicks >= 30` con `money < -$500`). Un SLA bajo prolongado no termina la partida abruptamente: en su lugar, provoca fuga de clientes ($M_{\text{sla}}$ cae de `1.00` hasta `0.25` en `94 ticks` de violación crítica), desploma los ingresos y aplica multas de ciclo que presionan orgánicamente hacia la bancarrota si el OPEX supera la recaudación.
- **Recuperación garantizada con SLA alto:** al estabilizar la infraestructura y volver a `rollingSla >= 95%`, los clientes regresan gradualmente (`150 ticks` para recuperar de `0.25` a `1.00` en `excellent`, o `375 ticks` en `met`), y la reputación vuelve a subir (`+1` / `+3` por ciclo). Incluso en el peor escenario ($M_{\text{sla}} = 0.25$, $\text{rep} = 0$) sirviendo el mínimo `floorRps = 5 req/s`, el hardware base (1 Torre + 1 Switch, OPEX `$0.68/t`) genera `$1.17/t > $0.68/t`, demostrando que la recuperación siempre es matemáticamente viable si el jugador corrige la avería o ajusta su OPEX.

---

## 4. Termodinámica, Mantenimiento y Recursos de Servidor

### 4.1 Modelo Térmico Acoplado a Vatios IT y Equilibrio de Newton (`THERMAL_CONFIG`)

El calor total generado en la sala por tick escala **directamente con los vatios IT activos** (servidores, switches ToR, Firewall Edge, SAIs y ventilación de armarios) mediante `itWattsToHeatFactor = 0.018` (`18.0 heatUnits / kW` IT):

$$Q_{\text{gen}} = P_{\text{IT, activo}}(t) \cdot 0.018$$

Al vincular el calor a los vatios reales consumidos, tanto la carga dinámica (`40%` en *Idle* → `100%` en pico) como el **Modo Eco (`-30% W`)** reducen proporcionalmente la generación térmica.

Cada unidad de climatización $k$ aporta capacidad efectiva modulada por la tecnología global **Contención de Pasillo Frío** (`hasColdAisleContainment`, `+35%`), su salud de filtros (`filterHealth` $\in [0, 100\%]$ → eficiencia en $[50\%, 100\%]$) y el **Modo Turbo** (`TOGGLE_AC_TURBO`, `+40%` frío a cambio de `+60%` consumo eléctrico):

$$Q_{\text{cool}, k} = C_{\text{nom}, k} \cdot M_{\text{tech}} \cdot (1.35\text{ si Contención}) \cdot \Bigl(0.50 + 0.50 \cdot \frac{\text{filterHealth}_k}{100}\Bigr) \cdot (1.40\text{ si Turbo}) \cdot (1.35\text{ si Boost})$$

$$\Delta T = \Bigl(Q_{\text{gen}} - Q_{\text{passive}} - \sum_k Q_{\text{cool}, k} - k_{\text{env}} \cdot (T_t - T_{\text{amb}})\Bigr) \cdot \alpha_{\text{inertia}}$$

$$T_{t+1} = \max\Bigl(T_{\text{amb}},\; T_t + \Delta T\Bigr)$$

con $T_{\text{amb}} = 22.0^\circ\text{C}$, $Q_{\text{passive}} = 4.5$, $k_{\text{env}} = 0.25\text{ heatUnits}/^\circ\text{C}$ y $\alpha_{\text{inertia}} = 0.06$.

#### Escalado Vertical de Climatización (2 huecos murales en sala)

| Unidad (`HardwareId`) | Capacidad (`heatUnits`) | Escala vs Split | Consumo (`W`) | Ratio Eléctrico (`W/frío`) | Requisito I+D |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **`hw_cooling_ac_basic`** (Split Básico) | `18.0` (`1,000 W` IT) | `1.0x` | `180 – 450 W` | `25.0 W/u` | Inicial |
| **`hw_cooling_crac`** (Unidad CRAC Precisión) | `50.0` (`2,778 W` IT) | **`2.78x`** | `380 – 950 W` | **`19.0 W/u`** (`-24%`) | `tech_crac_precision_cooling` |
| **`hw_cooling_chiller`** (Chiller Industrial) | `108.0` (`6,000 W` IT) | **`6.00x`** | `600 – 1,600 W` | **`14.8 W/u`** (`-41%`) | `tech_chiller_industrial_cooling` |

#### Regímenes Térmicos Calibrados (a 100% carga, filtros 100%)

| Configuración Física | Vatios IT (`W`) | $Q_{\text{gen}}$ | Enfriamiento ($Q_{\text{passive}} + Q_{\text{active}}$) | $T_{\text{eq}}$ | Estado Resultante |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **Inicio:** 1 Rack 5U + 1× 1U + ToR + Edge | `270 W` (`192 W` en `t=0`) | `4.86` (`3.46` en `t=0`) | `4.5` | `23.4 °C` (`22.0 °C` en `t=0`) | **Óptimo** (`1.00x` RPS, `1.0x` desgaste) |
| **1 Rack lleno 1U** (`4× 1U + ToR GbE + Edge`) sin A/C | `780 W` | `14.04` | `4.5` | `60.2 °C` | **Apagado Térmico** (`>= 45 °C`) |
| **1 Rack lleno 1U + 1× A/C Split Básico** | `780 W` | `14.04` | `22.5` (`4.5 + 18.0`) | **`22.0 °C`** | **Óptimo (`21–23 °C`)** |
| **3 Racks estándar Era 1 + 2× A/C Split Básico** | `2,240 W` | `40.32` | `40.5` (`4.5 + 36.0`) | **`22.0 °C`** | **Óptimo** (cómodo `< 28 °C`) |
| **4 Racks Era 1 + 2× Split + Contención (+35%)** | `2,970 W` | `53.46` | `53.1` (`4.5 + 48.6`) | **`23.4 °C`** | **Óptimo** (sin Contención: `73.8 °C`) |

| Franja `roomTempC` | Estado | $F_{\text{thermal}}$ | Multiplicador Desgaste ($M_{\text{wear}}$) | Histéresis / Efecto |
| :--- | :--- | :---: | :---: | :--- |
| `< 28.0 °C` | `optimal` | `1.00` | `1.0x` | Operación nominal. |
| `28.0 – 35.99 °C` | `warm` | `0.85` | `1.5x` | Aviso preventivo; desgaste de PSU `+50%`. |
| `36.0 – 44.99 °C` | `throttling` | `0.55` | `3.0x` | Puede disparar `inc_overheating` (`p = 0.025/tick`; pasa a `OFFLINE_FAULT` si `temp >= 40.0 °C`). |
| `>= 45.0 °C` | `shutdown` | `0.00` | `5.0x` | Apagado térmico garantizado hasta enfriar por debajo de **`38.0 °C`** (`shutdownRecoveryTempC`). |

### 4.2 Acoplamiento Térmico y Probabilidad de Fallo de Hardware

Para incidentes estocásticos sensibles al desgaste (`inc_psu_burnout`), la probabilidad efectiva por tick en el servidor $i$ es:

$$p_{\text{psu}, i}(t) = \min\Bigl(1,\; p_{\text{base}} \cdot M_{\text{fail}, i} \cdot M_{\text{wear}}(T_t) \cdot M_{\text{ups}}\Bigr)$$

donde $p_{\text{base}} = 0.0004$, $M_{\text{fail}, i} \in \{1.4\text{ (Torre)},\; 1.0\text{ (1U)},\; 0.65\text{ (2U Ent)}\}$ y $M_{\text{ups}} = 0.30$ si hay un `hw_ups_basic` online (`1.0` sin UPS).
- **Sin UPS a `22 °C`:** 1 Rack 1U falla cada `~2,500 ticks` (`41.7 min`); a `38 °C` (`3.0x` desgaste), falla cada `~833 ticks` (`13.9 min`).
- **Con UPS a `22 °C`:** 1 Rack 2U Enterprise tiene $p = 0.000078/\text{tick}$ (MTBF `~12,820 ticks`).
- **Cooldown global de incidentes (`INCIDENT_CONFIG`):** tras resolver cualquier fallo de servidor/sala/red, se activa un cooldown global mínimo de **`50 ticks`** sin nuevos fallos. Un fix incorrecto suma **`+5%` de estrés**, mientras que un fix correcto alivia **`-4%` de estrés**.

### 4.3 Disco (`/var/log`) y Memoria RAM (`COMPUTE_RESOURCE_CONFIG`)

1. **Crecimiento de logs en disco:**
   $$\Delta \text{diskGb}_i = \bigl(\text{servedRps}_i + 3.0 \cdot \text{dropped503}_i\bigr) \cdot 0.035\;\text{GB/req}$$
   > **Calibración respecto al GDD semilla:** La semilla `0.002 GB/req` del GDD tardaba `2,400 ticks` (`40 min`) en llenar la torre inicial de `120 GB`, dejando muertos `inc_disk_full_logs` y `tech_bash_logrotate` durante toda la Era 1. Al calibrar a **`0.035 GB/req`** con `25%` de uso base de SO, la torre inicial alcanza la alerta de `85%` en `~103 ticks` (`1.7 min`) y `100%` en `~129 ticks` (`2.1 min`), haciendo que `logrotate` resuelva un dolor operativo inmediato y medible. Al dispararse `DISK_FULL`, el servidor queda encendido y degradado al `40%` de RPS (`effectiveRpsMultiplier = 0.4`).

2. **Uso de RAM y Fuga de Memoria (`inc_memory_leak_hang`):**
   $$\text{ramUsedRatio}_i(t) = \min\Bigl(1,\; 0.20 + 0.55 \cdot \text{cpuLoad}_i + \text{memoryLeakRatio}_i(t)\Bigr)$$
   Tras superar `uptime > 150 ticks`, la fuga acumula `+0.0018 / tick` (`+0.18%/tick`). Al cruzar `90%` (`ramSwapThresholdRatio`), el servidor sufre *swapping* (`-50%` RPS) y riesgo de incidente OOM (`p = 0.004/tick`), disparándose de forma determinista al `100%` (`inc_memory_leak_hang`, degradado al `40%` / intermitente).

---

## 5. Estrés y Burnout del Ingeniero (`BURNOUT_CONFIG`)

### 5.1 Acumulación y Recuperación

1. **Al ejecutar una acción manual $a$ en el tick $t$:**
   $$\text{cost}_{\text{eff}}(a) = \bigl(\text{burnoutCost}_a - \text{techReduction}_a\bigr) \cdot \begin{cases} 1.25 & \text{si } t - t_{\text{prevAction}} \le 10 \\ 1.00 & \text{en caso contrario} \end{cases}$$
   $$\text{burnout}_{t+1} = \min\bigl(100,\; \text{burnout}_t + \text{cost}_{\text{eff}}(a)\bigr)$$

2. **Recuperación pasiva (cuando lleva $\ge 5$ ticks sin acciones manuales):**
   $$\text{burnout}_{t+1} = \max\bigl(0,\; \text{burnout}_t - 0.5\bigr)$$

3. **Acción activa "Micro-descanso / Café":** bloquea acciones manuales durante `10 ticks`, reduce `-25` de burnout y tiene cooldown de `45 ticks` (tasa neta efectiva de recuperación adicional de hasta `-0.45 / tick` sostenido si se usa óptimamente).

### 5.2 Franjas de Fatiga y Presupuesto Operativo

| Franja `burnout` | Estado | Multiplicador Duración | Prob. Error Humano | Efecto en Simulación |
| :---: | :--- | :---: | :---: | :--- |
| `0 – 49` | `fresh` | `1.00x` | `0%` | Operación óptima. |
| `50 – 79` | `fatigued` | `1.40x` | `8%` | Reparaciones `40%` más lentas; prob. de cable suelto sube `1.5x`. |
| `80 – 99` | `critical` | `2.00x` | `20%` | Reparaciones el doble de lentas; alto riesgo de reintento. |
| `100` | `lockout` | Bloqueado | — | Incapacitado `20 ticks`; **pausa la investigación activa**; al recuperarse vuelve a `60`. |

**Análisis de presupuesto de burnout (por qué automatizar es obligatorio):**
- Capacidad de disipación pasiva pura (sin pausas de café): `~25 – 27.5 burnout / min`.
- Con 1–2 servidores (minutos 0–3): `~1` purga de logs (`+8`) + `1` instalación (`+6`) por minuto = `~14 burnout / min` → manejable manualmente.
- Con 5–6 servidores sin automatización (minutos 7–11): `~2.5` purgas de logs (`+20`), `~1` reboot OOM (`+6`), `~0.5` PSU (`+8`) y cables (`+8`) = `~42+ burnout / min` (más recargo combo `1.25x` → `~52/min`), superando la recuperación pasiva y forzando espiral hacia `lockout` si no se investigan `tech_bash_logrotate`, `tech_cable_management`, `hw_ups_basic` y `tech_watchdog_daemon`.

---

## 6. Análisis de ROI y Payback Time (Hardware de Era 1)

Evaluado en condiciones nominales neutras (`reputation = 50`, `revenuePerRequest = $0.136`, `electricity = $5.00 / kW·tick` con noticia `1.0x`, PUE `1.0x` base sin bono SLA de `+15%`).

### 6.1 Hardware de Cómputo (Ingresos Directos)

| Hardware | Coste (`$`) | Entrega + Montaje | OPEX (`$/t`) | Neto `100%` (`$/t`) | Payback `100%` (Puro / Total) | Neto `75%` (`$/t`) | Payback `75%` (Puro / Total) | `$/RPS` | `OPEX/RPS` | `W/RPS` | `Heat/RPS` | Rol Táctico |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **`hw_tower_recycled`** (`50 req/s`, `0U` suelo máx. `4`) | **`$480`** | `16 t` | `$0.725` | `$6.075` | **`79.0 t`** / `95.0 t` | `$4.375` | `109.7 t` / `125.7 t` | **`$9.60`** | `$0.0145` | **`1.50`** | `0.027` | **Mejor ROI inicial y bajo consumo (`75 W`)** sin armario ni Switch ToR. Limitada por **4 baldosas de suelo (`200 RPS` máx.)** y disco de `120 GB`. |
| **`hw_rack_1u`** (`80 req/s`, `1U`) | **`$1,400`** | `39 t` | `$1.450` | `$9.430` | `148.5 t` / `187.5 t` | `$6.710` | `208.6 t` / `247.6 t` | `$17.50` | `$0.0181` | `2.00` | `0.036` | **Escalado de densidad en Rack 5U (`1U`)** cuando se agotan las 4 baldosas de Torre (hasta `4× 1U = 320 RPS` en 1 baldosa de armario). |
| **`hw_rack_2u_ent`** (`200 req/s`, `2U`) | **`$3,000`** | `64 t` | `$2.650` | `$24.550` | `122.2 t` / `186.2 t` | `$17.750` | `169.0 t` / `233.0 t` | `$15.00` | **`$0.0133`** | **`1.30`** | **`0.023`** | **Escala final de Era 1 y base de Era 2**. Mejor eficiencia en todo eje (`-35%` W/RPS vs 1U) y `0.65x` fallos, tras `tech_enterprise_hardware` (`$3,800`). |

### 6.2 Hardware de Soporte (Red, Climatización y Energía — ROI por Capacidad Desbloqueada / Pérdida Evitada)

| Hardware | Coste (`$`) | Entrega + Montaje | OPEX (`$/t`) | Mecanismo de Retorno | Payback Estimado | Rol Táctico |
| :--- | :---: | :---: | :---: | :--- | :---: | :--- |
| **`hw_rack_cabinet_5u`** (`5U`: `1U ToR + 4U`) | `$850` | `19 t` | `$0.375` | Habilita `1U` superior reservada para Switch ToR + `4U` inferiores para servidores `1U`/`2U` o SAI `2U` en 1 baldosa de suelo. | Incluido #1; #2 se amortiza al consolidar >200 RPS | Estructura obligatoria para escalar servidores `1U`/`2U` en el suelo técnico. |
| **`hw_firewall_edge`** (`600 req/s`, `0U`) | `$950` | `19 t` | `$0.400` | Gestiona el tráfico entrante global de Internet, aplica Rate Limiting y filtra `-20%` incidentes de red sin consumir Us. | Incluido en `t=0` | Frontera de red del CPD; protege toda la sala frente a picos y fallos de enlace. |
| **`hw_switch_basic`** (ToR FE `350 req/s`, `1U`) | `$500` | `14 t` | `$0.275` | Incluido en Armario #1 (`1U ToR`). Soporta hasta `4× hw_rack_1u` (`320 req/s`) sin cuello de botella. Salvage: `+$200`. | Incluido en `t=0` | Switch ToR de arranque hasta `350 req/s` por armario. |
| **`hw_switch_gigabit`** (ToR GbE `800 req/s`, `1U`) | `$1,600` (`$1,400` neto tras salvage) | `29 t` | `$0.625` (`+$0.350` delta) | Desbloquea tráfico `> 350 req/s` en su armario (imprescindible para racks `2U Enterprise` de `400+ req/s` o mejoras) y reduce `-35%` fallos de enlace. | **`~150 t` puro** (`179 t` total) | Mejora clave para racks de alta densidad (`2× 2U Enterprise = 400 req/s` o mejoras avanzadas). |
| **`hw_cooling_ac_basic`** (`-18.0 heat`, `0U`) | `$1,200` | `34 t` | `$2.700` (`$2.363` con Hot/Cold) | Evita degradación térmica (`-15%` en *Warm*, `-45%` en *Throttling*), `1.5x–3.0x` desgaste PSU y mantiene el **PUE en `1.15`** frente a `1.50`. | **`60 – 250 t` puro** (según carga) | Imprescindible al superar `400 W` IT; vigila sus `450 W` en el circuito eléctrico. |
| **`hw_ups_basic`** (SAI Rack `2000 VA`, `2U`) | `$1,050` | `24 t` | `$0.450` | Batería activa de **`1,000 Wh` / `2,000 W`** para *Peak Shaving* y microcortes; reduce `-70%` `inc_psu_burnout`. | **`~200 – 280 t`** | Protección eléctrica inicial; ocupa `2U` en el armario hasta migrar a Zona de Energía. |
| **`hw_ups_floor`** (SAI Suelo `4000 VA`, `0U`) | `$1,750` (+ `$1,400` mejora) | `30 t` | `$0.725` | Banco de **`3,000 Wh` / `4,000 W`** en Zona de Energía externa (`0U`), reduce `-80%` fallos PSU y libera `2U` por armario. | **`~180 – 240 t`** | Escalado energético definitivo: máxima autonomía ante picos y microcortes. |

### 6.2B ROI Comparativo: Servidores 1U vs. 2U en Armarios 5U (4U Inferiores de Carga)

La siguiente tabla demuestra por qué **consolidar en servidores 2U (`hw_rack_2u_ent`) resulta más rentable a medio plazo que llenar las `4U` inferiores con servidores 1U (`hw_rack_1u`)**, tanto por armario ocupado (`4U` payload) como a igualdad de capacidad (`400 req/s`):

| Configuración (incluyendo Armarios 5U) | Espacio Payload | Capacidad | CAPEX Total | Potencia Pico | Calor Pico | Factura Elec. (`$/t` pico @ `1.0x`) | OPEX Total (`$/t` pico) | Neto `100%` (`$/t`) | Coste Elec. / `1,000 req` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **1 Armario lleno de 1U:** `1× Armario + 4× 1U` | `4U / 4U` | `320 req/s` | `$6,450` | `665 W` | `11.97` | `$3.325` | `$6.175` | `$37.35` | `$10.39` |
| **1 Armario mixto:** `1× Armario + 1× 2U + 2× 1U` | `4U / 4U` | `360 req/s` | `$6,650` | `605 W` | `10.89` | `$3.025` | `$5.925` | `$43.04` | `$8.40` |
| **1 Armario lleno de 2U:** `1× Armario + 2× 2U` | `4U / 4U` | `400 req/s` | `$6,850` | **`545 W`** | **`9.81`** | **`$2.725`** | **`$5.675`** | **`$48.73`** | **`$6.81` (`-34.5%`)** |
| **Equivalente `400 req/s` en 1U:** `2× Armarios + 5× 1U` | `5U / 8U` | `400 req/s` | `$8,700` | `850 W` | `15.30` | `$4.250` | `$8.000` | `$46.40` | `$10.63` |

**Conclusiones de Break-Even (por qué 2U gana a medio plazo):**
1. **A igualdad de armario (`4U`: `2× 2U` vs `4× 1U`):** `2× 2U` cuesta solo `$400` más de entrada (`$6,850` vs `$6,450`), entrega **`+25%` más tráfico (`+80 req/s`) consumiendo `-120 W` menos** (`-$0.600/t` en factura eléctrica base) y generando `+$11.38/t` de flujo neto adicional. El diferencial de `$400` se amortiza en solo **`35.1 ticks`** a plena carga.
2. **A igualdad de capacidad (`400 req/s`: `1× Armario + 2× 2U` vs `2× Armarios + 5× 1U`):**
   - `1× Armario + 2× 2U` incluso es **`$1,850` más barato en CAPEX de hardware** (`$6,850` vs `$8,700`) y ahorra **`305 W`** (`-$1.525/t` en electricidad base y `-$2.325/t` en OPEX total con PUE `1.0`).
   - Incluso sumando el coste completo de investigar `tech_enterprise_hardware` (`$3,800`), el sobreprecio neto (`$10,650 - $8,700 = +$1,950`) se amortiza en **`~763 ticks`** con PUE `1.15` (y mucho antes durante noticias de electricidad cara `1.8x–2.2x`).

### 6.2C ROI del Overclocking (OpEx Eléctrico) frente a Comprar Hardware Nuevo (CapEx) y Noticias de Luz

Con `electricityCostPerKwTick = $5.00/kW·t` y `revenuePerRequest = $0.136/req·t`, overclockear un `hw_rack_1u` (`$1,400` CapEx, `80 req/s`, `160 W` stock) frente a comprar un segundo `hw_rack_1u` (`$1,400` CapEx + `$1.258/t` OpEx al 40% de carga en `1.0x`/PUE `1.15`):

| Escenario (`hw_rack_1u`, 100% carga) | RPS Extra | Ingreso Extra (`$/t`) | $\Delta W_{\text{IT}}$ | OpEx OC Fusión Fría `0.50x` (PUE `1.15`) | OpEx OC Normal `1.0x` (PUE `1.15`) | OpEx OC en `60t` Normal | OpEx OC ChurroCoin `2.20x` (PUE `1.15`) | OpEx OC ChurroCoin `2.20x` + PUE `1.50` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **OC Tier 1 (`+20%` RPS / `1.45x` W)** | `+16` | `+$2.176/t` | `+72 W` | `+$0.207/t` | `+$0.414/t` | **`$24.84`** (`1.8%` CapEx) | `+$0.911/t` | `+$1.188/t` |
| **OC Tier 2 (`+40%` RPS / `2.10x` W)** | `+32` | `+$4.352/t` | `+176 W` | `+$0.506/t` | `+$1.012/t` | **`$60.72`** (`4.3%` CapEx) | **`+$2.226/t`** | **`+$2.904/t`** |

- **Ventaja táctica con luz normal o barata (`0.50x–1.00x`):** Durante decenas de ticks (60–90+ ticks), el sobrecoste eléctrico acumulado (`$25–$61` por ciclo de 60t) es **entre 23x y 56x más barato** que desembolsar `$1,400` de CapEx en un servidor 1U nuevo (y `$1.012/t` sigue por debajo del `$1.258/t` de mantener un segundo 1U al 40% de carga).
- **Riesgo cuando una noticia dispara la luz (`1.80x–2.20x`) o sube el calor (`PUE 1.50`):** Con *ChurroCoin* (`2.20x`) o *Ola de calor* (`1.95x`), OC Tier 2 salta a **`$2.23–$2.90/t`** (casi duplicando el OpEx de un servidor adicional al 40% y devorando hasta el `67%` del ingreso marginal), además de generar **`1.75x` calor** y **`+35%` riesgo relativo de fallos**, premiando bajar a Stock o activar Eco/apagar nodos sobrantes durante las crisis eléctricas.

### 6.3 Validación Anti-Estrategias Rotas
- **¿Por qué no jugar solo con Torres Recicladas?** Tienen el mejor ratio `RPS/$` (`$9.60/RPS`) y consumo contenido (`75 W`), pero ocupan **baldosas de suelo (máx. `4` en sala = `200 RPS` máximo)**, muy por debajo del umbral sostenido de **`300 RPS`** exigido para Era 2. Son el puente óptimo en minutos 0–5 antes de invertir en Armarios 5U (`1U`/`2U`).
- **¿Por qué no omitir Rack 1U y saltar directo a Rack 2U Enterprise?** `hw_rack_2u_ent` exige una cadena tecnológica mucho más cara (`cable $750 → ups $1,500 + gigabit $1,800 → enterprise $3,800` = **`$7,850` en I+D**) y `155 ticks` de investigación + `64 ticks` de envío/montaje.
- **¿Por qué no ignorar el Tech Tree de Operaciones/SRE?** Sin `logrotate` (`$850`), `cable_management` (`$750`), `ups` y `watchdog` (`$2,000`), el coste combinado de burnout + caídas de SLA impide mantener `rollingSla >= 98.5%` y `reputation >= 75` durante los `180 ticks` sostenidos de `>= 300 req/s`.

---

## 7. Hito de Desbloqueo de Era 2 (`ERA2_UNLOCK_REQUIREMENT`)

Para completar la Era 1 e iniciar **Era 2 (Virtualización)**, deben cumplirse simultáneamente (con escalado de I+D **Tier 1 `$2,500` → Tier 2 `$9,000` → Tier 3 + Capstone `$25,500`**):

| Criterio | Parámetro | Objetivo | Verificación Simulada (Ruta Óptima) |
| :--- | :--- | :---: | :--- |
| Escala sostenida | `sustainedRpsThreshold` / `sustainedTicks` | `>= 300 req/s` (media móvil `120t`) durante `180 ticks` | Cumplido en `t ≈ 715 – 760` |
| Estabilidad SLA | `minRollingSla` | `>= 98.5%` | `99.5% – 100.0%` en cierre |
| Reputación | `minReputation` | `>= 75` | `81 – 87` en cierre |
| Capital de migración | `minBudget` | `>= $9,500` (cubre `$9,000` de Capstone) | Cumplido alrededor de `t ≈ 840 – 890` |
| Investigación Capstone | `requiredTechId` | Completar `tech_hypervisor_type1` (`$9,000`, `90 ticks`) | Completada en **`t ≈ 920 – 980` (`15.3 – 16.3 min`)** |

---

## Sincronización v2.0 Gold Master (`CURRENT_SAVE_VERSION = 12`)

- **Especificación viva completa:** [`docs/studio/02-SYSTEMS-ECONOMY-SPEC.md`](./studio/02-SYSTEMS-ECONOMY-SPEC.md) (§7–§8).
- **Endgame Eras 3–4:** `ERA4_UNLOCK_REQUIREMENT` (`1.200 RPS` sostenidos `240t`, SLA `>= 99.3%`, rep `>= 88`, `$45.000`, `tech_gitops_control_plane`), contratos `ctr_cloudmesh_global`, `ctr_neuronet_inference`, `ctr_hyperscale_llm` y Blueprints IaC (`-10%` coste en lote, `50%` tiempo de entrega).
- **Offline Shift Handover:** tope `8h` (`28.800s` / `480` ticks), eficiencia `0.45..0.70`, progreso I+D `50%` y `0` pérdidas/catástrofes offline.
- **Prestigio (*Nuevo Campus*):** `+10%` ingresos e I+D por campus (máx. `+50%`) y `+$250` presupuesto inicial por campus (máx. `+$2.000`).

