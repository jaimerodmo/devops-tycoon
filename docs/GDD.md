# Game Design Document (GDD) — DevOps Tycoon

> **Versión:** 2.0 **Gold Master** *(Documento base histórico; las especificaciones autoritativas y balanceo vivo residen en [`docs/studio/`](./studio/00-VISION-AND-PILLARS.md), `src/data/*.ts`, `src/engine/` v9, `src/canvas/`, `src/audio/` y `src/ui/`)*  
> **Sistemas Implementados (Fases 0–4):** Simulación pura determinista (`CURRENT_SAVE_VERSION = 9`), consumo proporcional + Overclock no lineal, Contratos SLA (4 arquetipos), progresión continua por Eras (`roomTier 1–4`), *El Diario del Silicio* (16 ediciones + grabados B&N), Onboarding 90s, PixiJS *dirty-flags* + Capas Tácticas (Térmica/Eléctrica), Audio Procedural Web Audio API (`0 KB`) y **12 Logros DevOps**.  
> **Referencias de diseño:** *Factorio* (dolor manual → automatización → nuevo cuello de botella), *Game Dev Tycoon* (progresión por eras y ritmo de hitos), *Mini Metro* (legibilidad instantánea, curvas de demanda crecientes y gestión de crisis bajo presión).

---

## 1. Visión General

**DevOps Tycoon** es un juego 2D de gestión, simulación y estrategia en el que el jugador comienza operando un pequeño cuarto de servidores físicos con presupuesto ajustado y evoluciona su infraestructura hasta operar plataformas *cloud-native* automatizadas con IaC y GitOps.

### 1.1 Pilares de Diseño
1. **Progresión tecnológica realista**: Cada era resuelve los cuellos de botella operativos de la anterior, pero introduce una nueva clase de complejidad y fallos reales de ingeniería.
2. **Simulación *headless* determinista (`src/engine/`)**: Toda la lógica de ticks, tráfico, economía, temperatura, estrés, incidentes y SLA corre en TypeScript puro y determinista (con PRNG con semilla), 100% desacoplada de React y PixiJS.
3. **Arquitectura *Data-Driven* (`src/data/`)**: Todo hardware, incidente, curva de tráfico, parámetro térmico, coste y condición de progresión se define en esquemas JSON/TS externos. **Ningún número de balanceo se hardcodea en el motor.**
4. **Legibilidad táctica 2D + Terminal (`src/canvas/` + `src/ui/`)**: El canvas PixiJS muestra la sala física viva (LEDs, flujo de tráfico, calor, averías), mientras el HUD en React ofrece telemetría de SLA, tienda, inspector de nodos y consola de logs en tiempo real.

### 1.2 Convención Temporal y de Simulación
| Parámetro (`src/data/simulation.json`) | Valor Semilla | Unidad | Descripción |
| :--- | :---: | :---: | :--- |
| `tickDurationRealSec` | `1.0` | s/tick | A velocidad `1x`, 1 tick = 1 segundo de tiempo real. |
| `speedMultipliers` | `[0, 1, 2, 4]` | x | Controles de velocidad en UI (`Pause`, `1x`, `2x`, `4x`); el motor solo ejecuta pasos discretos `advanceTick`. |
| `billingCycleTicks` | `60` | ticks | Ventana de evaluación de SLA, bonos/penalizaciones y resumen económico (1 ciclo = 1 minuto a `1x`). |
| `slaRollingWindowTicks` | `60` | ticks | Ventana deslizante usada para calcular `rollingSla` en tiempo real. |
| `initialBudget` | `1000` | `$` | Presupuesto líquido inicial (alineado con `INITIAL_STATE` en `src/engine/tick.ts`). |
| `initialRackUnits` | `12` (`3 × 4U`) | U | Capacidad total equivalente de 3 armarios 4U estándar (máx. `4` armarios = `16U` en sala Era 1). |
| `rackCabinetCapacityU` | `4` | U | Capacidad útil de cada **Armario Rack 4U** (`hw_rack_cabinet_4u`) colocado en un slot de suelo. |
| `initialMaxPowerWatts` | `3000` | W | Límite de acometida eléctrica inicial del CPD (ampliable a `5000 W` vía Tech Tree). |

> **Nota para el agente de Economía y Balanceo:** Todos los valores numéricos de este documento son **valores semilla coherentes** pensados para definir órdenes de magnitud y relaciones entre sistemas. Deben modelarse como constantes en `src/data/` para facilitar su calibración iterativa mediante simulaciones *headless*.

---

## 2. Vertical Slice — Era 1: Bare Metal (Servidores Físicos)

### 2.1 Fantasía y Situación Inicial
El jugador es el único ingeniero de sistemas en una startup incipiente. Empieza en un cuarto técnico modesto equipado con (**configuración objetivo de armarios `ERA1_RACK_INITIAL_SETUP`**):
- **1 Armario Rack 4U (`hw_rack_cabinet_4u`)** ya instalado en el primer slot de suelo del CPD (`4U` de capacidad total, `0 req/s` propios).
- **1 Servidor Rack 1U Estándar (`hw_rack_1u`, `1U`)** montado dentro del armario y sirviendo tráfico desde el tick 1 (`80 req/s` nominales).
- **1 Switch Fast Ethernet 8p (`hw_switch_basic`, `1U`)** montado en el mismo armario (dejando **`2U` libres inmediatos** para montar dos servidores `1U` o un futuro `2U` antes de necesitar un segundo armario).
- **Presupuesto inicial:** `$1,000` líquidos, **Reputación:** `50/100`, **Burnout:** `0/100`, **Temperatura ambiente:** `22.0 °C`, **Acometida eléctrica:** `3,000 W`.
- **Tráfico inicial:** `15 req/s` base (flujo de caja positivo y temperatura óptima `22.0 °C` desde el tick 1).
- *Nota de transición del motor actual:* Hasta que `03-engine-dev` migre `createInitialState` al modelo multi-armario, el inventario heredado (`ERA1_INITIAL_INVENTORY`: 1 Torre Reciclada + 1 Switch) permanece como referencia retrocompatible.

