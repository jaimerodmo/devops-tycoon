# Tech Tree y Árbol de Progresión — DevOps Tycoon

> **Estado:** v2.0 **Gold Master** — Árbol implementado en [`src/data/techTree.ts`](../src/data/techTree.ts) (Era 1 completa + Era 2 Virtualización con `hw_blade_hypervisor`, `tech_watchdog_daemon` funcional, `tech_cold_aisle_containment` unificado y expansión continua `ADVANCE_ERA`).  
> **Documentos autoritativos:** [`docs/studio/02-SYSTEMS-ECONOMY-SPEC.md`](./studio/02-SYSTEMS-ECONOMY-SPEC.md) · [`docs/GDD.md`](./GDD.md)

---

## 1. Filosofía de Progresión

El árbol tecnológico de **DevOps Tycoon** sigue el ciclo clásico de diseño de *Factorio* aplicado a la ingeniería de sistemas:

> **Fricción manual → Dolor operativo medible → Investigación / Herramienta → Automatización parcial → Nuevo cuello de botella a mayor escala.**

### 1.1 Las 3 Ramas Transversales
Todos los nodos del juego pertenecen a una de tres ramas especializadas (más los nodos **Capstone** que desbloquean la siguiente Era):

1. **Infraestructura & Hardware (`infra`)**: Desbloquea equipos más densos, redes de mayor ancho de banda, refrigeración avanzada, energía y nuevas capas de abstracción (Hipervisor → Contenedores → Multi-Región).
2. **Operaciones & Automatización (`ops`)**: Reduce la carga manual del ingeniero, frena el *burnout* y sustituye clics repetitivos por scripts, daemons, pipelines y GitOps.
3. **Observabilidad & Fiabilidad (`sre`)**: Aumenta la visibilidad anticipada de fallos, protege el SLA y reduce la probabilidad o severidad de incidentes.

### 1.2 Mecánica de Investigación (Data-Driven)
- Solo puede haber **1 investigación activa** a la vez en Era 1 (ampliable en Eras posteriores al contratar/escalar equipo).
- Al iniciar una investigación se descuenta su `moneyCost` inmediatamente y el progreso avanza `1 unidad por tick` hasta completar `researchTicks`.
- **Interacción con Burnout**: Si el ingeniero está en estado **Colapso (*Lockout*)**, la investigación se pausa automáticamente hasta que se recupere.

---

## 2. Era 1: Bare Metal — Árbol Detallado (Vertical Slice)

### 2.1 Grafo de Dependencias (Era 1 → Era 2)

```mermaid
flowchart TD
    subgraph T1["Tier 1: Supervivencia Inicial"]
        CM["tech_cable_management<br/>Gestión de Cableado ($250)"]
        LR["tech_bash_logrotate<br/>Cron + logrotate ($300)"]
        BM["tech_basic_monitoring<br/>Alertas Preventivas ($350)"]
    end

    subgraph T2["Tier 2: Escalado de Sala"]
        GB["tech_gigabit_networking<br/>Red Gigabit Gestionada ($600)"]
        UPS["tech_ups_surge_protection<br/>Respaldo Eléctrico UPS ($500)"]
        WD["tech_watchdog_daemon<br/>Watchdog Auto-Restart ($650)"]
    end

    subgraph T3["Tier 3: Techo Bare Metal"]
        ENT["tech_enterprise_hardware<br/>Rack 2U Enterprise + 5kW ($1,100)"]
        HCA["tech_hot_cold_aisle<br/>Pasillo Frío/Caliente ($900)"]
    end

    subgraph CAP["Capstone Era 1 → Era 2"]
        HYP["tech_hypervisor_type1<br/>Hipervisor Bare-Metal Tipo 1<br/>($2,500 · 90 ticks)"]
    end

    CM --> GB
    CM --> UPS
    LR --> WD
    BM --> WD
    BM --> HCA
    GB --> ENT
    UPS --> ENT
    ENT --> HYP
    GB --> HYP
    WD --> HYP
    HCA -.->|"Recomendado (Térmica)"| HYP
```

### 2.2 Catálogo de Nodos (Era 1)

