# 02 — Propuestas de Solución, Rediseño Visual y Nuevas Iniciativas de Producto

**Tipo de documento:** Propuesta estratégica interdepartamental para aprobación del CEO  
**Departamentos participantes:** `01` Game Director, `02` Systems & Economy, `03` Gameplay & Level, `04` Narrative, `05` UX/UI Mobile-First, `06` Engine & Persistence, `07` Art Director & PixiJS, `08` Audio & Game Feel, `09` QA & Automated Playtesting.

---

## 1. Dirección de Arte (`07`) y UX/UI (`05`) — Rediseño Visual Integral

Para abandonar definitivamente el aspecto de prototipo plano y construir una **identidad visual de referente AA/AAA**, Arte (`07`) y UX/UI (`05`) presentan **3 Direcciones Artísticas alternativas completas** para decisión del CEO, junto con un rediseño transversal de la interfaz *Mobile-First*.

### 1.1 Las 3 Propuestas de Dirección Artística (Decisión CEO #1)

#### Opción A *(Recomendada por el Estudio)* — **"Tactile Neo-Industrial Diorama"**
> *Referentes de acabado:* *Two Point Campus*, *Mini Motorways*, *Good Pizza Great Pizza* + diseño industrial *Teenage Engineering* (OP-1 / Field System).

- **Tono y Personalidad:** Maqueta arquitectónica isométrica de altísima artesanía: cálida, táctil, legible en un segundo en móvil y rebosante de vida y humor inteligente sin perder credibilidad técnica.
- **Paleta y Materiales:**
  - Exterior / fondo de marco: pizarra cálida profunda `#131822` con viñeta suave (en lugar de vacío negro plano).
  - Interiores con **materialidad pre-horneada** (`RenderTexture` cacheadas): hormigón pulido y madera/azulejo técnico en Era 1 → baldosa técnica microperforada + aluminio cepillado en Era 2 → acero antracita + franjas de seguridad y fibra en Era 3 → cerámica mate blanca/grafito + acentos latón/esmeralda en Era 4.
  - Acentos semánticos sobrios y ultra-legibles: cian operativo `#22d3ee`, esmeralda saludable `#10b981`, ámbar preventivo `#f59e0b`, coral crítico `#f43f5e` (sin saturación neón cansina).
- **Iluminación y Profundidad:**
  - Sombras proyectadas suaves bajo cada rack, escritorio y personaje + oclusión ambiental (AO) real en las esquinas pared-suelo.
  - Iluminación direccional cálida/fría que evoluciona con la Era (lámpara de flexo y ventana de garaje en Era 1 → tubos LED de oficina en Era 2 → luz cenital fría industrial en Era 3 → claraboya natural + luz de estado arquitectónica en Era 4).
  - Alertas diegéticas en la escena (balizas físicas en el techo, humo estilizado en forma de volutas, neblina fría direccional) en lugar de pantallas rojas estroboscópicas.
- **Evolución Arquitectónica del CPD:** 4 escenarios físicos distintos con contexto exterior recortado (sección de edificio): *Garaje/Sótano Startup* → *Oficina Tech con NOC acristalado* → *Nave Datacenter Modular* → *Campus Hyperscaler*.
- **Interfaz (UI) Pareada:** "Consola Industrial Táctil" — botones físicos con micro-biselado, etiquetas tipográficas precisas (estilo instrumento *Teenage Engineering*), paleta oscura cálida unificada y *El Diario del Silicio* tratado conscientemente como un artefacto de papel físico desplegable (nunca incrustado como recuadro blanco dentro de un panel oscuro).

#### Opción B — **"Retro-Future Clean Tech Blueprint"**
> *Referentes de acabado:* *Severance* (Lumon Industries), *Cassette Futurism* (NASA años 70–80), *Into the Breach* / *Opus Magnum*.

- **Tono y Personalidad:** Estética editorial minimalista de altísimo contraste y personalidad radicalmente única en el mercado de tycoons (se desmarca al 100% de los juegos oscuros habituales).
- **Paleta y Materiales:**
  - Fondos y arquitectura en tonos hueso técnico `#f1efe9`, gris cálido `#d8d4c8` y azul plano arquitectónico `#1e3a5f`, con trazos finos precisos `#141920`, hardware beige/grafito y acentos **naranja internacional `#f97316`** + **verde fósforo `#16a34a`**.
  - Sombras axonométricas limpias tipo ilustración de manual técnico de ingeniería.