El jugador siente inmediatamente la fricción física de la era *Bare Metal*: los armarios se llenan rápido (`4U` por armario), cada servidor consume vatios que suben la factura eléctrica y presionan la acometida del CPD, los envíos tardan en llegar, los discos se llenan de logs, la sala se calienta y cada apagafuegos manual desgasta al ingeniero.

---

### 2.2 Core Loop (Bucle Jugable)

```mermaid
flowchart LR
    T["Tráfico Entrante (req/s)<br/>Base + Ciclo + Picos"] --> SW["Switch de Red<br/>(Techo de Ancho de Banda)"]
    SW --> SRV["Servidores Físicos<br/>(CPU / RAM / Disco / Temp)"]
    SRV -->|"Servidas (servedRps)"| REV["Ingresos ($/tick)<br/>+ SLA Estable + Reputación"]
    SRV -->|"Descartadas (droppedRps)"| PEN["Caída de SLA<br/>+ Logs 503 + Penalización"]
    SRV --> HEAT["Calor + Desgaste + Logs"]
    HEAT --> INC["Incidentes Físicos<br/>(Disco, PSU, Calor, Cable, Hang)"]
    INC --> ACT["Acciones Manuales<br/>(+Burnout, Coste Repuestos)"]
    REV --> CAPEX["CAPEX: Hardware y Tech Tree<br/>(Con tiempo de entrega físico)"]
    CAPEX --> SRV
    REV -->|"Hito Era 2"| ERA2["Desbloqueo Era 2:<br/>Virtualización"]
```

#### A. Bucle Segundo a Segundo (Micro-Loop: `1 – 15 ticks`)
1. **Generación de demanda**: Cada tick el motor calcula `incomingRps`:
   $$\text{incomingRps}(t) = \text{baseTraffic}(t) \times \bigl(1 + A_{\text{ciclo}} \cdot \sin(\omega t)\bigr) \times M_{\text{pico}}(t)$$
   donde `baseTraffic` crece orgánicamente en función de la reputación y el tiempo, `A_ciclo` introduce olas rítmicas de demanda (`±15%` cada 120 ticks) y `M_pico` es `1.0` salvo durante eventos de pico viral.
2. **Enrutamiento y cuello de botella de red**: El tráfico pasa primero por el Switch de Red. Si `incomingRps > switchCapacityRps`, el exceso se descarta antes de llegar a los servidores (`networkDroppedRps`).
3. **Distribución y cómputo**: En Era 1 el reparto hacia los servidores online es *round-robin* simple (sin balanceo inteligente por peso). Cada servidor aporta una capacidad efectiva:
   $$\text{effectiveRps}_i = \text{nominalRps}_i \times F_{\text{ram}, i} \times F_{\text{thermal}, i} \times F_{\text{incident}, i}$$
4. **Resultado inmediato del tick**:
   - `servedRps = min(routedRps, sum(effectiveRps_i))`
   - `droppedRps = incomingRps - servedRps`
   - `tickAvailability = incomingRps > 0 ? servedRps / incomingRps : 1.0`
   - Se acreditan ingresos (`servedRps * revenuePerRequest * reputationMultiplier`), se descuentan costes operativos del tick (electricidad + mantenimiento), se acumulan logs en disco, se actualiza la temperatura de la sala y se evalúan disparadores de incidentes.
5. **Reacción táctil**: El jugador detecta un LED amarillo/rojo, un pico de calor o un aviso en la consola de logs, hace clic sobre el equipo afectado (o ejecuta la acción en el inspector/terminal) y lanza la mitigación manual.

#### B. Bucle Minuto a Minuto (Meso-Loop: `60 – 300 ticks`)
1. **Cierre de ciclo de facturación (cada 60 ticks)**:
   - Se evalúa `rollingSla`: si se supera el umbral de excelencia (`>= 99.5%`) se cobra un bono de ingresos y sube la reputación; si cae por debajo del SLA pactado (`< 95%`) se aplican penalizaciones económicas y pérdida de reputación.
   - El crecimiento de reputación atrae más tráfico orgánico, forzando expansión continua.
2. **Planificación de CAPEX con latencia física**:
   - Como el hardware físico **no aparece al instante** (tarda `10 – 60 ticks` en entregarse e instalarse), el jugador debe anticiparse a la saturación y pedir servidores, switches o aire acondicionado *antes* de alcanzar el 90% de utilización.
3. **Ritmo de Estrés / Burnout**:
   - Intervenir manualmente demasiadas veces seguidas dispara el `burnout`, reduciendo la velocidad de reparación e introduciendo riesgo de error humano. El jugador debe dosificar sus acciones, elegir qué incidente priorizar y usar micro-descansos o investigar automatizaciones tempranas (`logrotate`, `watchdog`).

#### C. Bucle a Medio Plazo (Macro-Loop: `10 – 25 minutos` / Arco de la Era 1)
1. **Expansión y densificación**: El jugador sustituye las torres recicladas (ineficientes en espacio `4U` y propensas a fallos) por servidores **Rack 1U** y **2U Enterprise**, incorpora refrigeración activa y añade un UPS para frenar averías eléctricas.
2. **Automatización defensiva (Tech Tree Era 1)**: Invierte ganancias en scripts `cron/logrotate`, gestión de cableado, monitorización preventiva y daemons `watchdog` para sobrevivir a la complejidad creciente.
3. **Techo estructural de Bare Metal**: Al superar los `300+ req/s`, el rack de 12U, el calor acumulado y el tiempo de aprovisionamiento físico vuelven el crecimiento lineal insostenible, motivando la inversión final en el **Hipervisor Tipo 1** para dar el salto a la **Era 2: Virtualización**.

---

### 2.3 Recursos y Métricas Principales

Todos los parámetros siguientes corresponden al archivo objetivo `src/data/balance.json`.

