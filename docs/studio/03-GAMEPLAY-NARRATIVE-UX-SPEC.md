# 03 — Especificación de Gameplay, Narrativa y UX Mobile-First (`03`, `04`, `05`)

> **Propietarios:** `03-gameplay-level` (Gameplay/Salas/Onboarding) · `04-narrative-world` (*El Diario del Silicio*/Clientes/Copy) · `05-ux-ui-designer` (HUD/Frontales/UX Móvil)  
> **Estado:** Aprobado para Fases 2–3 (`CURRENT_SAVE_VERSION: 7 → 8` para Onboarding)  
> **Viewport Objetivo:** `375x812` (iPhone SE/Mini/13 Mini) y `390x844` (iPhone 14/15/Android estándar) en `100dvh`, cero `:hover`.

---

## 1. Arquitectura Espacial del CPD y Progresión por Eras (`03-gameplay-level`)

### 1.1 Mapa Funcional del Grid Isométrico (`8×8` base → Expansión Visual por `roomTier`)
El CPD mantiene legibilidad táctica inmediata en retrato móvil organizando 7 zonas diferenciadas con pasillos BFS siempre despejados (`gy ∈ {1, 3, 5, 6}`, `gx = 2`):
- **Acometida / Perímetro (`net_1`, `net_2` en `gx = 0`)**: Firewalls Edge junto a la entrada de fibra en pared izquierda.
- **Fila de Racks 5U (`gx = 3..6, gy = 2` en Tier 1; amplía a `gy = 4` slots `4..5` en Tier 2 [`6` racks] y `6..7` en Tier 3–4 [`8` racks])**: Pasillo frío frontal (`gy = 3`) con rejillas de suelo elevado y cubierta acristalada opcional (`hasColdAisleContainment`).
- **Zona de Servidores Torre (suelo)**: Ocupa posiciones libres en `gy = 4` / `gy = 6` (`max 4` unidades), subrayando visualmente por qué las Torres "roban suelo" frente a la densidad vertical de los racks 5U.
- **Pared de Climatización (`gy = 0`)**: `2` slots en Tier 1 (`ac_1 (3,0)`, `ac_2 (6,0)`), `3` en Tier 2 (`ac_3 (4.5,0)`), `4` en Tier 3–4. Soporta mejora in-place Split → CRAC → Chiller con entrega/instalación visible.
- **Cuadro Eléctrico Mural (`gx = 1.9, gy = -0.4`)**: Interactuable de 1 toque (`>= 48px`) → abre `PowerPanelSheet`.
- **Zona de Energía / SAIs (`gx = 7`)**: Desbloqueable vía `tech_power_zone_ups`; `2` SAIs suelo en Tier 1, `3` en Tier 2, `4` en Tier 3–4.
- **Puerta Corredera y Zona de Recepción (`gx = 0..1, gy = 3..5.4`)** + **Escritorio DevOps (`1,6`)**: Centro de entregas físicas y estación de debugging SSH/IPMI.

### 1.2 Flujo de Entregas, Incidentes y Ritmo Jugable
1. **Entregas Físicas:** Comprar hardware (tienda o bahía inline del rack) crea `PendingDelivery` (`IN_TRANSIT` → repartidor entra por puerta corredera → `DELIVERED_AT_DOOR` con badge pulsátil de llave → jugador toca caja/banner/bahía → ingeniero camina, recoge e instala → `ONLINE` con salto de celebración).
2. **Incidentes y Multi-Incidente:**
   - Fallos físicos/red (cable desenchufado, pico viral) se resuelven en 1 toque o con `SMART_MAINTAIN`.
   - Fallos de servidor (`DISK_FULL`, `OOM`, `OVERHEAT`, `HARDWARE_FAULT`) muestran síntoma ciego y botón `>_ Debug` en el frontal, enfocando la cámara suavemente sobre el Escritorio DevOps y abriendo `DebugTerminalModal`.
   - **Bloqueo de foco durante Debug (Fix Fase 2):** Mientras `DebugTerminalModal` esté abierto, tocar el fondo del canvas **no** desplaza la cámara ni desactiva `isDebugging` (`App.tsx:488–507`).
   - Cuando varios incidentes coinciden en un mismo nodo, el frontal muestra un chip explícito **`N fallos`** (`2 fallos`, `3 fallos`) y el terminal mantiene la sesión abierta hasta resolver todos.

