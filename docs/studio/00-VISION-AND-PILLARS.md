# 00 — Visión Creativa y Pilares de Estudio · DevOps Tycoon

> **Propietario:** `01-game-director`  
> **Estado:** Aprobado (Fase 0 — Constitución del Estudio)  
> **Objetivo:** Estándar referente indie-AA / AAA en simuladores de gestión móvil-first.

---

## 1. Declaración de Visión (North Star)

**DevOps Tycoon** es el simulador definitivo de ingeniería de infraestructura y gestión de CPDs en perspectiva isométrica 2.5D. El jugador comienza con un pequeño rack Bare Metal, un escritorio con una taza de café y un cuadro eléctrico de 3,5 kW, y evoluciona hacia un centro de datos de misión crítica (*Bare Metal → Virtualización → Kubernetes → IaC & GitOps*), equilibrando economía agresiva, termodinámica real, energía, contratos SLA, crisis operativas con diagnóstico SSH/IPMI y los vaivenes satíricos de *El Diario del Silicio*.

Nuestro estándar de calidad compite directamente con los grandes referentes del género (*Factorio*, *Two Point Hospital*, *Mini Metro*, *Game Dev Tycoon*, *PC Building Simulator*): **profundidad sistémica honesta** bajo la superficie, envuelta en una **presentación visual, táctil y sonora inmediatamente legible con el pulgar en un smartphone**.

---

## 2. Los 6 Pilares No Negociables

1. **Profundidad Sistémica con Consecuencias Reales**
   - Nada es cosmético: cada vatio genera calor (`0,018 u/W`), el calor degrada el PUE (`1,15–1,50`), el Overclock acelera RPS de forma no lineal a costa de consumo, calor y desgaste de fuente, el infraprovisionamiento permite apostar agresivamente bajo riesgo real de salto de diferencial, y cada cliente firmado impone perfiles de tráfico y penalizaciones SLA vinculantes.
   - Prohibidas las estrategias degeneradas: ningún hardware domina todas las etapas ni ninguna mecánica resulta gratuita.

2. **Fricción Manual → Dolor Medible → Automatización → Nueva Escala**
   - El jugador *siente* primero el dolor operativo (recibir cajas en puerta, limpiar `/var/log`, depurar en terminal SSH/IPMI, apagar servidores en picos de luz) para valorar cada tecnología de I+D, cada mejora de refrigeración (Split → CRAC → Chiller) y cada salto de Era.

3. **Interfaz Diegética y Mobile-First Sin Compromisos (`375x812` / `390x844`)**
   - El juego nace para pantallas táctiles en retrato (`100dvh`, `safe-area-inset-*`, `>= 44x44px` sin solapamiento de hitboxes, cero dependencia de `:hover`).
   - El jugador opera sobre **frontales físicos reconocibles** (LEDs, interruptores `⏻`, selectores `⚡ OC`, pantalla LCD real de SAI, terminal SSH, rotativo impreso en papel) en lugar de hojas de cálculo frías.

4. **Identidad Artística Cartoon-Chunky (`#0f172a`) + Sátira Editorial**
   - **Escena 2.5D (PixiJS 8):** Diorama luminoso sobre fondo oscuro `#0f172a`, contornos canónicos `#0f172a` (`2,4–3px`), *top-face lighting*, atmósfera reactiva (normal, estrés térmico, sobrecarga, apagón con luz de emergencia), capas tácticas (mapa térmico y flujo eléctrico) y evolución estética del CPD al avanzar de Era.
   - **Prensa Técnica (*El Diario del Silicio*):** Papel prensa `#f4f1ea`, tinta monocroma `#111827`, grabados SVG procedurales en blanco y negro y sátira inteligente de la industria tecnológica y energética.

5. **Paisaje Sonoro Procedural Vivo (0 KB de Assets Externos)**
   - El CPD *suena* como una sala de servidores real: zumbido reactivo modulado por carga, Overclock y temperatura; silencio inquietante y relé rojo en apagón; clics mecánicos de relés y teclas SSH; timbre de entregas y crujido de papel al abrir el periódico — sintetizado 100% con Web Audio API, seguro en móviles y persistente en mute/volumen.

