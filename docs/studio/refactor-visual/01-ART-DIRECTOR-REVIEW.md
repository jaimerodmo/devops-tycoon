# 01 — Dictamen del Director de Arte: Auditoría de Referencia y Visión Visual v3.0

> **Autores:** `07-art-director-pixi` (Autoridad Visual Máxima y Gatekeeper) · `01-game-director` (Dirección de Estudio) · `05-ux-ui-designer` (Ergonomía Mobile-First) · `03-gameplay-level` (Arquitectura Espacial del CPD)  
> **Validación Técnica y QA:** `06-engine-architect` (Desacoplamiento 100% del motor) · `09-qa-playtest-lead` (Presupuesto 60 FPS y cero regresiones)  
> **Estado:** **FASE 0 — EN REVISIÓN DEL CEO (cero líneas modificadas en `src/`)**  
> **Referencia Analizada:** Concept art oficial adjunto por el CEO (*Pixel Art Isométrico HD · Stage 2: Co-Location Facility*).

---

## 1. Diagnóstico del Estado Actual vs. Norte Visual

Tras auditar los 38.427 líneas actuales del repositorio (`src/canvas/`: ~13.900 líneas; `src/ui/`: ~21.000 líneas), confirmamos dos hechos estructurales clave antes de iniciar el refactor:

1. **Desacoplamiento total garantizado (`06-engine-architect`):** Ni `src/engine/` ni `src/data/` almacenan coordenadas espaciales `(gx, gy)`, tamaños de baldosa ni estado de renderizado. Todo el plano físico del CPD vive exclusivamente en `src/canvas/isoMath.ts` y `src/canvas/ServerRoomScene.ts`. Esto permite rediseñar íntegramente el estilo visual, el grid arquitectónico y la UI **sin tocar la lógica de simulación, sin romper los tests headless y preservando el 100% de compatibilidad con las partidas guardadas en Supabase (`CURRENT_SAVE_VERSION`)**.
2. **Por qué el enfoque actual tiene techo estético:** Hoy el canvas usa `PixiJS 8` con `antialias: true` y geometría vectorial *cartoon-chunky* (`hardwareSprites.ts`: 3.837 líneas de `Graphics.poly`/`roundRect`; `DevOpsEngineerSprite.ts`: 2.088 líneas de primitivas vectoriales articuladas) sobre fondo oscuro `#131822` y un grid compacto `8×8` donde el escritorio DevOps convive sin separación física con los racks. Aunque es funcional, carece de la densidad ambiental, calidez arquitectónica y encanto táctil de un simulador *tycoon* referente.

---

## 2. Análisis Crítico de la Imagen de Referencia (`07-art-director-pixi`)

### 2.1 Qué Funciona de Maravilla (y Vamos a Adoptar como Núcleo)

| Elemento de la Referencia | Por qué Eleva el Producto a Estándar AAA/Indie |
| :--- | :--- |
| **Fondo pizarra azulado (`#263B52`) + diorama luminoso** | Sustituir el vacío casi negro (`#131822`) por un azul acero rico y cálido hace que los muros gris hormigón (`#C8D3DE`) y el suelo técnico claro (`#DCE3EA`) floten como una maqueta física tangible, mientras los racks grafito oscuro (`#2C3540`) recortan su silueta al instante. |
| **Riqueza arquitectónica real** | Suelo técnico elevado con baldosas alternas y **rejillas perforadas de pasillo frío** delante de los armarios, muros con grosor estructural y zócalo, puerta de seguridad con cartel `EXIT`, extintor, reloj analógico, ventiladores murales y palets de recepción. |
| **Bandejas aéreas de cableado multicolor** | Las bandejas metálicas tipo escalerilla con mazos de cables de colores (cian, naranja, amarillo, verde, rojo) bajando a los racks comunican *datacenter real* en menos de medio segundo. |
| **Zonificación viva con Oficina DevOps** | Separar físicamente la sala fría (suelo gris técnico) de la **Oficina / Breakroom DevOps** (suelo beige cálido `#D9CBB5`, tabique a media altura con puerta de madera, escritorios con monitores, pizarra con diagrama, cafetera y máquina expendedora) aporta alma, humor y claridad espacial. |
| **Generadores amarillos industriales + detalle trasero de racks** | El contraste cromático de los generadores amarillo Caterpillar (`#F2B830`) en la bahía de energía y los mazos de parcheo visibles en el interior/trasera de los racks enriquece la lectura por zonas. |
| **Globos diegéticos estilo pixel** | Bocadillos blancos nítidos con borde oscuro de 1–2 px (`+$150`, `+$450`, triángulo `!`, llave inglesa) y llamas pixeladas en sobrecalentamiento: legibles incluso con zoom alejado y mucho más limpios que etiquetas flotantes oscuras. |
| **UI metálica biselada azul pizarra + CTA dorado** | Los marcos biselados 16/32-bit en azul acero (`#3B5875` / `#2A415A`) con botón destacado en oro (`UPGRADE AVAILABLE!`) cohesiona el HUD con el mundo pixel-art en lugar de parecer un panel web SaaS pegado encima. |

