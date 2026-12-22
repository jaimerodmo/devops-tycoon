import { WORLD_EVENTS_BY_ID } from '../data/index.ts';
import type {
  WorldEventCategory,
  WorldEventId,
  WorldEventIllustrationKey,
} from '../data/index.ts';
import type { ActiveWorldEvent } from '../engine/index.ts';

export type MarketDeltaTone = 'good' | 'bad' | 'neutral';

export interface MultiplierDisplay {
  readonly multiplierText: string;
  readonly percentText: string;
  readonly signedPercent: number;
  readonly tone: MarketDeltaTone;
}

export interface NewsHudBadgeInfo {
  readonly icon: '⚡' | '🛒' | '📈';
  readonly text: string;
  readonly tone: MarketDeltaTone;
  readonly ariaDetail: string;
}

/**
 * Formats a market multiplier (e.g. 0.6 -> x0.60, -40%, 'good'; 1.95 -> x1.95, +95%, 'bad').
 * Lower costs are always 'good' for the player; higher costs are 'bad'.
 */
export function formatMarketMultiplier(multiplier: number): MultiplierDisplay {
  const signedPercent = Math.round((multiplier - 1) * 100);
  const multiplierText = `x${multiplier.toFixed(2)}`;
  const percentText =
    signedPercent > 0
      ? `+${signedPercent}%`
      : signedPercent < 0
        ? `${signedPercent}%`
        : '0%';
  const tone: MarketDeltaTone =
    signedPercent < 0 ? 'good' : signedPercent > 0 ? 'bad' : 'neutral';

  return {
    multiplierText,
    percentText,
    signedPercent,
    tone,
  };
}

/**
 * Computes the single most salient HUD badge for the active World Event.
 * Prioritizes electricity changes, then hardware-only shifts (e.g. evt_microwave_recycle -> 🛒 -15%),
 * then traffic surges so no active market modifier is hidden as "0%".
 */
export function getNewsHudBadge(
  event: Pick<
    ActiveWorldEvent,
    'electricityMultiplier' | 'hardwarePriceMultiplier' | 'trafficMultiplier'
  >,
): NewsHudBadgeInfo {
  const elec = formatMarketMultiplier(event.electricityMultiplier);
  if (elec.signedPercent !== 0) {
    return {
      icon: '⚡',
      text: elec.percentText,
      tone: elec.tone,
      ariaDetail: `Luz ${elec.percentText}`,
    };
  }

  const hw = formatMarketMultiplier(event.hardwarePriceMultiplier);
  if (hw.signedPercent !== 0) {
    return {
      icon: '🛒',
      text: hw.percentText,
      tone: hw.tone,
      ariaDetail: `Hardware ${hw.percentText}`,
    };
  }

  const trafficMult = event.trafficMultiplier ?? 1.0;
  const trafficSigned = Math.round((trafficMult - 1) * 100);
  if (trafficSigned !== 0) {
    const pct = trafficSigned > 0 ? `+${trafficSigned}%` : `${trafficSigned}%`;
    return {
      icon: '📈',
      text: pct,
      tone: trafficSigned > 0 ? 'bad' : 'neutral',
      ariaDetail: `Tráfico ${pct}`,
    };
  }

  return {
    icon: '⚡',
    text: '0%',
    tone: 'neutral',
    ariaDetail: 'Mercado estable',
  };
}

export function getWorldEventCategory(
  event: Pick<
    ActiveWorldEvent,
    'id' | 'electricityMultiplier' | 'hardwarePriceMultiplier'
  >,
): WorldEventCategory {
  const def = WORLD_EVENTS_BY_ID[event.id];
  if (def) {
    return def.category;
  }
  if (event.electricityMultiplier <= 0.85) return 'energy_drop';
  if (event.electricityMultiplier >= 1.35) return 'energy_spike';
  if (Math.abs(event.hardwarePriceMultiplier - 1) >= 0.05) {
    return 'hardware_shift';
  }
  return 'neutral';
}

