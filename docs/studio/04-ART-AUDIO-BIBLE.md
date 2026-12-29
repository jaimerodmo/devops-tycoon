# 04 — Biblia de Arte 2.5D, Grabados de Prensa y Audio Procedural (`07`, `08`)

> **Propietarios:** `07-art-director-pixi` (Dirección de Arte Pixel-Art HD PixiJS 8, Paleta, Atlas y Grabados SVG) · `08-audio-juice` (Motor Web Audio Procedural y Game Juice) · `05-ux-ui-designer` (Design System Mobile-First v3.0 *Slate-Steel Pixel Bevel*)  
> **Estado:** **GOLD MASTER v3.0 CERTIFICADO — Refactor Visual v3.0 (*Slate-Steel Pixel Bevel* + Pixel Art HD) completado**  
> **Objetivo:** Acabado visual y sonoro AA/AAA a 60 FPS estables en GPU móvil (`resolution <= 2`, `VRAM <= 4 MB`, `0 KB` de assets de audio externos, `0` colisiones en `375x812`/`390x844`).

---

## 0. Dirección Artística Oficial v3.0 — *Slate-Steel Pixel Bevel* + Pixel Art HD

> *Referencia oficial aprobada por el CEO:* `1798459764141.jpg` (Resoluciones D1–D5).

### 0.1 Tabla Maestra de Design Tokens Compartidos (Canvas PixiJS 8 ↔ UI React 19)

| Token CSS | Valor Hex | Uso en UI / Canvas |
| :--- | :---: | :--- |
| `--dt-bg` / `--bg` | `#1e3145` | Fondo exterior viewport, `theme-color` PWA y manifest |
| `--dt-bg-canvas` / `bgSlateMid` | `#263b52` | Fondo principal del canvas detrás del diorama isométrico |
| `--dt-panel-bg` | `#2c435c` | Paneles, cabecera HUD, drawers, carcasas y marcos modales |
| `--dt-panel-surface` | `#365270` | Superficie de tarjetas y botones biselados |
| `--dt-panel-elevated` | `#426487` | Botones chunky del dock y estados elevados |
| `--dt-panel-inset` | `#19293a` | Pozos de barras, inputs, contadores y tarjetas interiores |
| `--dt-bevel-light` / `--dt-bevel-dark` | `#698eb2` / `#1c2e41` | Luz superior y sombra inferior del bisel pixel |
| `--dt-ink-border` / `pixelInk` | `#121d29` / `#18222D` | Contorno canónico pixel de 2px en UI / 1px en canvas |
| `--dt-gold-top` / `mid` / `dark` | `#ffd24d` / `#f2aa24` / `#b97510` | CTA dorado **`¡MEJORA!`** y transición de Era |
| `--dt-ok` / `--dt-cyan` / `--dt-amber` / `--dt-danger` | `#4ade80` / `#38bdf8` / `#fbbf24` / `#f87171` | Semántica operativa de alto contraste (WCAG AA >= 4.5:1) |
| `--font-pixel` | `'Silkscreen'` *(auto-alojada)* | Logo, Era, valores clave HUD, badges y etiquetas del dock (~21 KB offline PWA) |
| `--font-sans` / `--font-mono` / `--font-serif` | Sistema / Mono / Georgia | Descripciones (sans), Terminal SSH (mono), *El Diario del Silicio* (serif B&N) |

### 0.2 Evolución Arquitectónica Física (4 Dioramas por Era)

| Era | Escenario Físico | Materialidad Pre-Horneada (`MaterialTextureAtlas`) | Iluminación y Storytelling |
| :-: | :--- | :--- | :--- |
| **1** | **Garaje Startup** | Hormigón pulido moteado + estante de madera cálida | Ventana de garaje con haz diurno + flexo cálido en escritorio |
| **2** | **Oficina Tech + NOC** | Baldosa técnica microperforada + aluminio cepillado | Tabique acristalado NOC + tubos LED limpios |
| **3** | **Nave Datacenter Modular** | Acero antracita cepillado + franjas de seguridad | Bandejas aéreas de fibra iluminada + luz cenital fría |
| **4** | **Campus Hyperscaler** | Cerámica mate blanca/grafito + remates latón/esmeralda | Claraboya arquitectónica + barra holográfica SLO `99.999%` |