### 2.2 Riesgos Críticos en Pantalla Móvil (`375×812` / `390×844`) y Objeciones del Director de Arte

La referencia es un **mockup conceptual de marketing**, no un viewport interactivo real en producción. Replicarla literalmente introduciría **5 problemas serios de usabilidad y rendimiento en móvil**:

1. **Riesgo 1 — Bloat vertical del Header con logotipo gigante:** En la referencia, el logo `devops Tycoon` ocupa ~40% del ancho y ~115 px de altura permanente. Sumado a `env(safe-area-inset-top)` (~47 px en iPhone), la tarjeta flotante `Task:` y el botón `SPEED 2x`, consumiría **>28% de la pantalla** tapando el CPD y sin espacio para mostrar potencia eléctrica (`W`), temperatura (`°C`), RPS ni alertas de *El Diario del Silicio*.
2. **Riesgo 2 — 6 botones en el Dock inferior en `375px`:** Colocar 6 botones cuadrados (`BUILD`, `SERVERS`, `STAFF`, `TECH TREE`, `COOLING`, `MARKET`) en `375px` deja solo `~53px` por botón con etiquetas diminutas (`8px`), provocando toques erróneos con el pulgar y fragmentando el flujo real del juego (en *DevOps Tycoon*, servidores, racks, A/C y energía conviven en la Tienda con filtros, mientras que `Ops` agrupa Contratos, Equipo, Runbooks y Gráficas).
3. **Riesgo 3 — Oclusión interactiva por bandejas aéreas:** En la foto, las bandejas de cables cruzan directamente por delante de la mitad superior de los racks traseros. En un juego táctil donde el jugador pulsa racks para ver LEDs, estado de Overclock o fallos, una bandeja opaca encima del rack **tapa los LEDs y confunde el hitbox**.
4. **Riesgo 4 — Fatiga visual con fuente pixel en textos largos:** Una tipografía bitmap pixelada queda espectacular en cifras (`$248,550`), insignias (`ERA 2`) y botones (`TIENDA`), pero resulta **ilegible y cansada en móvil** para salidas de terminal SSH (`ipmitool sel`, `df -h`), columnas de *El Diario del Silicio*, descripciones de contratos SLA o postmortems.
5. **Riesgo 5 — Escala excesivamente densa (~30 racks y ~12 personajes):** En un iPhone de `375px` de ancho sin zoom, sprites de racks tan diminutos harían imposibles de distinguir los 4 estados de LEDs, los niveles de Overclock (`OC1`/`OC2`) o la diferencia entre un servidor 1U, 2U Enterprise, Blade o GPU AI. Nuestro motor (`ROOM_TIERS`) opera con **4 → 6 → 8 armarios 5U**, lo cual es una ventaja enorme: podemos dar a cada armario un tamaño **más chunky, heroico y perfectamente tocable (`>= 44×44px`)**.

---

## 3. Mejoras Concretas del Director de Arte para Superar la Referencia

Proponemos **6 mejoras estratégicas** que conservan al 100% la magia de la imagen adjunta y la elevan a un videojuego táctil referente:

1. **Logo Heroico fuera del Gameplay:** Mover el logo pixel-art con circuito impreso (`devops Tycoon`) a la **pantalla de inicio/acceso (`AuthGate`)**, pantalla de carga y banners de cambio de Era. Durante la partida, la barra superior queda 100% dedicada a telemetría legible y compacta (`<= 104px` sin safe-area), dejando **más del 72% del viewport libre para el diorama**.
2. **Bandejas Aéreas Inteligentes y Vivas:** Trazar el tronco principal de bandejas siguiendo el perímetro de los muros y los **pasillos de circulación** (nunca bloqueando el frontal de los racks), con bajantes limpios hacia la trasera de cada armario. Además:
   - **Auto-desvanecimiento táctico:** al enfocar un rack o activar las lentes Térmica/Eléctrica, las bandejas bajan suavemente a `alpha = 0.25`.
   - **Paquetes de datos pixelados vivos:** micro-pulsos luminosos de `2×2px` recorriendo los mazos de fibra según el tráfico real (`servedRps`).