#### 1. Economía (`economy`)
| Parámetro | Valor Semilla | Descripción / Fórmula |
| :--- | :---: | :--- |
| `initialBudget` | `$1,000` | Dinero disponible al iniciar la partida. |
| `revenuePerRequest` | `$0.15` | Ingreso base por cada `req/s` servido en un tick. |
| `reputationRevenueBonusMax` | `+30%` | Multiplicador lineal de tarifa cuando `reputation` pasa de `50` a `100` (`1.0` en `50`, `1.3` en `100`, `0.7` en `0`). |
| `electricityCostPerKwTick` | `$0.50` | Coste por kW consumido cada tick (`totalWatts / 1000 * 0.50`). |
| `hardwareMaintenance` | Por ítem | Suma de `maintenanceCostPerTick` de todo hardware instalado (encendido o en standby; `0` si está desmontado). |
| `overdraftLimit` | `-$500` | Límite máximo de deuda operativa temporal. |
| `bankruptcyGraceTicks` | `30` | Ticks consecutivos permitidos por debajo de `overdraftLimit` antes de **Game Over (Bancarrota)**. |

#### 2. Capacidad de Cómputo, Almacenamiento y Red (`compute`)
Cada servidor físico se modela con 4 dimensiones cuantificables:
- **CPU (`cpuCores`)**: Define el techo base de procesamiento (`rpsPerCore` o `nominalRps` del perfil de hardware).
- **RAM (`ramGb`)**: Soporta la concurrencia y absorbe crecimiento de procesos/fugas de memoria.
  - Uso normal proporcional a carga (`baseRamPct + loadPct * 0.55 + memoryLeakPct`).
  - Si `ramUsedPct >= 90%`: *Swapping* → `ramFactor = 0.50` (`-50%` throughput).
  - Si `ramUsedPct >= 100%`: Dispara incidente `inc_memory_leak_hang` (bloqueo OOM).
- **Disco (`diskGb`)**: Almacena el sistema operativo y los logs acumulados en `/var/log`.
  - Cada petición servida o descartada añade `logGrowthGbPerReq` (`0.002 GB` por `req/s` servido; errores 503 generan `3x` más logs).
  - Al `85%`: Alerta preventiva en consola y LED de disco en amarillo.
  - Al `100%`: Dispara incidente `inc_disk_full_logs` (`effectiveRps = 0`).
- **Ancho de Banda (`bandwidthMbps` / `networkCapRps`)**:
  - Cada servidor tiene una interfaz de red (`100 Mbps` o `1000 Mbps`).
  - El **Switch de Red** impone un techo agregado a toda la sala (`switch.maxRps`). Si se supera, los paquetes excedentes se pierden antes de distribuirse.

#### 3. Temperatura y Refrigeración (`thermal`)
La sala se simula con un modelo térmico determinista de balance energético por tick:
$$\Delta T = \bigl(\text{totalHeatOutput} - \text{passiveCooling} - \text{activeCooling}\bigr) \times \text{thermalInertia}$$
$$\text{roomTempC}_{t+1} = \max\bigl(\text{ambientTempC},\; \text{roomTempC}_t + \Delta T\bigr)$$
donde cada servidor genera calor base (`idleHeat = 0.4 * heatUnits`) más calor proporcional a su carga de CPU (`0.6 * heatUnits * cpuLoadPct`).

| Franja de `roomTempC` | Estado | `thermalFactor` (Rendimiento) | Multiplicador Desgaste | Efecto Adicional |
| :--- | :--- | :---: | :---: | :--- |
| `< 28.0 °C` | **Óptimo** | `1.00` | `1.0x` | Operación nominal. |
| `28.0 – 35.9 °C` | **Caliente (Warning)** | `0.85` | `1.5x` | LED térmico en amarillo; aviso en logs. |
| `36.0 – 44.9 °C` | **Thermal Throttling** | `0.55` | `3.0x` | Puede disparar `inc_overheating`; ondas de calor en canvas. |
| `>= 45.0 °C` | **Apagado Térmico** | `0.00` | `5.0x` | Servidores entran en *Thermal Shutdown* de emergencia hasta bajar de `38 °C`. |

*Parámetros semilla:* `ambientTempC = 22.0`, `passiveCoolingUnits = 4.5` (disipación natural del cuarto), `thermalInertia = 0.08`.

#### 4. Estrés / Burnout del Ingeniero (`engineer`)
Mecánica central para evitar que el jugador haga clic infinito sin estrategia y para dar sentido narrativo a la automatización:
- Rango: `0` a `100` (`initialBurnout = 0`).
- **Aumento**: Cada acción manual suma `action.burnoutCost` (`+6` a `+16`). Encadenar acciones en menos de `10 ticks` desde la anterior aplica un recargo de fatiga (`comboStressMultiplier = 1.25`).
- **Recuperación pasiva**: `-0.5 / tick` cuando el ingeniero lleva al menos `5 ticks` sin ejecutar tareas manuales.
- **Acción activa "Micro-descanso / Café"**: Bloquea acciones manuales durante `10 ticks`, reduce `-25` burnout (cooldown: `45 ticks`).

| Franja de `burnout` | Estado | `actionDurationMultiplier` | `humanMistakeChance` | Efecto Jugable |
| :--- | :--- | :---: | :---: | :--- |
| `0 – 49` | **Fresco** | `1.00x` | `0%` | Ejecución precisa y rápida. |
| `50 – 79` | **Fatigado** | `1.40x` | `8%` | Reparaciones más lentas; riesgo de fallo menor (requiere reintento o aumenta prob. de cable suelto). |
| `80 – 99` | **Al Límite** | `2.00x` | `20%` | Pulso de alerta en HUD; tareas muy lentas y alto riesgo de error humano. |
| `100` | **Colapso (*Lockout*)** | Bloqueado | — | Incapacitado durante `20 ticks` sin poder realizar acciones manuales; tras recuperarse vuelve a `60`. |

#### 5. SLA / Uptime y Reputación (`sla`)
- **`rollingSla`**: Media aritmética de `tickAvailability` en los últimos `60 ticks` (expresada en `0.0% – 100.0%`).
- **`globalUptime`**: Disponibilidad acumulada de toda la partida.
- **Evaluación al cierre de cada ciclo (`60 ticks`)**:

