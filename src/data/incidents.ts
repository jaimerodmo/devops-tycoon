import type {
  IncidentDefinition,
  IncidentFixType,
  IncidentGlobalConfig,
  IncidentId,
  IncidentRootCause,
} from './types.ts';

/**
 * Global incident pacing, troubleshooting penalty/relief, and thermal shutdown thresholds.
 */
export const INCIDENT_CONFIG: IncidentGlobalConfig = {
  globalCooldownTicksAfterResolution: 50,
  overheatPowerOffTempC: 40.0,
  wrongFixBurnoutPenalty: 5,
  correctFixBurnoutRelief: 4,
  replacePartMoneyCost: 120,
} as const;

export const INCIDENT_FIX_BY_ROOT_CAUSE: Readonly<
  Record<IncidentRootCause, IncidentFixType>
> = {
  DISK_FULL: 'PURGE_LOGS',
  OOM: 'RESTART_OOM',
  OVERHEAT: 'COOL_SERVER',
  HARDWARE_FAULT: 'REPLACE_PART',
} as const;

/**
 * Balanced Era 1 (Bare Metal) realistic incident definitions.
 * Server faults hide their root cause behind generic symptoms so players must run diagnostics.
 * All probabilities are bounded in [0, 1] and parameterized for deterministic seeded PRNG simulation.
 */