3. **Sistema Tipográfico Híbrido ("Pixel Display + Tech Sans + Mono"):** Usar fuente pixel geométrica nítida para títulos, badges, cifras del HUD, globos flotantes y botones del dock; fuente *sans* técnica limpia (`>= 13px`) para descripciones y contratos; y *monospace* tabular para la terminal SSH y syslog.
4. **Grid Arquitectónico `10×10` con Zonas Dedicadas (Sin Tocar el Motor):** Expandir el plano visual en `isoMath.ts` de `8×8` a **`10×10` baldosas exactas `64×32` px lógicos** (2:1 real):
   - **Pared Trasera Izquierda (`gx = 0`):** Acometida de fibra / Firewalls perimetrales, **Puerta de Seguridad `EXIT` + Zona de Recepción/Palets**, y **Cuadro Eléctrico interactivo** con señal de alto voltaje.
   - **Pared Trasera Derecha (`gy = 0`):** Muro de climatización (Split A/C → CRAC → Chiller → Circuito Líquido DTC), extractores murales, reloj analógico y extintor.
   - **Núcleo Central (`gx = 2..6, gy = 2..6`):** 2 filas de armarios 5U (4 en Tier-I, 6 en Tier-II, 8 en Tier-III/IV) separadas por un **pasillo frío con rejillas perforadas** + bahía adyacente para Torres de suelo.
   - **Bahía de Energía Frontal-Izquierda (`gx = 0..2, gy = 7..9`):** **Generadores amarillos Caterpillar / SAIs de suelo (`hw_ups_floor`)** unidos por canalizaciones eléctricas roja/negra al suelo técnico.
   - **Oficina / Breakroom DevOps Frontal-Derecha (`gx = 6..9, gy = 7..9`):** Suelo beige cálido, tabique a media altura con puerta de madera, escritorios con monitores, pizarra de arquitectura, cafetera y máquina expendedora donde descansa el equipo durante pausas/burnout.
5. **Dock Inferior Táctil de 5 Botones Chunky (o 6 si el CEO lo prefiere — ver Decisión 2):** En `375px`, **5 botones biselados de `66×56px`** (`TIENDA`, `I+D`, `OPS`, `LOGS`, `CAFÉ`) con iconos pixel-art de `24×24px` (renderizados desde matrices `16×16` o `24×24` a píxel exacto) y **callout dorado flotante `"¡MEJORA!"`** cuando haya I+D disponible, Era lista o mejora asequible. *(Incluimos también el diseño de tarjeta flotante `OKR / Tarea activa` bajo el HUD superior, alineada exactamente con la tarjeta `Task:` de la referencia).*
6. **Evolución Visual Real de 4 Eras (La Referencia es nuestra Era 2):** En lugar de un único escenario estático, la imagen de referencia se convierte en el punto de referencia icónico de **Era 2 (Co-Location / Virtualización)**, y diseñamos una progresión arquitectónica espectacular desde el **Garaje Startup (Era 1)** hasta **Kubernetes Tier-III (Era 3)** y **Campus Hyperscaler AI (Era 4)**.

---

## 4. Integración Visual de Todas las Mecánicas Propias de *DevOps Tycoon*

Todas las mecánicas existentes en `src/engine/` que no aparecen literalmente en la foto tendrán una representación **100% nativa en Pixel Art Isométrico HD**:

| Mecánica Propia del Motor | Representación Visual Pixel-Art HD en Escena + UI |
| :--- | :--- |
| **Servidores Apagados (`!isPoweredOn` / `OFFLINE_MANUAL`)** | Chasis oscurecido (`#1E2630`), LEDs completamente apagados (`#111720`), ventiladores detenidos, mazos de cable del rack atenuados y micro-insignia pixel `OFF` en el frontal (0 W). |
| **Overclock Tier 1 (`+20%`) y Tier 2 (`+40%`)** | **OC1:** Barra de LEDs ámbar brillante (`#F59E0B`), ventiladores a 1.35× y etiqueta pixel `OC1`. **OC2:** LEDs pulsantes fucsia/rojo (`#F43F5E` / `#E879F9`), partículas pixeladas ascendentes de distorsión térmica ámbar (sin fuego, para no confundir con incidente) y etiqueta `OC2`. |
| **Contención de Pasillo Frío (`hasColdAisleContainment`)** | Estructura modular de **arcos metálicos y paneles de cristal pixelado translúcido (`alpha 0.32`)** cubriendo el pasillo de rejillas perforadas entre la Fila 1 y Fila 2 de racks, con puertas correderas de vidrio en los extremos y flechas pixel cian de aire frío circulando por el suelo. |
| **Cuadro Eléctrico, Sobrecarga y Apagón (`isBreakerTripped`)** | **Normal:** Armario mural eléctrico interactivo en pared trasera izquierda con icono de rayo amarillo y LED verde. **Sobrecarga:** Parpadeo sutil de luminarias (desactivado en `prefers-reduced-motion`) + chispas pixeladas en el cuadro. **Apagón:** Velo nocturno azul profundo (`#0A1526`, `alpha 0.56`), cartel `EXIT` verde encendido, baliza roja pixelada pulsando sobre el cuadro eléctrico y **solo los SAIs/Generadores amarillos con sus barras LED ámbar brillando** para guiar al jugador al rearme en 1 toque. |
| **Modo Eco (`ecoModeActive` global o por rack)** | Indicador pixel de hoja/rayo esmeralda sobre el rack o cuadro + atenuación energética suave en LEDs y tiras de luz. |
| **Incidentes Multi-tipo (`activeIncidents`)** | Globos pixel blancos de alto contraste + micro-animación específica: **Sobrecalentamiento** = llamas pixeladas naranja/amarillo + humo gris desde la rejilla superior (homenaje directo a la foto) + globo `!`; **Fallo PSU (`OFFLINE_FAULT`)** = chispas eléctricas cian/oro + humo oscuro + globo rojo `!`; **Disco lleno** = globo con cilindro de disco ámbar; **Cable suelto (`NETWORK_ISOLATED`)** = cable pixelado colgando lateralmente + globo de enlace roto; **Hung/Reboot** = globo de llave inglesa / reloj de arena pixelado. |
| **Entregas Físicas (`pendingDeliveries` + `CourierSprite`)** | El repartidor pixelado (chaleco naranja y gorra) entra por la puerta de seguridad empujando un **carro/plataforma azul con ruedas** (como en la referencia) y apila cajas de cartón pixeladas sobre palets en la zona de recepción. Al pulsar, el ingeniero o `Junior Ops` recoge la caja y realiza la animación de **deslizar un servidor 1U/2U con ambas manos dentro del rack**. |
| **Equipo DevOps (`CREW_ROLES`, 4 roles)** | Cada rol viste sudadera de color distintivo + cascos pixelados: **Junior Ops** (azul `#2E86DE`), **SRE de Guardia** (esmeralda `#22A06B`), **Ing. Térmico/HW** (ámbar `#E59400`), **Arquitecto Cloud** (violeta `#8B5CF6`). Cuando trabajan usan portátil/llave inglesa ante los racks; cuando entran en turno de descanso caminan a la **Oficina/Breakroom** a tomar café o revisar la pizarra. |
| **Lentes Tácticas (`viewLens`: Térmica / Eléctrica)** | **Térmica:** Baldosas isométricas coloreadas con tramado pixelado (azul frío → cian → ámbar → rojo) + vectores pixel de flujo frío desde cada A/C/CRAC/Chiller + píldoras de `°C`; las bandejas aéreas bajan a `alpha 0.25`. **Eléctrica:** Canalizaciones bajo el suelo técnico iluminadas desde Generadores/Cuadro → SAIs → Racks con pulsos pixelados de `2×2px` y etiquetas de vatios. |
| **Consola SSH / IPMI (`DebugTerminalModal`)** | Enmarcada en un **chasis biselado de portátil rugerizado / monitor CRT industrial** en azul acero, conservando pantalla de alto contraste (`#0B121B`) y tipografía **monospace tabular legible** (cero fuentes bitmap cansadas), con chips táctiles biselados (`>= 44px`) para `[ top ]`, `[ df -h ]`, `[ sensors ]`, `[ ipmitool sel ]`. |
| **El Diario del Silicio (`WorldNewsModal` + Grabados B&N)** | **Preservación total de identidad satírica:** El periódico mantiene su papel prensa `#f4f1ea` y sus 16 grabados + 4 retratos estrictamente monocromos (`#111827`), ahora enmarcados en la ventana modal biselada azul pizarra con icono pixelado de periódico en el HUD y notificación con titular accionable. |
| **Evolución Arquitectónica por Eras 1–4** | **Era 1 (Garaje Bare Metal):** Hormigón gris cálido, suelo sin rejillas aún, bandeja simple gris, estantería de madera con cajas, escritorio básico con 1 monitor. **Era 2 (Co-Location / NOC — Referencia exacta):** Suelo técnico claro con rejillas perforadas, bandejas multicolor, generadores amarillos, oficina/breakroom con tabique y máquina expendedora. **Era 3 (Kubernetes Tier-III):** Suelo técnico antracita-titanio con guías LED cian/esmeralda, bandejas dobles de fibra, contención acristalada y pared NOC con dashboards pixelados. **Era 4 (Campus Hyperscaler AI):** Suelo cerámico grafito/claro con remates latón/oro, racks GPU con colectores líquidos iluminados y pantalla mural holográfica pixelada `SLO 99.999%`. |