| Franja de `rollingSla` | Categoría | Impacto Económico del Ciclo | Cambio en Reputación |
| :--- | :--- | :---: | :---: |
| `>= 99.5%` | **SLA Excelente** | Bono `+15%` sobre ingresos del ciclo | `+3` |
| `95.0% – 99.49%` | **SLA Cumplido** | Sin ajuste (`0%`) | `+1` |
| `85.0% – 94.99%` | **Degradación Leve** | Penalización `-25%` sobre ingresos del ciclo | `-5` |
| `< 85.0%` | **Violación Crítica** | Multa fija de `-$150` + `-50%` ingresos | `-15` |

- **Condición de Derrota (Game Over por SLA)**:
  1. Acumular **3 ciclos consecutivos** (`180 ticks`) cerrando con `rollingSla < 80.0%` (*Rescisión de contrato por incumplimiento grave*), **o**
  2. Caer a `reputation <= 0` (*Pérdida total de clientes*).

---

### 2.4 Catálogo de Hardware, Armarios Rack 4U y Potencia Eléctrica (Era 1)

Definición *data-driven* materializada en `src/data/hardware.ts` y `src/data/economy.ts`.

#### A. Arquitectura de Armarios Rack 4U (`ERA1_RACK_CABINETS`)
Para reflejar la planificación espacial real de un CPD físico en Era 1, el espacio en rack se construye mediante **Armarios Rack 4U** colocados sobre los slots libres del suelo técnico:

| ID (`id`) | Nombre | Montaje | Capacidad útil | Máx. en Sala | Coste (`$`) | Mantenimiento (`$/tick`) | Potencia Base (`W`) | Calor (`heatUnits`) | Entrega + Montaje | Desbloqueo |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `hw_rack_cabinet_4u` | **Armario Rack 4U Industrial** | Suelo (`1 slot`) | **`4U`** (`0 req/s`) | `4` (`16U` máx.) | `$350` | `$0.15` | `25 W` (PDU + ventiladores) | `+0.3` | `15t + 4t` (`+6` burnout) | Inicial (`1` instalado) |

- **Regla de alojamiento:** Un armario `hw_rack_cabinet_4u` **no procesa tráfico por sí solo**, pero habilita `4U` montables para cualquier equipo con `mountType: 'rack'` (`hw_rack_1u`, `hw_rack_2u_ent`, `hw_switch_basic`, `hw_switch_gigabit`, `hw_ups_basic`).
- **Combinaciones tácticas por armario (4U):**
  - `4 × Servidor 1U` (`4U`): `320 req/s` · `1,705 W` pico · `+22.3` calor → baratos de arrancar, pero voraces en electricidad y calor.
  - `2 × Servidor 2U` (`4U`): `400 req/s` · `1,425 W` pico · `+18.3` calor → **`+25%` más tráfico con `-16.4%` menos vatios y `-17.9%` menos calor** en el mismo armario.
  - `1 × Servidor 2U + 2 × Servidor 1U` (`4U`): `360 req/s` · `1,565 W` pico · `+20.3` calor → transición progresiva sin desechar hardware.
  - **Armario inicial (`ERA1_RACK_INITIAL_SETUP`):** `1 × Armario 4U` + `1 × Servidor 1U` (`1U`) + `1 × Switch Básico` (`1U`) = `2U / 4U` ocupados (`2U` libres inmediatos para escalar).

#### B. Catálogo de Equipos Montables y de Sala (`ERA1_HARDWARE`)