- **Iluminación y Profundidad:** Iluminación diurna/fluorescente de laboratorio limpia; los overlays térmico y eléctrico se transforman en planos *blueprint* superpuestos de gran belleza visual.
- **Evolución Arquitectónica del CPD:** De sala de cómputo de sótano universitario con cintas y cables ordenados → centro de control de mainframe/virtualización → datacenter futurista blanco clínico tipo *2001* / *Severance*.
- **Interfaz (UI) Pareada:** Paneles limpios estilo documentación técnica y osciloscopio; integración orgánica perfecta con los grabados B&N de *El Diario del Silicio* y la terminal retro.
- **Riesgo principal:** Mayor brillo en sesiones nocturnas en móvil (requeriría modo oscuro o atenuación cuidada); menor "fantasía nocturna de luces LED de servidor" que esperan algunos jugadores DevOps.

#### Opción C — **"Cyber-Craft Luminous Datacenter"**
> *Referentes de acabado:* *Anno 2205*, *Factorio: Space Age*, *Invisible, Inc.*, *Cyberpunk* corporativo limpio (sin sobrecarga sucia).

- **Tono y Personalidad:** Fantasía nocturna premium de centro de datos hipertecnológico con foco en telemetría viva, fibra óptica iluminada y contrastes dramáticos de luz/sombra.
- **Paleta y Materiales:**
  - Base obsidiana/azul abisal `#090e1a`, suelos técnicos oscuros con reflejos sutiles, racks metálicos oscuros con **halos LED pre-horneados** (sprites aditivos sin filtros WebGL costosos), cables de fibra luminosos cuyo brillo y velocidad muestran el tráfico real.
  - Acentos cian eléctrico `#38bdf8`, púrpura cloud `#a855f7`, verde matriz `#22c55e`, ámbar térmico `#fb923c`.
- **Iluminación y Profundidad:** Alto contraste dramático; los racks iluminan el suelo a su alrededor; durante picos de tráfico o Era 4 el CPD parece un organismo luminoso vivo.
- **Evolución Arquitectónica del CPD:** De trastero penumbroso iluminado por el monitor del ingeniero → CPD corporativo de cristal oscuro → nave futurista con contención iluminada → núcleo Hyperscaler holográfico.
- **Interfaz (UI) Pareada:** "Dark-Glass NOC" minimalista con paneles translúcidos, líneas finas de telemetría y micro-gráficas integradas.
- **Riesgo principal:** Más exigente de equilibrar para no perder legibilidad bajo luz solar en exteriores en móvil (`375x812`) y requiere mayor disciplina de contraste respecto a *El Diario del Silicio*.

#### Matriz Comparativa de Direcciones Artísticas

| Criterio | Opción A: Neo-Industrial Diorama *(Rec.)* | Opción B: Retro-Future Blueprint | Opción C: Luminous Datacenter |
| :--- | :---: | :---: | :---: |
| **Identidad de marca y diferenciación** | Muy Alta (atemporal, memorable) | Extrema (autoral, arriesgada) | Alta (fantasía tech clásica AAA) |
| **Legibilidad en móvil (`375x812`) y luz exterior** | **Excelente (5/5)** | **Excelente (5/5)** | Buena (4/5, exige mucho cuidado) |
| **Cohesión con humor satírico + grabados B&N** | **Excelente (5/5)** | **Excelente (5/5)** | Media-Alta (3.5/5) |
| **Sensación de "calma y control" (anti-estrés)** | **Excelente (5/5)** | Muy Buena (4.5/5) | Media (4/5, tono más tenso) |
| **Rendimiento PixiJS 8 móvil (texturas cacheadas)** | **Óptimo** | **Óptimo** | Muy Bueno (cuidar overdraw aditivo) |
| **Atractivo para audiencia DevOps / Tycoon** | **Máximo equilibrio** | Nicho entusiasta / indie prestige | Muy alto en público hardcore tech |

---

### 1.2 Plan Transversal de Rediseño Visual y UX/UI Mobile-First (`05` + `07`)

Independientemente de la Dirección Artística ganadora, se ejecutarán estas mejoras estructurales obligatorias:

