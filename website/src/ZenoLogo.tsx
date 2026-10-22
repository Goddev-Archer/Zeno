import React from 'react';

export interface ZenoLogoProps {
  size?: number | string;
  className?: string;
  withFrame?: boolean;
  withText?: boolean;
  colorMode?: 'brand' | 'monochrome' | 'oxide' | 'relay';
}

/**
 * Zeno Official Logo Component (Website)
 * Authentic geometric Z architecture with Oxide Orange hook & Relay Cyan triangle.
 * Supports Brand dual-tone, Monochrome, and optional Warm-White Squircle Plate.
 */
export const ZenoLogo: React.FC<ZenoLogoProps> = ({
  size = 32,
  className = '',
  withFrame = false,
  withText = false,
  colorMode = 'brand',
}) => {
  const oxideColor = colorMode === 'monochrome' ? 'currentColor' : 'var(--accent-oxide, #F97316)';
  const relayColor = colorMode === 'monochrome' ? 'currentColor' : 'var(--accent-relay, #38BDF8)';
  const strokeColor = colorMode === 'monochrome' 
    ? 'currentColor' 
    : colorMode === 'oxide' 
      ? 'var(--accent-oxide, #F97316)' 
      : colorMode === 'relay' 
        ? 'var(--accent-relay, #38BDF8)' 
        : 'var(--text-primary, #F4F4F6)';

  const primaryFill = colorMode === 'brand' ? oxideColor : colorMode === 'relay' ? relayColor : strokeColor;
  const secondaryFill = colorMode === 'brand' ? relayColor : colorMode === 'oxide' ? oxideColor : strokeColor;

  return (
    <div 
      className={`zeno-logo-container ${className}`} 
      style={{ display: 'inline-flex', alignItems: 'center', gap: '10px', verticalAlign: 'middle' }}
    >
      <svg
        viewBox="0 0 100 100"
        width={size}
        height={size}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        style={{ flexShrink: 0 }}
      >
        <defs>
          <linearGradient id="webWarmPlateGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor="#F2EDE4" />
          </linearGradient>
          <linearGradient id="webZHookGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={oxideColor} />
            <stop offset="100%" stopColor="#FB923C" />
          </linearGradient>
        </defs>

        {withFrame ? (
          <>
            {/* Warm white squircle plate */}
            <rect
              x="2"
              y="2"
              width="96"
              height="96"
              rx="24"
              ry="24"
              fill="url(#webWarmPlateGrad)"
              stroke="#DFD7C7"
              strokeWidth="1.8"
            />
            {/* Inner dark island badge */}
            <rect
              x="7"
              y="7"
              width="86"
              height="86"
              rx="20"
              ry="20"
              fill="var(--bg-elevated, #121217)"
              stroke="var(--border-island, #262633)"
              strokeWidth="2.2"
            />
            {/* Centered geometric mark inside framed badge */}
            <g transform="translate(23, 23) scale(0.54)">
              <path
                d="M 0 57.86 L 0 0 L 99.93 0 L 99.93 14.96 L 20.6 99.91 L 0.51 99.91 L 77.88 14.42 L 15.22 14.42 L 15.22 43.64 Z"
                fill={colorMode === 'brand' ? 'url(#webZHookGrad)' : primaryFill}
              />
              <path
                d="M 100 49.51 L 100 100 L 49.51 100 Z"
                fill={secondaryFill}
              />
            </g>
          </>
        ) : (
          /* Clean standalone mark with slight margin */
          <g transform="translate(6, 6) scale(0.88)">
            <path
              d="M 0 57.86 L 0 0 L 99.93 0 L 99.93 14.96 L 20.6 99.91 L 0.51 99.91 L 77.88 14.42 L 15.22 14.42 L 15.22 43.64 Z"
              fill={colorMode === 'brand' ? 'url(#webZHookGrad)' : primaryFill}
            />
            <path
              d="M 100 49.51 L 100 100 L 49.51 100 Z"
              fill={secondaryFill}
            />
          </g>
        )}
      </svg>

      {withText && (
        <span 
          style={{ 
            fontFamily: 'var(--font-mono, "JetBrains Mono", monospace)', 
            fontWeight: 800, 
            letterSpacing: '0.15em',
            fontSize: typeof size === 'number' ? `${size * 0.55}px` : '18px',
            color: 'var(--text-primary, #F4F4F6)',
            textTransform: 'uppercase',
            lineHeight: 1
          }}
        >
          Zeno
        </span>
      )}
    </div>
  );
};

export default ZenoLogo;
