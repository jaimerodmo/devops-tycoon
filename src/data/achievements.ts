import type {
  AchievementDefinition,
  AchievementId,
  DevOpsRankDefinition,
} from './types.ts';

/**
 * 12 canonical DevOps Tycoon Achievements (Phase 4 Gold Master).
 * Purely data-driven, prestige-based (300 pts total) so economy curves remain untouched.
 */
export const ALL_ACHIEVEMENTS: readonly AchievementDefinition[] = [
  {
    id: 'ach_first_rack_server',
    category: 'infra',
    icon: '🖥️',
    title: 'Primer Despliegue en Producción',
    description: 'Opera con al menos 2 servidores de cómputo o 2 armarios 5U en el CPD.',
    flavorQuote: '«En mi local funcionaba, pero en rack 1U ya factura.»',
    points: 15,
    rewardLabel: 'Insignia Rack Starter · +0.5% ingresos',
    cosmeticBadge: 'RACK-01',
  },
  {
    id: 'ach_first_ssh_fix',
    category: 'sre',
    icon: '>_',
    title: 'Cirujano de Terminal',
    description: 'Diagnostica y resuelve tu primer incidente de servidor sin reinicio a ciegas.',
    flavorQuote: '«dmesg nunca miente; el ticket del cliente, casi siempre.»',
    points: 15,
    rewardLabel: 'Insignia Root Shell · -1% riesgo fallos',
    cosmeticBadge: 'TTY-0',
  },
  {
    id: 'ach_blackout_ups_survivor',
    category: 'power',
    icon: '🔋',
    title: 'Sobreviví a un apagón con SAIs',
    description: 'Mantén el CPD online descargando tus baterías SAI durante un corte o pico eléctrico.',
    flavorQuote: '«Cuando el barrio se queda a oscuras, tus LEDs siguen en verde.»',
    points: 25,
    rewardLabel: 'Insignia Amber Shield · -1% riesgo fallos',
    cosmeticBadge: 'UPS-OK',
  },
  {
    id: 'ach_zero_downtime_500',
    category: 'sla',
    icon: '🛡️',
    title: 'Zero-Downtime 500 ticks',
    description: 'Mantén un SLA rolling ≥ 99,0% sirviendo tráfico durante 500 ticks consecutivos.',
    flavorQuote: '«Cinco nueves no se prometen en PowerPoint: se sudan en guardia.»',
    points: 35,
    rewardLabel: 'Insignia Five-Nines · +1% ingresos',
    cosmeticBadge: '99.999',
  },
  {
    id: 'ach_overclock_master',
    category: 'power',
    icon: '⚡',
    title: 'Maestro del Overclock',
    description: 'Opera servidores con Overclock activo durante 150 ticks sin apagado térmico ni avería PSU.',
    flavorQuote: '«Exprimiendo el silicio al límite sin fundir ni un condensador.»',
    points: 25,
    rewardLabel: 'Insignia Turbo Tune · +1.5% refrigeración',
    cosmeticBadge: 'OC-PRO',
  },
  {
    id: 'ach_first_fintech_sla',
    category: 'sla',
    icon: '🏦',
    title: 'Auditoría Fintech 99,9%',
    description: 'Completa un contrato Fintech de alto SLA o 3 contratos comerciales sin incumplimiento.',
    flavorQuote: '«Sus abogados siguen esperando un 503 que jamás llegó.»',
    points: 30,
    rewardLabel: 'Insignia Compliance · +1% ingresos',
    cosmeticBadge: 'SOC2',
  },
  {
    id: 'ach_cold_aisle_tier3',
    category: 'infra',
    icon: '❄️',
    title: 'Primer CPD Tier-III',
    description: 'Opera con Contención de Pasillo Frío, Zona de Energía/SAI y al menos 2 armarios 5U.',
    flavorQuote: '«Aire frío delante, escape caliente detrás y auditoría impecable.»',
    points: 30,
    rewardLabel: 'Insignia Cryo Flow · +2.5% refrigeración',
    cosmeticBadge: 'TIER-3',
  },
  {
    id: 'ach_energy_whale_dodge',
    category: 'economy',
    icon: '📰',
    title: 'Esquivando el Tarifazo',
    description: 'Mantén beneficio neto positivo durante 15 ticks de crisis energética (≥ +40% luz) usando Eco o sin OC.',
    flavorQuote: '«El Diario del Silicio avisó y tú sí bajaste el diferencial.»',
    points: 20,
    rewardLabel: 'Insignia Eco Quant · +0.5% ingresos',
    cosmeticBadge: 'ECO-HQ',
  },
  {
    id: 'ach_era2_virtualizer',
    category: 'progression',
    icon: '🚀',
    title: 'Salto a Virtualización',
    description: 'Completa el hito de Era 1 y evoluciona el CPD a Era 2 (Virtualización).',
    flavorQuote: '«Adiós al bare metal solitario; hola hipervisores de alta densidad.»',
    points: 30,
    rewardLabel: 'Insignia Hypervisor · -1.5% riesgo fallos',
    cosmeticBadge: 'ERA-2',
  },
  {
    id: 'ach_high_throughput_300',
    category: 'infra',
    icon: '🌐',
    title: 'Autopista de Paquetes',
    description: 'Alcanza un pico de tráfico real servido de al menos 300 RPS en producción.',
    flavorQuote: '«La fibra arde y el balanceador ni se despeina.»',
    points: 25,
    rewardLabel: 'Insignia Fiber Core · +0.5% ingresos',
    cosmeticBadge: '300RPS',
  },
  {
    id: 'ach_treasury_15k',
    category: 'economy',
    icon: '💰',
    title: 'CFO de Silicio',
    description: 'Acumula $15.000 o más en caja manteniendo una reputación mínima de 75.',
    flavorQuote: '«CapEx amortizado, PUE domado y margen neto para dos vidas.»',
    points: 25,
    rewardLabel: 'Insignia Treasury · +0.5% ingresos',
    cosmeticBadge: 'CFO',
  },
  {
    id: 'ach_devops_zen',
    category: 'sre',
    icon: '☕',
    title: 'DevOps Zen (Sin Burnout)',
    description: 'Alcanza el tick 300 con al menos 5 incidentes resueltos sin sufrir jamás un lockout por burnout.',
    flavorQuote: '«Automatización, café a tiempo y cero guardias destructivas.»',
    points: 25,
    rewardLabel: 'Insignia Calm Ops · -2.5% riesgo fallos',
    cosmeticBadge: 'ZEN',
  },
] as const;