1. **Arquitectura PixiJS 8 de Grado AA/AAA (`07`):**
   - **Pre-horneado de materiales (`Texture` / `RenderTexture`):** generar al inicio superficies con ruido metálico/hormigón, gradientes de volumen, sombras proyectadas y halos LED cacheados — 0 alocaciones en `ticker`.
   - **Desacoplar `buildSpritesSignature` (`ServerRoomScene.ts:2106`):** separar cambios estructurales (compra/venta/instalación) de telemetría viva (temperatura, % carga, estado LED), eliminando la destrucción/reconstrucción completa de máquinas cada `1°C`.
   - **Sprites y personajes completos:** crear sprite real del `hw_blade_hypervisor` (y futuro hardware Eras 3–4), sustituir partículas circulares genéricas por formas vectoriales diferenciadas (chispas angulares, volutas de vapor, iconos de paquete), añadir orientación 4-direcciones (incl. vista trasera) a los ingenieros y mejorar articulación del mensajero.
   - **Limpieza espacial del canvas:** eliminar `headerPill` redundante y sustituir la nube de pills flotantes siempre visibles por **indicadores diegéticos limpios** (barras LED en el propio hardware + etiqueta contextual al tocar/enfocar o al activar lente táctico).
   - **Accesibilidad visual:** respetar estrictamente `prefers-reduced-motion` desactivando flicker y estroboscopio en sobrecarga/apagón.

2. **Re-arquitectura UX/UI Mobile-First (`05`):**
   - **Sistema de Diseño Único + Set SVG Propietario:** erradicar los 4 estilos en conflicto, eliminar los >20 emojis del SO y reemplazar los estilos inline de `PixiCanvas.tsx` y `ErrorBoundary.tsx` por tokens CSS compartidos con `07`.
   - **HUD Depurado y Sin Colisiones (`375x812` / `390x844`):**
     - Reducir de **18 a 10 controles persistentes** agrupando información secundaria en popovers táctiles limpios.
     - Añadir **botón de Mute rápido (1 toque)** accesible en la barra superior y control de pausa claro siempre visible.
     - **Colisiones = 0:** reubicar los controles de cámara/lente (con leyenda visual del lente activo) en una zona segura superior-derecha o plegable que jamás colisione con `OnboardingOverlay`, `EraProgressSheet` ni la cola de toasts.
     - Unificar los 2 banners apilados superiores en una **única píldora de alerta inteligente con contador** (ahorrando ~60px de altura vital en móvil).
   - **Tienda con Pestañas y Árbol I+D Visual:** dividir la Tienda por categorías (`Servidores`, `Red`, `Clima`, `Energía`, `Racks`) con etiquetas claras de consumo real/ROI; convertir I+D en un **árbol visual de nodos conectados** por ramas (Automatización, Hardware, Energía/Clima, Escala).
   - **Terminal SSH/IPMI contextual por Era** (corrigiendo el texto hardcodeado `Era 1 Bare Metal Linux`) y **Syslog con severidad por color y filtros**.
   - **Pantalla de Crisis Financiera / Resumen de Partida:** reemplazar la línea roja de Game Over por un modal completo de **Rescate Financiero** (o Resumen estadístico + lecciones en modo Hardcore).

---

## 2. Sistemas, Economía (`02`) y Gameplay (`03`) — Adiós al Estrés Tóxico y a las Bancarrotas Destructivas

El objetivo **no es "hacer el juego tonto o trivial"**, sino transformar el sufrimiento artificial en **estrategia profunda, justa y disfrutable**.

### 2.1 Solución a la Bancarrota Destructiva (5 Medidas Exactas)

1. **Corregir los Bugs de Drenaje y Trampas Matemáticas:**
   - **A/C Inverter Proporcional (`modifiers.ts:438-450`):** respetar `idlePowerDrawWatts` (~20% de potencia base en reposo a `22°C`) y escalar el consumo real del A/C proporcionalmente al calor que efectivamente necesita disipar. Comprar climatización preventiva deja de arruinar al jugador.
   - **Eliminar Softlock de `\$10` en Cable (`actions.ts:2138`):** permitir resolver incidentes de mantenimiento/cable con coste `\$0` (un cable desconectado no debería costar dinero enchufarlo) o bajo el mismo crédito de emergencia que `REPLACE_PART`.
   - **Neutralizar el Sesgo de Eventos Eléctricos:** equilibrar la media de `electricityMultiplier` en `1.00x`, limitar el multiplicador combinado máximo (luz × PUE × sobrecarga) a `<= 2.5x` (frente al `4.95x` actual) y añadir un **aviso anticipado de 15–20 ticks** en *El Diario del Silicio* antes de olas de calor o picos eléctricos.
   - **Transparencia de Ingresos en Contratos:** eliminar la doble facturación implícita y recalibrar `payoutPerTick` para que el jugador vea exactamente cuánto aporta cada contrato vs tráfico orgánico.

