# 03 — Plan de Ejecución por Fases y Art & Quality Gates (Refactor Visual v3.0)

> **Orquestación:** `01-game-director` · `07-art-director-pixi` (Gatekeeper Visual) · `09-qa-playtest-lead` (Gatekeeper Técnico y QA)  
> **Ejecución por Disciplina:** `03-gameplay-level` · `05-ux-ui-designer` · `06-engine-architect` · `07-art-director-pixi` · `08-audio-juice` · `09-qa-playtest-lead`  
> **Estado:** **FASE 0–1 MERGED EN `main` · FASE 2 IMPLEMENTADA (`feat/visual-v3-phase2-hardware-catalog`) — GATE 2 APROBADO, PENDIENTE DE REVISIÓN CEO**

---

## 1. Principios de Ejecución e Invariantes del Refactor

1. **1 Fase = 1 Rama desde `main` = 1 PR Verificada:** Ninguna fase comienza hasta que la anterior haya pasado su **Art & Quality Gate** y se haya fusionado en `main`.
2. **Desacoplamiento Estricto del Motor (`06-engine-architect`):**
   - **Prohibido modificar `src/engine/**`, `src/data/**`, `src/services/**` y `api/**`** durante las Fases 1–4.
   - Todas las suites *headless* existentes (`soak.test.ts`, `serialization.test.ts`, `phase1Solvency.test.ts`, `phase3Automation.test.ts`, `phase4Endgame.test.ts`, `balance.test.ts`) deben permanecer **100% intactas y en verde** en cada PR.
   - Cero impacto en `CURRENT_SAVE_VERSION` ni en `public.game_saves.state_json` (Supabase).
3. **Validación Obligatoria en Cada PR:** `npm run typecheck`, `npm run lint` (`oxlint --deny-warnings`), `npm test` y `npm run build` en verde sin excepciones.
4. **Actualización Transparente de Tests Visuales:** Los tests específicos del anterior estilo *Option A* que fijaban literales antiguos (p. ej. `#131822` en `src/canvas/canvasPhase2Redesign.test.ts`) se actualizarán **en la fase exacta en que migre ese módulo** para validar los nuevos contratos pixel-art (`#263B52`, `scaleMode: 'nearest'`, `antialias: false`, `roundPixels: true`, `TILE_W = 64`, `GRID_SIZE = 10`), sin relajar jamás los guardrails de rendimiento ni de accesibilidad.

---

## 2. Mapa General de Fases (0 → 4)

| Fase | Rama Sugerida | Objetivo Principal | Líderes | Dependencias |
| :-: | :--- | :--- | :--- | :--- |
| **0** | `docs/visual-refactor-art-bible` | Auditoría, Dictamen del Director de Arte, Biblia Técnica Pixel Art y Plan de Fases *(sin tocar `src/`)* | `07` + `01` + `05` + `03` | Aprobación del CEO (D1–D5) |
| **1** | `feat/visual-v3-phase1-pixel-foundation` | Pipeline Pixel Bakery (`nearest-neighbor`), rejilla `64×32` (`10×10`), arquitectura de sala, suelo técnico/rejillas, muros, bandejas aéreas y 4 temas de Era | `07` + `03` + `09` | Fase 0 aprobada |
| **2** | `feat/visual-v3-phase2-hardware-props` | Catálogo completo de hardware pixel-art (5U, 1U/2U/Blade/K8s/GPU, Torre, FW, A/C/CRAC/Chiller/DTC, Generadores amarillos/SAI) + Oficina DevOps + Contención Pasillo Frío | `07` + `09` | Gate 1 aprobado |
| **3** | `feat/visual-v3-phase3-characters-fx-lighting` | Personajes pixel-art 4-dir (Ingeniero + 4 Crew + Repartidor con carro), globos diegéticos, partículas pixeladas (`<=40`), apagón/sobrecarga, lentes tácticas y cámara pixel-snap | `07` + `08` + `09` | Gate 2 aprobado |
| **4** | `feat/visual-v3-phase4-ui-redesign-qa` | Rediseño integral UI React v3.0 (Slate-Steel Pixel Bevel, fuente pixel auto-alojada, iconos pixel `16×16`, HUD, dock, frontales, terminal, prensa, modales) + Gold Master QA | `05` + `07` + `09` + `01` | Gate 3 aprobado |

---

## 3. Desglose Detallado por Fase y Art & Quality Gates