| ID (`id`) | Nombre | Categoría | Montaje (`U`) | Coste (`$`) | Mant. (`$/t`) | Capacidad Clave | Potencia (`Idle / Pico`) | Calor (`heat`) | Entrega (`t`) | Desbloqueo |
| :--- | :--- | :--- | :---: | :---: | :---: | :--- | :---: | :---: | :---: | :--- |
| `hw_rack_1u` | **Servidor Rack 1U Estándar** | `compute` | `rack` (`1U`) | `$750` | `$0.65` | `80 req/s` · `4 CPU` · `16 GB` · `500 GB` · `1 Gbps` | `190 W / 420 W` (`5.25 W/RPS`) | `+5.5` | `35` | Inicial (1 en Armario #1 + Tienda) |
| `hw_rack_2u_ent` | **Servidor Rack 2U Enterprise** | `compute` | `rack` (`2U`) | `$1,800` | `$1.35` | `200 req/s` · `8 CPU` · `64 GB` · `2 TB RAID-1` · `2 Gbps` | `245 W / 700 W` (`3.50 W/RPS`) | `+9.0` | `60` | Tech: `tech_enterprise_hardware` |
| `hw_tower_recycled` | **Servidor Torre Reciclado** | `compute` | `floor` (`4U` eq.) | `$300` | `$0.40` | `25 req/s` · `2 CPU` · `4 GB` · `120 GB` · `100 Mbps` | `140 W / 280 W` (`11.20 W/RPS`) | `+3.5` | `15` | Inicial (Tienda / legacy) |
| `hw_switch_basic` | **Switch Fast Ethernet 8p** | `network` | `rack` (`1U`) | `$200` | `$0.10` | `8 puertos` · Techo `120 req/s` (`100 Mbps`) | `30 W / 45 W` | `+0.6` | `10` | Inicial (1 en Armario #1) |
| `hw_switch_gigabit` | **Switch Gigabit Gestionado 24p** | `network` | `rack` (`1U`) | `$650` | `$0.30` | `24 puertos` · Techo `600 req/s` (`1 Gbps`) · `-35%` fallos red | `65 W / 110 W` | `+1.5` | `25` | Tech: `tech_gigabit_networking` |
| `hw_cooling_ac_basic` | **Aire Acondicionado Split Básico** | `cooling` | `wall` (`0U`, máx. 2) | `$500` | `$0.45` | Disipación `-14.0 heatUnits` | `180 W / 600 W` | `-14.0` | `30` | Inicial (Tienda) |
| `hw_ups_basic` | **SAI / UPS Rack 2000VA** | `power` | `rack` (`2U`) | `$450` | `$0.25` | Respaldo / *peak-shaving* `2000 W` (`30t`) · `-70%` PSU | `45 W / 60 W` | `+1.0` | `20` | Tech: `tech_ups_surge_protection` |

#### C. Sistema de Potencia Consumida, Factura Eléctrica y Límite del CPD (`POWER_CONFIG`)
- **Consumo dinámico Idle vs. Carga:** Cada equipo activo consume su potencia base en reposo (`idlePowerDrawWatts`) más un componente proporcional a su carga de trabajo (`cpuLoad`, tráfico de red o carga térmica en el A/C) hasta `powerDrawWatts` (100% carga).
- **Gasto energético por tick:** El flujo de caja descuenta cada tick `(totalPowerWatts / 1000) * $0.55` (`electricityCostPerKwTick`). En servidores `1U` (`5.25 W/RPS`) la factura eléctrica pesa mucho más que en servidores `2U` (`3.50 W/RPS`), incentivando la consolidación en `2U` a medio plazo.
- **Límite de acometida eléctrica del CPD:**
  - **Base:** `3,000 W` (`3.0 kW`). **Ampliada:** `5,000 W` (`5.0 kW`) tras investigar `tech_enterprise_hardware`.
  - **Alerta preventiva (`>= 85%`):** Aviso amarillo en la barra eléctrica del HUD (`2,550 W` / `4,250 W`) y log `[WARN]`.
  - **Sobrecarga (`> 100%`):** Si el consumo supera la acometida, se aplica un **recargo tarifario de `1.5x`** sobre la electricidad del tick y el desgaste de PSU se multiplica por **`2.5x`** (`overloadPsuFailureMultiplier`).
  - **Integración con el SAI / UPS (`hw_ups_basic`):** Si hay un UPS online, su batería (`2,000 W` durante `30 ticks`) absorbe picos de sobrecarga transitorios y mantiene el filtro de `-70%` en fallos de PSU, dando margen táctico para apagar carga o completar la ampliación a `5 kW`.
- **Feedback visual 2D (`04-pixi-artist`) y táctil móvil (`05-mobile-ui-dev`):**
  - **Canvas 2D:** Cada `hw_rack_cabinet_4u` muestra sus `4` bahías físicas numeradas (`U1–U4`), con chasis `1U` finos y `2U` dobles encajados dentro del armario; si la sala supera el `85%` de potencia, un indicador LED ámbar/rojo parpadea en la acometida/PDU.
  - **HUD móvil (sin `:hover`, objetivos `>= 44px`):** Pill de energía en cabecera (`1.42 / 3.00 kW · -$0.78/t`) y en la tienda etiqueta clara de `1U` / `2U`, `W/RPS` y espacio libre en armarios (`2U libres`).

#### Notas Tácticas del Catálogo
- **Trade-off 1U vs. 2U:** El Servidor `1U` es accesible desde el minuto 0 (`$750`, entrega `35t`) y permite llenar rápido los primeros huecos del armario, pero consume `5.25 W/RPS` y `0.069 heat/RPS`. El Servidor `2U Enterprise` exige mayor CAPEX (`$1,800`), `tech_enterprise_hardware` y `60t` de envío, pero reduce un **33.3%** la factura eléctrica por RPS y un **34.5%** el calor por RPS, resultando más rentable a medio plazo (ver tabla de ROI en `docs/ECONOMY.md`).
- **Tensión Energía vs. Refrigeración:** Cada unidad de A/C enfría `-14.0 heatUnits`, pero consume hasta `600 W` del circuito de `3,000 W`, obligando a equilibrar cómputo, climatización y la ampliación eléctrica de Tier 3.
- **Instalación física:** Al llegar una entrega tras `deliveryTicks`, el jugador realiza un toque de montaje rápido (`installTicks: 4`, `installBurnoutCost: +6`) o puede desmontar/vender hardware obsoleto recuperando el `40%` del valor de compra (`salvageRefundRate: 0.40`).

---

### 2.5 Sistema de Incidentes Realistas (Era 1)

Todos los incidentes se parametrizan en `src/data/incidents.json` y utilizan un PRNG determinista con semilla dentro de `src/engine/`. Se diseñan **6 incidentes emblemáticos de Bare Metal**:

| ID | Nombre | Tipo de Disparador y Probabilidad | Efecto en el Sistema | Detección Visual (PixiJS 2D) | Acción Manual del Jugador |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `inc_disk_full_logs` | **Disco Lleno (`/var/log` 100%)** | **Determinista**: al alcanzar `diskUsedPct >= 100%` (aviso preventivo al `85%`). Crece con tráfico y errores 503. | El servidor afectado cae a `effectiveRps = 0` (`ENOSPC`), sigue consumiendo energía y calor idle. | LED `DISK` rojo parpadeante rápido + icono de cilindro lleno sobre el chasis + partículas de tráfico rebotando en rojo. | **Purgar logs** (`rm -rf /var/log/*.old`) · `4 ticks` · `$0` · `+8` burnout. *(Automatizable con `tech_bash_logrotate`)*. |
| `inc_overheating` | **Sobrecalentamiento / Thermal Throttling** | **Condicional**: `roomTempC >= 36 °C` (`probPerTick: 0.08`, sube a `1.0` a `45 °C`). | Rendimiento de servidores cae `-45%` (`0%` si `>= 45 °C`), desgaste de piezas `3x`. | Tintado cálido en sala, ondas ascendentes de calor ámbar/rojo sobre el rack, LEDs `TEMP` en rojo y humo leve. | **Ventilación de emergencia** (abrir puerta + ventilador portátil: `-6 °C` durante `30 ticks`): `6 ticks` · `$0` · `+10` burnout; solución permanente: añadir A/C o apagar carga. |
| `inc_psu_burnout` | **Fuente de Alimentación Quemada (PSU)** | **Estocástico por desgaste**: `baseProbPerTick: 0.0012` × `failureRateMultiplier` × `thermalWear`. Reducido `-70%` con UPS. | Servidor entra en `OFFLINE_BROKEN` (`effectiveRps = 0`, `powerDraw = 0`) hasta sustituir la PSU. | Chispazo breve al ocurrir, columna de humo gris oscuro saliendo del chasis y LEDs apagados salvo icono de rayo rojo fijo. | **Reemplazar PSU física**: `10 ticks` · `$120` (repuesto) · `+16` burnout. |
| `inc_traffic_spike` | **Pico de Tráfico Inesperado ("Efecto Slashdot")** | **Evento global**: habilitado tras `tick >= 120`, `baseProbPerTick: 0.003` (cooldown `180 ticks`, `1.5x` si `reputation >= 65`). | Multiplica `incomingRps` por `1.8x – 2.5x` durante `35 – 50 ticks`. Absorberlo con SLA `>= 95%` da bono `+8` reputación. | Torrente denso y acelerado de partículas cian/doradas desde Internet → Switch; si satura, chispas rojas de HTTP 503. | **Activar Rate Limiting / Modo Degradado** (protege contra crash térmico y reduce penalización SLA un `40%` durante `40 ticks`): `3 ticks` · `$0` · `+10` burnout; o encender nodo de reserva. |
| `inc_network_cable_unplugged` | **Cable de Red Desconectado / Puerto Flapping** | **Estocástico operativo**: `baseProbPerTick: 0.0018` si hay `>= 3` equipos conectados (`1.5x` si ingeniero está `Fatigado` o `Al Límite`; `-60%` con `tech_cable_management`). | Aísla 1 servidor (`effectiveRps = 0`, 100% pérdida de paquetes) o, con `15%` prob., el uplink del switch (corte total). | Cable animado suelto/colgando con conector RJ45 parpadeando, LED `NET` apagado en puerto y servidor, flujo de tráfico cortado. | **Re-crimpar / Reconectar Ethernet**: `5 ticks` · `$10` (conector) · `+8` burnout. |
| `inc_memory_leak_hang` | **Proceso Zombi / Fuga de Memoria (OOM Hang)** | **Progresivo**: `memoryLeakPct` sube `+0.15%/tick` en servidores con `uptime > 180 ticks`; al superar `90%` RAM (`probPerTick: 0.002`) se congela. | Primero cae `-50%` por swapping y luego `effectiveRps = 0` (`HUNG`), reteniendo calor alto. | LEDs del chasis congelados en amarillo sólido sin parpadeo + icono de reloj de arena/proceso colgado sobre la unidad. | **Hard Reboot físico** (botón de encendido / POST): `8 ticks` offline · `$0` · `+6` burnout. *(Automatizable con `tech_watchdog_daemon`)*. |

#### Contrato JSON Propuesto (`src/data/incidents.json`)
```json
{
  "id": "inc_psu_burnout",
  "era": 1,
  "name": "Fuente de Alimentación Quemada",
  "scope": "server",
  "trigger": {
    "type": "stochastic",
    "baseProbPerTick": 0.0012,
    "minTick": 60,
    "cooldownTicks": 90,
    "scalesWithThermalWear": true,
    "mitigatedByHardwareCategory": "power",
    "mitigationMultiplier": 0.3
  },
  "effects": {
    "effectiveRpsMultiplier": 0,
    "powerDrawMultiplier": 0,
    "heatOutputMultiplier": 0,
    "serverStatus": "OFFLINE_BROKEN"
  },
  "resolution": {
    "actionId": "replace_psu",
    "label": "Reemplazar PSU",
    "durationTicks": 10,
    "moneyCost": 120,
    "burnoutCost": 16
  },
  "visualCue": {
    "ledPattern": "critical_solid_red",
    "vfx": "dark_smoke_burst",
    "badgeIcon": "power_fault"
  }
}
```

---

### 2.6 Representación Visual y UX (PixiJS + React HUD)

#### Principio de Integración (`Engine → Snapshot → Canvas & HUD`)
- `src/engine/` expone un `SimulationSnapshot` inmutable al final de cada tick.
- Tanto `src/canvas/` (PixiJS) como `src/ui/` (React) actúan como **vistas puras** del snapshot y solo envían comandos tipados (`PlayerAction`) al motor (p. ej. `BUY_HARDWARE`, `RESOLVE_INCIDENT`, `TAKE_BREAK`, `START_RESEARCH`, `TOGGLE_RATE_LIMIT`).

#### A. Escena 2D en Canvas (`src/canvas/` — PixiJS 8)
Para el Vertical Slice se adopta una **vista frontal técnica estilizada 2.5D (corte de sala de servidores)** con paleta oscura industrial (`#0f172a`, coherente con `src/canvas/PixiCanvas.tsx`):
- **¿Por qué vista frontal 2.5D en Era 1?** Garantiza lectura inmediata de cada slot `1U`, estado individual de micro-LEDs, cableado y clics precisos sobre servidores concretos sin oclusión isométrica.
- **Composición espacial**:
  - **Izquierda**: Acometida de fibra/Internet (punto de entrada de partículas de tráfico) y zona de suelo para **Servidores Torre Reciclados**.
  - **Centro**: **Rack principal de 12U** con guías numeradas (`1U` a `12U`). El Switch ocupa la parte superior (`1U`), servidores `1U`/`2U` en el cuerpo central y UPS en la base. Las entregas en tránsito aparecen como **siluetas holográficas punteadas** con barra de progreso de llegada.
  - **Derecha**: Pared técnica con slots para **Unidades de Aire Acondicionado** (aspas animadas según intensidad) y termómetro ambiental de la sala.
- **Capas de renderizado (`PixiJS Containers`)**:
  1. `backgroundLayer`: Arquitectura de sala, rejilla técnica y tinte ambiental dinámico (azul neutro `< 28 °C`, ámbar `28 – 35 °C`, rojizo pulsante `>= 36 °C`).
  2. `hardwareLayer`: Chasis vectoriales/pixel-clean de cada equipo, etiquetas de hostname (`srv-tower-01`, `srv-rack-02`) y cables conectados al switch.
  3. `ledLayer`: 4 indicadores por servidor (`PWR`, `CPU`, `DISK`, `NET`) con semáforo inequívoco:
     - **Verde fijo/parpadeo suave**: Normal.
     - **Amarillo parpadeante**: Advertencia (`disk >= 85%`, `RAM >= 90%`, `temp >= 28 °C`).
     - **Amarillo sólido congelado**: Proceso colgado (`inc_memory_leak_hang`).
     - **Rojo parpadeante / fijo**: Incidente crítico o equipo caído.
     - **Gris**: Apagado / Sin energía.
  4. `trafficParticleLayer`: Partículas de tráfico viajando por rutas claras (`Internet → Switch → Servidores`). Densidad y velocidad reflejan `incomingRps`. Color cian/verde para peticiones servidas; chispas rojas rebotando para peticiones descartadas (`503`).
  5. `vfxAndInteractionLayer`: Humo de PSU quemada, ondas de calor, cable desconectado animado, *badges* flotantes clicables sobre incidentes activos y arco radial de progreso cuando el ingeniero está trabajando en un equipo.
- **Interacciones directas en el Canvas**:
  - **Hover** sobre un equipo: resalta el chasis y muestra un mini-tooltip flotante (`RPS`, `CPU%`, `RAM%`, `Disco%`).
  - **Clic en equipo**: selecciona el nodo en el **Inspector del HUD**.
  - **Clic en badge de incidente**: lanza directamente la acción manual de resolución correspondiente.

#### B. Interfaz y HUD (`src/ui/` — React)
Distribución de pantalla limpia (canvas protagonista ocupando ~65-70% del viewport, paneles perimetrales compactos tipo centro de operaciones):
1. **Barra Superior (Telemetría Global & Controles)**:
   - **Presupuesto**: `$1,420` con delta por tick (`+$2.1/t`).
   - **SLA & Reputación**: `99.6%` (semáforo + cuenta atrás del ciclo `00:42`) y `★ 62/100`.
   - **Capacidad de Tráfico**: `118 / 130 req/s` con barra de saturación.
   - **Entorno Físico**: Temperatura `27.8 °C` y Energía `1.34 / 3.00 kW`.
   - **Ingeniero (Burnout)**: Barra `34%` con estado (`Fresco / Fatigado / Al Límite`) y botón rápido **Café / Descanso**.
   - **Controles**: Velocidad (`||`, `1x`, `2x`, `4x`) y acceso al modal del **Árbol Tecnológico (`Tech Tree`)**.
2. **Panel Izquierdo (Alertas Activas & Logística)**:
   - **Cola de Incidentes**: Tarjetas ordenadas por severidad con impacto estimado en SLA y botón directo **"Resolver"** (mostrando tiempo, coste `$` y `+burnout`).
   - **Envíos en Tránsito**: Lista de hardware pedido con ticks restantes hasta entrega física.
3. **Panel Derecho (Pestañas: Tienda / Inspector)**:
   - **Tienda de Hardware**: Lista filtrable de equipos de Era 1 con ficha compacta (coste, mantenimiento, RPS, W, calor, U, entrega) y botón **"Pedir"**.
   - **Inspector de Nodo**: Al seleccionar un equipo en el canvas, muestra barras de CPU, RAM, Disco (`/var/log`), Uptime, estado de red y botones de acción manual (`Purgar Logs`, `Reiniciar`, `Reemplazar PSU`, `Apagar`, `Desmontar/Vender`).
4. **Panel Inferior (Consola de Logs en Vivo / Mini-Terminal)**:
   - Stream estilo `syslog` con filtros (`ALL`, `INFO`, `WARN`, `ERR`, `ECON`), p. ej.:
     - `[T:0184] [WARN] srv-tower-01: /var/log usage reached 86%`
     - `[T:0192] [ERR]  switch-01: dropped 14 req/s (capacity ceiling 120 req/s)`
     - `[T:0200] [ECON] Cycle #3 closed — SLA 99.6% (+15% bonus, +$24.50)`
   - **Línea de comandos opcional (Power User)**: Permite escribir atajos (`clear-logs srv-1`, `reboot srv-1`, `rate-limit on`, `break`) que despachan las mismas `PlayerAction` puras que los botones gráficos.

---

### 2.7 Condición de Desbloqueo de la Era 2 (Virtualización)

#### El Muro de Escalado de Bare Metal (Por qué el jugador *necesita* virtualizar)
Alrededor de los `300 – 450 req/s`, la operación puramente física se vuelve estructuralmente insostenible por tres fricciones convergentes:
1. **Saturación física (Espacio, Energía y Calor)**: El rack de `12U` y la sala pequeña alcanzan su límite térmico y eléctrico; añadir más máquinas físicas tiene rendimientos decrecientes porque cada servidor exige más climatización.
2. **Aprovisionamiento rígido y subutilización**: Pedir hierro nuevo tarda `35 – 60 ticks` (demasiado lento frente a picos de tráfico). Además, las aplicaciones monolíticas sobre hardware dedicado dejan recursos ociosos fuera de hora punta mientras se paga electricidad y mantenimiento fijo.
3. **Techo humano de mantenimiento (Espiral de Burnout)**: Gestionar manualmente 6–8 servidores físicos implica incidentes solapados (discos, PSUs, cables, procesos colgados) que saturan el presupuesto de `burnout` del ingeniero.

#### Requisitos Cuantificables para Desbloquear Era 2 (`src/data/eras.json`)
Para iniciar la transición a **Era 2: Virtualización**, el jugador debe cumplir simultáneamente los 4 hitos siguientes:

| Criterio | Parámetro (`era2UnlockCriteria`) | Objetivo | Propósito de Diseño |
| :--- | :--- | :---: | :--- |
| **Escala de Tráfico** | `sustainedRpsThreshold` / `sustainedTicks` | `>= 300 req/s` durante `180 ticks` consecutivos (3 ciclos) | Demuestra que el negocio superó la escala artesanal. |
| **Estabilidad Operativa** | `minRollingSla` / `minReputation` | `SLA >= 98.5%` en la ventana y `reputation >= 75` | Garantiza dominio de refrigeración, red e incidentes. |
| **Capital de Migración** | `minBudget` | `>= $4,000` (de los cuales `$2,500` financian la investigación) | Asegura economía sana antes de asumir nuevos costes. |
| **Investigación Capstone** | `requiredTechId` | Completar **`tech_hypervisor_type1`** (`$2,500`, `90 ticks`) | Conecta explícitamente con `docs/TECH_TREE.md` (requiere hardware 2U, red Gigabit y Watchdog). |

#### Recompensa de Transición (El Momento "¡Ajá!")
Al completar `tech_hypervisor_type1`:
- Se desbloquea la vista de **Virtualización**: los servidores Enterprise pasan a actuar como **Hosts Hipervisores** capaces de ejecutar múltiples **Máquinas Virtuales (VMs)** aisladas.
- El tiempo de aprovisionamiento de nueva capacidad cae de **`35 – 60 ticks` (envío físico)** a **`5 ticks` (clonado de plantilla VM)**, aliviando el cuello de botella de Era 1 y abriendo paso a los nuevos desafíos de Era 2 (*overcommit*, *noisy neighbors*, SAN/NAS y balanceadores de carga).

---

## 3. Hoja de Ruta de Eras Posteriores (Resumen)

> El detalle del árbol tecnológico completo entre eras se encuentra en [`docs/TECH_TREE.md`](./TECH_TREE.md).

### Era 2: Virtualización (VMs & Hipervisores)
- Consolidación de múltiples Máquinas Virtuales sobre hosts físicos mediante hipervisores Tipo 1.
- Gestión de *overcommit* de CPU/RAM, plantillas (*templates*), *snapshots*, balanceadores de carga L4/L7 y almacenamiento compartido (SAN/NAS).
- Nuevos retos: *noisy neighbors*, fragmentación de hosts, *VM sprawl* y migración en vivo (*Live Migration*).

### Era 3: Kubernetes (Contenedores & Orquestación)
- Transición de mascotas (*pets*) a ganado (*cattle*) con nodos, pods, deployments, réplicas y *Horizontal Pod Autoscaler* (HPA).
- *Service discovery*, *ingress controllers*, *rolling updates* y *rollbacks* instantáneos.
- Nuevos retos: `OOMKilled`, `CrashLoopBackOff`, errores de manifiestos YAML, agotamiento de IPs y tormentas de reintentos.

### Era 4: IaC & Observabilidad (GitOps, CI/CD & SRE)
- Infraestructura como Código (Terraform/OpenTofu), pipelines CI/CD declarativos y reconciliación continua GitOps.
- Observabilidad completa (métricas, logs centralizados, trazas distribuidas), SLOs y *error budgets*.
- Automatización de mitigación de incidentes, *Chaos Engineering* y operación multi-región a gran escala.

---

## 4. Mapa de Archivos Data-Driven Objetivo (`src/data/`)

Para mantener el cumplimiento estricto de `AGENTS.md`, el diseño de Era 1 se traduce directamente a los siguientes artefactos JSON en `src/data/`:

| Archivo Objetivo | Contenido Principal |
| :--- | :--- |
| `src/data/simulation.json` | Parámetros de ticks, ciclos de facturación, presupuesto inicial, espacio físico y circuito eléctrico. |
| `src/data/balance.json` | Economía (`revenuePerRequest`, electricidad, multas SLA), curvas de tráfico, constantes térmicas y tabla de burnout. |
| `src/data/hardware.json` | Catálogo completo de hardware (costes, mantenimiento, capacidades, calor, W, tiempos de entrega y requisitos). |
| `src/data/incidents.json` | Definición de los 6 incidentes, disparadores, efectos, costes de resolución y metadatos visuales (`visualCue`). |
| `src/data/tech-tree.json` | Nodos del árbol tecnológico (ver [`docs/TECH_TREE.md`](./TECH_TREE.md)), costes, dependencias y modificadores. |
| `src/data/eras.json` | Condiciones de desbloqueo de Era 2–4 y multiplicadores globales de cada era. |

---

## Estado Actual — DevOps Tycoon v2.0 Gold Master (Engine `v12`)

- **Nota de implementación:** los catálogos reales viven en módulos TypeScript puros (`src/data/*.ts`), no `.json`.
- **Solvencia y anti-estrés (Fase 1, `v10`):** perfiles *Cozy / Estándar / Hardcore*, Comité de Crisis Financiera (3 vías de rescate), A/C *inverter*, Auto Load-Shedding, Smart Auto-Pause y blindaje `saveEpoch` + *throttler* cloud.
- **Dirección de Arte *Tactile Neo-Industrial Diorama* y UX Mobile-First (Fase 2):** unificación `#131822`, 4 escenarios evolutivos (Eras 1–4), rig 4-direcciones, dirty-flags estructurales, 27 iconos SVG y 19 CSS con `0` `:hover`.
- **Automatización, Equipo, Narrativa y Audio (Fase 3, `v11`):** 6 Runbooks IF-THEN, 4 especialistas DevOps con turnos/sprites en sala, Postmortems Blameless, Client Trust VIP (`+8%/nivel`) y secuenciador procedural `"Lo-Fi Ops"` + háptica.
- **Endgame Eras 3–4, Offline y OKRs (Fase 4, `v12`):** nodos K8s (`hw_k8s_worker_node`), refrigeración líquida (`hw_cooling_liquid_loop`), GPU/IA (`hw_gpu_ai_cluster`), 6 tecnologías Eras 3–4, Blueprints IaC, contratos globales, *Parte de Cambio de Turno* (máx. 8h, 0 catástrofes), 10 OKRs de Sprint, bonos/insignias de logros y modo Prestigio (*Nuevo Campus*).

