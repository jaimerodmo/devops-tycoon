# 02 — Biblia de Arte y Arquitectura Técnica Pixel Art HD (PixiJS 8 + React UI)

> **Propietarios:** `07-art-director-pixi` (Pipeline Pixel Art PixiJS 8, Paleta, Shaders/Atlas y Sprites) · `05-ux-ui-designer` (Design System v3.0, Tokens CSS, Tipografía e Iconografía Pixel) · `03-gameplay-level` (Layout Espacial `10×10`)  
> **Supervisión:** `01-game-director` · `06-engine-architect` · `09-qa-playtest-lead`  
> **Estado:** **FASE 0 — ESPECIFICACIÓN TÉCNICA BASE (pendiente de aprobación del CEO)**

---

## 1. Estándar Técnico Pixel-Perfect en PixiJS 8 (`pixi.js ^8.23.0`)

### 1.1 Configuración Obligatoria del Renderer y DOM

Para conseguir **pixel art nítido de verdad** sin desenfoque bilineal, bordes borrosos ni *shimmering* subpíxel en pantallas móviles Retina (`DPR 2–3`):

```ts
// Configuración objetivo en src/canvas/PixiCanvas.tsx (Fase 1)
import { Application, TextureSource } from 'pixi.js';

// Fuerza filtrado nearest-neighbor global en todas las texturas del motor 2D
TextureSource.defaultOptions.scaleMode = 'nearest';

await app.init({
  background: '#263B52',
  width: initialWidth,
  height: initialHeight,
  antialias: false,                                     // Prohibido antialias en pixel art
  roundPixels: true,                                    // Evita interpolación subpíxel en quads
  preference: ['webgl', 'canvas'],
  resolution: Math.min(window.devicePixelRatio || 1, 2), // Tope GPU móvil obligatorio
  autoDensity: true,
});
```

Reglas complementarias de nitidez:
- **CSS del `<canvas>` (`src/canvas/pixiCanvas.css`):** `image-rendering: pixelated; image-rendering: crisp-edges; touch-action: none;`.
- **Snapping de cámara y sprites:** `worldContainer.position.set(Math.round(cx), Math.round(cy))` al detenerse el pan/zoom; todos los `Sprite` y contenedores de hardware posicionados en coordenadas enteras (`Math.round`).
- **Zoom táctil limpio:** Durante *pinch-to-zoom* continuo se mantiene `scaleMode: 'nearest'` para respuesta táctil inmediata; los botones `+`/`-` y `autoFit` apuntan a pasos limpios (`0.5×`, `0.75×`, `1.0×`, `1.25×`, `1.5×`, `2.0×`) que maximizan la nitidez en `DPR = 2`.

### 1.2 Rejilla Isométrica Exacta 2:1

| Constante | Valor v2 (Vector) | Valor v3 (Pixel Art HD) | Motivo Técnico |
| :--- | :---: | :---: | :--- |
| `TILE_W` | `84 px` | **`64 px` lógicos** | Potencia de 2; exacto para escalonado pixel `2:1` sin derivas de redondeo. |
| `TILE_H` | `42 px` | **`32 px` lógicos** | Exactamente `TILE_W / 2`. Cada diagonal avanza exactamente `2 px` horizontales por `1 px` vertical. |
| `HALF_TILE_W` / `HALF_TILE_H` | `42 / 21` | **`32 / 16`** | Garantiza encaje sin costuras de 1 px entre baldosas adyacentes. |
| `GRID_SIZE` | `8` | **`10`** | Aloja Sala de Racks (hasta 8 armarios), Bahía de Generadores y Oficina/Breakroom DevOps con pasillos amplios. |
| `WALL_HEIGHT` | `118 px` | **`96 px` lógicos** | Proporción arquitectónica fiel a la referencia (3× `TILE_H`), suficiente para bandejas aéreas, puertas, reloj y extractores. |

Las funciones puras `isoToScreen(gx, gy, elevation)` y `screenToIso(sx, sy)` en `src/canvas/isoMath.ts` mantienen exactamente la misma firma matemática y contrato de *round-trip* verificado en `canvasPhase3.test.tsx`.