export const ERA1_INCIDENTS: readonly IncidentDefinition[] = [
  {
    id: 'inc_disk_full_logs',
    era: 1,
    name: 'Alerta: Caída de RPS en Servidor',
    description:
      'El nodo responde con fuerte degradación de throughput. Ejecuta comandos de diagnóstico para identificar la causa raíz.',
    scope: 'server',
    rootCause: 'DISK_FULL',
    symptomText: 'Caída de RPS detectada',
    trigger: {
      type: 'deterministic_threshold',
      baseProbPerTick: 1.0,
      minTick: 1,
      cooldownTicks: 60,
      scalesWithThermalWear: false,
      thresholdMetric: 'diskUsedRatio',
      thresholdValue: 1.0,
      guaranteedThresholdValue: 1.0,
    },
    effects: {
      effectiveRpsMultiplier: 0.4,
      powerDrawMultiplier: 1.0,
      heatOutputMultiplier: 0.85,
      serverStatus: 'DEGRADED',
    },
    resolution: {
      actionId: 'purge_logs',
      label: 'Purgar logs (rm -rf /var/log/*.old)',
      durationTicks: 4,
      moneyCost: 0,
      burnoutCost: 8,
      automatedByTechId: 'tech_bash_logrotate',
    },
    visualCue: {
      ledPattern: 'critical_blink_red',
      vfx: 'disk_full_bounce',
      badgeIcon: 'disk_full',
    },
  },
  {
    id: 'inc_overheating',
    era: 1,
    name: 'Alerta: Anomalía de Rendimiento en Nodo',
    description:
      'El rendimiento cae por estrés térmico; si la temperatura de sala es elevada el nodo puede sufrir apagado térmico de protección.',
    scope: 'room',
    rootCause: 'OVERHEAT',
    symptomText: 'Caída de RPS detectada',
    trigger: {
      type: 'conditional_stochastic',
      baseProbPerTick: 0.025,
      minTick: 1,
      cooldownTicks: 60,
      scalesWithThermalWear: false,
      thresholdMetric: 'roomTempC',
      thresholdValue: 36.0,
      guaranteedThresholdValue: 45.0,
    },
    effects: {
      effectiveRpsMultiplier: 0.55,
      powerDrawMultiplier: 1.0,
      heatOutputMultiplier: 1.0,
      serverStatus: 'THERMAL_THROTTLED',
    },
    resolution: {
      actionId: 'emergency_ventilation',
      label: 'Ventilación de emergencia (-6 °C / 30t)',
      durationTicks: 6,
      moneyCost: 0,
      burnoutCost: 10,
      effectDurationTicks: 30,
      tempDropC: 6.0,
    },
    visualCue: {
      ledPattern: 'critical_solid_red',
      vfx: 'heat_waves',
      badgeIcon: 'overheat',
    },
  },
  {
    id: 'inc_psu_burnout',
    era: 1,
    name: 'Alerta: Host Inaccesible (0 RPS)',
    description:
      'Un servidor ha caído a estado apagado sin respuesta SSH (0 RPS). Utiliza diagnóstico fuera de banda para revisar la placa base.',
    scope: 'server',
    rootCause: 'HARDWARE_FAULT',
    symptomText: 'Host inaccesible (0 RPS)',
    trigger: {
      type: 'stochastic',
      baseProbPerTick: 0.0004,
      minTick: 60,
      cooldownTicks: 120,
      scalesWithThermalWear: true,
      mitigatedByHardwareCategory: 'power',
      hardwareMitigationMultiplier: 0.3,
    },
    effects: {
      effectiveRpsMultiplier: 0,
      powerDrawMultiplier: 0,
      heatOutputMultiplier: 0,
      serverStatus: 'OFFLINE_FAULT',
    },
    resolution: {
      actionId: 'replace_psu',
      label: 'Reemplazar componente físico dañado',
      durationTicks: 10,
      moneyCost: 120,
      burnoutCost: 16,
    },
    visualCue: {
      ledPattern: 'critical_solid_red',
      vfx: 'dark_smoke_burst',
      badgeIcon: 'power_fault',
    },
  },
  {
    id: 'inc_traffic_spike',
    era: 1,
    name: 'Pico de Tráfico Inesperado ("Efecto Slashdot")',
    description:
      'Una mención viral multiplica temporalmente el tráfico entrante entre 1.8x y 2.5x. Absorberlo con SLA >= 95% otorga reputación extra.',
    scope: 'global',
    rootCause: null,
    symptomText: 'Pico de tráfico entrante',
    trigger: {
      type: 'global_event',
      baseProbPerTick: 0.002,
      minTick: 120,
      cooldownTicks: 200,
      scalesWithThermalWear: false,
      highReputationThreshold: 65,
      highReputationMultiplier: 1.5,
    },
    effects: {
      effectiveRpsMultiplier: 1.0,
      powerDrawMultiplier: 1.0,
      heatOutputMultiplier: 1.0,
      trafficMultiplierMin: 1.8,
      trafficMultiplierMax: 2.5,
      durationTicksMin: 35,
      durationTicksMax: 50,
      surviveSlaThreshold: 0.95,
      surviveReputationBonus: 8,
    },
    resolution: {
      actionId: 'enable_rate_limit',
      label: 'Activar Rate Limiting / Modo Degradado',
      durationTicks: 3,
      moneyCost: 0,
      burnoutCost: 10,
      effectDurationTicks: 40,
      slaPenaltyReductionRatio: 0.4,
    },
    visualCue: {
      ledPattern: 'warning_blink_amber',
      vfx: 'golden_particle_torrent',
      badgeIcon: 'traffic_spike',
    },
  },
  {
    id: 'inc_network_cable_unplugged',
    era: 1,
    name: 'Cable de Red Desconectado / Puerto Flapping',
    description:
      'Un latiguillo mal crimpado o golpeado desconecta un servidor (o el uplink del switch) provocando 100% de pérdida de paquetes.',
    scope: 'network',
    rootCause: null,
    symptomText: 'Pérdida de conectividad de enlace',
    trigger: {
      type: 'conditional_stochastic',
      baseProbPerTick: 0.0006,
      minTick: 45,
      cooldownTicks: 120,
      scalesWithThermalWear: false,
      thresholdMetric: 'connectedEquipmentCount',
      thresholdValue: 3,
      fatigueMultiplier: 1.5,
      mitigatedByTechId: 'tech_cable_management',
      techMitigationMultiplier: 0.4,
    },
    effects: {
      effectiveRpsMultiplier: 0,
      powerDrawMultiplier: 1.0,
      heatOutputMultiplier: 0.4,
      serverStatus: 'NETWORK_ISOLATED',
      switchUplinkFailureChance: 0.15,
    },
    resolution: {
      actionId: 'recrimp_ethernet',
      label: 'Re-crimpar / Reconectar Ethernet',
      durationTicks: 5,
      moneyCost: 10,
      burnoutCost: 8,
      reducedBurnoutByTechId: 'tech_cable_management',
      burnoutReductionAmount: 2,
    },
    visualCue: {
      ledPattern: 'network_off',
      vfx: 'loose_rj45_cable',
      badgeIcon: 'cable_unplugged',
    },
  },
  {
    id: 'inc_memory_leak_hang',
    era: 1,
    name: 'Alerta: Degradación de Servicio en Servidor',
    description:
      'El nodo muestra latencia severa y RPS degradados o intermitentes. Inspecciona métricas del sistema operativo para diagnosticar.',
    scope: 'server',
    rootCause: 'OOM',
    symptomText: 'Caída de RPS detectada',
    trigger: {
      type: 'progressive_leak',
      baseProbPerTick: 0.004,
      minTick: 150,
      cooldownTicks: 120,
      scalesWithThermalWear: false,
      thresholdMetric: 'ramUsedRatio',
      thresholdValue: 0.9,
      guaranteedThresholdValue: 1.0,
      minUptimeTicks: 150,
    },
    effects: {
      effectiveRpsMultiplier: 0.4,
      powerDrawMultiplier: 1.0,
      heatOutputMultiplier: 0.9,
      serverStatus: 'DEGRADED',
    },
    resolution: {
      actionId: 'hard_reboot',
      label: 'Reiniciar servicio / liberar memoria',
      durationTicks: 8,
      moneyCost: 0,
      burnoutCost: 6,
      automatedByTechId: 'tech_watchdog_daemon',
      automatedDelayTicks: 10,
    },
    visualCue: {
      ledPattern: 'warning_solid_amber',
      vfx: 'frozen_hourglass',
      badgeIcon: 'process_hung',
    },
  },
] as const;

export const INCIDENTS_BY_ID: Readonly<Record<IncidentId, IncidentDefinition>> =
  Object.fromEntries(
    ERA1_INCIDENTS.map((incident) => [incident.id, incident]),
  ) as Readonly<Record<IncidentId, IncidentDefinition>>;