---

## 2. Onboarding Interactivo de 90 Segundos (`03-gameplay-level` + `05-ux-ui-designer`)

### 2.1 Principios de Diseño (FTUE Sin Muros de Texto)
- **Duración objetivo:** `60–90 segundos` jugando de verdad (nunca un slideshow modal bloqueante).
- **Estado serializable (`GameState.onboarding`, `CURRENT_SAVE_VERSION = 8`):**
  ```ts
  interface OnboardingState {
    completed: boolean;
    skipped: boolean;
    currentStepId: OnboardingStepId | null;
    completedStepIds: readonly OnboardingStepId[];
  }
  ```
  - En partidas existentes hidratadas (`tick > 20`), `deserializeGameState` inicializa `completed: true` automáticamente para no molestar a jugadores veteranos.
- **Superficie UI (`OnboardingOverlay.tsx`):** Tarjeta flotante compacta (`max-height: 112px`) anclada justo encima del dock inferior (o debajo de la fila 2 del HUD), sin tapar el canvas central, con indicador `1/5`, texto `<= 140` caracteres, botón `Omitir` (`>= 44px`) y pulso diegético sobre el objetivo real del canvas (`PixiCanvas.highlightTarget`).

### 2.2 Los 5 Pasos del Bucle Completo
| Paso (`OnboardingStepId`) | Objetivo Visual (`highlightTarget` / `data-tour`) | Copy Exacto (`<= 140` chars) | Condición Automática de Avance |
| :--- | :--- | :--- | :--- |
| `step_inspect_rack` | Canvas `rack:R1` | **"Bienvenido al CPD. Toca tu Rack R1 para ver el frontal del servidor y revisar su carga."** | Abrir `RackFrontView` de R1. |
| `step_order_install` | `data-tour="shop"` → Canvas `door` | **"Abre Tienda, pide una Torre Reciclada (alto ROI inicial) y tócala en la puerta al llegar."** | Primera `PendingDelivery` instalada (`ONLINE`). |
| `step_power_oc` | Canvas `power_panel` o botón `⚡ OC` | **"Toca el Cuadro Eléctrico o prueba Overclock (+20%) en un servidor para exprimir más RPS."** | Abrir `PowerPanelSheet` o cambiar `OC`/`⏻`. |
| `step_news_contract` | `data-tour="news"` → `data-tour="ops"` | **"Lee El Diario del Silicio y firma un Contrato de Cliente en Operaciones para escalar ingresos."** | Aceptar 1er contrato (`ACCEPT_CONTRACT`). |
| `step_ssh_debug` | `data-tour="debug"` / Canvas `desk` | **"Si salta una alerta en un servidor, pulsa `>_ Debug` para diagnosticar por SSH/IPMI. ¡A operar!"** | Completar 1er `APPLY_INCIDENT_FIX` o pulsar `¡Listo!` (`COMPLETE_ONBOARDING`). |

---

## 3. Narrativa, *El Diario del Silicio* y Clientes (`04-narrative-world`)

### 3.1 *El Diario del Silicio* — Mejoras Editoriales (Fase 2)
- **Catálogo de 16 ediciones satíricas** (12 existentes + 4 definidas en `02-SYSTEMS-ECONOMY-SPEC.md §3`):
  1. `evt_solar_siesta_surplus` — *"EXCESO SOLAR TRAS SIESTA IBÉRICA SINCRONIZADA"* (`elec 0.55x`, `hw 1.00x`, `FIG. 13`: paneles solares dormitando con sombreros bajo un sol radiante).
  2. `evt_gpu_scalper_crash` — *"ESPECULADORES DE GPUS LIQUIDAN STOCK EN WALLAPOP"* (`elec 0.90x`, `hw 0.78x`, `FIG. 14`: montaña de cajas de tarjetas en mercadillo con cartel "TODO A SALDO").
  3. `evt_silicon_tariff_war` — *"ARANCELES AL SILICIO TRAS DISPUTA POR UN CABLE HDMI"* (`elec 1.12x`, `hw 1.20x`, `FIG. 15`: dos diplomáticos midiendo un cable con lupa en aduana).
  4. `evt_black_friday_hype` — *"BLACK FRIDAY DE FREIDORAS SMART SATURA LA RED"* (`elec 1.65x`, `hw 0.95x`, `traffic 1.25x`, `FIG. 16`: nube de paquetes y electrodomésticos conectados sobre un router humeante).
