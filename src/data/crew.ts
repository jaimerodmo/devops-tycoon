import type { CrewConfig, CrewRoleDefinition, CrewRoleId } from './types.ts';

/**
 * Global Crew capacity, fatigue, rest cycle, and passive bonus configuration.
 */
export const CREW_CONFIG: CrewConfig = {
  maxCrewByRoomTier: {
    1: 2,
    2: 3,
    3: 4,
    4: 4,
  },
  fatiguePerWorkTick: 1.2,
  fatigueRecoveryPerRestTick: 3.5,
  restSalaryMultiplier: 0.5,
  juniorInstallDurationTicks: 3,
  juniorFilterCleanThreshold: 65,
  juniorFilterCleanDurationTicks: 3,
  sreBreakerResetTicks: 4,
  sreIncidentFixTicks: 4,
  thermalEngCoolingBonus: 0.12,
  thermalEngFilterWearMultiplier: 0.8,
  thermalEngFaultRepairTicks: 6,
  cloudArchitectResearchEveryTicks: 2,
  cloudArchitectSlaPenaltyMultiplier: 0.85,
} as const;

/**
 * 4 specialized DevOps Crew roles visible walking and working inside the isometric CPD.
 */
export const CREW_ROLES: readonly CrewRoleDefinition[] = [
  {
    id: 'junior_ops',
    title: 'Junior Ops',
    defaultName: 'Alex "Ctrl+C" Vega',
    bio: 'Siempre lleva bridas en el bolsillo y nunca cierra un terminal sin ejecutar sync.',
    specialtySummary:
      'Auto-instala entregas en puerta (3t) y limpia filtros A/C < 65%.',
    minEra: 1,
    hireCost: 280,
    salaryPerTick: 0.45,
    accentColorHex: 0x38bdf8,
    hoodieColorHex: 0x0284c7,
    hoodieLightColorHex: 0x38bdf8,
    workTicksBeforeBreak: 84,
    breakDurationTicks: 10,
  },
  {
    id: 'sre_oncall',
    title: 'SRE de Guardia',
    defaultName: 'Nadia "Five-Nines" K.',
    bio: 'Duerme con PagerDuty en vibración y lee trazas de kernel antes del primer café.',
    specialtySummary:
      'Resuelve incidentes L1 (4t) y rearma el cuadro eléctrico tras apagón (4t).',
    minEra: 1,
    hireCost: 480,
    salaryPerTick: 0.85,
    accentColorHex: 0x10b981,
    hoodieColorHex: 0x059669,
    hoodieLightColorHex: 0x34d399,
    workTicksBeforeBreak: 84,
    breakDurationTicks: 10,
  },
  {
    id: 'thermal_hw_eng',
    title: 'Ingeniero Térmico / HW',
    defaultName: 'Rafa "Noctua" Morales',
    bio: 'Obsesionado con curvas PWM silenciosas, pasta térmica y pasillos fríos sellados.',
    specialtySummary:
      '+12% refrigeración pasiva, -20% desgaste de filtros y repara fallos PSU (6t).',
    minEra: 1,
    hireCost: 420,
    salaryPerTick: 0.7,
    accentColorHex: 0xf59e0b,
    hoodieColorHex: 0xd97706,
    hoodieLightColorHex: 0xfbbf24,
    workTicksBeforeBreak: 84,
    breakDurationTicks: 10,
  },
  {
    id: 'cloud_architect',
    title: 'Arquitecto Cloud',
    defaultName: 'Sofía "Terraform" Lin',
    bio: 'Si una caja no cabe en un diagrama declarativo, prefiere reescribirla con café.',
    specialtySummary:
      '+50% velocidad de I+D (+1t cada 2t) y -15% penalizaciones de SLA.',
    minEra: 2,
    hireCost: 650,
    salaryPerTick: 1.05,
    accentColorHex: 0xa78bfa,
    hoodieColorHex: 0x7c3aed,
    hoodieLightColorHex: 0xa78bfa,
    workTicksBeforeBreak: 84,
    breakDurationTicks: 10,
  },
] as const;

export const ALL_CREW_ROLE_IDS: readonly CrewRoleId[] = CREW_ROLES.map(
  (r) => r.id,
);

export const CREW_ROLES_BY_ID: Readonly<Record<CrewRoleId, CrewRoleDefinition>> =
  Object.fromEntries(CREW_ROLES.map((r) => [r.id, r])) as Readonly<
    Record<CrewRoleId, CrewRoleDefinition>
  >;