### 1.3 Pipeline de Generación: Procedural Offscreen Pixel-Buffer Atlas ("Pixel Bakery")

Descartamos dibujar cientos de primitivas vectoriales `Graphics.poly()` cada frame (causa del aspecto *cartoon* suave y alto coste de teselado) y descartamos depender de cientos de archivos PNG binarios externos. Implementaremos una **arquitectura híbrida centrada en `src/canvas/pixelArt/`**:

1. **`PixelBuffer` puro en TypeScript (`pixelBuffer.ts`):**
   - Buffer de píxeles enteros (`Uint32Array` RGBA) con primitivas deterministas 100% testables en Vitest sin navegador:
     - `setPixel(x, y, color)`, `fillRect`, `drawIsoLine2to1` (línea isométrica 2:1 sin *jaggies*), `fillIsoDiamond(cx, cy, halfW, halfH, color)`, `fillIsoPrism(...)` (top/left/right con iluminación direccional), `ditherBayer2x2(...)` (tramado ordenado para sombras y reflejos de cristal), `applyOuterOutline(inkColor)` (pasada automática de contorno externo de 1 px).
     - **Paletas indexadas para sprites de matriz (`SpriteStamp`):** permite definir iconos, personajes (4 direcciones × frames de caminar/trabajar/empujar carro/cargar servidor/beber café), accesorios de oficina y burbujas en matrices legibles de caracteres y **recolorear al vuelo** para los 4 roles de `CREW_ROLES`, el ingeniero principal, el repartidor y las 4 Eras.
2. **Empaquetado en Atlas `nearest-neighbor` (`pixelAtlas.ts`):**
   - Al inicializar `ServerRoomScene`, la Bakery hornea una sola vez las matrices/prismas en **2–3 atlas `HTMLCanvasElement` (`512×512` o `1024×1024`)** y crea `Texture`s recortadas por `Rectangle` con `scaleMode: 'nearest'`.
   - **Caché por clave semántica (`SpriteId`):** ej. `rack5u:e2:on:oc0`, `rack5u:e2:off`, `server1u:on`, `gen_yellow:idle`, `crew:sre_oncall:se:walk_0`, `bubble:warn`.
   - **Fallback headless automático:** si `document` o `getContext('2d')` no existen (Vitest/Node), retorna handles de textura seguros (`null`) sin lanzar excepciones, mientras los tests unitarios validan directamente el `PixelBuffer` puro.
   - **Hook híbrido futuro:** el registro acepta opcionalmente `Texture` cargada desde PNG/Aseprite por `SpriteId`, permitiendo sustituir cualquier sprite héroe sin tocar `ServerRoomScene.ts`.
3. **Micro-animaciones dinámicas sin alocaciones en `app.ticker`:**
   - LEDs parpadeantes, barras de carga/disco, rotores de ventilador (2–4 frames pre-horneados), llamas pixeladas (4 frames), humo, chispas y paquetes en bandejas se animan alternando `sprite.texture = frames[idx]` o moviendo `Sprite`s pre-asignados del pool (`0` llamadas a `new Graphics()`, `new Texture()` o `new TextStyle()` por frame).

---

## 2. Paleta de Colores Maestra (Canvas PixiJS 8 ↔ UI React 19)

Extraída directamente de la imagen de referencia oficial y calibrada para contraste AAA en smartphones:

### 2.1 Paleta Base del Escenario (Era 2 Referencia — Co-Location Facility)

