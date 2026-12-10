# Game Design Document (GDD) — DevOps Tycoon

## 1. Visión General

**DevOps Tycoon** es un juego 2D de gestión, simulación y estrategia en el que el jugador comienza gestionando un modesto armario de servidores físicos y evoluciona su infraestructura hasta operar plataformas cloud-native automatizadas con IaC y GitOps.

### Pilares de Diseño
- **Progresión tecnológica realista**: Cada era resuelve los cuellos de botella de la anterior, pero introduce nuevos tipos de complejidad y fallos.
- **Simulación headless determinista**: Toda la lógica de negocio, tráfico, latencia, costes y SLAs corre en `src/engine/` de forma desacoplada del renderizado.
- **Data-driven**: Hardware, eventos, costes y métricas viven en `src/data/` para facilitar el balanceo.
- **Visualización 2D + Terminal**: El canvas en PixiJS muestra la sala de servidores / topología viva, mientras que la UI en React ofrece HUDs, métricas y consola de comandos.

### Loop Principal (Core Loop)
1. **Recibir tráfico / carga de trabajo** de usuarios o clientes (requests/s, SLAs).
2. **Aprovisionar y escalar** infraestructura (servidores, VMs, clusters, pipelines).
3. **Mantener la salud del sistema** (temperatura, CPU, RAM, disco, red, deuda técnica).
4. **Responder a incidentes** (caídas de hardware, picos de tráfico, bugs en despliegues, certificados caducados).
5. **Generar ingresos / reputación** cumpliendo SLAs y desbloquear la siguiente Era.

---

## 2. Progresión por Eras

### Era 1: Bare Metal (Servidores Físicos)
> *Estado: Lista para detallar en la siguiente fase.*

#### Resumen
El jugador empieza con presupuesto limitado gestionando servidores físicos locales (torres o racks iniciales). Todo requiere intervención manual: comprar hardware, cablear, vigilar la temperatura y reemplazar piezas averiadas.

#### Elementos a detallar en la siguiente fase
- **Recursos y métricas**: Presupuesto ($), Energía (W), Refrigeración / Temperatura (°C), Capacidad de cómputo (CPU/RAM), Uptime / SLA (%).
- **Entidades iniciales**: Racks, servidores torre/1U, switches básicos, aire acondicionado / UPS.
- **Acciones del jugador**: Comprar e instalar servidores, reiniciar servicios, reemplazar discos/fuentes, aplicar parches manuales.
- **Incidentes típicos**: Disco duro degradado, sobrecalentamiento del rack, corte eléctrico, pico de tráfico imprevisto ("Efecto Slashdot").
- **Condición de transición a Era 2**: Alcanzar umbral de tráfico/ingresos y desbloquear el hipervisor.

---

### Era 2: Virtualización (VMs & Hipervisores)
- Consolidación de múltiples Máquinas Virtuales sobre hosts físicos mediante hipervisores.
- Gestión de *overcommit* de CPU/RAM, snapshots, balanceadores de carga y almacenamiento compartido (SAN/NAS).
- Nuevos retos: *noisy neighbors*, fragmentación de recursos y gestión de imágenes base.

---

### Era 3: Kubernetes (Contenedores & Orquestación)
- Transición de mascotas (*pets*) a ganado (*cattle*) con nodos, pods, deployments y autoscaling (HPA).
- Service discovery, ingress controllers, rolling updates y rollbacks.
- Nuevos retos: *OOMKilled*, `CrashLoopBackOff`, configuración de YAML, agotamiento de IPs y tormentas de reintentos.

---

### Era 4: IaC & Observabilidad (GitOps, CI/CD & SRE)
- Infraestructura como Código (Terraform/OpenTofu), pipelines declarativos y GitOps.
- Observabilidad completa: métricas, logs centralizados, trazas distribuidas, SLOs y *error budgets*.
- Automatización de mitigación de incidentes y operación multi-región a gran escala.