2. **Protocolo de Salvamento Financiero ("Rescate & Reestructuración") en Lugar de Borrado Total:**
   En los modos *Relajado* y *Estándar*, alcanzar el umbral de insolvencia **no destruye la partida**. Se pausa la simulación y se abre el **Comité de Crisis Financiera** con 3 decisiones estratégicas reales (todas preservan tu Era, tu Tech Tree y tu sala):
   - **Opción 1 — Línea de Crédito Bancaria ("Préstamo Puente"):** inyecta liquidez inmediata (`+\$2.000` escalado por Era) y se amortiza automáticamente tomando un **20% solo de los ticks con beneficio neto positivo** (nunca puede volverte a hundir en negativo).
   - **Opción 2 — Ronda Puente de Capital Riesgo ("Bridge Round"):** inyecta fuerte liquidez (`+\$3.500` escalado) + sanea deuda a cambio de aceptar un **hito temporal del consejo** (ej. mantener `>=90%` SLA durante 120t) y un titular satírico en *El Diario del Silicio*.
   - **Opción 3 — Reestructuración / Recorte Controlado:** rescinde contratos problemáticos sin multa fulminante y permite liquidar hardware ocioso al **75% de reembolso** (frente al 40% normal) para sanear el OPEX y remontar.
   - *(El modo **On-Call Hardcore** conservará opcionalmente la bancarrota permadeath para jugadores que busquen ese reto extremo.)*

3. **Colchón Inicial y Penalizaciones Progresivas (Sin Cuádruple Castigo):**
   - Ajustar el ciclo de 60t para eliminar la multa doble (si ya pierdes ingresos por caída de RPS y multa de contrato, el ciclo de facturación solo reduce bonos/reputación de forma acotada, nunca quita `-50%` del ingreso pasado + `\$150` extra de golpe).
   - Introducir **Presupuesto de Error (*Error Budget*)** en contratos (concepto SRE real): los contratos toleran pequeños micro-fallos dentro de su margen sin cancelarse de golpe, aplicando reducción escalonada del bono final en lugar de rescisión destructiva al mínimo tropiezo.

4. **Perfiles de Experiencia / Ritmo (Elegibles al Iniciar y Cambiables en Ajustes):**
   - **Cozy Ops (Relajado):** auto-pausa activa, incidentes suaves y más espaciados, sin permadeath, economía generosa para disfrutar construyendo y optimizando.
   - **Estándar / Arquitecto *(Por defecto)*:** equilibrio AA/AAA recomendado — reto económico real, rescates financieros disponibles, automatización progresiva desbloqueable.
   - **On-Call Hardcore:** ritmo tenso, márgenes ajustados y opción de bancarrota definitiva + insignias exclusivas.

5. **Corregir Exploits y Alinear Ritmo de Progresión:**
   - Unificar reglas de entrega/instalación (o agilizarlas con el nuevo equipo), hacer que `TAKE_MICRO_BREAK` y `CLEAN_LOGS` tengan sentido real frente a spam-clics y reequilibrar los requisitos de Era 2→3 (escalando el tráfico orgánico con la reputación/Era para que no dependa de contratos infinitos).

---

### 2.2 Solución al Estrés Tóxico y Demanda Constante de Atención (5 Medidas Exactas)

1. **Auto-Pausa Inteligente (ON por defecto, configurable en Ajustes):**
   - Pausa automática inmediata al cambiar de pestaña o bloquear el móvil (`visibilitychange`).
   - Pausa automática opcional (activada por defecto) al abrir *El Diario del Silicio*, Tienda, I+D, Contratos o Terminal SSH — leer y pensar vuelve a ser placentero, nunca una carrera contra el reloj.
   - **Pausa Táctica Opcional** al surgir un incidente crítico o fallo de diferencial, permitiendo inspeccionar la sala con calma antes de actuar.