| ID (`id`) | Tier | Rama | Nombre | Prerrequisitos | Coste (`$`) | Duración (`ticks`) | Dolor que Resuelve / Efecto Cuantificable |
| :--- | :---: | :---: | :--- | :--- | :---: | :---: | :--- |
| `tech_cable_management` | 1 | `infra` | **Gestión de Cableado y Etiquetado** | Ninguno | `$250` | `20` | Reduce `-60%` la probabilidad de `inc_network_cable_unplugged` y `-2` burnout en reparaciones de red. |
| `tech_bash_logrotate` | 1 | `ops` | **Scripts `cron` + `logrotate`** | Ninguno | `$300` | `25` | Purga automáticamente `/var/log` al superar `80%` de disco (previene `inc_disk_full_logs` sin intervención ni burnout, a cambio de `-2%` overhead CPU). |
| `tech_basic_monitoring` | 1 | `sre` | **Monitorización Básica (Alertas Nagios)** | Ninguno | `$350` | `30` | Muestra avisos tempranos (`WARN`) en HUD y consola cuando disco `>= 75%`, RAM `>= 80%` o temperatura `>= 28 °C`, y añade indicador de tendencia de tráfico. |
| `tech_ups_surge_protection` | 2 | `sre` | **Protección Eléctrica y UPS** | `tech_cable_management` | `$500` | `35` | Desbloquea compra de `hw_ups_basic` en tienda; permite mitigar `-70%` el riesgo de `inc_psu_burnout`. |
| `tech_gigabit_networking` | 2 | `infra` | **Red Gigabit Gestionada** | `tech_cable_management` | `$600` | `40` | Desbloquea `hw_switch_gigabit` (`600 req/s`) y mejora *Rate Limiting* (reduce `-50%` la penalización SLA durante `inc_traffic_spike`). |
| `tech_watchdog_daemon` | 2 | `ops` | **Daemon Watchdog / Auto-Restart** | `tech_bash_logrotate`, `tech_basic_monitoring` | `$650` | `45` | Reinicia automáticamente procesos afectados por `inc_memory_leak_hang` tras `10 ticks` sin coste de burnout (el nodo sigue offline durante el reinicio de `8 ticks`). |
| `tech_enterprise_hardware` | 3 | `infra` | **Servidores Rack 2U Enterprise + Acometida 5kW** | `tech_gigabit_networking`, `tech_ups_surge_protection` | `$1,100` | `60` | Desbloquea `hw_rack_2u_ent` (`200 req/s`, RAID-1) y amplía el límite eléctrico de la sala de `3,000 W` a `5,000 W`. |
| `tech_hot_cold_aisle` | 3 | `sre` | **Contención Pasillo Frío/Caliente** | `tech_basic_monitoring` | `$900` | `50` | Aumenta `+25%` la capacidad de disipación térmica de todos los A/C y reduce `-15%` su consumo eléctrico. |
| `tech_hypervisor_type1` | **Cap** | **Era 2** | **Hipervisor Bare-Metal Tipo 1** | `tech_enterprise_hardware`, `tech_gigabit_networking`, `tech_watchdog_daemon` + Hitos Era 2 (`>= 300 req/s` sostenidos, `SLA >= 98.5%`, `Reputación >= 75`) | `$2,500` | `90` | **Desbloquea Era 2: Virtualización.** Convierte servidores Enterprise en hosts capaces de desplegar VMs en `5 ticks`. |

### 2.3 Contrato JSON Propuesto (`src/data/tech-tree.json`)
```json
{
  "id": "tech_bash_logrotate",
  "era": 1,
  "tier": 1,
  "branch": "ops",
  "name": "Scripts cron + logrotate",
  "description": "Automatiza la rotación de logs al 80% de disco para evitar caídas por ENOSPC.",
  "prerequisites": [],
  "milestoneRequirements": null,
  "moneyCost": 300,
  "researchTicks": 25,
  "unlocksHardwareIds": [],
  "modifiers": [
    {
      "target": "automation.autoLogRotateThresholdPct",
      "operation": "set",
      "value": 80
    },
    {
      "target": "server.cpuOverheadPct",
      "operation": "add",
      "value": 0.02
    }
  ]
}
```

---

## 3. Borrador de Progresión — Eras 2, 3 y 4

> Las Eras 2–4 quedan esbozadas para garantizar coherencia narrativa y mecánica desde el Vertical Slice. Sus parámetros numéricos exactos se detallarán en fases posteriores.

### 3.1 Era 2: Virtualización (VMs & Hipervisores)
**Problema central de la Era:** Exprimir hosts físicos caros con *overcommit*, aislar cargas de trabajo y reducir el *downtime* por mantenimiento de hardware.

| Rama | Nodos Previstos | Mecánica que Desbloquea |
| :--- | :--- | :--- |
| `infra` | **Balanceador de Carga L4/L7** | Reparto ponderado de tráfico según capacidad real de cada VM (sustituye el *round-robin* ciego de Era 1). |
| `infra` | **Almacenamiento Compartido SAN/NAS** | Desacopla el disco local del host físico; prerrequisito para migración en vivo. |
| `ops` | **Plantillas de VM y *Golden Images*** | Reduce el aprovisionamiento de VMs de `5 ticks` a `2 ticks` y estandariza parches. |
| `ops` | ***Snapshots* y Rollbacks Rápidos** | Permite revertir una VM corrupta en `3 ticks` en lugar de reconstruirla desde cero. |
| `sre` | **Live Migration & Alta Disponibilidad (HA)** | Evacúa VMs automáticamente antes de que un host físico entre en sobrecalentamiento o mantenimiento; introduce reto de *noisy neighbors*. |
| **Capstone → Era 3** | **Motor de Contenedores & Registro de Imágenes** | Resuelve el peso de los SO invitados y el *VM sprawl*. **Desbloquea Era 3: Kubernetes.** |

---

