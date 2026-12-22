import type {
  EraDefinition,
  EraUnlockRequirement,
  IacBlueprintConfig,
  PrestigeConfig,
} from './types.ts';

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
  minBudget: 9500,
  requiredTechId: 'tech_hypervisor_type1',
} as const;

/**
 * Quantified unlock milestones required to transition from Era 2 (Virtualization)
 * to Era 3 (Kubernetes / Tier-III CPD).
 */
export const ERA3_UNLOCK_REQUIREMENT: EraUnlockRequirement = {
  targetEra: 3,
  sustainedRpsThreshold: 650,
  sustainedTicks: 240,
  minRollingSla: 0.99,
  minReputation: 82,
  minBudget: 25000,
  requiredTechId: 'tech_k8s_orchestration',
} as const;

/**
 * Quantified unlock milestones required to transition from Era 3 (Kubernetes)
 * to Era 4 (IaC, GitOps & Hyperscale AI Campus).
 */
export const ERA4_UNLOCK_REQUIREMENT: EraUnlockRequirement = {
  targetEra: 4,
  sustainedRpsThreshold: 1200,
  sustainedTicks: 240,
  minRollingSla: 0.993,
  minReputation: 88,
  minBudget: 45000,
  requiredTechId: 'tech_gitops_control_plane',
} as const;

/**
 * IaC Blueprint bulk deployment discounts and expedited provisioning speeds.
 */
export const IAC_BLUEPRINT_CONFIG: IacBlueprintConfig = {
  discountRatio: 0.1,
  deliverySpeedMultiplier: 0.5,
} as const;

/**
 * Prestige ("Nuevo Campus") permanent compounding bonuses across runs.
 */
export const PRESTIGE_CONFIG: PrestigeConfig = {
  revenueBonusPerCampus: 0.1,
  researchSpeedBonusPerCampus: 0.1,
  maxCampusBonus: 0.5,
  startingBudgetBonusPerCampus: 0.25,
  maxStartingBudgetBonus: 2000,
} as const;

/**
 * Era progression metadata for DevOps Tycoon (Eras 1-4).
 */
export const ERAS: readonly EraDefinition[] = [
  {
    id: 1,
    code: 'bare_metal',
    name: 'Era 1: Bare Metal',
    summary:
      'Operación de servidores físicos en armarios 5U con envíos físicos, calor acoplado a vatios, logs manuales y diagnóstico SSH/IPMI.',
    unlockRequirement: null,
  },
  {
    id: 2,
    code: 'virtualization',
    name: 'Era 2: Virtualización',
    summary:
      'Consolidación sobre hipervisores Tipo 1, hosts Blade de alta densidad, migración en caliente, sala Tier-II (6 armarios) y contratos Enterprise.',
    unlockRequirement: ERA2_UNLOCK_REQUIREMENT,
  },
  {
    id: 3,
    code: 'kubernetes',
    name: 'Era 3: Kubernetes',
    summary:
      'Orquestación de contenedores en Data Center Tier-III (8 armarios, 4 A/C, 4 contratos simultáneos), autoescalado y refrigeración líquida.',
    unlockRequirement: ERA3_UNLOCK_REQUIREMENT,
  },
  {
    id: 4,
    code: 'iac_gitops',
    name: 'Era 4: IaC & GitOps',
    summary:
      'Infraestructura declarativa, clústeres GPU/IA, blueprints IaC en 1 toque, AIOps autónomo y modo Prestigio (Nuevo Campus).',
    unlockRequirement: ERA4_UNLOCK_REQUIREMENT,
  },
] as const;

export const ERAS_BY_ID: Readonly<Record<EraDefinition['id'], EraDefinition>> = {
  1: ERAS[0],
  2: ERAS[1],
  3: ERAS[2],
  4: ERAS[3],
} as const;