2. **Desactivar la "Trampa del OOM Perpetuo" y Reparar la Automatización:**
   - **Reparar `tech_watchdog_daemon`:** implementar realmente el auto-reinicio automático tras `10t` (`automatedDelayTicks`) que ya figuraba en los datos.
   - **Suavizar el desgaste temprano:** aumentar la holgura de `/var/log` en `hw_tower_recycled` (de `51t` → `~150t`), activar el memory leak gradual solo bajo sobrecarga sostenida (`>85%` CPU o en Era 2+) y ofrecer `tech_bash_logrotate` como mejora temprana económica (`\$450`, `15t`).

3. **Ventanas de Reacción Humanas en Energía y Clima:**
   - Ampliar `breakerTripDelayTicks` de `4t` → **`12t`** (con aviso claro de 3 etapas) y añadir un interruptor de **Protección de Sobrecarga Automática (*Auto Load-Shedding*)** que, antes de tirar el diferencial, desactiva automáticamente el Overclock y activa Modo Eco.
   - Suavizar los micro-cortes: advertencia meteorológica previa + desactivación de apagón instantáneo si existe SAI básico (absorción parcial con degradación controlada en vez de caída a `0 RPS` en 1 tick).

4. **Descanso Natural y Acciones en Lote (Fin del Spam-Clic):**
   - El ingeniero recupera burnout de forma natural y rápida al estar en su escritorio sin necesidad de pulsar cada 5 segundos un botón de "descanso rápido"; `TAKE_MICRO_BREAK` otorga un buff temporal de concentración ("Flow State": `-30%` estrés en tareas durante `60t`).
   - Incorporar **Acciones en Lote**: *"Instalar todas las entregas"*, *"Resetear todo OC"*, *"Modo Eco Global"* y *"Mantenimiento rápido de Rack"*.

5. **Escalera Clara de Automatización DevOps:**
   - **Early Era 1:** control manual didáctico (1–2 racks, pocas alarmas).
   - **Mid/Late Era 1:** Scripts automáticos (`logrotate`, `watchdog`, termostato A/C).
   - **Era 2+:** Runbooks IF-THEN y contratación de Equipo DevOps que absorbe el 90% de las tareas rutinarias.

---

## 3. Cartera Priorizada de Nuevas Iniciativas de Producto (Todo el Estudio)

Tras auditar todo lo que ya existe en el repositorio, el estudio propone **8 Iniciativas de Producto** diseñadas en sinergia para convertir *DevOps Tycoon* en un referente absoluto del género:

| ID | Iniciativa | Deptos. | Qué Aporta al Jugador | Impacto Diversión | Anti-Estrés | Retención | Esfuerzo | Prioridad |
| :-: | :--- | :---: | :--- | :---: | :---: | :---: | :---: | :---: |
| **IN-1** | **Motor de Automatización "Runbooks" (IF-THEN DevOps)** | `01,02,03,05,06` | Reglas declarativas táctiles (*SI Temp > 30°C → A/C Turbo*; *SI Luz > 1.5x → Eco + OC 0*; *SI OOM → Auto-Restart*; *SI Filtro < 35% → Limpiar*). Convierte al jugador en arquitecto de sistemas resilientes. **El gancho único del juego.** | **5/5** | **5/5** | **5/5** | Medio | **P0 (Imprescindible)** |
| **IN-2** | **Equipo DevOps y Turnos ("Crew & Shift Roster")** | `01,02,03,04,07,06` | Contratar especialistas visibles en la sala (*Junior Ops* para entregas/filtros, *SRE de Guardia* para incidentes L1, *Ingeniero Térmico/Hardware* para mantenimiento preventivo, *Arquitecto Cloud* para I+D). Elimina el cuello de botella del ingeniero único y llena de vida el CPD. | **5/5** | **5/5** | **4.5/5** | Medio-Alto | **P0 (Imprescindible)** |
| **IN-3** | **4 Escenarios Físicos Evolutivos por Era + Decoración del CPD** | `03,07,04` | Mudanza real en cada Era (Garaje Startup → Oficina con NOC → Nave Datacenter → Campus Hyperscaler) con ampliación de espacio real, hardware distintivo y objetos narrativos desbloqueables. | **5/5** | **3.5/5** | **4.5/5** | Alto | **P0 (Con Rediseño)** |
| **IN-4** | **Paisaje Sonoro Adaptativo "Lo-Fi Ops" + Háptica y Game Juice** | `08,07,05` | Capa musical procedural serena que respira con el estado del CPD (relajante en operación estable, rítmica sin agobiar en picos), SFX polifónicos diferenciados, ducking en modales, corrección del relé en pausa y vibración háptica sutil en móvil. | **4.5/5** | **5/5** | **4/5** | Medio | **P1 (Alto Impacto)** |
| **IN-5** | **Arco Endgame Completo: Eras 3 y 4 (Kubernetes, IaC/GitOps e IA)** | `01,02,03,04,06,07` | Completa el contenido hoy inexistente tras Era 2: nodos K8s con autoscaling de pods, blueprints IaC que clonan racks con 1 toque, racks GPU/IA con refrigeración líquida, contratos globales y modo Prestigio (*Nuevo Campus*). | **5/5** | **4/5** | **5/5** | Alto | **P1 (Largo Plazo)** |
| **IN-6** | **Progreso Offline Respetuoso & "Parte de Cambio de Turno"** | `02,03,04,05,06` | Al volver tras horas fuera, un resumen limpio de cambio de turno entrega ingresos pasivos acotados (hasta 8h) y progreso de I+D **con garantía de cero catástrofes offline**. Impulsa retención D1/D7/D30 sin castigar por desconectar. | **4/5** | **5/5** | **5/5** | Bajo-Medio | **P1 (Retención)** |
| **IN-7** | **Narrativa Reactiva: Arcos de Clientes + Postmortems Blameless** | `04,05,02` | Clientes recurrentes que suben de confianza y desbloquean encargos VIP; *Postmortems* satíricos tras incidentes graves que otorgan puntos de aprendizaje/buffs permanentes (fallar se convierte en progreso); previsiones anticipadas en *El Diario del Silicio*. | **4.5/5** | **4/5** | **4/5** | Bajo-Medio | **P2 (Personalidad)** |
| **IN-8** | **OKRs de Sprint (Misiones Cortas) + Logros con Recompensas Reales** | `02,03,04,05` | Objetivos opcionales de 3–5 minutos (micro-metas que orientan al jugador sin abrumarlo) y logros que desbloquean cosméticos para el escritorio/CPD y pequeños bonos pasivos (hoy los 12 logros no dan nada). | **4/5** | **3.5/5** | **4.5/5** | Bajo | **P2 (Pulido)** |

---

## 4. Ingeniería (`06`) y QA (`09`) — Riesgos Técnicos, Retrocompatibilidad Supabase y Playtesting Automatizado

### 4.1 Estrategia de Retrocompatibilidad y Persistencia (`06`)
1. **Motor de Migraciones Versionado (`v9 → v10 → v11 → v12`):**
   - Refactorizar `deserializeGameState()` (`src/engine/serialization.ts`) para leer explícitamente `parsed.saveVersion` y ejecutar migradores puros secuenciales (`migrateV9ToV10`, etc.).
   - Todas las partidas actuales en `localStorage` y `public.game_saves.state_json` (Supabase, `v9`) cargarán sin errores con perfil `standard` por defecto, rescate financiero habilitado, auto-pausa activa y balance actualizado sin perder dinero, racks, I+D ni logros.
2. **Eliminación de Allowlists Manuales Frágiles:**
   - Derivar los `Set` de validación en `serialization.ts` directamente desde los catálogos exportados de `src/data/` para evitar resets silenciosos al añadir nuevas acciones, roles de equipo, runbooks o hardware de Eras 3–4.