### 3.2 Era 3: Kubernetes (Contenedores & Orquestación)
**Problema central de la Era:** Operar cientos de microservicios efímeros (*cattle*), automatizar el escalado horizontal ante picos masivos y domar la complejidad del plano de control.

| Rama | Nodos Previstos | Mecánica que Desbloquea |
| :--- | :--- | :--- |
| `infra` | **Cluster Control Plane & Worker Nodes** | Despliegue declarativo de Pods sobre un pool elástico de nodos. |
| `infra` | **Ingress Controller & Service Discovery** | Enrutamiento dinámico por ruta/servicio sin reconfigurar IPs manualmente. |
| `ops` | **Deployments, Rolling Updates & Rollbacks** | Actualizaciones sin *downtime* y reversión automática si un despliegue entra en `CrashLoopBackOff`. |
| `ops` | **Horizontal Pod Autoscaler (HPA)** | Escala réplicas automáticamente ante picos de CPU/RPS (mitiga picos virales sin intervención manual). |
| `sre` | **Resource Quotas, Limits & Probes (`Liveness`/`Readiness`)** | Previene `OOMKilled` en cascada y retira pods degradados del tráfico automáticamente. |
| **Capstone → Era 4** | **Infraestructura Declarativa (IaC) & Pipelines CI/CD** | Resuelve la deriva de configuración (*configuration drift*) y despliegues manuales por `kubectl`. **Desbloquea Era 4: IaC & GitOps.** |

---

### 3.3 Era 4: IaC, Observabilidad & GitOps (Escala Cloud / SRE)
**Problema central de la Era:** Gobernar plataformas multi-región a escala masiva gestionando *error budgets*, resiliencia proactiva y automatización de ciclo cerrado.

| Rama | Nodos Previstos | Mecánica que Desbloquea |
| :--- | :--- | :--- |
| `infra` | **Módulos IaC (Terraform/OpenTofu)** | Replicación completa de entornos y clusters nuevos en segundos sin errores humanos. |
| `infra` | **Arquitectura Multi-Región Activo-Activo** | Tolera caídas de zonas de disponibilidad completas manteniendo `99.99%` SLA. |
| `ops` | **Reconciliación Continua GitOps** | Elimina el *configuration drift* automáticamente y reduce el *burnout* operativo al mínimo. |
| `sre` | **Stack de Observabilidad (Métricas + Logs + Trazas)** | Diagnóstico instantáneo de latencia distribuida y causa raíz en microsegundos. |
| `sre` | **SLOs, *Error Budgets* & *Chaos Engineering*** | Permite equilibrar velocidad de innovación frente a fiabilidad y ejecutar pruebas de fallo controladas que bonifican la resiliencia. |
| **Victoria / Endgame** | **Plataforma Autónoma "Five Nines" (`99.999%` SLA)** | Operación sostenible a escala global con auto-remediación y presupuesto de error positivo. |

---

## 4. Resumen de Evolución entre Eras

```mermaid
flowchart LR
    E1["Era 1: Bare Metal<br/>Dolor: Envíos lentos, calor,<br/>burnout manual"]
    E2["Era 2: Virtualización<br/>Resuelve: Densidad y provisión<br/>Nuevo dolor: Overcommit, VM sprawl"]
    E3["Era 3: Kubernetes<br/>Resuelve: Escalado elástico (HPA)<br/>Nuevo dolor: YAML, OOM, drift"]
    E4["Era 4: IaC & GitOps<br/>Resuelve: Drift y escala global<br/>Meta: Five Nines (99.999%)"]

    E1 -->|"Hipervisor Tipo 1"| E2
    E2 -->|"Contenedores"| E3
    E3 -->|"IaC + CI/CD"| E4
```

---

## Tecnologías Implementadas Eras 3 y 4 (v2.0 Gold Master)

| Era | Tech ID | Nombre | Coste | Ticks | Efecto Principal |
| :-: | :--- | :--- | ---: | :-: | :--- |
| `3` | `tech_k8s_hpa_autoscaler` | Autoescalado HPA de Pods | `$18.500` | `65t` | `+18%` densidad cómputo, `+10%` mitigación incidentes |
| `3` | `tech_liquid_cooling_rack` | Refrigeración Líquida (DTC) | `$16.500` | `60t` | Desbloquea `hw_cooling_liquid_loop`, `+15%` frío, `-10%` W A/C |
| `3` | `tech_iac_blueprints` | Blueprints IaC (1 Toque) | `$22.000` | `75t` | Habilita `DEPLOY_IAC_BLUEPRINT` (`-10%` dto., envío `2x`) |
| `3` | `tech_gitops_control_plane` | Plano de Control GitOps | `$42.000` | `110t` | Capstone Era 4 (`roomTier 4`) |
| `4` | `tech_ai_gpu_fabric` | Tejido GPU/IA Alta Densidad | `$36.000` | `85t` | Desbloquea `hw_gpu_ai_cluster`, `+20%` densidad cómputo |
| `4` | `tech_autonomous_sre_aiops` | AIOps Autónomo (Five Nines) | `$48.000` | `100t` | `-50%` riesgo OOM, `+15%` mitigación, `+15%` frío |

