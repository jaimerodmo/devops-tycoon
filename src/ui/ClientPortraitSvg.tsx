import type { ContractArchetype } from '../data/index.ts';
import { EngravingDefs } from './EngravingDefs.tsx';
import { useEngravingPatternIds } from './useEngravingPatternIds.ts';

interface ClientPortraitSvgProps {
  readonly archetype: ContractArchetype;
  readonly clientName?: string;
  readonly className?: string;
}

const ARCHETYPE_PORTRAIT_LABELS: Readonly<Record<ContractArchetype, string>> = {
  starter_smb: 'Retrato grabado de cliente PYME local',
  startup: 'Retrato grabado de fundador de Startup',
  ecommerce: 'Retrato grabado de directora de E-commerce',
  fintech: 'Retrato grabado de ejecutivo Fintech',
  enterprise_stream: 'Retrato grabado de director Enterprise 4K',
};

/**
 * Pure monochrome B&W press woodcut client portrait (96x96).
 * Strictly monochrome ink (#111827, #1f2937) on newsprint (#f4f1ea..#d6d0c2), zero chromatic colors.
 */
export function ClientPortraitSvg({
  archetype,
  clientName,
  className,
}: ClientPortraitSvgProps) {
  const ids = useEngravingPatternIds('cli');
  const { pSky, pHatch, pCross, pDots } = ids;
  const ariaLabel = clientName
    ? `${ARCHETYPE_PORTRAIT_LABELS[archetype]}: ${clientName}`
    : ARCHETYPE_PORTRAIT_LABELS[archetype];

  const renderPortrait = () => {
    switch (archetype) {
      case 'starter_smb':
        return (
          <g>
            {/* Shop awning stripes background */}
            <rect x="7" y="7" width="82" height="82" fill={`url(#${pSky})`} />
            <path
              d="M7 7 H89 V24 Q79 30 69 24 Q59 30 49 24 Q39 30 29 24 Q19 30 7 24 Z"
              fill={`url(#${pHatch})`}
              stroke="#111827"
              strokeWidth="1.8"
            />
            {/* Shoulders & collared polo/apron */}
            <path
              d="M18 89 C20 69, 32 62, 48 62 C64 62, 76 69, 78 89 Z"
              fill="#e6e0d2"
              stroke="#111827"
              strokeWidth="2.2"
            />
            <path
              d="M38 63 L48 76 L58 63"
              fill="#f4f1ea"
              stroke="#111827"
              strokeWidth="2"
            />
            <line x1="48" y1="76" x2="48" y2="89" stroke="#111827" strokeWidth="1.8" />
            {/* Head */}
            <ellipse
              cx="48"
              cy="44"
              rx="15"
              ry="17"
              fill="#f4f1ea"
              stroke="#111827"
              strokeWidth="2.2"
            />
            {/* Neat combed hair */}
            <path
              d="M33 40 C33 27, 42 24, 52 25 C60 26, 64 32, 63 40 C58 34, 42 33, 33 40 Z"
              fill="#111827"
            />
            {/* Friendly rectangular glasses */}
            <rect x="37" y="40" width="9" height="6" rx="1.5" fill="#f4f1ea" stroke="#111827" strokeWidth="1.8" />
            <rect x="50" y="40" width="9" height="6" rx="1.5" fill="#f4f1ea" stroke="#111827" strokeWidth="1.8" />
            <line x1="46" y1="43" x2="50" y2="43" stroke="#111827" strokeWidth="1.8" />
            <circle cx="41.5" cy="43" r="1.3" fill="#111827" />
            <circle cx="54.5" cy="43" r="1.3" fill="#111827" />
            {/* Warm smile & mustache */}
            <path d="M41 51 Q48 48 55 51" fill="none" stroke="#111827" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M43 54 Q48 57 53 54" fill="none" stroke="#111827" strokeWidth="1.6" strokeLinecap="round" />
          </g>
        );

      case 'startup':
        return (
          <g>
            {/* Halftone pitch-deck background + tiny rocket doodle */}
            <rect x="7" y="7" width="82" height="82" fill={`url(#${pDots})`} />
            <path
              d="M72 28 L79 16 L81 26 L75 30 Z"
              fill="#111827"
              stroke="#111827"
              strokeWidth="1.2"
            />
            <path d="M71 31 L66 36 M74 33 L70 38" stroke="#111827" strokeWidth="1.4" />
            {/* Hoodie torso */}
            <path
              d="M16 89 C19 67, 32 61, 48 61 C64 61, 77 67, 80 89 Z"
              fill={`url(#${pCross})`}
              stroke="#111827"
              strokeWidth="2.2"
            />
            {/* Hoodie drawstrings */}
            <path
              d="M36 62 Q48 70 60 62"
              fill="none"
              stroke="#111827"
              strokeWidth="2.2"
            />
            <line x1="42" y1="66" x2="41" y2="82" stroke="#111827" strokeWidth="1.8" />
            <line x1="54" y1="66" x2="55" y2="82" stroke="#111827" strokeWidth="1.8" />
            {/* Head */}
            <circle
              cx="48"
              cy="43"
              r="15.5"
              fill="#f4f1ea"
              stroke="#111827"
              strokeWidth="2.2"
            />
            {/* Messy founder hair */}
            <path
              d="M31 41 C30 27, 40 20, 50 22 C54 18, 63 23, 64 34 L63 40 C58 32, 46 31, 39 34 L34 39 Z"
              fill="#111827"
            />
            {/* Big round glasses */}
            <circle cx="42" cy="43" r="5" fill="#f4f1ea" stroke="#111827" strokeWidth="2" />
            <circle cx="54" cy="43" r="5" fill="#f4f1ea" stroke="#111827" strokeWidth="2" />
            <line x1="47" y1="43" x2="49" y2="43" stroke="#111827" strokeWidth="2" />
            <circle cx="42" cy="43" r="1.4" fill="#111827" />
            <circle cx="54" cy="43" r="1.4" fill="#111827" />
            {/* Grin + coffee mug in corner */}
            <path d="M42 52 Q48 56 54 51" fill="none" stroke="#111827" strokeWidth="1.8" strokeLinecap="round" />
            <rect x="65" y="72" width="14" height="15" rx="2" fill="#f4f1ea" stroke="#111827" strokeWidth="2" />
            <path d="M79 75 C84 75, 84 83, 79 83" fill="none" stroke="#111827" strokeWidth="1.8" />
            <path d="M69 69 Q68 65 70 63 M74 69 Q75 65 73 63" fill="none" stroke="#111827" strokeWidth="1.3" />
          </g>
        );

      case 'ecommerce':
        return (
          <g>
            {/* Dynamic flash-sale starburst sky */}
            <rect x="7" y="7" width="82" height="82" fill={`url(#${pSky})`} />
            <polygon
              points="76,12 79,19 86,18 81,23 85,30 78,27 74,33 72,26 65,26 71,21 69,14 75,18"
              fill="#111827"
            />
            <text
              x="76"
              y="25"
              textAnchor="middle"
              fontSize="7"
              fontWeight="900"
              fontFamily="monospace"
              fill="#f4f1ea"
            >
              %
            </text>
            {/* Jacket & flash-sale lapel */}
            <path
              d="M16 89 C18 68, 32 62, 48 62 C64 62, 78 68, 80 89 Z"
              fill="#1f2937"
              stroke="#111827"
              strokeWidth="2.2"
            />
            <polygon points="41,62 48,79 55,62" fill="#f4f1ea" stroke="#111827" strokeWidth="1.8" />
            {/* Head */}
            <ellipse
              cx="46"
              cy="43"
              rx="14.5"
              ry="16.5"
              fill="#f4f1ea"
              stroke="#111827"
              strokeWidth="2.2"
            />
            {/* Sleek bob hair */}
            <path
              d="M30 47 C29 28, 36 22, 47 22 C58 22, 64 30, 62 47 C60 36, 54 31, 46 31 C38 31, 33 36, 30 47 Z"
              fill="#111827"
            />
            {/* Ops headset & boom mic */}
            <path
              d="M31 41 C31 24, 61 24, 61 41"
              fill="none"
              stroke="#111827"
              strokeWidth="2.6"
            />
            <rect x="28" y="38" width="5" height="10" rx="2" fill="#111827" />
            <path d="M31 47 Q36 53 45 53" fill="none" stroke="#111827" strokeWidth="1.8" />
            <circle cx="46" cy="53" r="2" fill="#111827" />
            {/* Expressive eyes & brow */}
            <circle cx="41" cy="42" r="1.8" fill="#111827" />
            <circle cx="52" cy="42" r="1.8" fill="#111827" />
            <path d="M38 38 L44 39 M55 38 L49 39" stroke="#111827" strokeWidth="1.6" />
            <path d="M43 50 Q47 52 51 49" fill="none" stroke="#111827" strokeWidth="1.6" />
            {/* Cardboard parcel badge */}
            <rect x="12" y="69" width="16" height="16" fill="#e6e0d2" stroke="#111827" strokeWidth="1.8" />
            <line x1="12" y1="75" x2="28" y2="75" stroke="#111827" strokeWidth="1.4" />
            <line x1="20" y1="69" x2="20" y2="75" stroke="#111827" strokeWidth="1.4" />
          </g>
        );

      case 'fintech':
        return (
          <g>
            {/* Bank vault dial engraving backdrop */}
            <rect x="7" y="7" width="82" height="82" fill={`url(#${pHatch})`} />
            <circle
              cx="73"
              cy="26"
              r="12"
              fill="#f4f1ea"
              stroke="#111827"
              strokeWidth="1.8"
            />
            <path d="M73 17 V35 M64 26 H82" stroke="#111827" strokeWidth="1.4" />
            <circle cx="73" cy="26" r="3" fill="#111827" />
            {/* Tailored banker suit + tie */}
            <path
              d="M15 89 C18 66, 32 61, 48 61 C64 61, 78 66, 81 89 Z"
              fill="#111827"
              stroke="#111827"
              strokeWidth="2.2"
            />
            <polygon points="38,61 48,84 58,61" fill="#f4f1ea" stroke="#111827" strokeWidth="1.8" />
            <polygon points="45,63 51,63 49.5,83 46.5,83" fill="#111827" />
            {/* Head */}
            <ellipse
              cx="48"
              cy="43"
              rx="14.5"
              ry="16.5"
              fill="#f4f1ea"
              stroke="#111827"
              strokeWidth="2.2"
            />
            {/* Parted executive hair */}
            <path
              d="M33 38 C33 25, 42 22, 54 24 C61 25, 63 32, 62 38 C56 32, 46 31, 33 38 Z"
              fill="#111827"
            />
            {/* Monocle + chain */}
            <circle cx="54" cy="42" r="5.5" fill="#f4f1ea" stroke="#111827" strokeWidth="2" />
            <path d="M59.5 44 C64 52, 63 60, 61 65" fill="none" stroke="#111827" strokeWidth="1.2" strokeDasharray="2 1.5" />
            <circle cx="42" cy="42" r="1.7" fill="#111827" />
            <circle cx="54" cy="42" r="1.7" fill="#111827" />
            {/* Stern brows & flat mouth */}
            <line x1="38" y1="36" x2="45" y2="38" stroke="#111827" strokeWidth="2" />
            <line x1="50" y1="35" x2="58" y2="35" stroke="#111827" strokeWidth="1.8" />
            <line x1="43" y1="52" x2="53" y2="52" stroke="#111827" strokeWidth="2" />
          </g>
        );

      case 'enterprise_stream':
        return (
          <g>
            {/* Broadcast studio grid backdrop + 4K badge */}
            <rect x="7" y="7" width="82" height="82" fill={`url(#${pCross})`} />
            <rect x="61" y="12" width="23" height="14" rx="2" fill="#111827" />
            <text
              x="72.5"
              y="22"
              textAnchor="middle"
              fontSize="9"
              fontWeight="900"
              fontFamily="monospace"
              fill="#f4f1ea"
            >
              4K
            </text>
            {/* Broadcast wave arcs */}
            <path
              d="M15 24 A8 8 0 0 1 25 16 M13 30 A14 14 0 0 1 29 14"
              fill="none"
              stroke="#111827"
              strokeWidth="1.8"
            />
            {/* Executive turtleneck */}
            <path
              d="M15 89 C18 67, 32 61, 48 61 C64 61, 78 67, 81 89 Z"
              fill="#1f2937"
              stroke="#111827"
              strokeWidth="2.2"
            />
            <rect
              x="39"
              y="56"
              width="18"
              height="10"
              rx="2"
              fill="#111827"
              stroke="#111827"
              strokeWidth="1.6"
            />
            {/* Head */}
            <ellipse
              cx="48"
              cy="41"
              rx="14.5"
              ry="16"
              fill="#f4f1ea"
              stroke="#111827"
              strokeWidth="2.2"
            />
            {/* Swept silver-streaked director hair */}
            <path
              d="M33 38 C32 23, 44 19, 57 23 C63 25, 64 33, 62 39 C57 31, 43 30, 33 38 Z"
              fill="#111827"
            />
            <path d="M40 26 Q49 24 56 27" fill="none" stroke="#f4f1ea" strokeWidth="1.4" />
            {/* Bold studio glasses */}
            <rect x="36" y="38" width="10" height="6.5" rx="2" fill="#111827" />
            <rect x="50" y="38" width="10" height="6.5" rx="2" fill="#111827" />
            <line x1="46" y1="41" x2="50" y2="41" stroke="#111827" strokeWidth="2.2" />
            <line x1="38" y1="40" x2="43" y2="40" stroke="#f4f1ea" strokeWidth="1.2" />
            <line x1="52" y1="40" x2="57" y2="40" stroke="#f4f1ea" strokeWidth="1.2" />
            {/* Confident smirk */}
            <path d="M43 50 Q49 52 54 49" fill="none" stroke="#111827" strokeWidth="1.8" strokeLinecap="round" />
          </g>
        );
    }
  };

  return (
    <svg
      viewBox="0 0 96 96"
      className={className ?? 'client-portrait-svg'}
      role="img"
      aria-label={ariaLabel}
      data-client-portrait={archetype}
    >
      <EngravingDefs ids={ids} />
      <rect x="0" y="0" width="96" height="96" fill="#f4f1ea" />
      {renderPortrait()}
      {/* Classic woodcut ink frame */}
      <rect
        x="2"
        y="2"
        width="92"
        height="92"
        fill="none"
        stroke="#111827"
        strokeWidth="2.4"
      />
      <rect
        x="6"
        y="6"
        width="84"
        height="84"
        fill="none"
        stroke="#111827"
        strokeWidth="1.1"
      />
    </svg>
  );
}
