import type {
  ClientTrustConfig,
  PostmortemConfig,
  PostmortemTemplate,
  PostmortemTriggerKind,
} from './types.ts';

/**
 * Global Blameless Postmortem rules & reward magnitudes.
 */
export const POSTMORTEM_CONFIG: PostmortemConfig = {
  cooldownTicks: 30,
  maxHistoryEntries: 15,
  resilienceBonusPerHardening: 0.04,
  maxResilienceBonus: 0.2,
  researchBoostTicks: 12,
  researchFallbackCredit: 80,
  transparencyReputationBonus: 3,
} as const;

/**
 * Client Trust VIP bonus rules: completing contracts upgrades client loyalty up to level 3.
 */
export const CLIENT_TRUST_CONFIG: ClientTrustConfig = {
  maxLevel: 3,
  payoutBonusPerLevel: 0.08,
  completionBonusPerLevel: 0.08,
} as const;

const SHARED_TAKEAWAYS = [
  {
    id: 'hardening',
    label: 'Endurecer arquitectura',
    effectLabel: '+4% resiliencia permanente (máx. +20%)',
  },
  {
    id: 'research_boost',
    label: 'Documentar en wiki I+D',
    effectLabel: '-12t investigación activa (o +$80)',
  },
  {
    id: 'client_transparency',
    label: 'Comunicado transparente',
    effectLabel: '+3 reputación con clientes',
  },
] as const;

/**
 * Satirical Blameless Postmortem templates transforming incidents into permanent progress.
 */
export const POSTMORTEM_TEMPLATES: readonly PostmortemTemplate[] = [
  {
    triggerKind: 'inc_psu_burnout',
    title: 'Postmortem: La Fuente de Alimentación Dijo Basta',
    summary:
      'Una PSU decidió jubilarse con aroma a silicio tostado. El equipo revisa márgenes térmicos y redundancia sin buscar culpables.',
    satiricalQuote:
      '"No era humo, era la configuración escapando en estado gaseoso."',
    takeaways: SHARED_TAKEAWAYS,
  },
  {
    triggerKind: 'inc_memory_leak_hang',
    title: 'Postmortem: Fuga de RAM en Bucle Eterno',
    summary:
      'Un proceso acumuló memoria como si guardara copias de seguridad de Internet entero. El reinicio recuperó el servicio.',
    satiricalQuote:
      '"En mi entorno local solo consumía 12 MB y un poco de esperanza."',
    takeaways: SHARED_TAKEAWAYS,
  },
  {
    triggerKind: 'inc_disk_full_logs',
    title: 'Postmortem: /var/log Conquistó el Disco',
    summary:
      'Alguien dejó el modo DEBUG activo durante tres sprints y el servidor registró hasta el estado de ánimo del ventilador.',
    satiricalQuote:
      '"Loguear cada paquete TCP parecía buena idea a las 2 de la mañana."',
    takeaways: SHARED_TAKEAWAYS,
  },
  {
    triggerKind: 'inc_traffic_spike',
    title: 'Postmortem: Avalancha Viral Inesperada',
    summary:
      'Un pico masivo saturó la entrada antes de que el rate-limit respirase. La arquitectura resistió lo suficiente para aprender.',
    satiricalQuote:
      '"Por fin somos virales; lástima que sea por la página de error 503."',
    takeaways: SHARED_TAKEAWAYS,
  },
  {
    triggerKind: 'blackout_recovery',
    title: 'Postmortem: Apagón y Rearme General',
    summary:
      'Saltó el diferencial y la sala aprendió por las malas la diferencia entre vatios nominales y pico real con PUE alto.',
    satiricalQuote:
      '"Si funciona en la oscuridad con las luces ámbar del SAI, es tier-3 de corazón."',
    takeaways: SHARED_TAKEAWAYS,
  },
] as const;

export const POSTMORTEM_TEMPLATES_BY_TRIGGER: Readonly<
  Record<PostmortemTriggerKind, PostmortemTemplate>
> = Object.fromEntries(
  POSTMORTEM_TEMPLATES.map((t) => [t.triggerKind, t]),
) as Readonly<Record<PostmortemTriggerKind, PostmortemTemplate>>;
