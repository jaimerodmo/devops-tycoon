import type { TechId, TechNode } from './types.ts';

/**
 * Era 1 (Bare Metal) technology tree.
 * Forms an acyclic dependency graph culminating in tech_hypervisor_type1 (Era 2 unlock).
 */
export const ERA1_TECH_TREE: readonly TechNode[] = [
  {
    id: 'tech_cable_management',
    era: 1,
    tier: 1,
    branch: 'infra',
    name: 'Gestión de Cableado y Etiquetado',
    description:
      'Reduce un 60% la probabilidad de cables desconectados y ahorra 2 puntos de burnout en reparaciones de red.',
    prerequisites: [],
    moneyCost: 750,
    researchTicks: 20,
    unlocksHardwareIds: [],
    unlocksEraId: null,
    modifiers: [
      {
        target: 'incident.inc_network_cable_unplugged.probMultiplier',
        operation: 'multiply',
        value: 0.4,
      },
      {
        target: 'incident.inc_network_cable_unplugged.burnoutCost',
        operation: 'add',
        value: -2,
      },
    ],
  },
  {
    id: 'tech_bash_logrotate',
    era: 1,
    tier: 1,
    branch: 'ops',
    name: 'Scripts cron + logrotate',
    description:
      'Purga automáticamente /var/log al superar el 80% de disco sin intervención ni burnout, a cambio de un 2% de overhead de CPU.',
    prerequisites: [],
    moneyCost: 500,
    researchTicks: 15,
    unlocksHardwareIds: [],
    unlocksEraId: null,
    modifiers: [
      {
        target: 'automation.autoLogRotateThresholdRatio',
        operation: 'set',
        value: 0.8,
      },
      {
        target: 'server.cpuOverheadRatio',
        operation: 'add',
        value: 0.02,
      },
    ],
  },
  {
    id: 'tech_basic_monitoring',
    era: 1,
    tier: 1,
    branch: 'sre',
    name: 'Monitorización Básica (Alertas Nagios)',
    description:
      'Habilita alertas preventivas tempranas en HUD y consola (disco >= 75%, RAM >= 80%, temperatura >= 28 °C) e indicador de tendencia de tráfico.',
    prerequisites: [],
    moneyCost: 900,
    researchTicks: 30,
    unlocksHardwareIds: [],
    unlocksEraId: null,
    modifiers: [
      {
        target: 'alerts.diskWarningThresholdRatio',
        operation: 'set',
        value: 0.75,
      },
      {
        target: 'alerts.ramWarningThresholdRatio',
        operation: 'set',
        value: 0.8,
      },
      {
        target: 'alerts.tempWarningThresholdC',
        operation: 'set',
        value: 28.0,
      },
      {
        target: 'ui.trafficTrendForecastEnabled',
        operation: 'set',
        value: 1,
      },
    ],
  },
  {
    id: 'tech_ups_surge_protection',
    era: 1,
    tier: 2,
    branch: 'sre',
    name: 'Protección Eléctrica y Estabilización',
    description:
      'Añade supresores de picos en la acometida general, reduciendo un 15% adicional la probabilidad de fuentes PSU quemadas en toda la sala.',
    prerequisites: ['tech_cable_management'],
    moneyCost: 1500,
    researchTicks: 35,
    unlocksHardwareIds: [],
    unlocksEraId: null,
    modifiers: [
      {
        target: 'power.psuFailureMultiplier',
        operation: 'multiply',
        value: 0.85,
      },
    ],
  },
  {
    id: 'tech_power_zone_ups',
    era: 1,
    tier: 2,
    branch: 'sre',
    name: 'Zona de Energía / SAI de Suelo',
    description:
      'Habilita la zona dedicada en el suelo del CPD para instalar SAIs de Suelo Centralizados (0U) sin ocupar espacio en los armarios.',
    prerequisites: [],
    moneyCost: 1400,
    researchTicks: 20,
    unlocksHardwareIds: ['hw_ups_floor'],
    unlocksEraId: null,
    modifiers: [
      {
        target: 'room.powerZoneUnlocked',
        operation: 'set',
        value: 1,
      },
    ],
  },
  {
    id: 'tech_gigabit_networking',
    era: 1,
    tier: 2,
    branch: 'infra',
    name: 'Red Gigabit Gestionada',
    description:
      'Desbloquea el Switch ToR Gigabit Gestionado 1U (800 req/s por armario) y mejora el Rate Limiting al reducir en 50% la penalización SLA en picos.',
    prerequisites: ['tech_cable_management'],
    moneyCost: 1800,
    researchTicks: 40,
    unlocksHardwareIds: ['hw_switch_gigabit'],
    unlocksEraId: null,
    modifiers: [
      {
        target: 'incident.inc_traffic_spike.rateLimitSlaPenaltyReduction',
        operation: 'set',
        value: 0.5,
      },
    ],
  },
  {
    id: 'tech_watchdog_daemon',
    era: 1,
    tier: 2,
    branch: 'ops',
    name: 'Daemon Watchdog (Auto-Reinicio OOM)',
    description:
      'Auto-reinicia procesos colgados por OOM tras 10 ticks sin intervención manual, reduce 40% la probabilidad de OOM, eleva el suelo al 70% y pre-captura `top`.',
    prerequisites: ['tech_bash_logrotate', 'tech_basic_monitoring'],
    moneyCost: 2000,
    researchTicks: 45,
    unlocksHardwareIds: [],
    unlocksEraId: null,
    modifiers: [
      {
        target: 'automation.autoWatchdogDelayTicks',
        operation: 'set',
        value: 10,
      },
      {
        target: 'incident.inc_memory_leak_hang.probMultiplier',
        operation: 'multiply',
        value: 0.6,
      },
      {
        target: 'incident.inc_memory_leak_hang.oomRpsFloor',
        operation: 'set',
        value: 0.7,
      },
      {
        target: 'automation.watchdogPreDiagnoseOom',
        operation: 'set',
        value: 1,
      },
    ],
  },
  {
    id: 'tech_enterprise_hardware',
    era: 1,
    tier: 3,
    branch: 'infra',
    name: 'Servidores Rack 2U Enterprise',
    description:
      'Desbloquea el Servidor Rack 2U Enterprise (220 req/s, 250 W pico, RAID-1), logrando máxima eficiencia eléctrica/térmica en Era 1 y 40% menos fallos.',
    prerequisites: ['tech_gigabit_networking', 'tech_ups_surge_protection'],
    moneyCost: 3800,
    researchTicks: 60,
    unlocksHardwareIds: ['hw_rack_2u_ent'],
    unlocksEraId: null,
    modifiers: [],
  },
  {
    id: 'tech_hot_cold_aisle',
    era: 1,
    tier: 3,
    branch: 'sre',
    name: 'Pasillos Caliente/Frío (Flujo de Aire)',
    description:
      'Reorganiza la orientación de racks para separar inyección y extracción: +25% disipación térmica en A/C y -15% de consumo eléctrico de climatización.',
    prerequisites: ['tech_basic_monitoring'],
    moneyCost: 2600,
    researchTicks: 45,
    unlocksHardwareIds: [],
    unlocksEraId: null,
    modifiers: [
      {
        target: 'cooling.capacityMultiplier',
        operation: 'multiply',
        value: 1.25,
      },
      {
        target: 'cooling.powerDrawMultiplier',
        operation: 'multiply',
        value: 0.85,
      },
    ],
  },
  {
    id: 'tech_crac_precision_cooling',
    era: 1,
    tier: 2,
    branch: 'sre',
    name: 'Climatización de Precisión (CRAC)',
    description:
      'Desbloquea la Unidad CRAC de Precisión (~2.8x capacidad de enfriamiento y mejor ratio W/frío) instalable o mejorable en los huecos murales de A/C.',
    prerequisites: ['tech_basic_monitoring'],
    moneyCost: 2300,
    researchTicks: 40,
    unlocksHardwareIds: ['hw_cooling_crac'],
    unlocksEraId: null,
    modifiers: [],
  },
  {
    id: 'tech_cold_aisle_containment',
    era: 1,
    tier: 3,
    branch: 'sre',
    name: 'Flujo Térmico Subsuelo (Suelo Perforado Pro)',
    description:
      'Instala rejillas de suelo técnico perforado con plenum presurizado en los pasillos fríos: +35% eficiencia adicional de refrigeración en todos los A/C.',
    prerequisites: ['tech_crac_precision_cooling'],
    moneyCost: 4400,
    researchTicks: 50,
    unlocksHardwareIds: [],
    unlocksEraId: null,
    modifiers: [
      {
        target: 'room.hasColdAisleContainment',
        operation: 'set',
        value: 1,
      },
    ],
  },
  {
    id: 'tech_chiller_industrial_cooling',
    era: 1,
    tier: 3,
    branch: 'sre',
    name: 'Chiller / Climatización Industrial',
    description:
      'Desbloquea el Chiller Industrial (6x capacidad de enfriamiento y máxima eficiencia W/frío) para racks de alta densidad energética.',
    prerequisites: ['tech_crac_precision_cooling'],
    moneyCost: 5500,
    researchTicks: 60,
    unlocksHardwareIds: ['hw_cooling_chiller'],
    unlocksEraId: null,
    modifiers: [],
  },
  {
    id: 'tech_hypervisor_type1',
    era: 1,
    tier: 'capstone',
    branch: 'capstone',
    name: 'Hipervisor Bare-Metal Tipo 1',
    description:
      'Habilita el salto a Era 2 (Virtualización), desbloquea el Host Blade Hipervisor (420 RPS) y añade +15% densidad virtualizada en cómputo.',
    prerequisites: [
      'tech_enterprise_hardware',
      'tech_gigabit_networking',
      'tech_watchdog_daemon',
    ],
    moneyCost: 9000,
    researchTicks: 90,
    unlocksHardwareIds: ['hw_blade_hypervisor'],
    unlocksEraId: 2,
    modifiers: [
      {
        target: 'era.current',
        operation: 'set',
        value: 2,
      },
      {
        target: 'compute.virtualizationDensityMultiplier',
        operation: 'multiply',
        value: 1.15,
      },
    ],
  },
] as const;

