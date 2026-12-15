import { WORLD_EVENTS_BY_ID } from '../data/index.ts';
import type {
  WorldEventCategory,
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

export function getWorldEventCategory(
  event: Pick<ActiveWorldEvent, 'id' | 'electricityMultiplier' | 'hardwarePriceMultiplier'>,
): WorldEventCategory {
  const def = WORLD_EVENTS_BY_ID[event.id];
  if (def) {
    return def.category;
  }
  if (event.electricityMultiplier <= 0.85) return 'energy_drop';
  if (event.electricityMultiplier >= 1.35) return 'energy_spike';
  if (Math.abs(event.hardwarePriceMultiplier - 1) >= 0.05) return 'hardware_shift';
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
  }
}

export function getNewspaperSecondColumnCopy(event: ActiveWorldEvent): string {
  const elec = formatMarketMultiplier(event.electricityMultiplier);
  const hw = formatMarketMultiplier(event.hardwarePriceMultiplier);

  const elecSentence =
    elec.tone === 'good'
      ? `El megavatio cotiza un ${Math.abs(elec.signedPercent)}% más barato (${elec.multiplierText}), ofreciendo margen para encender reservas o subir frecuencias.`
      : elec.tone === 'bad'
        ? `La factura eléctrica repunta un ${elec.percentText} (${elec.multiplierText}); los operadores recomiendan activar el Modo Eco o aparcar el overclock.`
        : `El precio del kilovatio se mantiene en niveles ordinarios (${elec.multiplierText}) sin sobresaltos en la acometida.`;

  const hwSentence =
    hw.tone === 'good'
      ? `En el catálogo de proveedores el hardware baja un ${Math.abs(hw.signedPercent)}% (${hw.multiplierText}), ventana propicia para ampliar armarios.`
      : hw.tone === 'bad'
        ? `Los distribuidores aplican un recargo del ${hw.percentText} (${hw.multiplierText}) en armarios y repuestos hasta normalizar el stock.`
        : `Los precios de tienda permanecen estables (${hw.multiplierText}) en toda la red de distribuidores.`;

  return `${elecSentence} ${hwSentence}`;
}
