import type { WorldEventIllustrationKey } from '../data/index.ts';
import { EngravingDefs } from './EngravingDefs.tsx';
import { useEngravingPatternIds } from './useEngravingPatternIds.ts';
import { getEngravingCaption } from './worldNewsHelpers.ts';

interface NewsEngravingSvgProps {
  readonly illustrationKey: WorldEventIllustrationKey;
  readonly className?: string;
}

/**
 * Procedural black-and-white newspaper engraving / woodcut vignette illustration.
 * Pure monochrome ink (#111827, #1f2937) on newsprint (#f4f1ea..#d6d0c2),
 * zero chromatic colors, with crosshatching, woodcut sky lines, and halftone patterns.
 */
export function NewsEngravingSvg({
  illustrationKey,
  className,
}: NewsEngravingSvgProps) {
  const ids = useEngravingPatternIds('eng');
  const { pSky, pHatch, pCross, pDots } = ids;
  const caption = getEngravingCaption(illustrationKey);

  const renderScene = () => {
    switch (illustrationKey) {
      case 'oil_roundabout':
        return (
          <g>
            {/* Woodcut sky */}
            <rect x="8" y="8" width="344" height="92" fill={`url(#${pSky})`} />
            {/* Distant skyline */}
            <path
              d="M8 100 L8 76 L34 76 L34 86 L58 86 L58 68 L84 68 L84 100 M264 100 L264 72 L292 72 L292 84 L322 84 L322 66 L352 66 L352 100 Z"
              fill="#d6d0c2"
              stroke="#111827"
              strokeWidth="1.6"
            />
            {/* Asphalt road & roundabout island */}
            <rect
              x="8"
              y="100"
              width="344"
              height="52"
              fill={`url(#${pDots})`}
              stroke="#111827"
              strokeWidth="1.8"
            />
            <ellipse
              cx="180"
              cy="128"
              rx="108"
              ry="20"
              fill="#f4f1ea"
              stroke="#111827"
              strokeWidth="2.2"
            />
            <ellipse
              cx="180"
              cy="128"
              rx="74"
              ry="13"
              fill={`url(#${pCross})`}
              stroke="#111827"
              strokeWidth="2"
            />
            {/* Dashed road markings */}
            <path
              d="M22 128 H54 M306 128 H338"
              stroke="#111827"
              strokeWidth="2.5"
              strokeDasharray="8 6"
            />
            {/* Oil gusher plume */}
            <path
              d="M174 44 C156 26, 134 22, 118 32 C136 30, 152 36, 166 50 M186 44 C204 24, 228 20, 244 32 C226 30, 208 36, 194 50 M180 44 C174 22, 178 12, 180 10 C183 14, 188 24, 182 44"
              fill="#111827"
              stroke="#111827"
              strokeWidth="1.5"
            />
            {/* Flying oil droplets */}
            <circle cx="132" cy="40" r="3" fill="#111827" />
            <circle cx="144" cy="20" r="2.2" fill="#111827" />
            <circle cx="222" cy="18" r="2.6" fill="#111827" />
            <circle cx="236" cy="42" r="3.2" fill="#111827" />
            <circle cx="164" cy="18" r="2" fill="#111827" />
            {/* Oil derrick lattice tower */}
            <polygon
              points="172,44 188,44 206,126 154,126"
              fill="#f4f1ea"
              stroke="#111827"
              strokeWidth="2.4"
            />
            <path
              d="M170 58 H190 M166 76 H194 M162 96 H198 M158 114 H202 M172 44 L194 76 L162 96 L202 114 M188 44 L166 76 L198 96 L158 114"
              stroke="#111827"
              strokeWidth="1.7"
              fill="none"
            />
            {/* Roundabout road sign + traffic cones */}
            <line
              x1="92"
              y1="100"
              x2="92"
              y2="130"
              stroke="#111827"
              strokeWidth="2.4"
            />
            <circle
              cx="92"
              cy="92"
              r="11"
              fill="#f4f1ea"
              stroke="#111827"
              strokeWidth="2.2"
            />
            <path
              d="M88 89 A5 5 0 1 1 96 95"
              fill="none"
              stroke="#111827"
              strokeWidth="2"
            />
            <polygon points="86,87 91,87 88,92" fill="#111827" />
            <polygon
              points="252,126 260,108 268,126"
              fill="#111827"
            />
            <line x1="256" y1="117" x2="264" y2="117" stroke="#f4f1ea" strokeWidth="2.2" />
            <polygon
              points="276,130 283,115 290,130"
              fill="#111827"
            />
            <line x1="280" y1="122" x2="286" y2="122" stroke="#f4f1ea" strokeWidth="2" />
          </g>
        );

      case 'hydro_reservoirs':
        return (
          <g>
            {/* Stormy sky & clouds */}
            <rect x="8" y="8" width="344" height="70" fill={`url(#${pHatch})`} />
            <path
              d="M28 34 C28 22, 46 18, 56 24 C66 14, 92 14, 102 24 C114 20, 130 26, 128 38 L28 38 Z"
              fill="#f4f1ea"
              stroke="#111827"
              strokeWidth="2"
            />
            <path
              d="M214 32 C216 20, 234 14, 248 22 C260 12, 290 14, 300 24 C314 20, 332 28, 328 38 L214 38 Z"
              fill="#f4f1ea"
              stroke="#111827"
              strokeWidth="2"
            />
            {/* Heavy diagonal rain */}
            {[40, 62, 84, 106, 138, 168, 196, 224, 248, 272, 296, 318].map((x) => (
              <line
                key={x}
                x1={x}
                y1="40"
                x2={x - 10}
                y2="68"
                stroke="#111827"
                strokeWidth="1.4"
              />
            ))}
            {/* Mountain flanks */}
            <polygon
              points="8,116 8,54 78,76 78,116"
              fill={`url(#${pCross})`}
              stroke="#111827"
              strokeWidth="2"
            />
            <polygon
              points="352,116 352,52 282,76 282,116"
              fill={`url(#${pCross})`}
              stroke="#111827"
              strokeWidth="2"
            />
            {/* Massive concrete dam wall */}
            <polygon
              points="66,68 294,68 310,132 50,132"
              fill="#e6e0d2"
              stroke="#111827"
              strokeWidth="2.4"
            />
            {/* Overflowing water crest */}
            <path
              d="M68 68 Q180 60 292 68"
              fill="none"
              stroke="#111827"
              strokeWidth="3"
            />
            {/* 3 Spillway waterfalls */}
            {[112, 180, 248].map((cx) => (
              <g key={cx}>
                <rect
                  x={cx - 18}
                  y="74"
                  width="36"
                  height="58"
                  fill="#f4f1ea"
                  stroke="#111827"
                  strokeWidth="2"
                />
                <path
                  d={`M${cx - 10} 76 V128 M${cx} 76 V130 M${cx + 10} 76 V128`}
                  stroke="#111827"
                  strokeWidth="1.5"
                  strokeDasharray="7 4"
                />
              </g>
            ))}
            {/* Foaming river basin */}
            <rect
              x="8"
              y="128"
              width="344"
              height="24"
              fill={`url(#${pSky})`}
              stroke="#111827"
              strokeWidth="2"
            />
            <path
              d="M78 134 Q96 122 114 134 Q130 124 148 134 Q180 120 212 134 Q248 122 282 134"
              fill="#f4f1ea"
              stroke="#111827"
              strokeWidth="2"
            />
            {/* Hydro turbine emblem */}
            <circle
              cx="316"
              cy="126"
              r="18"
              fill="#f4f1ea"
              stroke="#111827"
              strokeWidth="2.2"
            />
            <path
              d="M316 112 V140 M302 126 H330 M306 116 L326 136 M326 116 L306 136"
              stroke="#111827"
              strokeWidth="2"
            />
            <circle cx="316" cy="126" r="5" fill="#111827" />
          </g>
        );

      case 'solar_cold_fusion':
        return (
          <g>
            <rect x="8" y="8" width="344" height="144" fill={`url(#${pDots})`} />
            {/* Radial fusion energy burst */}
            <g stroke="#111827" strokeWidth="1.6">
              {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg) => {
                const rad = (deg * Math.PI) / 180;
                return (
                  <line
                    key={deg}
                    x1={236 + Math.cos(rad) * 24}
                    y1={74 + Math.sin(rad) * 24}
                    x2={236 + Math.cos(rad) * 62}
                    y2={74 + Math.sin(rad) * 62}
                  />
                );
              })}
            </g>
            {/* Lab workbench */}
            <rect
              x="8"
              y="124"
              width="344"
              height="28"
              fill={`url(#${pCross})`}
              stroke="#111827"
              strokeWidth="2"
            />
            {/* Upside-down tilted solar panel */}
            <g transform="translate(34, 42) rotate(-12)">
              <rect
                x="0"
                y="0"
                width="106"
                height="62"
                fill="#1f2937"
                stroke="#111827"
                strokeWidth="2.6"
              />
              <path
                d="M0 20 H106 M0 42 H106 M26 0 V62 M53 0 V62 M80 0 V62"
                stroke="#f4f1ea"
                strokeWidth="1.6"
              />
              {/* Backwards "+" "-" polarity tag */}
              <rect x="34" y="62" width="38" height="14" fill="#f4f1ea" stroke="#111827" strokeWidth="1.8" />
              <text
                x="53"
                y="72"
                textAnchor="middle"
                fontSize="10"
                fontWeight="900"
                fontFamily="monospace"
                fill="#111827"
              >
                - / + !
              </text>
            </g>
            {/* Crossed jumper cables */}
            <path
              d="M90 108 C118 134, 154 114, 184 90"
              fill="none"
              stroke="#111827"
              strokeWidth="3.2"
            />
            <path
              d="M108 104 C132 76, 160 128, 196 86"
              fill="none"
              stroke="#111827"
              strokeWidth="2.2"
              strokeDasharray="6 3"
            />
            {/* Cold fusion atomic core */}
            <ellipse
              cx="236"
              cy="74"
              rx="46"
              ry="18"
              fill="none"
              stroke="#111827"
              strokeWidth="2.2"
              transform="rotate(-28 236 74)"
            />
            <ellipse
              cx="236"
              cy="74"
              rx="46"
              ry="18"
              fill="none"
              stroke="#111827"
              strokeWidth="2.2"
              transform="rotate(28 236 74)"
            />
            <ellipse
              cx="236"
              cy="74"
              rx="46"
              ry="18"
              fill="none"
              stroke="#111827"
              strokeWidth="2.2"
              transform="rotate(90 236 74)"
            />
            <circle
              cx="236"
              cy="74"
              r="15"
              fill="#f4f1ea"
              stroke="#111827"
              strokeWidth="2.6"
            />
            <circle cx="236" cy="74" r="6" fill="#111827" />
            {/* Intern's shocked glasses in corner */}
            <g transform="translate(296, 102)">
              <rect x="0" y="0" width="20" height="14" rx="3" fill="#f4f1ea" stroke="#111827" strokeWidth="2.2" />
              <rect x="26" y="0" width="20" height="14" rx="3" fill="#f4f1ea" stroke="#111827" strokeWidth="2.2" />
              <line x1="20" y1="6" x2="26" y2="6" stroke="#111827" strokeWidth="2.2" />
              <circle cx="10" cy="7" r="2.2" fill="#111827" />
              <circle cx="36" cy="7" r="2.2" fill="#111827" />
            </g>
          </g>
        );

      case 'extreme_heatwave':
        return (
          <g>
            {/* Searing sky */}
            <rect x="8" y="8" width="344" height="114" fill={`url(#${pSky})`} />
            {/* Giant blazing engraved sun */}
            <circle
              cx="88"
              cy="52"
              r="28"
              fill="#f4f1ea"
              stroke="#111827"
              strokeWidth="2.6"
            />
            <circle cx="88" cy="52" r="21" fill={`url(#${pDots})`} />
            {/* Stern sun face */}
            <line x1="76" y1="45" x2="84" y2="48" stroke="#111827" strokeWidth="2.2" />
            <line x1="100" y1="45" x2="92" y2="48" stroke="#111827" strokeWidth="2.2" />
            <circle cx="80" cy="52" r="2" fill="#111827" />
            <circle cx="96" cy="52" r="2" fill="#111827" />
            <path d="M80 62 Q88 57 96 62" fill="none" stroke="#111827" strokeWidth="2" />
            {/* Sun rays */}
            {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg) => {
              const rad = (deg * Math.PI) / 180;
              return (
                <line
                  key={deg}
                  x1={88 + Math.cos(rad) * 32}
                  y1={52 + Math.sin(rad) * 32}
                  x2={88 + Math.cos(rad) * 48}
                  y2={52 + Math.sin(rad) * 48}
                  stroke="#111827"
                  strokeWidth="2.2"
                />
              );
            })}
            {/* Floor */}
            <rect
              x="8"
              y="122"
              width="344"
              height="30"
              fill={`url(#${pCross})`}
              stroke="#111827"
              strokeWidth="2"
            />
            {/* Melting server rack with sagging top & molten puddle */}
            <ellipse
              cx="214"
              cy="134"
              rx="66"
              ry="10"
              fill="#111827"
            />
            <path
              d="M168 38 C196 34, 232 42, 256 46 L262 126 C248 132, 238 124, 224 130 C210 136, 194 126, 166 130 Z"
              fill="#e6e0d2"
              stroke="#111827"
              strokeWidth="2.6"
            />
            {/* Melting server blades inside */}
            <path d="M174 56 Q214 62 252 58" stroke="#111827" strokeWidth="3.2" fill="none" />
            <path d="M174 74 Q212 82 254 76" stroke="#111827" strokeWidth="3.2" fill="none" />
            <path d="M174 94 Q216 102 256 96" stroke="#111827" strokeWidth="3.2" fill="none" />
            <path d="M174 112 Q212 120 256 114" stroke="#111827" strokeWidth="3.2" fill="none" />
            {/* Dripping metal icicles */}
            <path
              d="M174 44 C174 62, 168 62, 168 48 M248 48 C248 70, 256 70, 256 54"
              fill="#111827"
            />
            {/* Rising heat waves */}
            {[154, 274, 290].map((x) => (
              <path
                key={x}
                d={`M${x} 112 Q${x - 6} 98 ${x} 84 T${x} 56`}
                fill="none"
                stroke="#111827"
                strokeWidth="1.8"
              />
            ))}
            {/* Bursting thermometer */}
            <rect
              x="312"
              y="26"
              width="14"
              height="80"
              rx="7"
              fill="#f4f1ea"
              stroke="#111827"
              strokeWidth="2.2"
            />
            <circle
              cx="319"
              cy="112"
              r="14"
              fill="#111827"
              stroke="#111827"
              strokeWidth="2"
            />
            <rect x="316" y="34" width="6" height="74" fill="#111827" />
            <path
              d="M319 18 L319 12 M310 22 L304 16 M328 22 L334 16"
              stroke="#111827"
              strokeWidth="2"
            />
          </g>
        );

      case 'churrocoin_airfryer':
        return (
          <g>
            <rect x="8" y="8" width="344" height="144" fill={`url(#${pSky})`} />
            {/* Kitchen counter */}
            <rect
              x="8"
              y="122"
              width="344"
              height="30"
              fill={`url(#${pCross})`}
              stroke="#111827"
              strokeWidth="2"
            />
            {/* Chunky Air Fryer */}
            <rect
              x="128"
              y="44"
              width="92"
              height="82"
              rx="14"
              fill="#e6e0d2"
              stroke="#111827"
              strokeWidth="2.8"
            />
            <rect
              x="138"
              y="52"
              width="72"
              height="20"
              rx="4"
              fill="#111827"
            />
            <text
              x="174"
              y="66"
              textAnchor="middle"
              fontSize="11"
              fontWeight="900"
              fontFamily="monospace"
              fill="#f4f1ea"
            >
              200°C HASH
            </text>
            {/* Fryer basket drawer + handle */}
            <rect
              x="136"
              y="80"
              width="76"
              height="38"
              rx="6"
              fill={`url(#${pHatch})`}
              stroke="#111827"
              strokeWidth="2.2"
            />
            <rect
              x="162"
              y="90"
              width="24"
              height="18"
              rx="4"
              fill="#111827"
            />
            {/* Overloaded power strip & cable */}
            <path
              d="M128 112 C96 112, 92 128, 72 126"
              fill="none"
              stroke="#111827"
              strokeWidth="3.2"
            />
            <rect
              x="22"
              y="114"
              width="52"
              height="18"
              rx="3"
              fill="#f4f1ea"
              stroke="#111827"
              strokeWidth="2.2"
            />
            <path
              d="M34 114 L28 98 L40 104 L36 86 M56 114 L64 96 L52 102 L62 84"
              fill="none"
              stroke="#111827"
              strokeWidth="2"
            />
            {/* Steam + flying ChurroCoins */}
            <path
              d="M150 40 Q144 26 154 16 M174 38 Q180 24 172 12 M198 40 Q204 26 196 16"
              fill="none"
              stroke="#111827"
              strokeWidth="1.8"
            />
            {[
              { x: 262, y: 46, r: 17 },
              { x: 304, y: 66, r: 15 },
              { x: 274, y: 94, r: 14 },
              { x: 84, y: 52, r: 15 },
            ].map((coin, idx) => (
              <g key={idx}>
                <circle
                  cx={coin.x}
                  cy={coin.y}
                  r={coin.r}
                  fill="#f4f1ea"
                  stroke="#111827"
                  strokeWidth="2.4"
                />
                <circle
                  cx={coin.x}
                  cy={coin.y}
                  r={coin.r - 4}
                  fill="none"
                  stroke="#111827"
                  strokeWidth="1.2"
                  strokeDasharray="3 2"
                />
                <text
                  x={coin.x}
                  y={coin.y + 5}
                  textAnchor="middle"
                  fontSize="14"
                  fontWeight="900"
                  fontFamily="Georgia, serif"
                  fill="#111827"
                >
                  Ç
                </text>
              </g>
            ))}
          </g>
        );

      case 'goat_substation':
        return (
          <g>
            <rect x="8" y="8" width="344" height="110" fill={`url(#${pSky})`} />
            {/* Ground */}
            <rect
              x="8"
              y="118"
              width="344"
              height="34"
              fill={`url(#${pCross})`}
              stroke="#111827"
              strokeWidth="2"
            />
            {/* High-voltage substation pylon */}
            <polygon
              points="266,24 294,24 316,120 244,120"
              fill="none"
              stroke="#111827"
              strokeWidth="2.6"
            />
            <path
              d="M236 42 H324 M242 64 H318 M266 24 L304 64 L252 96 L316 120 M294 24 L256 64 L308 96 L244 120"
              stroke="#111827"
              strokeWidth="1.8"
              fill="none"
            />
            {/* Danger sign */}
            <polygon
              points="324,106 336,84 348,106"
              fill="#f4f1ea"
              stroke="#111827"
              strokeWidth="2"
            />
            <text x="336" y="103" textAnchor="middle" fontSize="12" fontWeight="900" fill="#111827">
              !
            </text>
            {/* Thick braided power cable coming down to goat's mouth */}
            <path
              d="M244 46 C206 54, 198 86, 174 88 C154 90, 148 118, 122 122"
              fill="none"
              stroke="#111827"
              strokeWidth="5"
            />
            {/* Electric sparks at bite point */}
            <path
              d="M174 88 L162 64 L172 72 L176 50 L184 74 L198 62 L186 84"
              fill="#f4f1ea"
              stroke="#111827"
              strokeWidth="2"
            />
            <path
              d="M174 96 L186 112 M164 100 L156 114"
              stroke="#111827"
              strokeWidth="2"
            />
            {/* Mountain goat chewing the cable */}
            <g>
              {/* Body */}
              <ellipse
                cx="92"
                cy="94"
                rx="38"
                ry="21"
                fill="#f4f1ea"
                stroke="#111827"
                strokeWidth="2.6"
              />
              {/* Wool hatching */}
              <ellipse cx="86" cy="96" rx="28" ry="13" fill={`url(#${pHatch})`} />
              {/* Legs */}
              <path
                d="M66 110 L62 134 M80 112 L82 134 M106 112 L104 134 M120 108 L126 134"
                stroke="#111827"
                strokeWidth="4.5"
                strokeLinecap="round"
              />
              {/* Tail */}
              <path d="M54 88 L42 78" stroke="#111827" strokeWidth="4" strokeLinecap="round" />
              {/* Neck & head */}
              <path
                d="M118 82 L144 68 L170 76 L166 92 L134 94 Z"
                fill="#f4f1ea"
                stroke="#111827"
                strokeWidth="2.5"
              />
              {/* Goatee beard */}
              <polygon points="154,92 162,92 158,106" fill="#111827" />
              {/* Curved horns */}
              <path
                d="M142 68 C134 46, 114 44, 108 56 M148 68 C142 42, 124 38, 116 48"
                fill="none"
                stroke="#111827"
                strokeWidth="3.2"
                strokeLinecap="round"
              />
              {/* Eye */}
              <circle cx="152" cy="78" r="2.6" fill="#111827" />
            </g>
          </g>
        );

      case 'ai_bubble_sale':
        return (
          <g>
            <rect x="8" y="8" width="344" height="116" fill={`url(#${pSky})`} />
            <rect
              x="8"
              y="124"
              width="344"
              height="28"
              fill={`url(#${pCross})`}
              stroke="#111827"
              strokeWidth="2"
            />
            {/* Mountain of stacked liquidation servers */}
            {[
              { x: 34, y: 102, w: 96, h: 22, r: 0 },
              { x: 136, y: 102, w: 96, h: 22, r: 0 },
              { x: 238, y: 102, w: 88, h: 22, r: 0 },
              { x: 64, y: 80, w: 94, h: 22, r: -3 },
              { x: 164, y: 80, w: 94, h: 22, r: 4 },
              { x: 112, y: 58, w: 96, h: 22, r: -2 },
            ].map((srv, idx) => (
              <g
                key={idx}
                transform={`rotate(${srv.r} ${srv.x + srv.w / 2} ${srv.y + srv.h / 2})`}
              >
                <rect
                  x={srv.x}
                  y={srv.y}
                  width={srv.w}
                  height={srv.h}
                  rx="2"
                  fill="#e6e0d2"
                  stroke="#111827"
                  strokeWidth="2.2"
                />
                <circle cx={srv.x + 10} cy={srv.y + 11} r="2.6" fill="#111827" />
                <line
                  x1={srv.x + 20}
                  y1={srv.y + 8}
                  x2={srv.x + srv.w - 10}
                  y2={srv.y + 8}
                  stroke="#111827"
                  strokeWidth="1.8"
                />
                <line
                  x1={srv.x + 20}
                  y1={srv.y + 14}
                  x2={srv.x + srv.w - 18}
                  y2={srv.y + 14}
                  stroke="#111827"
                  strokeWidth="1.8"
                />
              </g>
            ))}
            {/* Popping "IA" bubble */}
            <path
              d="M254 58 C236 52, 234 26, 256 18 C272 12, 294 20, 298 34 L286 38 L302 48 L286 52 L292 64 C278 66, 266 64, 254 58 Z"
              fill="#f4f1ea"
              stroke="#111827"
              strokeWidth="2.2"
            />
            <text
              x="266"
              y="46"
              textAnchor="middle"
              fontSize="16"
              fontWeight="900"
              fontFamily="Georgia, serif"
              fill="#111827"
            >
              IA
            </text>
            <path
              d="M306 24 L322 14 M310 38 L328 36 M306 54 L322 64"
              stroke="#111827"
              strokeWidth="2.2"
            />
            {/* Big "SALDO -20%" placard */}
            <g transform="translate(26, 26) rotate(-8)">
              <rect
                x="0"
                y="0"
                width="98"
                height="36"
                fill="#111827"
                stroke="#111827"
                strokeWidth="2"
              />
              <rect
                x="3"
                y="3"
                width="92"
                height="30"
                fill="none"
                stroke="#f4f1ea"
                strokeWidth="1.2"
              />
              <text
                x="49"
                y="24"
                textAnchor="middle"
                fontSize="15"
                fontWeight="900"
                fontFamily="Georgia, serif"
                letterSpacing="1"
                fill="#f4f1ea"
              >
                SALDO
              </text>
            </g>
          </g>
        );

      case 'cargo_ship_canal':
        return (
          <g>
            {/* Canal water */}
            <rect x="8" y="8" width="344" height="144" fill={`url(#${pSky})`} />
            {/* Left & right sandy canal banks */}
            <polygon
              points="8,8 88,8 62,152 8,152"
              fill={`url(#${pCross})`}
              stroke="#111827"
              strokeWidth="2.2"
            />
            <polygon
              points="286,8 352,8 352,152 298,152"
              fill={`url(#${pCross})`}
              stroke="#111827"
              strokeWidth="2.2"
            />
            {/* Giant cargo ship wedged diagonally */}
            <g transform="translate(180, 82) rotate(-22)">
              {/* Hull */}
              <polygon
                points="-126,-16 112,-16 134,2 108,22 -124,22"
                fill="#1f2937"
                stroke="#111827"
                strokeWidth="2.6"
              />
              <line x1="-118" y1="6" x2="118" y2="6" stroke="#f4f1ea" strokeWidth="1.6" />
              {/* Stacked containers */}
              {[-92, -62, -32, -2, 28, 58].map((x, idx) => (
                <g key={x}>
                  <rect
                    x={x}
                    y="-32"
                    width="26"
                    height="16"
                    fill={idx % 2 === 0 ? '#f4f1ea' : '#d6d0c2'}
                    stroke="#111827"
                    strokeWidth="1.8"
                  />
                  <rect
                    x={x + 2}
                    y="-46"
                    width="22"
                    height="14"
                    fill={idx % 2 === 1 ? '#f4f1ea' : '#d6d0c2'}
                    stroke="#111827"
                    strokeWidth="1.8"
                  />
                </g>
              ))}
              {/* Bridge superstructure */}
              <rect
                x="-118"
                y="-54"
                width="22"
                height="38"
                fill="#f4f1ea"
                stroke="#111827"
                strokeWidth="2"
              />
              <rect x="-114" y="-48" width="14" height="6" fill="#111827" />
            </g>
            {/* Tiny hero excavator on right bank */}
            <g transform="translate(302, 46)">
              <rect x="6" y="14" width="22" height="12" fill="#f4f1ea" stroke="#111827" strokeWidth="2" />
              <rect x="4" y="26" width="26" height="6" rx="3" fill="#111827" />
              <path d="M6 18 L-6 6 L-14 14" fill="none" stroke="#111827" strokeWidth="2.4" />
            </g>
            {/* Water ripples & stuck wave marks */}
            <path
              d="M96 132 Q120 126 144 132 T192 132 T240 132"
              fill="none"
              stroke="#111827"
              strokeWidth="1.6"
            />
          </g>
        );

      case 'microwave_motherboards':
        return (
          <g>
            <rect x="8" y="8" width="344" height="114" fill={`url(#${pDots})`} />
            <rect
              x="8"
              y="122"
              width="344"
              height="30"
              fill={`url(#${pCross})`}
              stroke="#111827"
              strokeWidth="2"
            />
            {/* Vintage microwave chassis */}
            <rect
              x="32"
              y="34"
              width="148"
              height="88"
              rx="6"
              fill="#e6e0d2"
              stroke="#111827"
              strokeWidth="2.6"
            />
            {/* Microwave cavity */}
            <rect
              x="44"
              y="46"
              width="94"
              height="64"
              fill="#111827"
              stroke="#111827"
              strokeWidth="2"
            />
            {/* Control dials */}
            <circle cx="158" cy="64" r="9" fill="#f4f1ea" stroke="#111827" strokeWidth="2" />
            <line x1="158" y1="64" x2="163" y2="58" stroke="#111827" strokeWidth="2" />
            <circle cx="158" cy="92" r="9" fill="#f4f1ea" stroke="#111827" strokeWidth="2" />
            <line x1="158" y1="92" x2="152" y2="88" stroke="#111827" strokeWidth="2" />
            {/* Arrow of recycling */}
            <path
              d="M190 76 H222 M214 68 L224 76 L214 84"
              fill="none"
              stroke="#111827"
              strokeWidth="3"
              strokeLinecap="round"
            />
            {/* Engraved Motherboard coming out */}
            <rect
              x="236"
              y="30"
              width="96"
              height="92"
              rx="4"
              fill="#f4f1ea"
              stroke="#111827"
              strokeWidth="2.6"
            />
            {/* CPU socket & DIP chips */}
            <rect
              x="252"
              y="44"
              width="34"
              height="34"
              fill={`url(#${pCross})`}
              stroke="#111827"
              strokeWidth="2"
            />
            <rect x="260" y="52" width="18" height="18" fill="#111827" />
            {/* RAM slots */}
            <rect x="298" y="42" width="6" height="44" fill="#111827" />
            <rect x="310" y="42" width="6" height="44" fill="#111827" />
            {/* PCI slots & circuit traces */}
            <rect x="250" y="92" width="66" height="7" fill="#111827" />
            <rect x="250" y="105" width="48" height="7" fill="#111827" />
            {/* Chips peeking inside microwave */}
            <rect x="64" y="66" width="54" height="32" fill="#f4f1ea" stroke="#111827" strokeWidth="1.5" />
            <rect x="76" y="74" width="28" height="16" fill="#111827" />
          </g>
        );

      case 'rack_screw_fire':
        return (
          <g>
            <rect x="8" y="8" width="344" height="114" fill={`url(#${pSky})`} />
            {/* Smoke clouds */}
            <path
              d="M92 56 C86 30, 114 14, 140 24 C158 10, 198 14, 210 30 C234 22, 258 38, 248 58 Z"
              fill={`url(#${pCross})`}
              stroke="#111827"
              strokeWidth="2"
            />
            {/* Factory silhouette */}
            <path
              d="M36 122 V68 L84 86 V68 L132 86 V68 L184 86 V122 Z"
              fill="#d6d0c2"
              stroke="#111827"
              strokeWidth="2.4"
            />
            {/* Factory chimney */}
            <rect x="184" y="46" width="22" height="76" fill="#1f2937" stroke="#111827" strokeWidth="2.2" />
            {/* Woodcut flames */}
            <path
              d="M68 122 C60 98, 78 88, 86 70 C94 88, 108 82, 112 64 C122 86, 138 86, 142 122 Z"
              fill="#f4f1ea"
              stroke="#111827"
              strokeWidth="2.4"
            />
            <path
              d="M84 122 C82 104, 96 98, 102 86 C108 100, 120 100, 124 122 Z"
              fill="#111827"
            />
            {/* Ground */}
            <rect
              x="8"
              y="122"
              width="344"
              height="30"
              fill={`url(#${pHatch})`}
              stroke="#111827"
              strokeWidth="2"
            />
            {/* Oversized Rack Screw & Cage Nut vignette on right */}
            <g transform="translate(268, 76) rotate(22)">
              <rect
                x="-28"
                y="-10"
                width="52"
                height="20"
                rx="3"
                fill="#f4f1ea"
                stroke="#111827"
                strokeWidth="2.4"
              />
              {/* Screw threads */}
              <path
                d="M-18 -10 L-12 10 M-6 -10 L0 10 M6 -10 L12 10 M18 -10 L22 10"
                stroke="#111827"
                strokeWidth="2.2"
              />
              {/* Screw head */}
              <rect
                x="-42"
                y="-18"
                width="14"
                height="36"
                rx="4"
                fill="#111827"
              />
            </g>
            {/* Square cage nut */}
            <rect
              x="294"
              y="98"
              width="28"
              height="28"
              rx="4"
              fill="#f4f1ea"
              stroke="#111827"
              strokeWidth="2.4"
            />
            <circle cx="308" cy="112" r="7" fill="#111827" />
          </g>
        );

      case 'metaverse_liquidation':
        return (
          <g>
            <rect x="8" y="8" width="344" height="114" fill={`url(#${pSky})`} />
            {/* Auction table / floor */}
            <rect
              x="8"
              y="122"
              width="344"
              height="30"
              fill={`url(#${pCross})`}
              stroke="#111827"
              strokeWidth="2"
            />
            {/* Brand new server cabinet with auction lot tag */}
            <rect
              x="38"
              y="32"
              width="76"
              height="92"
              fill="#e6e0d2"
              stroke="#111827"
              strokeWidth="2.6"
            />
            {[44, 60, 76, 92, 108].map((y) => (
              <rect
                key={y}
                x="46"
                y={y}
                width="60"
                height="10"
                fill="#f4f1ea"
                stroke="#111827"
                strokeWidth="1.6"
              />
            ))}
            <rect x="52" y="20" width="56" height="18" fill="#111827" />
            <text
              x="80"
              y="33"
              textAnchor="middle"
              fontSize="10"
              fontWeight="900"
              fontFamily="monospace"
              fill="#f4f1ea"
            >
              LOTE #01
            </text>
            {/* Auctioneer Gavel & Sound Block */}
            <rect
              x="160"
              y="110"
              width="66"
              height="14"
              rx="3"
              fill="#111827"
            />
            <g transform="translate(196, 70) rotate(-32)">
              <rect
                x="-6"
                y="-6"
                width="82"
                height="11"
                rx="4"
                fill="#f4f1ea"
                stroke="#111827"
                strokeWidth="2.4"
              />
              <rect
                x="-26"
                y="-22"
                width="34"
                height="44"
                rx="5"
                fill="#1f2937"
                stroke="#111827"
                strokeWidth="2.4"
              />
              <line x1="-18" y1="-22" x2="-18" y2="22" stroke="#f4f1ea" strokeWidth="1.8" />
              <line x1="-2" y1="-22" x2="-2" y2="22" stroke="#f4f1ea" strokeWidth="1.8" />
            </g>
            {/* Impact lines */}
            <path
              d="M150 96 L138 88 M154 104 L138 104 M232 98 L244 90"
              stroke="#111827"
              strokeWidth="2.2"
            />
            {/* Abandoned VR Headset */}
            <g transform="translate(256, 86)">
              <rect
                x="0"
                y="6"
                width="70"
                height="32"
                rx="10"
                fill="#f4f1ea"
                stroke="#111827"
                strokeWidth="2.6"
              />
              <rect x="8" y="14" width="54" height="16" rx="6" fill="#111827" />
              <path
                d="M16 6 C22 -8, 48 -8, 54 6"
                fill="none"
                stroke="#111827"
                strokeWidth="2.4"
              />
              <text
                x="35"
                y="26"
                textAnchor="middle"
                fontSize="10"
                fontWeight="900"
                fontFamily="monospace"
                fill="#f4f1ea"
              >
                VR 0%
              </text>
            </g>
          </g>
        );

      case 'quiet_datacenter':
      default:
        return (
          <g>
            {/* Serene hatched backdrop */}
            <rect x="8" y="8" width="344" height="114" fill={`url(#${pSky})`} />
            <rect
              x="8"
              y="122"
              width="344"
              height="30"
              fill={`url(#${pDots})`}
              stroke="#111827"
              strokeWidth="2"
            />
            {/* Calm tidy server rack */}
            <rect
              x="42"
              y="34"
              width="78"
              height="90"
              fill="#e6e0d2"
              stroke="#111827"
              strokeWidth="2.6"
            />
            {[46, 62, 78, 94, 110].map((y) => (
              <g key={y}>
                <rect
                  x="50"
                  y={y}
                  width="62"
                  height="10"
                  fill="#f4f1ea"
                  stroke="#111827"
                  strokeWidth="1.6"
                />
                <circle cx="57" cy={y + 5} r="2" fill="#111827" />
                <line x1="66" y1={y + 5} x2="104" y2={y + 5} stroke="#111827" strokeWidth="1.4" />
              </g>
            ))}
            {/* Peaceful perched bird on top of rack */}
            <path
              d="M66 34 C66 24, 78 20, 86 26 L94 24 L88 30 C86 34, 76 36, 66 34 Z"
              fill="#111827"
            />
            {/* Monitor showing calm flat 100% OK graph */}
            <rect
              x="148"
              y="44"
              width="98"
              height="64"
              rx="4"
              fill="#f4f1ea"
              stroke="#111827"
              strokeWidth="2.6"
            />
            <rect x="156" y="52" width="82" height="44" fill="#111827" />
            <path
              d="M162 76 H232"
              stroke="#f4f1ea"
              strokeWidth="2"
              strokeDasharray="6 3"
            />
            <text
              x="197"
              y="68"
              textAnchor="middle"
              fontSize="11"
              fontWeight="900"
              fontFamily="monospace"
              fill="#f4f1ea"
            >
              SLA 100% OK
            </text>
            <rect x="188" y="108" width="18" height="14" fill="#111827" />
            <rect x="172" y="118" width="50" height="6" fill="#111827" />
            {/* Steaming coffee mug */}
            <rect
              x="278"
              y="82"
              width="34"
              height="40"
              rx="4"
              fill="#f4f1ea"
              stroke="#111827"
              strokeWidth="2.6"
            />
            <path
              d="M312 90 C324 90, 324 112, 312 112"
              fill="none"
              stroke="#111827"
              strokeWidth="2.6"
            />
            <path
              d="M288 74 Q284 62 290 54 M298 74 Q304 62 298 52 M306 76 Q302 66 308 58"
              fill="none"
              stroke="#111827"
              strokeWidth="1.8"
            />
          </g>
        );

      case 'solar_siesta_surplus':
        return (
          <g>
            {/* Sunny Iberian afternoon woodcut sky */}
            <rect x="8" y="8" width="344" height="106" fill={`url(#${pSky})`} />
            {/* Cheerful radiant sun */}
            <circle
              cx="66"
              cy="46"
              r="24"
              fill="#f4f1ea"
              stroke="#111827"
              strokeWidth="2.4"
            />
            <circle cx="66" cy="46" r="18" fill={`url(#${pDots})`} />
            <circle cx="59" cy="43" r="2" fill="#111827" />
            <circle cx="73" cy="43" r="2" fill="#111827" />
            <path d="M58 51 Q66 57 74 51" fill="none" stroke="#111827" strokeWidth="2" />
            {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => {
              const rad = (deg * Math.PI) / 180;
              return (
                <line
                  key={deg}
                  x1={66 + Math.cos(rad) * 27}
                  y1={46 + Math.sin(rad) * 27}
                  x2={66 + Math.cos(rad) * 38}
                  y2={46 + Math.sin(rad) * 38}
                  stroke="#111827"
                  strokeWidth="2"
                />
              );
            })}
            {/* Shuttered town window with rolled-down persiana */}
            <rect
              x="278"
              y="20"
              width="58"
              height="68"
              fill="#e6e0d2"
              stroke="#111827"
              strokeWidth="2.2"
            />
            {[28, 36, 44, 52, 60, 68, 76].map((y) => (
              <line
                key={y}
                x1="282"
                y1={y}
                x2="332"
                y2={y}
                stroke="#111827"
                strokeWidth="1.6"
              />
            ))}
            {/* Ground terrace */}
            <rect
              x="8"
              y="114"
              width="344"
              height="38"
              fill={`url(#${pCross})`}
              stroke="#111827"
              strokeWidth="2"
            />
            {/* Two reclining solar panels napping under sombreros */}
            {[
              { x: 108, y: 74 },
              { x: 196, y: 78 },
            ].map((panel, idx) => (
              <g key={idx}>
                <polygon
                  points={`${panel.x},${panel.y + 42} ${panel.x + 16},${panel.y} ${panel.x + 76},${panel.y} ${panel.x + 62},${panel.y + 42}`}
                  fill="#1f2937"
                  stroke="#111827"
                  strokeWidth="2.4"
                />
                <path
                  d={`M${panel.x + 12} ${panel.y + 14} H${panel.x + 71} M${panel.x + 6} ${panel.y + 28} H${panel.x + 66} M${panel.x + 36} ${panel.y} L${panel.x + 22} ${panel.y + 42} M${panel.x + 56} ${panel.y} L${panel.x + 42} ${panel.y + 42}`}
                  stroke="#f4f1ea"
                  strokeWidth="1.4"
                />
                {/* Sombrero resting on top edge */}
                <ellipse
                  cx={panel.x + 44}
                  cy={panel.y - 2}
                  rx="24"
                  ry="6"
                  fill="#f4f1ea"
                  stroke="#111827"
                  strokeWidth="2"
                />
                <path
                  d={`M${panel.x + 32} ${panel.y - 4} Q${panel.x + 44} ${panel.y - 22} ${panel.x + 56} ${panel.y - 4} Z`}
                  fill="#e6e0d2"
                  stroke="#111827"
                  strokeWidth="2"
                />
              </g>
            ))}
            {/* Floating Zzz snooze typography & plunging kW tag */}
            <text
              x="160"
              y="46"
              fontSize="14"
              fontWeight="900"
              fontFamily="Georgia, serif"
              fill="#111827"
            >
              Z z z
            </text>
            <g transform="translate(22, 102)">
              <rect x="0" y="0" width="76" height="28" rx="3" fill="#f4f1ea" stroke="#111827" strokeWidth="2.2" />
              <text
                x="38"
                y="18"
                textAnchor="middle"
                fontSize="12"
                fontWeight="900"
                fontFamily="monospace"
                fill="#111827"
              >
                kW -45% ↓
              </text>
            </g>
          </g>
        );

      case 'gpu_scalper_crash':
        return (
          <g>
            <rect x="8" y="8" width="344" height="110" fill={`url(#${pSky})`} />
            {/* Flea-market striped awning */}
            <path
              d="M18 16 H256 L248 40 Q232 48 216 40 Q200 48 184 40 Q168 48 152 40 Q136 48 120 40 Q104 48 88 40 Q72 48 56 40 Q40 48 24 40 Z"
              fill={`url(#${pHatch})`}
              stroke="#111827"
              strokeWidth="2.2"
            />
            {/* Market pavement */}
            <rect
              x="8"
              y="118"
              width="344"
              height="34"
              fill={`url(#${pCross})`}
              stroke="#111827"
              strokeWidth="2"
            />
            {/* Mountain of stacked GPU retail boxes */}
            {[
              { x: 26, y: 90, w: 68, h: 28, label: 'GPU 9090' },
              { x: 98, y: 90, w: 68, h: 28, label: 'GPU 9090' },
              { x: 170, y: 90, w: 68, h: 28, label: 'GPU 9090' },
              { x: 58, y: 62, w: 72, h: 28, label: 'OC EDITION' },
              { x: 136, y: 62, w: 72, h: 28, label: 'SIN ABRIR' },
            ].map((box, idx) => (
              <g key={idx}>
                <rect
                  x={box.x}
                  y={box.y}
                  width={box.w}
                  height={box.h}
                  rx="2"
                  fill={idx % 2 === 0 ? '#f4f1ea' : '#e6e0d2'}
                  stroke="#111827"
                  strokeWidth="2.2"
                />
                <circle
                  cx={box.x + 12}
                  cy={box.y + 14}
                  r="6"
                  fill="#1f2937"
                  stroke="#111827"
                  strokeWidth="1.4"
                />
                <text
                  x={box.x + 42}
                  y={box.y + 18}
                  textAnchor="middle"
                  fontSize="8.5"
                  fontWeight="900"
                  fontFamily="monospace"
                  fill="#111827"
                >
                  {box.label}
                </text>
              </g>
            ))}
            {/* Crashing resale price chart on right */}
            <rect
              x="256"
              y="26"
              width="86"
              height="68"
              fill="#f4f1ea"
              stroke="#111827"
              strokeWidth="2.2"
            />
            <polyline
              points="264,40 282,36 296,52 312,48 326,82 336,86"
              fill="none"
              stroke="#111827"
              strokeWidth="2.6"
            />
            <polygon points="338,88 327,86 335,77" fill="#111827" />
            {/* "TODO A SALDO -22%" cardboard placard */}
            <g transform="translate(244, 102) rotate(-4)">
              <rect
                x="0"
                y="0"
                width="102"
                height="34"
                fill="#111827"
                stroke="#111827"
                strokeWidth="2"
              />
              <text
                x="51"
                y="15"
                textAnchor="middle"
                fontSize="9.5"
                fontWeight="900"
                fontFamily="monospace"
                fill="#f4f1ea"
              >
                TODO A SALDO
              </text>
              <text
                x="51"
                y="28"
                textAnchor="middle"
                fontSize="12"
                fontWeight="900"
                fontFamily="monospace"
                fill="#f4f1ea"
              >
                -22% HW
              </text>
            </g>
          </g>
        );

      case 'silicon_tariff_war':
        return (
          <g>
            <rect x="8" y="8" width="344" height="106" fill={`url(#${pDots})`} />
            {/* Stacked detained shipping crates in background */}
            <rect x="20" y="34" width="66" height="78" fill={`url(#${pHatch})`} stroke="#111827" strokeWidth="2.2" />
            <line x1="20" y1="34" x2="86" y2="112" stroke="#111827" strokeWidth="1.6" />
            <line x1="86" y1="34" x2="20" y2="112" stroke="#111827" strokeWidth="1.6" />
            <rect x="274" y="34" width="66" height="78" fill={`url(#${pHatch})`} stroke="#111827" strokeWidth="2.2" />
            <line x1="274" y1="34" x2="340" y2="112" stroke="#111827" strokeWidth="1.6" />
            <line x1="340" y1="34" x2="274" y2="112" stroke="#111827" strokeWidth="1.6" />
            {/* Customs inspection desk */}
            <rect
              x="8"
              y="114"
              width="344"
              height="38"
              fill={`url(#${pCross})`}
              stroke="#111827"
              strokeWidth="2"
            />
            <rect x="92" y="96" width="176" height="22" fill="#e6e0d2" stroke="#111827" strokeWidth="2.2" />
            {/* Two diplomats with top hats facing each other */}
            {[
              { cx: 120, dir: 1 },
              { cx: 240, dir: -1 },
            ].map((dip, idx) => (
              <g key={idx}>
                <circle cx={dip.cx} cy="68" r="14" fill="#f4f1ea" stroke="#111827" strokeWidth="2.2" />
                {/* Top hat */}
                <rect x={dip.cx - 16} y="50" width="32" height="5" fill="#111827" />
                <rect x={dip.cx - 11} y="30" width="22" height="21" fill="#111827" />
                {/* Stern eye + frown */}
                <circle cx={dip.cx + dip.dir * 5} cy="66" r="2" fill="#111827" />
                <line
                  x1={dip.cx + dip.dir * 1}
                  y1="74"
                  x2={dip.cx + dip.dir * 9}
                  y2="75"
                  stroke="#111827"
                  strokeWidth="1.8"
                />
                {/* Coat shoulders */}
                <path
                  d={`M${dip.cx - 18} 96 C${dip.cx - 16} 82, ${dip.cx + 16} 82, ${dip.cx + 18} 96 Z`}
                  fill="#1f2937"
                  stroke="#111827"
                  strokeWidth="2"
                />
              </g>
            ))}
            {/* Magnifying glass inspecting a tiny HDMI cable */}
            <path
              d="M152 104 C168 98, 192 110, 208 104"
              fill="none"
              stroke="#111827"
              strokeWidth="3.2"
            />
            <rect x="144" y="100" width="10" height="8" fill="#111827" />
            <rect x="206" y="100" width="10" height="8" fill="#111827" />
            <circle cx="180" cy="82" r="16" fill="#f4f1ea" stroke="#111827" strokeWidth="2.6" />
            <text
              x="180"
              y="86"
              textAnchor="middle"
              fontSize="9"
              fontWeight="900"
              fontFamily="monospace"
              fill="#111827"
            >
              HDMI
            </text>
            <line x1="191" y1="94" x2="203" y2="108" stroke="#111827" strokeWidth="3.6" />
            {/* Official Customs Stamp */}
            <g transform="translate(132, 16) rotate(-4)">
              <rect x="0" y="0" width="96" height="24" fill="#f4f1ea" stroke="#111827" strokeWidth="2.2" strokeDasharray="4 2" />
              <text
                x="48"
                y="16"
                textAnchor="middle"
                fontSize="11"
                fontWeight="900"
                fontFamily="monospace"
                fill="#111827"
              >
                ARANCEL +20%
              </text>
            </g>
          </g>
        );

      case 'black_friday_hype':
        return (
          <g>
            <rect x="8" y="8" width="344" height="114" fill={`url(#${pSky})`} />
            <rect
              x="8"
              y="122"
              width="344"
              height="30"
              fill={`url(#${pCross})`}
              stroke="#111827"
              strokeWidth="2"
            />
            {/* Overloaded smoking home router in center */}
            <rect
              x="126"
              y="98"
              width="108"
              height="26"
              rx="4"
              fill="#1f2937"
              stroke="#111827"
              strokeWidth="2.4"
            />
            {/* Router antennas */}
            <line x1="142" y1="98" x2="130" y2="66" stroke="#111827" strokeWidth="3.2" strokeLinecap="round" />
            <line x1="218" y1="98" x2="230" y2="66" stroke="#111827" strokeWidth="3.2" strokeLinecap="round" />
            {/* Blinking router dots */}
            {[144, 158, 172, 186, 200, 214].map((x) => (
              <circle key={x} cx={x} cy="111" r="3" fill="#f4f1ea" />
            ))}
            {/* Smoke puffs rising from router */}
            <path
              d="M162 92 C152 78, 168 68, 178 76 C188 64, 206 74, 198 92"
              fill="#f4f1ea"
              stroke="#111827"
              strokeWidth="2"
            />
            {/* Flying smart air-fryers & express boxes with Wi-Fi waves */}
            {[
              { x: 34, y: 34, w: 46, h: 36, tag: 'WIFI' },
              { x: 274, y: 30, w: 50, h: 38, tag: 'SMART' },
              { x: 56, y: 80, w: 38, h: 30, tag: 'BOX' },
              { x: 266, y: 80, w: 40, h: 30, tag: 'BOX' },
            ].map((pkg, idx) => (
              <g key={idx}>
                <rect
                  x={pkg.x}
                  y={pkg.y}
                  width={pkg.w}
                  height={pkg.h}
                  rx="4"
                  fill="#e6e0d2"
                  stroke="#111827"
                  strokeWidth="2.2"
                />
                <text
                  x={pkg.x + pkg.w / 2}
                  y={pkg.y + pkg.h / 2 + 4}
                  textAnchor="middle"
                  fontSize="9"
                  fontWeight="900"
                  fontFamily="monospace"
                  fill="#111827"
                >
                  {pkg.tag}
                </text>
              </g>
            ))}
            {/* Heavy surge arrows converging into router */}
            <path
              d="M84 52 L124 78 M270 52 L236 78"
              stroke="#111827"
              strokeWidth="2.2"
              strokeDasharray="5 3"
            />
            {/* Top Black Friday banner */}
            <rect x="110" y="16" width="140" height="30" rx="3" fill="#111827" />
            <text
              x="180"
              y="29"
              textAnchor="middle"
              fontSize="10"
              fontWeight="900"
              fontFamily="monospace"
              fill="#f4f1ea"
            >
              BLACK FRIDAY
            </text>
            <text
              x="180"
              y="42"
              textAnchor="middle"
              fontSize="9.5"
              fontWeight="900"
              fontFamily="monospace"
              fill="#f4f1ea"
            >
              +25% RPS · +65% LUZ
            </text>
          </g>
        );
    }
  };

  return (
    <figure className={`news-engraving-figure ${className ?? ''}`}>
      <svg
        viewBox="0 0 360 160"
        className="news-engraving-svg"
        role="img"
        aria-label={caption}
        data-illustration={illustrationKey}
      >
        <EngravingDefs ids={ids} />

        {/* Aged newsprint plate background */}
        <rect x="0" y="0" width="360" height="160" fill="#f4f1ea" />

        {/* Scene artwork */}
        {renderScene()}

        {/* Classic double woodcut ink frame */}
        <rect
          x="3"
          y="3"
          width="354"
          height="154"
          fill="none"
          stroke="#111827"
          strokeWidth="2.4"
        />
        <rect
          x="8"
          y="8"
          width="344"
          height="144"
          fill="none"
          stroke="#111827"
          strokeWidth="1.2"
        />
      </svg>
      <figcaption className="news-engraving-caption">{caption}</figcaption>
    </figure>
  );
}
