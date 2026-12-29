import './pixelLogo.css';

export interface DevOpsPixelLogoProps {
  readonly size?: 'hero' | 'compact';
  readonly headingLevel?: 'h1' | 'div';
  readonly className?: string;
}

/**
 * Iconic pixel-art `devops Tycoon` circuit-board plaque (Decision D3).
 * Reserved exclusively for AuthGate, Pause/Profile menu, and Era transitions.
 */
export function DevOpsPixelLogo({
  size = 'hero',
  headingLevel = 'div',
  className,
}: DevOpsPixelLogoProps) {
  const rootClass = [
    'dt-pixel-logo',
    size === 'compact' ? 'dt-pixel-logo-compact' : 'dt-pixel-logo-hero',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  const wordmark = (
    <>
      <span className="dt-pixel-logo-top">devops</span>
      <span className="dt-pixel-logo-bottom">Tycoon</span>
    </>
  );

  return (
    <div
      className={rootClass}
      data-testid="devops-pixel-logo"
      data-logo-size={size}
    >
      <svg
        className="dt-pixel-logo-circuit"
        viewBox="0 0 120 48"
        preserveAspectRatio="none"
        shapeRendering="crispEdges"
        aria-hidden="true"
      >
        {/* Subtle PCB grid */}
        <rect x="0" y="12" width="120" height="1" fill="#1e3854" />
        <rect x="0" y="24" width="120" height="1" fill="#1e3854" />
        <rect x="0" y="36" width="120" height="1" fill="#1e3854" />
        <rect x="20" y="0" width="1" height="48" fill="#1e3854" />
        <rect x="60" y="0" width="1" height="48" fill="#1e3854" />
        <rect x="100" y="0" width="1" height="48" fill="#1e3854" />

        {/* Top-left cyan traces */}
        <rect x="4" y="6" width="16" height="1" fill="#38bdf8" opacity="0.65" />
        <rect x="19" y="6" width="1" height="8" fill="#38bdf8" opacity="0.65" />
        <rect x="8" y="14" width="12" height="1" fill="#5b88b0" opacity="0.7" />
        <rect x="3" y="5" width="3" height="3" fill="#38bdf8" />
        <rect x="7" y="13" width="3" height="3" fill="#7dd3fc" opacity="0.7" />

        {/* Left copper trace */}
        <rect x="0" y="28" width="12" height="1" fill="#f97316" opacity="0.65" />
        <rect x="11" y="28" width="1" height="12" fill="#f97316" opacity="0.65" />
        <rect x="10" y="39" width="3" height="3" fill="#fbbf24" opacity="0.75" />

        {/* Bottom-left slate traces */}
        <rect x="24" y="42" width="18" height="1" fill="#698eb2" opacity="0.6" />
        <rect x="23" y="41" width="3" height="3" fill="#698eb2" />

        {/* Top-right slate & amber traces */}
        <rect x="96" y="5" width="20" height="1" fill="#f97316" opacity="0.65" />
        <rect x="96" y="5" width="1" height="10" fill="#f97316" opacity="0.65" />
        <rect x="114" y="4" width="3" height="3" fill="#fbbf24" opacity="0.8" />
        <rect x="104" y="16" width="16" height="1" fill="#38bdf8" opacity="0.6" />
        <rect x="103" y="15" width="3" height="3" fill="#38bdf8" opacity="0.8" />

        {/* Bottom-right cyan traces */}
        <rect x="98" y="32" width="22" height="1" fill="#38bdf8" opacity="0.65" />
        <rect x="98" y="32" width="1" height="10" fill="#38bdf8" opacity="0.65" />
        <rect x="82" y="41" width="17" height="1" fill="#38bdf8" opacity="0.6" />
        <rect x="80" y="40" width="3" height="3" fill="#7dd3fc" opacity="0.8" />
        <rect x="109" y="38" width="3" height="3" fill="#5b88b0" />
      </svg>

      {headingLevel === 'h1' ? (
        <h1 className="dt-pixel-logo-wordmark" aria-label="DevOps Tycoon">
          {wordmark}
        </h1>
      ) : (
        <div className="dt-pixel-logo-wordmark" aria-label="DevOps Tycoon">
          {wordmark}
        </div>
      )}
    </div>
  );
}