### 0.3 Mapa de Zonas Seguras Mobile-First (`375×812` / `390×844`)

1. **Zona Superior (`top: env(safe-area-inset-top)`):** HUD de 2 filas compactas + **Barra de Alerta Única Inteligente** (con pill `+N avisos` ciclable, sin apilar banners).
2. **Zona Superior-Derecha (`top: calc(116px + env(safe-area-inset-top))`):** Dock vertical de cámara y lente táctico (`>= 44×44px`) con **leyenda visual de lente** cuando `viewLens !== 'normal'`. Cero colisiones con `OnboardingOverlay`, `hud-toast-slot` ni `hud-dock`.
3. **Zona Inferior (`bottom: env(safe-area-inset-bottom)`):** Cola única de toasts, `OnboardingOverlay`, drawers con scroll táctil (`pan-y`) y dock de 5 acciones con iconos SVG propietarios (`DevOpsIcons.tsx`).

---

## 1. Dirección de Arte Canónica Isométrica (`07-art-director-pixi`)

### 1.1 Identidad Visual y Paleta Unificada (`src/canvas/palette.ts`)
- **Perspectiva:** Isométrica exacta 2:1 (`TILE_W = 84`, `TILE_H = 42`, `zIndex = gx + gy`).
- **Contorno canónico único en escena y controles de canvas:** **`#0f172a`** (`0x0f172a`, trazo `2.4–3.0px`). *(Se unifican botones de cámara y comentarios que aún citaban `#111827`; `#111827` queda reservado exclusivamente como tinta de imprenta en El Diario del Silicio).*
- **Contraste figura-fondo:** Diorama iluminado con *top-face lighting* (cara superior más clara, izquierda media, derecha sombreada + sombra proyectada bicapa) flotando sobre exterior oscuro `#0f172a`–`#16243b`.
- **Feedback visual por estado de hardware:**
  - **Apagado (`!isPoweredOn` / `OFFLINE_MANUAL`):** Chasis oscuro (`#131c2b`), velo `0x020617` (`alpha 0.32–0.38`), LEDs apagados `0x0f172a`, ventilador detenido, badge `OFF · 0W`.
  - **Overclock Tier 1 (`+20%`):** Acentos ámbar `#f59e0b` / `#fbbf24`, halos LED suaves (`4.5 rad/s`), ventilador acelerado `1.35x`.
  - **Overclock Tier 2 (`+40%`):** Acentos rosa-rojo `#f43f5e`, halos alternos magenta `#e879f9` (`11.0 rad/s`), emisión de partículas de calor ascendente desde rejillas.
  - **`OFFLINE_FAULT` (Fix Fase 3):** Mapeado explícitamente en `resolveIncidentVisualKind` con contorno rojo `#ef4444`, badge pulsátil `!`, chispas doradas y humo oscuro.

### 1.2 Arquitectura de Rendimiento GPU Móvil (Refactor Incremental Fase 3)
Para eliminar el cuello de botella `P0` actual (`redrawAll()` destruyendo toda la escena cada tick):
- **Separación por *Dirty Flags* en `ServerRoomScene.ts`:**
  1. `roomDirty`: redibuja suelo, paredes, conducciones y cartel de Era solo cuando cambian `currentEra`, `roomTier`, `isBreakerTripped`, `hasColdAisleContainment`, `powerZoneUnlocked` o `contractedGridWatts`.
  2. `spritesDirty`: reconstruye nodos de `sortableLayer` solo cuando cambia el inventario, rack asignado, estado de encendido/incidente/OC o selección; los LEDs, barras de carga/disco, velocidad de ventilador y textos de pills se actualizan **in-place** sin destruir contenedores.
  3. **Cero `new TextStyle()` en builders repetidos:** Reemplazar la asignación por tick en `buildIsoWallAcSprite` por `styles.acDigitalTemp` pre-creado.
  4. **Arreglo de ondas de calor:** Quitar `positionHeatWaves()` de las actualizaciones por tick para que el desplazamiento vertical en `handleTick` sea continuo sin saltos.
- **Presupuesto estricto:** `resolution: Math.min(window.devicePixelRatio || 1, 2)`, `autoDensity: true`, `preference: ['webgl', 'canvas']`, **pool total `<= 40` partículas** (`16` tráfico + `20` FX + `4` código binario) con cero asignaciones en `app.ticker` y **cero filtros WebGL de pantalla completa**.
- **Recuperación tras `webglcontextrestored`:** Marcar `roomDirty = spritesDirty = true` y forzar resincronización automática sin requerir clic manual en "Reiniciar vista 2D".