### Fase 1 — Fundación Técnica Pixel-Art & Arquitectura de Sala (`10×10`)
- **Rama:** `feat/visual-v3-phase1-pixel-foundation`
- **Responsables:** `07-art-director-pixi` (implementación canvas), `03-gameplay-level` (verificación de pasillos y slots), `09-qa-playtest-lead` (tests de pipeline y rendimiento).
- **Entregables en `src/canvas/`:**
  1. Nuevo módulo `src/canvas/pixelArt/`:
     - `pixelBuffer.ts`: rasterizador entero puro (`Uint32Array`), primitivas isométricas 2:1 exactas, tramado Bayer 2×2, contorno automático de 1 px `#18222D` y mapeo por paleta indexada.
     - `pixelAtlas.ts`: empaquetador de atlas `HTMLCanvasElement` → PixiJS 8 `Texture` con `scaleMode: 'nearest'`, gestión `destroy()` y fallback headless seguro para Vitest.
  2. Actualización de `src/canvas/PixiCanvas.tsx` y `src/canvas/pixiCanvas.css`: `antialias: false`, `roundPixels: true`, `TextureSource.defaultOptions.scaleMode = 'nearest'`, fondo `#263B52`, `image-rendering: pixelated; image-rendering: crisp-edges;`.
  3. Actualización de `src/canvas/isoMath.ts`: `TILE_W = 64`, `TILE_H = 32`, `GRID_SIZE = 10`, nuevas coordenadas de `COMPUTE_SLOTS`, `COOLING_SLOTS`, `POWER_SLOTS`, `NETWORK_SLOTS`, `DOOR_RECEPTION_SLOTS` y zona de `OFFICE_TILES` manteniendo BFS y *round-trip* 100% válidos.
  4. Actualización de `src/canvas/palette.ts` y `src/canvas/ServerRoomScene.ts` (`roomShellLayer`, `floorConduitLayer`, `overheadTrayLayer`):
     - Suelo técnico elevado con baldosas alternas + rejillas perforadas en el pasillo frío.
     - Muros con grosor real y canto de losa recortada, puerta de seguridad `EXIT`, cuadro eléctrico mural interactivo, reloj analógico, extintor y extractores murales.
     - Bandejas aéreas tipo escalerilla con mazos multicolor y bajantes traseros a racks.
     - Suelo beige y tabique cutaway de la Oficina/Breakroom DevOps + evolución arquitectónica por Eras 1–4.
- **Art & Quality Gate 1 (Obligatorio antes de Fase 2):**
  - [ ] **`07-art-director-pixi`:** Verificación de pixel-perfect real (0 desenfoque bilineal, 0 *jaggies* en diagonales 2:1, proporciones fieles a la referencia y contraste figura-fondo validado en Eras 1–4).
  - [ ] **`09-qa-playtest-lead`:** Tests unitarios de `PixelBuffer` + `PixelAtlas` headless, round-trip `isoToScreen`/`screenToIso` en `10×10`, `computeStructuralSpritesSignature` sin rebuilds por telemetría volátil, `React.StrictMode` + `webglcontextlost` sin fugas, `typecheck`/`lint`/`test`/`build` en verde.

---

### Fase 2 — Catálogo Completo de Hardware, Props y Oficina DevOps Viva
- **Rama:** `feat/visual-v3-phase2-hardware-props`
- **Responsables:** `07-art-director-pixi` (horneado de sprites y props), `09-qa-playtest-lead` (validación de estados, depth sorting y hitboxes).
- **Entregables en `src/canvas/`:**
  1. `src/canvas/pixelArt/hardwareBakery.ts`: horneado determinista de todos los equipos del juego:
     - **Armario Rack 5U (`hw_rack_cabinet_5u`):** frontal detallado con bahías `1U` ToR + `4U` payload + vista trasera/lateral con parcheo multicolor + estados `eco`, `selected`, `breakerTripped`.
     - **Módulos de Rack:** `hw_switch_basic`, `hw_switch_gigabit`, `hw_rack_1u`, `hw_rack_2u_ent`, `hw_ups_basic`, `hw_blade_hypervisor` (Era 2), `hw_k8s_worker_node` (Era 3), `hw_gpu_ai_cluster` (Era 4), cada uno con variantes visuales nítidas para `ONLINE`, `OFF` (`OFFLINE_MANUAL`), `OC1`, `OC2` y fallos (`OFFLINE_FAULT`, `DISK_FULL`, `HUNG`, `THERMAL_THROTTLED`).
     - **Equipos de Suelo y Pared:** `hw_tower_recycled`, `hw_firewall_edge`, `hw_cooling_ac_basic`, `hw_cooling_crac` (doble ventilador como en la referencia), `hw_cooling_chiller`, `hw_cooling_liquid_loop`, y **`hw_ups_floor`** (generador amarillo Caterpillar industrial con conductos rojo/negro).
  2. `src/canvas/pixelArt/officePropsBakery.ts`: mobiliario pixel-art de la Oficina DevOps (escritorios con doble monitor, sillas, pizarra con diagrama/post-its, cafetera sobre mueble de madera, máquina expendedora, papelera, estantería, cajas/palets de recepción).
  3. **Contención de Pasillo Frío (`hasColdAisleContainment`):** arcos y techo de cristal pixelado translúcido con tramado Bayer sobre el pasillo central de rejillas perforadas.
  4. Migración de `src/canvas/hardwareSprites.ts` a sprites pre-horneados con LEDs/ventiladores actualizados *in-place* y hitboxes táctiles `>= 44×44px` en pantalla móvil.
