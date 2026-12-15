import type {
  WorldEventDefinition,
  WorldEventId,
  WorldEventsConfig,
} from './types.ts';

/**
 * Timing and history bounds for the satirical World Events / News system
 * that replaces fixed cyclic electricity tariffs.
 */
export const WORLD_EVENTS_CONFIG: WorldEventsConfig = {
  minDurationTicks: 45,
  maxDurationTicks: 75,
  initialEventId: 'evt_quiet_day',
  initialDurationTicks: 60,
  maxHistoryEntries: 10,
} as const;

/**
 * Catalog of 12 satirical tech/economic news events driving live electricity multipliers
 * and hardware shop price fluctuations.
 */
export const WORLD_EVENTS: readonly WorldEventDefinition[] = [
  {
    id: 'evt_oil_roundabout',
    category: 'energy_drop',
    headline: '¡Hallan petróleo bajo una rotonda! El crudo se desploma',
    subheadline:
      'Las obras del tercer carril destapan un pozo inesperado; la eléctrica regala el megavatio para celebrar.',
    illustrationKey: 'oil_roundabout',
    electricityMultiplier: 0.6,
    hardwarePriceMultiplier: 0.95,
  },
  {
    id: 'evt_record_rainfall',
    category: 'energy_drop',
    headline: 'Lluvias récord llenan los embalses hasta los topes',
    subheadline:
      'Las turbinas hidroeléctricas giran a todo gas; momento ideal para exprimir los procesadores.',
    illustrationKey: 'hydro_reservoirs',
    electricityMultiplier: 0.65,
    hardwarePriceMultiplier: 1.0,
  },
  {
    id: 'evt_intern_cold_fusion',
    category: 'energy_drop',
    headline: 'Un becario conecta una placa solar al revés y logra fusión fría',
    subheadline:
      'El comité del Nobel está confuso, pero tu factura eléctrica cae a la mitad temporalmente.',
    illustrationKey: 'solar_cold_fusion',
    electricityMultiplier: 0.5,
    hardwarePriceMultiplier: 1.05,
  },
  {
    id: 'evt_extreme_heatwave',
    category: 'energy_spike',
    headline: 'Ola de calor extrema: hasta las neveras piden aire acondicionado',
    subheadline:
      'La red eléctrica suda tinta ante la demanda de climatización; el kW se dispara.',
    illustrationKey: 'extreme_heatwave',
    electricityMultiplier: 1.95,
    hardwarePriceMultiplier: 1.05,
  },
  {
    id: 'evt_churrocoin_mining',
    category: 'energy_spike',
    headline: "Fiebre por minar 'ChurroCoin' usando freidoras de aire",
    subheadline:
      'Medio país fríe hashes a 200 °C en la cocina y colapsa la tarifa eléctrica y las fuentes ATX.',
    illustrationKey: 'churrocoin_airfryer',
    electricityMultiplier: 2.2,
    hardwarePriceMultiplier: 1.15,
  },
  {
    id: 'evt_goat_substation',
    category: 'energy_spike',
    headline: 'Una cabra muerde el cable principal de la subestación eléctrica',
    subheadline:
      'Generadores diésel de emergencia entran en línea mientras negocian con la cabra; luz por las nubes.',
    illustrationKey: 'goat_substation',
    electricityMultiplier: 1.8,
    hardwarePriceMultiplier: 1.0,
  },
  {
    id: 'evt_ai_bubble_pop',
    category: 'hardware_shift',
    headline: 'Pincha la burbuja de la IA: liquidan servidores a precio de saldo',
    subheadline:
      'Ex-startups venden racks enteros casi nuevos al peso; energía más barata y chollos en tienda.',
    illustrationKey: 'ai_bubble_sale',
    electricityMultiplier: 0.85,
    hardwarePriceMultiplier: 0.8,
  },
  {
    id: 'evt_cargo_ship_drift',
    category: 'hardware_shift',
    headline: 'Un portacontenedores hace un trompo y atasca el canal comercial',
    subheadline:
      'Los palés de servidores y switches dan la vuelta al mundo; los precios en tienda suben con fuerza.',
    illustrationKey: 'cargo_ship_canal',
    electricityMultiplier: 1.1,
    hardwarePriceMultiplier: 1.18,
  },
  {
    id: 'evt_microwave_recycle',
    category: 'hardware_shift',
    headline: 'Descubren que reciclar microondas viejos abarata las placas base',
    subheadline:
      'Los fabricantes abrazan la economía circular doméstica; hardware rebajado hasta nuevo aviso.',
    illustrationKey: 'microwave_motherboards',
    electricityMultiplier: 1.0,
    hardwarePriceMultiplier: 0.85,
  },
  {
    id: 'evt_rack_screw_fire',
    category: 'hardware_shift',
    headline: 'Incendio en la única fábrica mundial de tornillos para rack',
    subheadline:
      'Sin tuercas enjauladas no se monta un servidor; el catálogo de hardware encarece por escasez.',
    illustrationKey: 'rack_screw_fire',
    electricityMultiplier: 1.05,
    hardwarePriceMultiplier: 1.15,
  },
  {
    id: 'evt_quiet_day',
    category: 'neutral',
    headline: 'Día sospechosamente tranquilo: no se ha caído ni un solo proveedor',
    subheadline:
      'Ni BGP roto, ni DNS caído, ni subidas de tarifa. Disfruta la calma antes de la siguiente guardia.',
    illustrationKey: 'quiet_datacenter',
    electricityMultiplier: 1.0,
    hardwarePriceMultiplier: 1.0,
  },
  {
    id: 'evt_metaverse_auction',
    category: 'hardware_shift',
    headline: 'Subasta concursal del metaverso: liquidan armarios y CPUs sin estrenar',
    subheadline:
      'Nadie compró parcelas virtuales, así que sus CPDs salen a subasta con descuento en tienda.',
    illustrationKey: 'metaverse_liquidation',
    electricityMultiplier: 0.9,
    hardwarePriceMultiplier: 0.82,
  },
] as const;

export const WORLD_EVENTS_BY_ID: Readonly<
  Record<WorldEventId, WorldEventDefinition>
> = Object.fromEntries(
  WORLD_EVENTS.map((evt) => [evt.id, evt]),
) as Readonly<Record<WorldEventId, WorldEventDefinition>>;