### 1.3 Atmósfera, Iluminación Dinámica y Evolución Visual por Era
- **4 Estados Atmosféricos Reactivos (geometría vectorial + alpha blending, sin shaders pesados):**
  1. **Operación Óptima (`< 28 °C`, red estable):** Baño frío de tiras LED superiores `#e0f2fe` (`alpha 0.14`) y destello cian en monitores del escritorio.
  2. **Estrés Térmico (`>= 32 °C` / `>= 36 °C`):** Halo cálido radial progresivo (`#f59e0b` → `#ef4444`) concentrado sobre racks calientes + 4 ondas de refracción térmica fluidas sin stutter.
  3. **Sobrecarga Eléctrica (`W > contracted`):** Parpadeo de tiras LED de pared (efecto caída de tensión), halo ámbar en el cuadro eléctrico y chispas en bastidores sobrecargados.
  4. **Apagón (`isBreakerTripped`):** Oscurecimiento nocturno (`0x061028`, `alpha 0.58`), tiras LED apagadas, cono de baliza roja de emergencia giratorio/pulsante (`6.8 rad/s`) sobre el cuadro y **solo los LEDs ámbar de SAIs encendidos** guiando al jugador.
- **Evolución Estética por Era (`currentEra` / `roomTier`):**
  | Era / Tier | Suelo y Paredes | Detalle Arquitectónico | Señalética de Pared |
  | :-: | :--- | :--- | :--- |
  | **Era 1 (Tier 1)** | Acero gris claro (`#cbd8e8` / `#94a3b8`), cables expuestos | 4 racks, garaje técnico bare metal | `CPD ERA 1 · BARE METAL` |
  | **Era 2 (Tier 2)** | Baldosas antiestáticas azul pizarra (`#bfd3e8`), molduras cian | 6 racks, marcos acristalados, LEDs continuos | `CPD ERA 2 · VIRTUALIZACIÓN` |
  | **Era 3 (Tier 3)** | Suelo titanio técnico (`#9fb4cc`), canales iluminados esmeralda/cian | 8 racks, arcos de orquestación | `CPD ERA 3 · KUBERNETES` |
  | **Era 4 (Tier 4)** | Estética hyperscale obsidiana/dorado-cian con acentos luminosos | 8 racks + barra holográfica SLO `99.999%` | `CPD ERA 4 · IAC & GITOPS` |

### 1.4 Capa Táctica en Canvas (`viewLens: 'normal' | 'thermal' | 'electrical'`)
Capa dedicada `tacticalOverlayLayer` activada por botón táctil (`>= 44px`), sin filtros pesados:
- **Lente Térmica (`'thermal'`):**
  - Pinta diamantes isométricos translúcidos sobre las baldosas según el campo térmico local (calor emitido por cada rack/torre atenuado por distancia y enfriado por la zona de influencia de cada A/C/CRAC/Chiller): azul frío (`#0284c7`) → cian (`#22d3ee`) → ámbar (`#f59e0b`) → rojo crítico (`#ef4444`).
  - Muestra píldoras de foco térmico (`+3.2 u/t` / `38 °C`) sobre racks y vectores animados de flujo frío desde los A/C.
- **Lente Eléctrica (`'electrical'`):**
  - Atenúa levemente el fondo (`alpha 0.25`) y traza buses luminosos isométricos desde el **Cuadro Eléctrico → SAIs → cada Rack/Torre/A/C**.
  - Color por carga del circuito: esmeralda (`< 75%`), ámbar (`75–95%`), rojo pulsante (`> 95%` / sobrecarga), con puntos animados de flujo eléctrico y etiqueta de consumo en vivo (`640 W · 18%`).

