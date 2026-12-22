import { useId } from 'react';

export interface EngravingPatternIds {
  readonly pSky: string;
  readonly pHatch: string;
  readonly pCross: string;
  readonly pDots: string;
}

/**
 * Generates collision-free SVG pattern IDs for monochrome woodcut press illustrations.
 */
export function useEngravingPatternIds(prefix = 'eng'): EngravingPatternIds {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  return {
    pSky: `${prefix}-sky-${uid}`,
    pHatch: `${prefix}-hatch-${uid}`,
    pCross: `${prefix}-cross-${uid}`,
    pDots: `${prefix}-dots-${uid}`,
  };
}