| Grupo | Token / Clave | Hex | Uso Exacto |
| :--- | :--- | :---: | :--- |
| **Fondo & Tinta** | `bgSlateDeep` / `--dt-bg` | `#1E3145` | Fondo exterior del viewport y borde inferior del degradado |
| | `bgSlateMid` / `--dt-bg-mid` | `#263B52` | Fondo principal del canvas detrás del diorama isométrico |
| | `pixelInk` | `#18222D` | Contorno externo canónico de 1 px (nunca `#000000` puro) |
| **Arquitectura CPD** | `wallCapTop` | `#DCE4EC` | Remate superior de muros cortados |
| | `wallLeft` | `#C2CEDB` | Cara iluminada de pared trasera izquierda (`gx = 0`) |
| | `wallRight` | `#ADBACA` | Cara sombreada de pared trasera derecha (`gy = 0`) |
| | `wallBaseboard` | `#7E8E9E` | Zócalo, marcos de puertas y juntas estructurales |
| | `slabEdgeLeft` / `Right` | `#5B6B7C` / `#415060` | Canto grueso de la losa de suelo técnico recortado |
| | `floorTileA` / `floorTileB` | `#DDE4EB` / `#CFD8E2` | Baldosas alternas de suelo técnico elevado |
| | `floorSeam` | `#AEBAC7` | Líneas de junta de 1 px entre baldosas |
| | `grateBase` / `grateHole` | `#7A8896` / `#4B5764` | Rejillas perforadas de pasillo frío frente a los racks |
| **Oficina DevOps** | `officeTileA` / `officeTileB` | `#DDD0BA` / `#CFC0A6` | Suelo cálido de oficina/breakroom |
| | `woodLight` / `woodDark` | `#B88655` / `#8A5E36` | Puerta de oficina, escritorios y mueble de cafetera |
| **Hardware & Props** | `rackTop` / `rackFront` / `rackDeep` | `#404C59` / `#2D3742` / `#1D252E` | Armarios 5U, chasis 1U/2U y cavidades de bahías |
| | `trayMetalLight` / `trayMetalDark` | `#95A3B0` / `#5F6E7D` | Bandejas aéreas tipo escalerilla y soportes |
| | `genYellowTop` / `Mid` / `Dark` | `#F6C33D` / `#DF9F20` / `#A97114` | Generadores industriales / SAIs de suelo (`hw_ups_floor`) |
| | `acWhiteTop` / `Body` / `Shade` | `#EDF2F7` / `#D6E0EA` / `#B4C2D0` | Unidades HVAC / Split A/C / CRAC / Chiller |
| **Cables & Estados** | `cableCyan` / `cableOrange` / `cableYellow` | `#38BDF8` / `#F97316` / `#FACC15` | Mazos de cableado aéreo y parcheo trasero de racks |
| | `cableGreen` / `cableRed` | `#22C55E` / `#EF4444` | Fibra redundante y líneas de potencia de generador |
| **Globos & Semántica** | `bubbleBg` / `bubbleBorder` | `#F8FAFC` / `#18222D` | Globos diegéticos (`+$`, `!`, llave inglesa) |
| | `semOk` / `semWarn` / `semDanger` / `semOc2` | `#2ECC71` / `#F5B041` / `#E74C3C` / `#E879F9` | LEDs, ingresos, alertas, sobrecalentamiento y OC Tier 2 |

### 2.2 Evolución de Paleta por Eras 1–4

| Era | Nombre del Escenario | Suelo Técnico | Muros y Remates | Rasgo Arquitectónico Distintivo |
| :-: | :--- | :--- | :--- | :--- |
| **1** | **Garaje Bare Metal** | Hormigón gris moteado `#D2D7DC`/`#C6CCD2` (sin rejillas aún) | Hormigón cálido `#B7C0C9` + estantería madera `#B88655` | 1 bandeja simple gris, escritorio humilde 1 monitor, 4 slots rack |
| **2** | **Co-Location / NOC** *(Ref. CEO)* | Baldosa técnica `#DDE4EB`/`#CFD8E2` + **rejillas pasillo frío** | Panel técnico `#C2CEDB`/`#ADBACA` + señal `EXIT` verde | Bandejas multicolor, generadores amarillos, oficina con expendedora, 6 slots |
| **3** | **Datacenter K8s Tier-III** | Baldosa grafito-titanio `#9AA8B8`/`#8998A9` + guía LED cian | Acero modular `#697A8E`/`#56677B` + vidrio NOC | Doble bandeja fibra esmeralda/cian, contención pasillo frío, DTC líquido, 8 slots |
| **4** | **Campus Hyperscaler AI** | Cerámica mate clara `#E5EBF2` + islas grafito `#334155` | Panel arquitectónico `#3C4B5E` + molduras latón `#E0B44C` | Pantalla mural pixelada `SLO 99.999%`, racks GPU AI iluminados, 8 slots |