### 1.5 Ilustraciones SVG B&N Estilo Grabado de Prensa (`NewsEngravingSvg` & `ClientPortraitSvg`)
- **Regla cromática absoluta:** 100% monocromo tinta (`#111827`, `#1f2937`) sobre tonos papel prensa (`#f4f1ea`–`#d6d0c2`); **cero colores hex cromáticos** (validado automáticamente por test).
- **Modularización (Fase 2):** Extraer `<EngravingDefs>` compartido (`useId()` para tramas `sky`, `hatch`, `cross`, `dots`) usado tanto por:
  - `NewsEngravingSvg.tsx` (`viewBox="0 0 360 160"`, ampliado de 12 a **16 grabados** para los 4 nuevos eventos mundiales).
  - `ClientPortraitSvg.tsx` (`viewBox="0 0 96 96"`, **4 retratos/emblemas grabados B&N** de clientes: Founder con portátil/taza para Startup, Caja con rayo para E-commerce, Bóveda/monóculo clásico para Fintech, Antena satélite/torre para Enterprise).

---

## 2. Motor de Audio Procedural (`08-audio-juice` — Web Audio API, 0 KB Assets)

### 2.1 Arquitectura (`src/audio/`)
- **Totalmente aislado de `src/engine/`:** `AudioEngine` vive en `src/audio/` y recibe telemetría de `GameState` y triggers de eventos desde `App.tsx` y callbacks de `ServerRoomScene`.
- **Ciclo de vida móvil seguro:**
  - `unlock()`: invocado únicamente tras el primer `pointerdown` o `keydown`; no crea `AudioContext` antes.
  - En Node/Vitest o navegadores sin `AudioContext`: degrada a *no-op* silencioso sin lanzar errores.
  - `visibilitychange`: suspende el `AudioContext` al ocultar la pestaña y reanuda al volver si `!settings.muted`.
  - Bus de mezcla: `[Ambience Bus] + [SFX Bus (cap <= 8 voces)] → DynamicsCompressorNode → MasterGain → destination`.
  - Persistencia en `localStorage` (`devops_tycoon_audio_v1`): `{ muted: boolean, masterVolume: 0.7, sfxVolume: 0.85, ambienceVolume: 0.55 }`.

### 2.2 Paisaje Sonoro Ambiental Reactivo (Continuo)
| Capa Ambiental | Síntesis Procedural | Modulación en Tiempo Real (`setTargetAtTime`, `τ = 0.25s`) |
| :--- | :--- | :--- |
| **Zumbido de Sala (Hum)** | 2 osciladores `triangle/sine` ligeramente desafinados (`100 Hz` + `201.5 Hz`) con paso bajo `280 Hz`. | Ganancia proporcional a servidores encendidos y carga CPU; cae a `0` con barrido descendente en apagón; atenúa `-12 dB` al pausar (`speed === 0`). |
| **Flujo de Aire / Turbinas** | Buffer único de ruido rosa en bucle → `BiquadFilterNode (bandpass)` + segundo filtro resonante para Overclock. | Frecuencia central `280 Hz → 950 Hz` según `temperatureC`, `acTurbo` y máximo `overclockTier` (T2 añade silbido sutil agudo a `1.4 kHz` muy baja ganancia). |
| **Sobrecarga / Emergencia** | Pulso eléctrico sutil (`60 Hz` modulado) en sobrecarga; relé de emergencia (`1.1 Hz` clic seco) durante `isBreakerTripped`. | Solo activo durante `powerOverloadActive` o `isBreakerTripped`. |