/**
 * Era 2 (Virtualization) technology tree supporting continuous multi-Era scaling & room expansion.
 */
export const ERA2_TECH_TREE: readonly TechNode[] = [
  {
    id: 'tech_room_expansion_tier2',
    era: 2,
    tier: 2,
    branch: 'infra',
    name: 'Ampliación de Sala CPD Tier-II',
    description:
      'Expande la sala física del CPD a Tier-II: hasta 6 Armarios 5U, 3 huecos A/C murales, 3 SAIs de suelo y 3 contratos de clientes simultáneos.',
    prerequisites: ['tech_hypervisor_type1'],
    moneyCost: 8500,
    researchTicks: 50,
    unlocksHardwareIds: [],
    unlocksEraId: null,
    modifiers: [
      {
        target: 'room.minRoomTier',
        operation: 'set',
        value: 2,
      },
    ],
  },
  {
    id: 'tech_vm_live_migration',
    era: 2,
    tier: 2,
    branch: 'ops',
    name: 'Migración en Caliente de VMs (vMotion)',
    description:
      'Evacúa cargas ante degradación parcial en servidores virtualizados, mitigando un 25% el impacto en RPS de incidentes no destructivos.',
    prerequisites: ['tech_hypervisor_type1'],
    moneyCost: 11500,
    researchTicks: 75,
    unlocksHardwareIds: [],
    unlocksEraId: null,
    modifiers: [
      {
        target: 'compute.incidentMitigationBonus',
        operation: 'set',
        value: 0.25,
      },
    ],
  },
  {
    id: 'tech_k8s_orchestration',
    era: 2,
    tier: 'capstone',
    branch: 'capstone',
    name: 'Orquestación Kubernetes (Era 3)',
    description:
      'Desbloquea el salto a Era 3 (Kubernetes) y expande el CPD a Tier-III (8 Armarios 5U, 4 A/C, 4 SAIs de suelo, 4 contratos activos).',
    prerequisites: ['tech_room_expansion_tier2', 'tech_vm_live_migration'],
    moneyCost: 24000,
    researchTicks: 110,
    unlocksHardwareIds: ['hw_k8s_worker_node'],
    unlocksEraId: 3,
    modifiers: [
      {
        target: 'era.current',
        operation: 'set',
        value: 3,
      },
      {
        target: 'room.minRoomTier',
        operation: 'set',
        value: 3,
      },
    ],
  },
] as const;