---

## 3. Reglas de Estilo Pixel Art HD (Arte y Proporciones)

1. **Contorno y Lectura:**
   - Contorno exterior continuo de `1 px` lógico en `pixelInk` (`#18222D`).
   - Bordes internos en **tono oscuro del propio material** (nunca negro puro), suavizando el contraste interno para que la silueta mande.
   - Prohibidos los *doubles* (píxeles gordos en esquinas diagonales) y el *banding* en degradados: usar 3 tonos planos por material + tramado Bayer 2×2 puntual en superficies grandes (suelo, sombras, cristal).
2. **Iluminación Direccional Canónica:**
   - Fuente de luz fija **arriba-izquierda**: Cara superior (`top`) = luz máxima; cara izquierda (`+gy`, visible al jugador) = tono medio; cara derecha (`+gx`) = tono sombra.
   - Sombras proyectadas en suelo mediante elipse/rectángulo isométrico escalonado a `1 px` en `#141D28` (`alpha 0.30`).
3. **Presupuesto de Tamaño de Sprites (Píxeles Lógicos sobre Tile `64×32`):**
   - **Armario Rack 5U:** `44×72 px` (cuerpo principal `38×56 px` con 5 bahías claramente legibles: `1U` ToR arriba de `8 px` de alto + `4U` inferiores donde cada `1U` mide `9 px` y cada `2U` mide `18 px`, con LEDs de `2×2 px` perfectamente distinguibles!).
   - **Servidor Torre de Suelo:** `28×44 px` (estética torre compacta gris/blanca o reciclada con frontal ventilado y LEDs).
   - **Firewall Perimetral:** `34×36 px` (chasis verde/acero en pared izquierda con antena/acometida fibra).
   - **Climatización Mural (Split / CRAC / Chiller / DTC):** `36×46 px` (Split compacto) hasta `48×60 px` (CRAC doble ventilador como en la referencia y Chiller/DTC con tuberías azul glicol).
   - **Generador Amarillo / SAI de Suelo (`hw_ups_floor`):** `54×44 px` (generador industrial amarillo con rejillas oscuras, tubo de escape superior y conductos rojo/negro en el suelo).
   - **Personajes (Ingeniero, 4 Crew, Repartidor):** `18×32 px` (cuerpo real ~`12×26 px`: cabeza proporcionada de `8×8 px` con cascos/pelo, torso `8×8 px` con sudadera de color de rol, piernas `8×8 px`). **4 direcciones isométricas (`SE`, `SW`, `NE`, `NW`)** y poses pre-horneadas: `idle`, `walk_0..3`, `laptop`, `wrench`, `carry_server`, `push_cart`, `sit_desk`, `coffee`.
   - **Globos Diegéticos:** `28×20 px` (iconos `!`, llave, disco, cable) y dinámicos `48×20 px` (`+$150`, `+$450`) con puntero inferior de `4×3 px`.

---

## 4. Arquitectura Espacial `10×10`, Capas y Depth Sorting

### 4.1 Mapa de Zonas del Nuevo Grid `10×10` (`03-gameplay-level` + `07-art-director-pixi`)

```text
         gy = 0 (Pared Trasera Derecha: A/C, CRAC, Chiller, Reloj, Extintor, Extractores)
        +-------------------------------------------------------------------+
gx = 0  | [FW-1] [FW-2] |  [AC-1]   [AC-3]   [AC-2]   [AC-4]   [RELOJ/EXT] |
(Pared  | [CUADRO ELÉC] |   --- Pasillo Trasero Walkable (gy = 1) ---       |
Izq.)   | [PUERTA EXIT] |  [R1-A]   [R1-B]   [R1-C]   [R1-D]  (Fila 1, gy=2)|
        | [RECEPCIÓN]   |  ::: PASILLO FRÍO CON REJILLAS PERFORADAS (gy=3)::|
        | [PALETS/CAJAS]|  [R2-A]   [R2-B]   [R2-C]   [R2-D]  (Fila 2, gy=4)|
        | [TORRES 1..4] |   --- Pasillo Central Walkable (gy = 5) ---       |
        |               |                                                   |
        | [BAHÍA ENERGÍA|  --- Pasillo Frontal (gy = 6) ---  | [OFICINA /   |
        |  GENERADORES  |                                    |  BREAKROOM   |
        |  AMARILLOS /  |  [SAI-1..4] (gx=0..3, gy=7..9)     |  DEVOPS]     |
        |  SAIs 0U]     |                                    | (gx=6..9,    |
        +----------------------------------------------------|  gy=7..9) ---+
```

