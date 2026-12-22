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

/**
 * Shared pure monochrome (<defs>) hatching, cross-hatching, woodcut sky, and halftone patterns.
 * Strictly monochrome ink (#111827) on newsprint tones (#f4f1ea, #ebe6d9, #e2dccb, #efebe0).
 */
export function EngravingDefs({ ids }: { readonly ids: EngravingPatternIds }) {
  return (
    <defs>
      {/* Horizontal woodcut sky lines */}
      <pattern
        id={ids.pSky}
        width="8"
        height="5"
        patternUnits="userSpaceOnUse"
      >
        <rect width="8" height="5" fill="#f4f1ea" />
        <line
          x1="0"
          y1="2.5"
          x2="8"
          y2="2.5"
          stroke="#111827"
          strokeOpacity="0.22"
          strokeWidth="0.9"
        />
      </pattern>
      {/* Diagonal engraving hatch */}
      <pattern
        id={ids.pHatch}
        width="6"
        height="6"
        patternUnits="userSpaceOnUse"
        patternTransform="rotate(45)"
      >
        <rect width="6" height="6" fill="#ebe6d9" />
        <line
          x1="0"
          y1="0"
          x2="0"
          y2="6"
          stroke="#111827"
          strokeOpacity="0.45"
          strokeWidth="1.2"
        />
      </pattern>
      {/* Dense cross-hatching */}
      <pattern
        id={ids.pCross}
        width="6"
        height="6"
        patternUnits="userSpaceOnUse"
      >
        <rect width="6" height="6" fill="#e2dccb" />
        <path
          d="M0 6 L6 0 M-1 1 L1 -1 M5 7 L7 5 M0 0 L6 6"
          stroke="#111827"
          strokeOpacity="0.4"
          strokeWidth="0.9"
        />
      </pattern>
      {/* Halftone newsprint dots */}
      <pattern
        id={ids.pDots}
        width="6"
        height="6"
        patternUnits="userSpaceOnUse"
      >
        <rect width="6" height="6" fill="#efebe0" />
        <circle cx="3" cy="3" r="1.15" fill="#111827" fillOpacity="0.34" />
      </pattern>
    </defs>
  );
}