- **Art & Quality Gate 2 (Obligatorio antes de Fase 3):**
  - [x] **`07-art-director-pixi`:** Revisión visual del catálogo completo (14 hardware + 5U + oficina + contención); diferenciación instantánea a golpe de vista entre `ON`, `OFF`, `OC1`, `OC2` y `FAULT` en `375×812`; cero solapamiento visual de bandejas sobre LEDs de racks.
  - [x] **`09-qa-playtest-lead`:** Verificación de VRAM de atlas (`<= 4 MB`), `0` alocaciones en `ticker`, depth sorting limpio (`zIndex = (gx + gy) * 100 + subLayer`), todos los hitboxes clicables sin solapamientos y `typecheck`/`lint`/`test`/`build` en verde.

---

### Fase 3 — Personajes Pixel-Art, Animaciones, Feedback Diegético e Iluminación
- **Rama:** `feat/visual-v3-phase3-characters-fx-lighting`
- **Responsables:** `07-art-director-pixi` (personajes, FX, iluminación y lentes), `08-audio-juice` (sincronización de triggers de audio/háptica con nuevas animaciones), `09-qa-playtest-lead` (presupuesto de partículas y `prefers-reduced-motion`).
- **Entregables en `src/canvas/`:**
  1. `src/canvas/pixelArt/characterBakery.ts`: sprites pixel-art (`18×32 px` lógicos) en **4 direcciones (`SE`, `SW`, `NE`, `NW`)** con paletas indexadas para:
     - Ingeniero Principal + los **4 roles de `CREW_ROLES`** (`junior_ops`, `sre_oncall`, `thermal_hw_eng`, `cloud_architect`) + `Courier` (uniforme naranja + carro/dolly azul con ruedas).
     - Poses contextuales reales: caminar (4 frames), trabajar con portátil frente a rack, reparar con llave inglesa, **instalar servidor 1U/2U con ambas manos**, empujar carro de reparto, trabajar sentado en el escritorio de la Oficina DevOps y descansar tomando café en el breakroom.
  2. Reescritura de `src/canvas/DevOpsEngineerSprite.ts` y `src/canvas/CourierSprite.ts` consumiendo los frames del atlas (`0` `Graphics` articulados por frame).
  3. **Feedback Diegético Pixel-Art:**
     - Globos blancos nítidos con borde `#18222D` y puntero triangular (`+$150`, `+$450`, `!` amarillo/rojo, llave inglesa, disco, enlace roto).
     - Pool estricto `<= 40` sprites pixelados: **llamas pixeladas y humo** sobre racks con fallo/sobrecalentamiento, chispas PSU, paquetes `2×2px` viajando por bandejas aéreas, ondas térmicas OC2 y vapor de café.
  4. **Atmósfera Reactiva y Lentes Tácticas:**
     - Oscurecimiento de apagón con cartel `EXIT`, baliza roja y SAIs amarillos encendidos; estrés térmico y sobrecarga eléctrica respetando `prefers-reduced-motion`.
     - Lentes `thermal` y `electrical` en `src/canvas/tacticalOverlay.ts` adaptadas a baldosas `64×32` con tramado pixelado y atenuación automática (`alpha 0.25`) de bandejas aéreas.
     - Cámara con *integer-snapping* al terminar easing/pan para nitidez absoluta.