### 2.3 Catálogo de Efectos Procedurales (`SoundEffectId` — 14 SFX)
| ID de Evento | Disparador | Síntesis (Web Audio) | Cooldown Mín. |
| :--- | :--- | :--- | :-: |
| `ui_click` | Tabs, velocidad, cerrar modal | Pulso corto filtrado `1.8 kHz`, decay `14 ms` | `30 ms` |
| `power_toggle_on` | `TOGGLE_SERVER_POWER` (ON) | Clic mecánico + barrido ascendente `140 → 420 Hz` (`180 ms`) | `80 ms` |
| `power_toggle_off` | `TOGGLE_SERVER_POWER` (OFF) | Clic mecánico + barrido descendente `360 → 90 Hz` (`220 ms`) | `80 ms` |
| `overclock_step` | `SET_SERVER_OVERCLOCK` | Acorde sintético `triangle` (`440/587/784 Hz` según tier) | `60 ms` |
| `ssh_key` | Tecla / comando en `DebugTerminalModal` | Micro-ráfaga de ruido bandpass `2.4–3.6 kHz` (`18 ms`, pitch aleatorio) | `35 ms` |
| `ssh_ok` | Comando diagnóstico / fix correcto | Doble tono limpio `523 → 784 Hz` (`140 ms`) | `100 ms` |
| `ssh_error` | Fix erróneo / host caído / acción rechazada | Doble pulso cuadrado filtrado `165 → 130 Hz` (`180 ms`) | `120 ms` |
| `breaker_trip` | `isBreakerTripped: false → true` | Impacto grave `70 Hz` + arco eléctrico ruido `1.2 kHz` + caída de turbina (`450 ms`) | `500 ms` |
| `breaker_reset` | `RESET_BREAKER` aceptado | Clack de palanca metálica + subida de hum (`320 ms`) | `300 ms` |
| `alarm_incident` | Nuevo incidente en `activeIncidents` | Beeper SRE de 2 pulsos suaves `880 / 660 Hz` (no estridente) | `1200 ms` |
| `door_bell` | Llegada `DELIVERED_AT_DOOR` | Timbre recepción 2 notas `659 → 523 Hz` (senoidal con decay) | `400 ms` |
| `door_slide` | Apertura/cierre de puerta corredera | Ruido filtrado paso banda con barrido `600 → 1200 Hz` (`260 ms`) | `300 ms` |
| `newspaper_rustle` | Abrir/cerrar *El Diario del Silicio* | Doble envolvente rápida de ruido paso alto `2.2 kHz` (`160 ms`) | `200 ms` |
| `milestone_chime` | Contrato completado, I+D lista, Era, Logro | Arpegio cálido de 3–4 notas (`C5-E5-G5-C6`, decay `450 ms`) | `500 ms` |

---

## 3. Game Juice y Micro-Feedback Visual (`07` + `08`, Fase 3)

1. **Easing Cinematográfico de Cámara:** Al abrir `DebugTerminalModal`, seleccionar un Rack o volver a vista general, la interpolación usa `easeInOutCubic` (`0.38 s`) con encuadre calibrado para no quedar tapado por el teclado/modal en `375x812`.
2. **Camera Shake Sutil (Trauma Amortiguado):** Desplazamiento máximo `±6 px` con decaimiento exponencial (`0.35 s`) disparado solo en **apagón (`isBreakerTripped`)**, **explosión de PSU** y **avance de Era**; se desactiva automáticamente si `window.matchMedia('(prefers-reduced-motion: reduce)').matches`.
3. **Números Flotantes Económicos y de Hito:** Extensión del pool pre-asignado `floatingTexts` (`MAX_FLOATING_TEXTS = 6`) para mostrar ingresos de ciclo (`+$380`), pagos de contrato (`+$1,400`), reparaciones (`-4 Burnout`) y compras (`-$480`) con tipografía nítida `#f8fafc` sobre pill `#0f172a`, evitando saturación visual.

---

## 4. Ciclo 2 · Fase 3: Paisaje Sonoro Adaptativo "Lo-Fi Ops", Ducking y Háptica Móvil (`IN-4`)

- **Bus Musical (`musicBus → musicFilter → compressor`):** Progresión cálida de piano eléctrico procedural (`Cmaj9 → Am9 → Fmaj9 → G6/9`) con pulso grave sutil cuando `avgCpuLoadRatio >= 0.65`.
- **Control Estricto de Voces:** Toda nota musical usa `trackVoice()` y cede prioridad si `activeVoices >= MAX_CONCURRENT_VOICES - 2`, garantizando siempre **`<= 8` voces concurrentes** y margen para alertas críticas.
- **Ducking en Modales (`setModalDucking(ducked)`):** Atenúa ganancia musical (`× 0.42`) y cierra filtro paso bajo (`2400 Hz → 720 Hz`) cuando se abren paneles de lectura o decisión.
- **Silencio Limpio:** Detiene el secuenciador y pone `musicBus` a silencio inmediato en `muted`, `!musicEnabled`, `isPaused`, `!pageVisible`, `isBreakerTripped` o `dispose()`.
- **Nuevos SFX Fase 3:** `runbook_trigger` (arpegio suave), `crew_hire` (tríada ascendente cálida) y `postmortem_complete` (acorde resolutivo); estéreo opcional cuando `createStereoPanner` esté disponible.
- **Háptica Móvil Opcional:** `navigator.vibrate` encapsulado y desactivable (`hapticsEnabled`, `muted`) en conmutaciones de energía, overclock, apagón/rearme, contratación, postmortem e hitos.