export function getNewsSectionKicker(category: WorldEventCategory): string {
  switch (category) {
    case 'energy_drop':
      return 'ENERGÍA · BONANZA ELÉCTRICA';
    case 'energy_spike':
      return 'ÚLTIMA HORA · CRISIS ELÉCTRICA';
    case 'hardware_shift':
      return 'MERCADO · SUMINISTRO HARDWARE';
    case 'neutral':
    default:
      return 'CRÓNICA DEL CPD · EDICIÓN REGULAR';
  }
}

export function getEngravingCaption(
  illustrationKey: WorldEventIllustrationKey,
): string {
  switch (illustrationKey) {
    case 'oil_roundabout':
      return 'FIG. 1 — Torre improvisada en la glorieta norte tras el hallazgo de crudo.';
    case 'hydro_reservoirs':
      return 'FIG. 2 — Compuertas hidroeléctricas abiertas al cien por cien tras el temporal.';
    case 'solar_cold_fusion':
      return 'FIG. 3 — Esquema del panel invertido en el laboratorio de prácticas.';
    case 'extreme_heatwave':
      return 'FIG. 4 — Racks sufriendo la ola de calor récord en el polígono industrial.';
    case 'churrocoin_airfryer':
      return 'FIG. 5 — Granja doméstica de minado con freidoras de aire a máxima potencia.';
    case 'goat_substation':
      return 'FIG. 6 — Instante en que el rumiante desconecta la subestación comarcal.';
    case 'ai_bubble_sale':
      return 'FIG. 7 — Excedente de servidores en liquidación tras pinchar la burbuja.';
    case 'cargo_ship_canal':
      return 'FIG. 8 — Portacontenedores cruzado en el canal mientras espera remolcador.';
    case 'microwave_motherboards':
      return 'FIG. 9 — Cadena de reciclaje convirtiendo electrodomésticos en placas base.';
    case 'rack_screw_fire':
      return 'FIG. 10 — Humo sobre la planta mundial de tornillería y tuercas enjauladas.';
    case 'quiet_datacenter':
      return 'FIG. 11 — Calma inusual en sala técnica sin alertas de guardia ni caídas.';
    case 'metaverse_liquidation':
      return 'FIG. 12 — Subasta judicial de armarios y CPUs procedentes del metaverso.';
    case 'solar_siesta_surplus':
      return 'FIG. 13 — Paneles fotovoltaicos sesteando bajo el sol mientras sobran megavatios.';
    case 'gpu_scalper_crash':
      return 'FIG. 14 — Mercadillo improvisado con pilas de tarjetas gráficas a precio de derribo.';
    case 'silicon_tariff_war':
      return 'FIG. 15 — Inspectores aduaneros midiendo un cable HDMI con lupa oficial.';
    case 'black_friday_hype':
      return 'FIG. 16 — Router doméstico humeando bajo el aluvión de freidoras Wi-Fi en oferta.';
  }
}

/**
 * 16 bespoke satirical technical-correspondent columns (one per WorldEventId),
 * combining DevOps humor with subtle tactical tips on OC, Eco Mode, and CapEx timing.
 */
