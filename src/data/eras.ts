import type { EraDefinition, EraUnlockRequirement } from './types.ts';

/**
 * Quantified unlock milestones required to transition from Era 1 (Bare Metal)
 * to Era 2 (Virtualization).
 * sustainedRpsThreshold is evaluated over the 120-tick rolling average served RPS
 * (1 full demand wave cycle) to prevent cyclic troughs or ±5% PRNG noise from resetting progress.
 */
export const ERA2_UNLOCK_REQUIREMENT: EraUnlockRequirement = {
  targetEra: 2,
  sustainedRpsThreshold: 300,
  sustainedTicks: 180,
  minRollingSla: 0.985,
  minReputation: 75,
  minBudget: 4000,
  requiredTechId: 'tech_hypervisor_type1',
} as const;

/**
 * Era progression metadata for DevOps Tycoon.
 */
export const ERAS: readonly EraDefinition[] = [
  {
    id: 1,
    code: 'bare_metal',
    name: 'Era 1: Bare Metal',
    summary:
      'Operación de servidores físicos en rack 12U con envíos lentos, calor acumulado, logs manuales y burnout del ingeniero.',
    unlockRequirement: null,
  },
  {
    id: 2,
    code: 'virtualization',
    name: 'Era 2: Virtualización',
    summary:
      'Consolidación sobre hipervisores Tipo 1, plantillas de VMs en 5 ticks, overcommit de recursos, balanceadores L4/L7 y SAN/NAS.',
    unlockRequirement: ERA2_UNLOCK_REQUIREMENT,
  },
  {
    id: 3,
    code: 'kubernetes',
    name: 'Era 3: Kubernetes',
    summary:
      'Orquestación de contenedores, pods efímeros, autoescalado horizontal (HPA), rolling updates y servicio de descubrimiento.',
    unlockRequirement: null,
  },
  {
    id: 4,
    code: 'iac_gitops',
    name: 'Era 4: IaC & GitOps',
    summary:
      'Infraestructura declarativa, observabilidad distribuida, SLOs, error budgets y operación autónoma multi-región Five Nines.',
    unlockRequirement: null,
  },
] as const;