- **Evolución de slots por `roomTier` (sin cambiar `ROOM_TIERS` del motor):**
  - Tier-I (`maxCabinets: 4`): `R1-A..D` activos; Fila 2 muestra bahías reservadas con marcas sutiles de suelo.
  - Tier-II (`maxCabinets: 6`): se habilitan `R2-A`, `R2-B` + 3º slot A/C + 3º Generador/SAI.
  - Tier-III/IV (`maxCabinets: 8`): las 2 filas completas de 4 racks (`8` armarios 5U) rodeando el pasillo frío con rejillas perforadas y cubierta acristalada al investigar `hasColdAisleContainment`.
- **BFS intacto:** `findIsoPath` en `src/canvas/isoMath.ts` escala limpiamente a `GRID_SIZE = 10` con los pasillos `gy = 1, 3, 5, 6` y `gx = 2, 7` siempre transitables (incluyendo la puerta de la Oficina DevOps para descansos y café).

### 4.2 Orden de Capas y Regla de Depth Sorting (`zIndex`)

| Orden | Capa PixiJS | Dirty Flag / Frecuencia | Contenido y Regla de Profundidad |
| :-: | :--- | :--- | :--- |
| `0` | `backdropLayer` | Solo en `resize()` | Fondo pizarra `#263B52` con sutil viñeta de estudio |
| `1` | `roomShellLayer` | `roomDirty` | Losa recortada, baldosas técnicas, rejillas pasillo frío, suelo beige oficina, muros traseros, puerta `EXIT`, cuadro eléctrico, reloj, extintor, extractores |
| `2` | `floorConduitLayer` | `roomDirty` | Conducciones roja/negra de generadores, guías LED Era 3–4, marcas de slots vacíos |
| `3` | `tacticalOverlayLayer` | `tacticalDirty` | Lente térmica (diamantes con tramado pixel + vectores de frío) o Lente eléctrica (buses bajo suelo) |
| `4` | `sortableLayer` | `spritesDirty` + `ticker` | `sortableChildren = true`, **`zIndex = Math.round((gx + gy) * 100) + subLayer`**:<br>`0` prop suelo · `10` unidad mural · `20` rack/torre/generador/mueble · `30` personaje/carro · `40` tabique frontal de oficina |
| `5` | `overheadTrayLayer` | `roomDirty` + `ticker` | Bandejas aéreas tipo escalerilla, mazos multicolor, bajantes traseros a racks y paquetes de datos `2×2px`. Auto-fade a `alpha 0.25` en foco o lentes tácticas |
| `6` | `atmosphereLayer` | `ticker` (sin allocs) | Contención acristalada de pasillo frío, velo térmico cálido, oscurecimiento de apagón y baliza roja de emergencia (respetando `prefers-reduced-motion`) |
| `7` | `diegeticHudLayer` | Pool fijo (`ticker`) | Globos pixel (`+$`, `!`, llave inglesa), cursor de selección y pool de partículas pixeladas (`<= 40` totales) |

### 4.3 Presupuesto Estricto de Rendimiento Móvil (`09-qa-playtest-lead`)

- **FPS objetivo:** `60 FPS` estables en dispositivos móviles de gama media (`375×812` / `390×844`).
- **Memoria GPU (VRAM):** `<= 4 MB` totales para todos los atlas procedurales pre-horneados (`max 3` texturas de `1024×1024` o `512×512`).
- **Pool de partículas:** `<= 40` sprites totales pre-asignados (`16` paquetes en bandejas + `20` FX fuego/humo/chispas/calor + `4` micro-símbolos de código).
- **Cero alocaciones en `app.ticker`:** ni `Graphics`, ni `Sprite`, ni `Text`, ni `TextStyle`, ni `Texture`.
- **Cero filtros WebGL de pantalla completa:** prohibidos `BlurFilter`/`GlowFilter`.
- **Resiliencia:** `React.StrictMode` limpio, `destroy({ children: true })` completo (incluyendo `pixelAtlas.destroy()`), y resincronización automática tras `webglcontextrestored`.