- **Segunda columna editorial 100% única:** Sustituir las 9 plantillas genéricas de `getNewspaperSecondColumnCopy` por **16 columnas breves escritas a medida** (análisis de "corresponsal técnico" + consejo táctico sutil sobre OC, Modo Eco o compras).
- **Hemeroteca interactiva:** Mostrar hasta las **10 últimas ediciones** almacenadas en `worldEventHistory`; al tocar cualquiera, el periódico carga esa edición pasada (con sello `ARCHIVO · EDICIÓN Nº X`) y un botón `Volver a Hoy` (`>= 44px`).
- **Visibilidad en HUD de eventos solo-hardware (Fix Fase 2):** La pill `📰` del HUD y el toast de nueva edición muestran el modificador más relevante (`⚡ +120%` si cambia la luz, o `🛒 -15%` si el evento solo altera hardware como `evt_microwave_recycle`), más un punto indicador de "no leída" hasta abrir el periódico.

### 3.2 Clientes con Personalidad y Retratos Grabados B&N (`src/data/contracts.ts`)
Cada contrato en el panel de Operaciones incluye un **retrato monocromo grabado B&N (`ClientPortraitSvg.tsx`, 4 arquetipos)** y voz propia:
- **Startups (`patatacloud`, `nubelocal`, `kebabdelivery`):** *"Prometemos escalar en Series A, pero de momento aguanta nuestro MVP en PHP."*
- **E-commerce (`zapaflash`, `bazarcuantico`, `entradasya`):** *"Cada 60 ticks lanzamos oferta flash de zapatillas limitadas. Si cae el carrito, nos queman en redes."*
- **Fintech (`bancabit`, `nominazero`, `criptopago`):** *"Exigimos 99,9% SLA auditado. Un solo 503 en nóminas y nuestros abogados facturan más que tu CPD."*
- **Enterprise / Stream (`streamflix`, `nubeestado`, `bolsaiberica`):** *"Tráfico masivo ininterrumpido en 4K. Si tu refrigeración flaquea, nos vamos a la competencia."*

---

## 4. Arquitectura de Información y UX Mobile-First (`05-ux-ui-designer`)

### 4.1 Rediseño del HUD Superior (2 Filas Limpias, `<= 100px`, Cero Solapamiento)
Para eliminar el fallo `P0` actual (4 filas de ~165px y hitboxes `::after` solapados en `375x812`):

```text
┌──────────────────────────────────────────────────────────┐
│ Fila 1 (44px): [$1,640 +12/t] [⚡ 1.2/3.5kW] [⏸ 1x 2x 4x] [⚙] │
├──────────────────────────────────────────────────────────┤
│ Fila 2 (44px): [📰 ⚡+20%●] [📊 99%·85r] [🌡 26°C] [🏆 Era 1] │
└──────────────────────────────────────────────────────────┘
```
- **Reglas estrictas de geometría:**
  - Cada botón/pill interactivo tiene `min-height: 44px` **real en layout** (se eliminan los pseudo-elementos `::after` desbordantes entre filas), `gap: 4px`, `white-space: nowrap`.
  - Se elimina el chip vestigial `V`/`L`/`P` y `src/ui/tariffMeta.ts` (el estado de luz vive claramente en `📰` y en `PowerPanelSheet`).
  - El botón `⚙` abre `ProfileSheet` (cuenta, sincronización Supabase, **controles de volumen/mute de Audio** y exportación de guardado JSON).
  - La pill `📊 SLA·RPS` abre el **Sheet de Operaciones** con **3 pestañas táctiles (`>= 44px`)**: `Tráfico` | `Contratos` | `Gráficas`.
  - La pill `🏆 Era N` abre el **Sheet de Progreso de Era y Logros** (haciendo visible `eraProgress` + checklist de Era 2/3 + botón `Avanzar de Era` cuando esté listo + galería de Logros en Fase 4).
  - La pill `🌡 °C` abre el popover térmico compacto + acceso rápido a lente térmica; cualquier apertura de otro drawer/modal cierra automáticamente el popover térmico.
