import type {
  RunbookDefinition,
  RunbookRuleId,
  RunbooksConfig,
} from './types.ts';

/**
 * Global operational thresholds for declarative IF-THEN Runbooks.
 */
export const RUNBOOKS_CONFIG: RunbooksConfig = {
  maxLogEntries: 20,
  tempTurboOnC: 30,
  tempTurboOffC: 25,
  tariffEcoOnMultiplier: 1.45,
  tariffEcoOffMultiplier: 1.15,
  diskCleanThresholdRatio: 0.72,
  filterMaintainThreshold: 40,
  filterMaintainCost: 8,
  surgeDropRatioThreshold: 0.15,
} as const;

/**
 * 6 declarative DevOps Runbook rules unlocked across Era 1 tech progression.
 * All start disabled (`defaultEnabled: false`) so baseline unassisted gameplay is untouched.
 */
export const RUNBOOK_DEFINITIONS: readonly RunbookDefinition[] = [
  {
    id: 'rb_temp_ac_turbo',
    name: 'Termostato A/C Turbo',
    conditionLabel: 'SI Temp ≥ 30 °C (apaga ≤ 25 °C)',
    actionLabel: 'Conmuta A/C Turbo',
    description:
      'Enciende el modo Turbo de los equipos A/C al superar 30 °C y lo apaga al enfriar por debajo de 25 °C para ahorrar luz.',
    minEra: 1,
    requiredTechId: null,
    cooldownTicks: 6,
    defaultEnabled: false,
  },
  {
    id: 'rb_tariff_eco_shield',
    name: 'Escudo Tarifario Eco',
    conditionLabel: 'SI Luz ≥ 1.45x (libera ≤ 1.15x)',
    actionLabel: 'Modo Eco + OC 0',
    description:
      'Activa Modo Eco global y devuelve el overclock a 1.0x durante picos de electricidad caros.',
    minEra: 1,
    requiredTechId: 'tech_basic_monitoring',
    cooldownTicks: 10,
    defaultEnabled: false,
  },
  {
    id: 'rb_disk_auto_clean',
    name: 'Logrotate Automático',
    conditionLabel: 'SI Disco ≥ 72% / /var/log',
    actionLabel: 'Purga logs (sin burnout)',
    description:
      'Ejecuta rotación de logs en cualquier servidor saturado antes de que alcance el 100% y caiga.',
    minEra: 1,
    requiredTechId: 'tech_bash_logrotate',
    cooldownTicks: 8,
    defaultEnabled: false,
  },
  {
    id: 'rb_oom_auto_restart',
    name: 'Watchdog Auto-Restart',
    conditionLabel: 'SI Incidente OOM abierto',
    actionLabel: 'Reinicia worker OOM',
    description:
      'Detecta cuelgues de memoria y dispara recuperación controlada automática sin saturar al ingeniero.',
    minEra: 1,
    requiredTechId: 'tech_watchdog_daemon',
    cooldownTicks: 10,
    defaultEnabled: false,
  },
  {
    id: 'rb_filter_preventive',
    name: 'Mantenimiento de Filtros',
    conditionLabel: 'SI Filtro A/C < 40%',
    actionLabel: 'Limpieza preventiva ($8)',
    description:
      'Limpia filtros de aire degradados para mantener eficiencia térmica y evitar sobrecostes de PUE.',
    minEra: 1,
    requiredTechId: 'tech_basic_monitoring',
    cooldownTicks: 12,
    defaultEnabled: false,
  },
  {
    id: 'rb_surge_rate_limit',
    name: 'Rate-Limit en Picos',
    conditionLabel: 'SI Descarte ≥ 15% RPS',
    actionLabel: 'Activa Rate Limiting',
    description:
      'Aplica limitación de tasa en perímetro ante avalanchas de tráfico para proteger la reputación y el SLA.',
    minEra: 1,
    requiredTechId: 'tech_gigabit_networking',
    cooldownTicks: 15,
    defaultEnabled: false,
  },
] as const;

export const ALL_RUNBOOK_IDS: readonly RunbookRuleId[] = RUNBOOK_DEFINITIONS.map(
  (r) => r.id,
);

export const RUNBOOKS_BY_ID: Readonly<Record<RunbookRuleId, RunbookDefinition>> =
  Object.fromEntries(RUNBOOK_DEFINITIONS.map((r) => [r.id, r])) as Readonly<
    Record<RunbookRuleId, RunbookDefinition>
  >;