/**
 * Era 3 (Kubernetes) technology tree leading into GitOps, IaC Blueprints, and Liquid Cooling.
 */
export const ERA3_TECH_TREE: readonly TechNode[] = [
  {
    id: 'tech_k8s_hpa_autoscaler',
    era: 3,
    tier: 2,
    branch: 'ops',
    name: 'Autoescalado HPA de Pods',
    description:
      'Escala réplicas de forma elástica dentro de cada nodo Kubernetes: +18% densidad de cómputo efectivo y +10% mitigación ante incidentes.',
    prerequisites: ['tech_k8s_orchestration'],
    moneyCost: 18500,
    researchTicks: 65,
    unlocksHardwareIds: [],
    unlocksEraId: null,
    modifiers: [
      {
        target: 'compute.virtualizationDensityMultiplier',
        operation: 'multiply',
        value: 1.18,
      },
      {
        target: 'compute.incidentMitigationBonus',
        operation: 'add',
        value: 0.1,
      },
    ],
  },
  {
    id: 'tech_liquid_cooling_rack',
    era: 3,
    tier: 2,
    branch: 'infra',
    name: 'Refrigeración Líquida Direct-to-Chip',
    description:
      'Desbloquea el Circuito de Refrigeración Líquida (48 uds frío) y mejora la capacidad térmica global un 15% con un 10% menos consumo de A/C.',
    prerequisites: ['tech_k8s_orchestration'],
    moneyCost: 16500,
    researchTicks: 60,
    unlocksHardwareIds: ['hw_cooling_liquid_loop'],
    unlocksEraId: null,
    modifiers: [
      {
        target: 'cooling.capacityMultiplier',
        operation: 'multiply',
        value: 1.15,
      },
      {
        target: 'cooling.powerDrawMultiplier',
        operation: 'multiply',
        value: 0.9,
      },
    ],
  },
  {
    id: 'tech_iac_blueprints',
    era: 3,
    tier: 3,
    branch: 'sre',
    name: 'Blueprints IaC (Despliegue en 1 Toque)',
    description:
      'Habilita plantillas declarativas de armario completo (10% descuento por lote y 50% de tiempo de envío) desde la Tienda de Racks.',
    prerequisites: ['tech_k8s_hpa_autoscaler'],
    moneyCost: 22000,
    researchTicks: 75,
    unlocksHardwareIds: [],
    unlocksEraId: null,
    modifiers: [
      {
        target: 'automation.iacBlueprintUnlocked',
        operation: 'set',
        value: 1,
      },
    ],
  },
  {
    id: 'tech_gitops_control_plane',
    era: 3,
    tier: 'capstone',
    branch: 'capstone',
    name: 'Plano de Control GitOps (Era 4)',
    description:
      'Desbloquea la Era 4 (IaC & GitOps), expande el CPD a Campus Tier-IV y prepara la infraestructura para clústeres GPU/IA.',
    prerequisites: ['tech_k8s_hpa_autoscaler', 'tech_liquid_cooling_rack'],
    moneyCost: 42000,
    researchTicks: 110,
    unlocksHardwareIds: [],
    unlocksEraId: 4,
    modifiers: [
      {
        target: 'era.current',
        operation: 'set',
        value: 4,
      },
      {
        target: 'room.minRoomTier',
        operation: 'set',
        value: 4,
      },
    ],
  },
] as const;

