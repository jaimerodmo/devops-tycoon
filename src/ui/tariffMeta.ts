import type { ElectricityTariffPeriod } from '../data/index.ts';

export interface TariffUiMeta {
  readonly shortCode: 'V' | 'L' | 'P';
  readonly shortName: string;
  readonly fullName: string;
  readonly cssClass: 'valley' | 'flat' | 'peak';
}

export function getTariffUiMeta(period: ElectricityTariffPeriod): TariffUiMeta {
  switch (period) {
    case 'TARIFF_VALLEY':
      return {
        shortCode: 'V',
        shortName: 'Valle',
        fullName: 'Hora Valle',
        cssClass: 'valley',
      };
    case 'TARIFF_PEAK':
      return {
        shortCode: 'P',
        shortName: 'Punta',
        fullName: 'Hora Punta',
        cssClass: 'peak',
      };
    case 'TARIFF_FLAT':
    default:
      return {
        shortCode: 'L',
        shortName: 'Llana',
        fullName: 'Hora Llana',
        cssClass: 'flat',
      };
  }
}
