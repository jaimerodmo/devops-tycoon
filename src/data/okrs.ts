import type {
  SprintOkrDefinition,
  SprintOkrId,
  SprintOkrsConfig,
} from './types.ts';

/**
 * Global Sprint OKRs configuration (optional 3-5 min micro-goals, zero penalty on skip).
 */
export const SPRINT_OKRS_CONFIG: SprintOkrsConfig = {
  slaStreakTarget: 0.98,
  tempCoolCeilingC: 27.0,
} as const;

/**
 * 10 rotating optional Sprint OKR definitions scaling gently from Era 1 to Era 4.
 */
export const SPRINT_OKR_DEFINITIONS: readonly SprintOkrDefinition[] = [
  {
    id: 'okr_sla_steady_30',
    title: 'Estabilidad Express',
    description: 'Mantén un SLA rolling ≥ 98% durante 30 ticks seguidos.',
    metric: 'sla_streak',
    target: 30,
    minEra: 1,
    rewardMoney: 160,
    rewardReputation: 2,
  },
  {
    id: 'okr_temp_cool_25',
    title: 'Sala Fresca y Silenciosa',
    description: 'Conserva la temperatura de sala ≤ 27 °C durante 25 ticks.',
    metric: 'temp_cool_streak',
    target: 25,
    minEra: 1,
    rewardMoney: 140,
    rewardReputation: 2,
  },
  {
    id: 'okr_enable_runbook',
    title: 'Primer Script de Guardia',
    description: 'Activa al menos 1 Runbook IF-THEN en la pestaña Operaciones.',
    metric: 'enable_runbooks',
    target: 1,
    minEra: 1,
    rewardMoney: 180,
    rewardReputation: 2,
  },
  {
    id: 'okr_hire_first_crew',
    title: 'Suma un Compañero',
    description: 'Contrata al menos 1 especialista en el Equipo DevOps.',
    metric: 'hire_crew',
    target: 1,
    minEra: 1,
    rewardMoney: 220,
    rewardReputation: 3,
  },
  {
    id: 'okr_complete_contract',
    title: 'Entrega al Cliente',
    description: 'Completa 1 contrato comercial cumpliendo su SLA.',
    metric: 'complete_contract',
    target: 1,
    minEra: 1,
    rewardMoney: 260,
    rewardReputation: 3,
  },
  {
    id: 'okr_net_profit_400',
    title: 'Margen Positivo de Sprint',
    description: 'Acumula +$400 en ingresos brutos de operación durante el sprint.',
    metric: 'net_profit',
    target: 400,
    minEra: 1,
    rewardMoney: 200,
    rewardReputation: 2,
  },
  {
    id: 'okr_ops_resolved_3',
    title: 'Guardia Sin Estrés',
    description: 'Resuelve 3 operaciones automáticas (Runbooks) o incidentes.',
    metric: 'auto_or_fix_ops',
    target: 3,
    minEra: 1,
    rewardMoney: 240,
    rewardReputation: 3,
  },
  {
    id: 'okr_research_node',
    title: 'Avance de I+D',
    description: 'Completa 1 investigación nueva en el árbol tecnológico.',
    metric: 'research_tech',
    target: 1,
    minEra: 1,
    rewardMoney: 300,
    rewardReputation: 3,
  },
  {
    id: 'okr_sustained_rps_400',
    title: 'Escala Virtualizada',
    description: 'Sirve un promedio sostenido de ≥ 400 RPS en producción.',
    metric: 'sustained_rps',
    target: 400,
    minEra: 2,
    rewardMoney: 650,
    rewardReputation: 4,
  },
  {
    id: 'okr_k8s_era_mastery',
    title: 'Arquitecto Hyperscaler',
    description: 'Avanza al menos a Era 3 (Kubernetes) o Era 4 (GitOps).',
    metric: 'era_advance',
    target: 3,
    minEra: 2,
    rewardMoney: 1200,
    rewardReputation: 5,
  },
] as const;

export const ALL_SPRINT_OKR_IDS: readonly SprintOkrId[] =
  SPRINT_OKR_DEFINITIONS.map((okr) => okr.id);

export const SPRINT_OKRS_BY_ID: Readonly<
  Record<SprintOkrId, SprintOkrDefinition>
> = Object.fromEntries(
  SPRINT_OKR_DEFINITIONS.map((okr) => [okr.id, okr]),
) as Readonly<Record<SprintOkrId, SprintOkrDefinition>>;