const BESPOKE_SECOND_COLUMNS: Readonly<Record<WorldEventId, string>> = {
  evt_oil_roundabout:
    'Nuestro corresponsal en rotondas confirma que el kW baja al -40% mientras asfaltan el pozo. Ventana de oro para exprimir Overclock +20% en picos de contrato y comprar repuestos con un ligero 5% de rebaja.',
  evt_record_rainfall:
    'Los embalses rebosan y la tarifa eléctrica cae un 35% sin tocar el catálogo de tienda. Los veteranos aprovechan para sostener contratos exigentes con OC moderado manteniendo el A/C a raya.',
  evt_intern_cold_fusion:
    'El becario sigue sin saber repetir el cableado invertido, pero tu factura cae a la mitad (x0.50). Compensa retrasar compras de hardware (+5%) y exprimir capacidad de cómputo existente.',
  evt_extreme_heatwave:
    'El kilovatio roza el doble (+95%) y las unidades de aire trabajan al límite. Apaga cualquier Overclock, activa Modo Eco en racks con holgura y vigila la salud de filtros para evitar throttling.',
  evt_churrocoin_mining:
    'Con la luz al +120% y el hardware al +15%, freír hashes sale caro hasta en CPDs serios. Aparca el OC, apaga nodos ociosos y espera a que escampe antes de firmar nuevo CapEx.',
  evt_goat_substation:
    'Las negociaciones con el caprino avanzan despacio mientras los diésel suben la luz un +80%. Como la tienda sigue a precio normal, conviene ahorrar vatios en Modo Eco y proteger tu margen de caja.',
  evt_ai_bubble_pop:
    'Docenas de unicornios liquidan racks al -20% mientras el consumo nacional cede un -15%. Momento inmejorable para ampliar armarios 5U, sumar servidores 1U/2U o renovar refrigeración.',
  evt_cargo_ship_drift:
    'El portacontenedores bloquea medio océano y dispara las piezas un +18% (+10% en luz). Si tu SLA aguanta, estira tus servidores actuales con OC puntual en lugar de pagar sobreprecio logístico.',
  evt_microwave_recycle:
    'Los fabricantes funden platos giratorios en placas base y rebajan todo el catálogo un -15% sin mover la tarifa eléctrica. Oportunidad limpia para invertir en torres, switches o SAIs.',
  evt_rack_screw_fire:
    'Sin tuercas enjauladas en stock, cada compra en tienda sufre un +15% de recargo y la luz repunta un +5%. Prioriza I+D y mantenimiento preventivo hasta que se enfríe la cadena de suministro.',
  evt_quiet_day:
    'Sin tormentas en BGP ni sobresaltos en la red eléctrica (x1.00 / x1.00). Aprovecha esta tregua para investigar tecnología, limpiar filtros A/C y revisar contratos antes del próximo titular.',
  evt_metaverse_auction:
    'Liquidadores judiciales rematan CPDs virtuales al -18% con energía un -10% más barata. Ideal para dar el salto a armarios adicionales o equipar servidores de alta densidad antes de Era 2.',
  evt_solar_siesta_surplus:
    'Persianas bajadas de costa a costa y el sol a plomo hunden el kilovatio un -45%. Enciende reservas o aplica Overclock táctico para cumplir hitos de RPS sostenidos a coste mínimo.',
  evt_gpu_scalper_crash:
    'Los trasteros de especuladores se vacían a golpe de rebaja (-22% en hardware y -10% en luz). Es el mayor descuento de tienda del ciclo: invierte en infraestructura pesada sin remordimientos.',
  evt_silicon_tariff_war:
    'Aduanas retiene contenedores por un conector HDMI y encarece las piezas un +20% (+12% en luz). Congela compras no urgentes y defiende el SLA optimizando refrigeración y contratos activos.',
  evt_black_friday_hype:
    'Doble desafío: la tarifa sube un +65% y el tráfico web crece un +25% simultáneo. Asegura margen en Firewall Edge y cómputo, vigila la temperatura y decide con bisturí cuándo activar OC +20%.',
};

export function getNewspaperSecondColumnCopy(
  event: Pick<
    ActiveWorldEvent,
    'id' | 'electricityMultiplier' | 'hardwarePriceMultiplier'
  >,
): string {
  const bespoke = BESPOKE_SECOND_COLUMNS[event.id];
  if (bespoke) {
    return bespoke;
  }

  const elec = formatMarketMultiplier(event.electricityMultiplier);
  const hw = formatMarketMultiplier(event.hardwarePriceMultiplier);
  return `La tarifa eléctrica marca ${elec.multiplierText} (${elec.percentText}) y el catálogo de hardware cotiza a ${hw.multiplierText} (${hw.percentText}).`;
}