export const ACHIEVEMENTS_BY_ID: Readonly<
  Record<AchievementId, AchievementDefinition>
> = Object.fromEntries(
  ALL_ACHIEVEMENTS.map((ach) => [ach.id, ach]),
) as Readonly<Record<AchievementId, AchievementDefinition>>;

export const MAX_ACHIEVEMENT_POINTS = ALL_ACHIEVEMENTS.reduce(
  (sum, ach) => sum + ach.points,
  0,
);

export const ACHIEVEMENT_THRESHOLDS = {
  zeroDowntimeTicks: 500,
  overclockSafeTicks: 150,
  expensiveEnergyTicks: 15,
  expensiveEnergyMultiplier: 1.4,
  highThroughputRps: 300,
  treasuryMoney: 15_000,
  treasuryMinReputation: 75,
  devopsZenMinTick: 300,
  devopsZenMinIncidents: 5,
  fintechFallbackContracts: 3,
} as const;

export const DEVOPS_RANKS: readonly DevOpsRankDefinition[] = [
  { id: 'rank_junior', title: 'Junior SysAdmin', minPoints: 0 },
  { id: 'rank_mid', title: 'Mid DevOps', minPoints: 50 },
  { id: 'rank_senior', title: 'Senior SRE', minPoints: 110 },
  { id: 'rank_staff', title: 'Staff Infrastructure', minPoints: 190 },
  { id: 'rank_principal', title: 'Principal Architect', minPoints: 260 },
] as const;

export function getDevOpsRankForPoints(points: number): DevOpsRankDefinition {
  let current = DEVOPS_RANKS[0];
  for (const rank of DEVOPS_RANKS) {
    if (points >= rank.minPoints) {
      current = rank;
    }
  }
  return current;
}