- **Art & Quality Gate 3 (Obligatorio antes de Fase 4):**
  - [ ] **`07-art-director-pixi`:** Revisión de siluetas y animaciones de los 6 personajes (sin clipping en racks ni tabique de oficina), claridad de globos diegéticos y transición suave entre vistas normal/térmica/eléctrica/apagón.
  - [ ] **`09-qa-playtest-lead`:** Verificación estricta de pool `<= 40` partículas, `0` alocaciones en `ticker`, `prefers-reduced-motion` probado, 60 FPS objetivo sin *stutter* en cámara/zoom y `typecheck`/`lint`/`test`/`build` en verde.

---

### Fase 4 — Rediseño Integral UI/UX React v3.0 & Certificación Gold Master Visual
- **Rama:** `feat/visual-v3-phase4-ui-redesign-qa`
- **Responsables:** `05-ux-ui-designer` (implementación React + CSS + iconos pixel), `07-art-director-pixi` (validación estética de cohesión Canvas ↔ UI y logo pixel-art), `09-qa-playtest-lead` (auditoría DOM `375×812` / `390×844` y certificación final), `01-game-director` (firma de cierre).
- **Entregables en `public/`, `index.html`, `src/index.css` y `src/ui/`:**
  1. Empaquetado offline-PWA de fuente pixel geométrica (`public/fonts/`) + tokens v3.0 *Slate-Steel Pixel Bevel* en `src/index.css` + `<meta name="theme-color" content="#1e3145" />`.
  2. **Iconografía Pixel SVG `16×16` (`crispEdges`)** en `src/ui/DevOpsIcons.tsx` y logotipo pixel-art `devops Tycoon` sobre placa de circuito para `AuthGate.tsx` y transiciones de Era.
  3. **HUD Superior y Dock Inferior (`HudOverlay.tsx` + `hud.css`):**
     - Header metálico biselado de 2 filas compactas (`<= 104px` sin safe-area) + tarjeta flotante biselada `Tarea / OKR activo` + controles compactos `Velocidad` y `Ajustes`.
     - Dock táctil inferior con botones biselados chunky (`>= 44×44px`) y estado dorado destacado con bocadillo **`¡MEJORA!`** cuando haya mejoras/I+D/Era disponibles.
  4. **Rediseño Cohesionado de Todas las Superficies:**
     - `RackFrontView` y `EquipmentFrontView`: frontales metálicos pixel-biselados con LEDs cuadrados nítidos y controles `⏻`, `⚡ OC`, `>_ Debug`.
     - `DebugTerminalModal`: carcasa rugerizada biselada azul acero + terminal monospace de máxima legibilidad.
     - `WorldNewsModal`: marco exterior biselado azul pizarra preservando intactos el papel prensa `#f4f1ea` y los grabados B&N `#111827` (`NewsEngravingSvg` y `ClientPortraitSvg`).
     - `PowerPanelSheet`, `TechTreePanel`, `ContractsPanel`, `CrewPanel`, `RunbooksPanel`, `TelemetryCharts`, `EraProgressSheet`, `ProfileSheet`, `OnboardingOverlay`, `PostmortemModal`, `ShiftHandoverModal`, `FinancialCrisisModal`.
  5. **Cierre Documental:** Actualización de `docs/studio/04-ART-AUDIO-BIBLE.md` a v3.0 y registro oficial de los 4 Gates en `docs/studio/05-QA-GATE-REPORTS.md`.
- **Art & Quality Gate 4 — Certificación Final Visual v3.0:**
  - [ ] **`07-art-director-pixi`:** Aprobación global de cohesión estética Canvas ↔ UI, fidelidad superior a la referencia y nitidez Retina.
  - [ ] **`05-ux-ui-designer`:** 0 colisiones en `375×812` y `390×844`, todos los controles `>= 44×44px`, `100dvh`, `safe-area-inset-*`, `0` dependencias de `:hover`, legibilidad validada en SSH y *El Diario del Silicio*.
  - [ ] **`09-qa-playtest-lead`:** Suite completa Vitest (incluyendo soak tests 3.000+ ticks, serialización `v0..v12`, DOM interactivo y ciclo de vida PixiJS/Audio), `oxlint --deny-warnings`, `typecheck` y `vite build` en verde; firma **`APPROVED`** en `docs/studio/05-QA-GATE-REPORTS.md`.
  - [ ] **`01-game-director`:** Ratificación ejecutiva de cierre del Gran Refactor Visual v3.0.