---

## 5. Sistema de Diseño UI/UX v3.0 ("Slate-Steel Pixel Bevel") (`05-ux-ui-designer`)

### 5.1 Tokens CSS Canónicos (`src/index.css`)

```css
:root {
  /* === DevOps Tycoon v3.0 — Slate-Steel Pixel Bevel System === */
  --dt-bg: #1e3145;
  --dt-bg-canvas: #263b52;

  /* Paneles metálicos biselados azul pizarra (referencia CEO) */
  --dt-panel-bg: #2c435c;
  --dt-panel-surface: #365270;
  --dt-panel-elevated: #426487;
  --dt-panel-inset: #19293a;
  --dt-bevel-light: #698eb2;
  --dt-bevel-dark: #1c2e41;
  --dt-ink-border: #121d29;

  /* CTA Dorado "Upgrade Available!" */
  --dt-gold-top: #ffd24d;
  --dt-gold-mid: #f2aa24;
  --dt-gold-dark: #b97510;
  --dt-gold-ink: #362006;

  /* Semántica operativa de alto contraste (WCAG AA >= 4.5:1) */
  --dt-ok: #4ade80;
  --dt-cyan: #38bdf8;
  --dt-amber: #fbbf24;
  --dt-danger: #f87171;
  --dt-ink: #f8fafc;
  --dt-ink-muted: #b8cadb;

  /* Bisel pixel táctil 2px (sin blur, lectura 16/32-bit nítida) */
  --dt-pixel-border: 2px solid var(--dt-ink-border);
  --dt-pixel-bevel:
    inset 2px 2px 0 var(--dt-bevel-light),
    inset -2px -2px 0 var(--dt-bevel-dark),
    0 3px 0 var(--dt-ink-border);
  --dt-pixel-bevel-pressed:
    inset 2px 2px 0 var(--dt-bevel-dark),
    inset -1px -1px 0 var(--dt-bevel-light),
    0 1px 0 var(--dt-ink-border);

  /* Radios contenidos para look pixel-biselado moderno */
  --dt-radius-sm: 4px;
  --dt-radius-md: 6px;
  --dt-radius-lg: 8px;

  /* Sistema Tipográfico Híbrido */
  --font-pixel: 'Silkscreen', 'Press Start 2P', ui-monospace, monospace;
  --font-sans: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  --font-mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
```

> **Nota sobre la fuente pixel (`--font-pixel`):** Se empaquetará una fuente pixel geométrica con soporte completo de español (`á, é, í, ó, ú, ñ, ¡, ¿`, ej. `Silkscreen` `.woff2` auto-alojado en `public/fonts/` bajo licencia SIL OFL, ~18 KB) para funcionar **100% offline en PWA** sin depender de Google Fonts ni provocar *FOUT*.

### 5.2 Reglas de Tipografía, Interacción Táctil e Iconografía

1. **Mapa Tipográfico Híbrido (Cero Fatiga en Móvil):**
   - `--font-pixel` (`10px`–`15px`, `letter-spacing: 0.02em`, `font-variant-numeric: tabular-nums`): Títulos de cabecera/modal, insignia de Era (`ERA 2`), contadores principales del HUD (`$248,550`, `99.98%`, `34°C`), etiquetas cortas del dock (`TIENDA`, `I+D`, `OPS`), badges (`OFF`, `OC2`, `¡MEJORA!`).
   - `--font-sans` (`13px`–`15px`, `line-height: 1.4`): Descripciones de hardware, contratos SLA, runbooks, biografías del equipo, postmortems, onboarding y ajustes.
   - `--font-mono` (`12px`–`13px`): Consola SSH/IPMI (`DebugTerminalModal`), visor de Syslog y tablas de desglose eléctrico/térmico.
   - **Serif Editorial (`Georgia`/`Times`)**: Reservada exclusivamente para las columnas de *El Diario del Silicio* (`#111827` sobre `#f4f1ea`).