3. **Blindaje de Supabase y Corrección de Bugs de Sincronización:**
   - **Fix del Bug de Resurrección de Partida Nueva:** añadir `saveEpoch: number` (o `runId: string` + `resetAt`) al `SaveEnvelope` para que un reset explícito del jugador (`tick = 0`) nunca sea sobrescrito por una copia antigua de la nube con mayor `tick`.
   - **Control de Escrituras Cloud:** separar el guardado local rápido del `UPSERT` a Supabase mediante un *throttle* de `30–45s` + guarda `inFlight` + flush inmediato solo en hitos críticos (`ADVANCE_ERA`, rescate financiero, `visibilitychange`, guardado manual). Reduce el tráfico de escritura a `4x` en más de un **85%** (de 16 a ~1–2 escrituras/min).
   - **Timestamp autoritativo en servidor:** actualizar el trigger `handle_game_saves_updated_at()` en `docs/supabase_schema.sql` para asignar siempre `NEW.updated_at = now()` en servidor.
   - **Modo Invitado / Offline Resiliente en `AuthGate`:** permitir jugar localmente en modo invitado cuando Supabase no esté configurado o en pruebas, sin romper el flujo cerrado con código de invitación en producción.

### 4.2 Gestión de Riesgos de Rendimiento Visual (`07` + `06`)
- **Presupuesto estricto móvil:** mantener `resolution <= 2`, `<= 40` partículas, 0 filtros WebGL de pantalla completa y 0 creación de objetos PixiJS en `ticker`.
- **Atlas / `RenderTexture` cacheados:** todos los degradados, texturas de materiales, sombras y halos de la nueva Dirección Artística se pre-generan una sola vez al cambiar de Era y se reutilizan por referencia.

### 4.3 Plan de Playtesting Automatizado y Certificación QA (`09`)

Para garantizar que nunca vuelva a pasar un "Gold Master en verde que resulta estresante o imposible para humanos", `09-qa-playtest-lead` implementará un **estándar de QA de doble capa**:

1. **Nueva Suite de Playtesting Automatizado con 5 Personas Realistas (`src/engine/soak.test.ts`):**
   Ejecución determinista sobre **20 semillas** (`3.000` ticks por corrida) sin trampas:
   - **Persona 1 — Novato Realista:** diagnostica usando `RUN_DIAGNOSTIC_CMD` a ciegas (prohibido leer `rootCause`), reacciona con retraso humano (`8–15t`), compra A/C tarde y comete errores de inversión. **KPI Gate:** tasa de supervivencia sin reinicio forzoso `>= 95%`, tasa de bancarrota destructiva = **`0%`**.
   - **Persona 2 — Jugador Distraído / AFK:** juega 300t, se detiene completamente durante `200t` con automatización básica/equipo y retoma la partida. **KPI Gate:** recupera solvencia y reputación en `< 300t` sin caer en softlock.
   - **Persona 3 — Estratega Relajado (Sin OC):** progresa de Era 1 a Era 4 usando Runbooks, Equipo y contratos equilibrados sin tocar Overclock. **KPI Gate:** alcanza Era 4 de forma determinista y placentera.
   - **Persona 4 — Optimizador Hardcore:** exprime OC, contratos Fintech/Enterprise y eventos del mundo en modo Hardcore. **KPI Gate:** economía tensa pero justa, sin exploits de dinero infinito.
   - **Persona 5 — Estrés Extremo / Rescate Financiero:** fuerza sobregiro bajo tormenta de picos eléctricos + fallos múltiples y prueba las 3 vías del Comité de Crisis Financiera. **KPI Gate:** `100%` de recuperabilidad sin softlock ni pérdida de I+D/Era.

2. **Salto Cualitativo en Tests de UI, Canvas y CI:**
   - Incorporar `happy-dom` + `@testing-library/react` para ejecutar **tests interactivos reales del DOM** (clics, apertura de modales, verificación de auto-pausa, flujos de rescate financiero, cierre de toasts y navegación de Tienda/I+D).
   - Añadir verificación automatizada de geometría móvil (`375x812` y `390x844`, `0` colisiones entre Onboarding, controles de cámara, toasts y drawers) y soporte `prefers-reduced-motion`.
   - Añadir tests de ciclo de vida real para `PixiCanvas` / `ServerRoomScene` (`React.StrictMode`, `destroy()`, cero reconstrucciones por cambio de `1°C`) y test específico que verifique silencio absoluto del relé de apagón en pausa.
   - Endurecer CI: activar `oxlint --deny-warnings` (limpiando los 12 warnings actuales), añadir aserción de prohibición de `Math.random()`/`Date.now()` en `src/engine/`, eliminar el simulador sombra obsoleto de `src/data/balance.test.ts` y borrar assets starter sin uso (`src/assets/`).