---

## 5. Decisiones que Requieren Aprobación del CEO antes de Fase 1

Para bloquear el diseño sin ambigüedades antes de escribir la primera línea en `src/`:

| # | Decisión | Opción A *(Recomendada por `07` + `05`)* | Opción B *(Alternativa)* |
| :-: | :--- | :--- | :--- |
| **D1** | **Tipografía en textos largos (SSH, Periódico, Contratos, Logs)** | **Híbrida Pixel + Tech:** Pixel geométrica en títulos/cifras HUD/badges/dock; *sans* técnica (`>=13px`) en descripciones y *monospace* en terminal/syslog; *serif* editorial en *El Diario del Silicio*. | **100% Pixel Font** en toda la interfaz (más retro, pero menor legibilidad en móvil `375px` y más riesgo de saltos de línea). |
| **D2** | **Dock Inferior en Móvil (`375px`)** | **5 botones chunky (`66×56px`):** `TIENDA` · `I+D` · `OPS` (Contratos/Staff/Runbooks/Gráficas) · `LOGS` · `CAFÉ` + badge dorado flotante `"¡MEJORA!"`. Máxima ergonomía táctil y cero duplicidad de menús. | **6 botones (`53×52px`)** como la referencia (`CONSTRUIR`, `SERVIDORES`, `EQUIPO`, `I+D`, `CLIMA`, `TIENDA`), dividiendo Tienda/Ops en más accesos directos pero con botones más estrechos. |
| **D3** | **Logo `devops Tycoon` en Gameplay** | **Solo en Pantalla de Acceso / Pausa / Transición de Era** para liberar el 100% del Header móvil para telemetría real (`Era`, `$`, `W`, `SLA/RPS`, `°C`, `Prensa`, `Velocidad`). | **Mini-logo permanente en Header superior** (reduce espacio para telemetría y obliga a compactar o esconder `°C` o `W` en submenús). |
| **D4** | **Densidad de Props Decorativos en Móvil** | **Densidad Adaptativa Inteligente:** Todos los props icónicos activos (oficina DevOps, cafetera, expendedora, pizarra, reloj, extintor, generadores, bandejas aéreas con auto-fade al enfocar), ajustando micro-decoración según Era 1→4 para que el CPD crezca orgánicamente. | **Densidad máxima fija desde Era 1** (escena completa tipo Co-Location desde el minuto 1, reduciendo la sensación de evolución visual entre Garaje y Data Center). |
| **D5** | **Pipeline de Sprites Pixel Art** | **Bakery Procedural a Pixel Buffer (`ImageData` → Atlas `nearest-neighbor`)** en TypeScript puro: 0 KB externos, nitidez pixel-perfect garantizada, recolorado dinámico para 4 Eras/4 Crew/14 Hardware y hook abierto para importar PNGs de Aseprite en el futuro si se desea. | **Spritesheets PNG externos pre-dibujados** (requiere pipeline de assets binarios en repo y multiplica el peso del bundle y el mantenimiento de variantes de estado). |

---

*Dictamen emitido y validado conjuntamente por `07-art-director-pixi`, `01-game-director`, `05-ux-ui-designer`, `03-gameplay-level`, `06-engine-architect` y `09-qa-playtest-lead`.*