/**
 * Era 4 (IaC, GitOps & Hyperscale AI) endgame technologies.
 */
export const ERA4_TECH_TREE: readonly TechNode[] = [
  {
    id: 'tech_ai_gpu_fabric',
    era: 4,
    tier: 3,
    branch: 'infra',
    name: 'Tejido GPU/IA de Alta Densidad',
    description:
      'Desbloquea el Rack GPU Tensor AI (1.850 RPS · 820 W) y potencia la densidad global de cómputo otro +20%.',
    prerequisites: ['tech_gitops_control_plane'],
    moneyCost: 36000,
    researchTicks: 85,
    unlocksHardwareIds: ['hw_gpu_ai_cluster'],
    unlocksEraId: null,
    modifiers: [
      {
        target: 'compute.virtualizationDensityMultiplier',
        operation: 'multiply',
        value: 1.2,
      },
    ],
  },
  {
    id: 'tech_autonomous_sre_aiops',
    era: 4,
    tier: 'capstone',
    branch: 'sre',
    name: 'AIOps Autónomo (Five Nines)',
    description:
      'Reduce el riesgo global de fallos OOM un 50%, aumenta la mitigación de incidentes al máximo y consolida el campus autónomo.',
    prerequisites: ['tech_gitops_control_plane', 'tech_iac_blueprints'],
    moneyCost: 48000,
    researchTicks: 100,
    unlocksHardwareIds: [],
    unlocksEraId: null,
    modifiers: [
      {
        target: 'incident.inc_memory_leak_hang.probMultiplier',
        operation: 'multiply',
        value: 0.5,
      },
      {
        target: 'compute.incidentMitigationBonus',
        operation: 'add',
        value: 0.15,
      },
      {
        target: 'cooling.capacityMultiplier',
        operation: 'multiply',
        value: 1.15,
      },
    ],
  },
] as const;

export const ALL_TECH_TREE: readonly TechNode[] = [
  ...ERA1_TECH_TREE,
  ...ERA2_TECH_TREE,
  ...ERA3_TECH_TREE,
  ...ERA4_TECH_TREE,
] as const;

export const TECH_BY_ID: Readonly<Record<TechId, TechNode>> =
  Object.fromEntries(
    ALL_TECH_TREE.map((node) => [node.id, node]),
  ) as Readonly<Record<TechId, TechNode>>;