6. **Integridad de Ingeniería y Cero Regresiones**
   - `src/engine/` es 100% TypeScript puro, determinista y *headless*.
   - Toda evolución de `GameState` preserva retrocompatibilidad total con partidas guardadas (`localStorage` + Supabase `game_saves`).
   - Cada fase se certifica mediante Quality Gate formal por `09-qa-playtest-lead` (incluyendo soak-tests de `>= 3.000 ticks`).

---

## 3. Estándares de Referencia (Definition of "AAA / Industry Benchmark")

| Dimensión | Estado Actual (Baseline PR #46) | Objetivo Gold Master (Fin Fase 4) |
| :--- | :--- | :--- |
| **Economía y Sistemas** | Base sólida (consumo proporcional, OC, noticias), pero Torre domina Era 1, OC T2 nunca pierde dinero, sin contratos de clientes y Era 2 congela la partida. | Roles Torre/1U/2U estrictamente diferenciados, OC estratégico castigado en picos de luz, 4 arquetipos de Contratos SLA, Eras continuas con expansión de sala, cero softlocks probados en soak-test de 3.000+ ticks. |
| **UX / Mobile (`375x812`)** | HUD superior se envuelve en 4 filas (~165px) con hitboxes solapados; sin onboarding ni gráficas; UPS LCD hardcoded; `era2Progress` invisible. | HUD superior compacto en 2 filas (`<= 100px`) sin solapamientos, onboarding guiado de 90s, Operaciones (`Tráfico \| Contratos \| Gráficas SVG`), cola única de toasts, frontales fieles al 100%. |
| **Narrativa y Mundo** | 12 noticias con 12 grabados B&N; 2ª columna templated y hemeroteca no clicable; sin personajes/clientes. | 16 noticias con editorial único y hemeroteca interactiva, 4 arquetipos de clientes con retratos grabados B&N, 12 logros DevOps con sabor de trinchera y transiciones de Era narradas. |
| **Arte y Rendimiento 2.5D** | Diorama 8×8 atractivo pero reconstruye toda la escena cada tick; sin respuesta a Era, sin mapa térmico/eléctrico, sin camera shake. | Actualización incremental por *dirty-flags*, iluminación y atmósfera reactivas, mapa térmico y flujo eléctrico en canvas, evolución visual Era 1–4, easing cinematográfico y camera shake en apagones. |
| **Audio y Game Juice** | 0% implementado (silencio absoluto). | Motor Web Audio procedural completo (ambiente reactivo + 14 SFX mecánicos/táctiles + controles de volumen/mute + números flotantes de ingresos/hitos). |
| **QA y Certificación** | 20 archivos / 146 tests; sin soak-test 3.000t, sin tests canvas/audio/UI interactiva; CI sin `oxlint`. | Suite integral con soak-tests 3.000+ ticks multi-semilla, tests de contratos/audio/canvas/UI, CI con `oxlint` + `strict` en `tsconfig.node.json` y certificación Gold Master. |

---

## 4. Gobernanza del Estudio y Protocolo de Relevo

```mermaid
flowchart LR
  D["01-game-director<br/>Visión y Scope"] --> S1["02-systems-economy<br/>03-gameplay-level<br/>04-narrative-world"]
  S1 --> V1{"Validación Specs<br/>en docs/studio/"}
  V1 -->|Aprobado por 01| I1["06-engine-architect<br/>05-ux-ui-designer<br/>07-art-director-pixi<br/>08-audio-juice"]
  I1 --> Q1["09-qa-playtest-lead<br/>Tests, Soak, Mobile, Build"]
  Q1 -->|Gate APPROVED| PR["PR Verificada contra main"]
  Q1 -->|BLOCKED P0| I1
```

**Regla de oro del estudio:** Ninguna fase arranca implementación sin especificación cerrada y coherente en `docs/studio/`, y ninguna fase avanza sin firma **`APPROVED`** de `09-qa-playtest-lead` en [`05-QA-GATE-REPORTS.md`](05-QA-GATE-REPORTS.md).
