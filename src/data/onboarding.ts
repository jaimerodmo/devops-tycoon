import type { OnboardingStepDefinition, OnboardingStepId } from './types.ts';

/**
 * Tick threshold above which legacy pre-v8 saves automatically mark onboarding completed
 * so veteran players are never interrupted by the FTUE walkthrough.
 */
export const ONBOARDING_VETERAN_MIGRATION_TICK_THRESHOLD = 20;

/**
 * Canonical 5-step 90-second interactive FTUE loop order.
 */
export const ONBOARDING_STEP_ORDER: readonly OnboardingStepId[] = [
  'step_inspect_rack',
  'step_order_install',
  'step_power_oc',
  'step_news_contract',
  'step_ssh_debug',
] as const;

/**
 * Data-driven onboarding step definitions (copy <= 140 chars, Spanish DevOps voice).
 */
export const ONBOARDING_STEPS: readonly OnboardingStepDefinition[] = [
  {
    id: 'step_inspect_rack',
    index: 1,
    title: 'Inspecciona tu CPD',
    copy: 'Bienvenido al CPD. Toca tu Rack R1 para ver el frontal del servidor y revisar su carga.',
    targetHint: 'rack:R1',
    ctaLabel: 'Abrir R1',
  },
  {
    id: 'step_order_install',
    index: 2,
    title: 'Expande capacidad (ROI)',
    copy: 'Abre Tienda, pide una Torre Reciclada (alto ROI inicial) y tócala en la puerta al llegar.',
    targetHint: 'shop',
    ctaLabel: 'Abrir Tienda',
  },
  {
    id: 'step_power_oc',
    index: 3,
    title: 'Energía y Overclock',
    copy: 'Toca el Cuadro Eléctrico o prueba Overclock (+20%) en un servidor para exprimir más RPS.',
    targetHint: 'power_panel',
    ctaLabel: 'Cuadro Eléctrico',
  },
  {
    id: 'step_news_contract',
    index: 4,
    title: 'Prensa y Contratos SLA',
    copy: 'Lee El Diario del Silicio y firma un Contrato de Cliente en Operaciones para escalar ingresos.',
    targetHint: 'ops',
    ctaLabel: 'Ir a Contratos',
  },
  {
    id: 'step_ssh_debug',
    index: 5,
    title: 'Diagnóstico SSH/IPMI',
    copy: 'Si salta una alerta en un servidor, pulsa >_ Debug para diagnosticar por SSH/IPMI. ¡A operar!',
    targetHint: 'desk',
    ctaLabel: '¡Listo!',
  },
] as const;

export const ONBOARDING_STEPS_BY_ID: Readonly<
  Record<OnboardingStepId, OnboardingStepDefinition>
> = Object.fromEntries(
  ONBOARDING_STEPS.map((step) => [step.id, step]),
) as Readonly<Record<OnboardingStepId, OnboardingStepDefinition>>;
