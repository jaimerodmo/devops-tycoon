import type { TechId, TechNode } from './types.ts';

/**
 * Era 1 (Bare Metal) technology tree defined in docs/TECH_TREE.md.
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
    moneyCost: 850,
    researchTicks: 25,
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
    name: 'Daemon Watchdog / Auto-Restart',
    description:
      'Reinicia automáticamente servidores congelados por fuga de memoria tras 10 ticks sin generar burnout en el ingeniero.',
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
    ],
  },
  {
    id: 'tech_enterprise_hardware',
    era: 1,
    tier: 3,
    branch: 'infra',
    name: 'Servidores Rack 2U Enterprise',
    description:
      'Desbloquea el Servidor Rack 2U Enterprise (200 req/s, 260 W pico, RAID-1), logrando un 35% más de eficiencia energética por RPS.',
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
    name: 'Contención Pasillo Frío/Caliente',
    description:
      'Aumenta un 25% la disipación térmica efectiva de todas las unidades de A/C y reduce un 15% su consumo eléctrico.',
    prerequisites: ['tech_basic_monitoring'],
    moneyCost: 3000,
    researchTicks: 50,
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
    name: 'Contención de Pasillo Frío',
    description:
      'Cerramiento físico del pasillo frío en la sala (hasColdAisleContainment): aumenta un +35% la eficiencia de refrigeración de todos los A/C.',
    prerequisites: ['tech_crac_precision_cooling'],
    moneyCost: 4200,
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
      'Desbloquea la Era 2 (Virtualización). Convierte servidores Enterprise en hosts hipervisores capaces de desplegar VMs en 5 ticks.',
    prerequisites: [
      'tech_enterprise_hardware',
      'tech_gigabit_networking',
      'tech_watchdog_daemon',
    ],
    moneyCost: 9000,
    researchTicks: 90,
    unlocksHardwareIds: [],
    unlocksEraId: 2,
    modifiers: [
      {
        target: 'era.current',
        operation: 'set',
        value: 2,
      },
    ],
  },
] as const;

export const TECH_BY_ID: Readonly<Record<TechId, TechNode>> =
  Object.fromEntries(
    ERA1_TECH_TREE.map((node) => [node.id, node]),
  ) as Readonly<Record<TechId, TechNode>>;