2. **Ergonomía Mobile-First Innegociable (`375×812` / `390×844`):**
   - **Todos los controles `>= 44×44px`** con `0` solapamientos de hitboxes.
   - **Cero `:hover` funcional:** Los botones usan estados explícitos `:active` (`transform: translateY(2px)` + `--dt-pixel-bevel-pressed`), `.is-selected` (borde cian `#38BDF8` + fondo `--dt-panel-elevated`) y `.is-highlight` (estilo dorado `--dt-gold-*` cuando hay mejora/Era/I+D disponible).
   - **Viewport `100dvh`** y márgenes `env(safe-area-inset-*)` en HUD superior, dock inferior y todos los modales.
3. **Iconografía Pixel SVG (`src/ui/DevOpsIcons.tsx`):**
   - Reemplazar los iconos de trazo fino vectorial actual por **iconos pixel-art en rejilla `16×16` SVG (`shape-rendering="crispEdges"`)** con relleno multicolor + contorno `1 px` `#121D29` (martillo/cesta, stack de servidores, equipo de 3 ingenieros, matraz+árbol I+D, copo de nieve, rayo, termómetro, periódico, taza de café, engranaje, velocidad `>>`), nítidos a cualquier resolución Retina y `0 KB` de PNGs externos.

### 5.3 Anatomía de Superficies UI Rediseñadas

- **Header Superior Compacto (`<= 104px` sin safe-area):**
  - **Fila 1:** Hexágono dorado `Era` + Nombre corto de Stage · Panel de Dinero (`$248,550` + flujo neto `+$380/c`) · Medidor Eléctrico interactivo (`W / W máx` + estado del Cuadro) · Botón compacto de Velocidad (`|| / 1x / 2x / 4x`) + Engranaje (`Perfil/Ajustes`).
  - **Fila 2 (Barra de telemetría biselada):** Botón *El Diario del Silicio* (con badge de mercado `⚡`/`🛒`) · Barra de Uptime/Capacidad (`99.9% · 142/200 RPS`, abriendo Ops) · Temperatura (`27°C`, abriendo popover térmico) · Progreso de Era/Hitos.
  - **Franja Flotante Sub-Header (no bloqueante, igual que la referencia):** Izquierda: mini-tarjeta biselada `Tarea / OKR activo` (tocar abre detalle o cobra recompensa) + alerta única ciclable si hay incidente. Derecha: dock vertical compacto de Cámara (`+`, `-`, centrar, Lente Táctica).
- **Dock Inferior (5 botones biselados de `66×56px` en `375px`):**
  - `TIENDA` (con filtros rápidos Racks/Servidores/Red/Clima/Energía) · `I+D` · `OPS` (Contratos, Equipo, Runbooks, Gráficas) · `LOGS` · `CAFÉ` (estrés/burnout).
  - Cuando existe una Era lista, una tecnología investigable asequible o una mejora crítica disponible, el botón correspondiente cambia a **acabado dorado biselado** con el bocadillo flotante **`¡MEJORA!`** y destellos pixelados (desactivados con `prefers-reduced-motion`).
- **Frontales Diegéticos (`RackFrontView` & `EquipmentFrontView`):**
  - Carcasa metálica pixel-biselada con tornillos en las orejas de rack `19"`, bahías `1U`/`2U` con rejillas pixeladas, LEDs cuadrados nítidos y conmutadores físicos táctiles (`⏻`, `⚡ OC`, `>_ Debug`).
- **Consola SSH/IPMI (`DebugTerminalModal`) y *El Diario del Silicio* (`WorldNewsModal`):**
  - Ambos adoptan el marco exterior metálico biselado azul pizarra con botón de cierre pixel `✕` (`44×44px`), preservando internamente la pantalla terminal de alto contraste (`--font-mono`) y el pliego clásico B&N (`#f4f1ea`/`#111827`) respectivamente.