- **Control Flotante de Lente Táctica (junto a cámara `+ / - / ⌖`):** 1 botón `>= 44x44px` que cicla o despliega `Normal | Calor 🔥 | Energía ⚡` (`viewLens` hacia `PixiCanvas` en Fase 3).
- **Dock Inferior (5 botones en 1 línea sin wrapping):** `Tienda`, `I+D`, `Contratos` (o `Ops` con badge de ofertas/activos), `Logs`, `Café` — todos con `white-space: nowrap`, icono + etiqueta corta y `min-height: 48px`.

### 4.2 Gráficas Compactas de Telemetría (`TelemetryCharts.tsx`)
- 100% **SVG inline puro** (cero librerías externas, ~3 KB), consumiendo `gameState.telemetryHistory` (hasta 120 muestras = 600 ticks):
  - **4 tarjetas sparkline en grid `2×2` (móvil `1×4` apilable < 360px):**
    1. **Caja (`$`)**: línea verde/roja con línea base `$0` y delta neto.
    2. **Potencia (`W`)**: área ámbar con línea discontinua de `contractedGridWatts`.
    3. **Temperatura (`°C`)**: curva azul→naranja→roja con umbrales `36 °C` (throttling) y `45 °C` (apagado).
    4. **SLA (`%`)**: curva esmeralda con línea objetivo `95%` / SLA del contrato más exigente.

### 4.3 Fixes Obligatorios en Frontales Diegéticos y Power Panel (Fase 2)
1. **`RackFrontView.tsx` y `EquipmentFrontView.tsx`:**
   - Leer batería real `gameState.room.upsBatteryPercent` en el LCD de SAIs 2U y SAI suelo (eliminar valores fake `0/35/100`).
   - Mostrar chip de conteo multi-incidente (`2 fallos`, `3 fallos`) cuando un servidor acumule múltiples incidentes.
   - Reestructurar fila de controles en bahía `1U` (`⏻`, `⚡ OC`, `>_ Debug`, `🗑`) en 2 sub-filas compactas con `grid-template-columns` fijo para evitar que el rail lateral (`ToR / 4U..1U`) se desalinee en `375px`.
   - Añadir toggle **`🌿 Eco Rack`** en la cabecera de `RackFrontView` (`TOGGLE_ECO_MODE { rackId }`).
   - Mostrar precio tachado y badge `📰 ±X%` también en quick-pickers de bahía y mejoras de A/C.
   - Permitir wrap limpio en `.efv-ac-filter-dock` de A/C en `375px` cuando `🗑` se arma para confirmación.
2. **`PowerPanelSheet.tsx`:**
   - Corregir cálculo de ahorro Eco incluyendo multiplicadores de Overclock activos y filtrando `OFFLINE_FAULT`/`POWER_OUTAGE`.
   - Añadir botón `Ir a I+D` cuando la siguiente acometida esté bloqueada por tecnología.
   - Añadir indicador sutil de scroll interno (`touch-action: pan-y; overscroll-behavior: contain` aplicado a todo `.hud-drawer`).
3. **Cola Unificada de Toasts y Escala `z-index`:**
   - Unificar `.hud-news-toast`, `.hud-feedback-toast`, `.auth-recovery-toast` y futuros toasts de Logros en un único gestor priorizado (`max 1` visible, nunca tapando `.hud-top`).
   - Escala `z-index` canónica: Canvas `1` → HUD/Banners `10` → Controles cámara/lente `15` → Popovers/Drawers/FrontViews `25` → Cola de Toasts `35` → Modales (`DebugTerminal`, `WorldNewsModal`, `ProfileSheet`, `Onboarding`) `50` → `ErrorBoundary` `100`.
4. **Limpieza CSS & PWA:**
   - Eliminar `src/App.css` (plantilla Vite sin usar con `&:hover`) y ~140 líneas de CSS muerto en `hud.css`.
   - Generar iconos PWA PNG (`180x180`, `192x192`, `512x512`) y referenciarlos en `index.html` (`apple-touch-icon`) y `public/manifest.webmanifest`.
