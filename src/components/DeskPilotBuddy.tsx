import React from 'react';

export type BuddyState = 'idle' | 'listening' | 'thinking' | 'working' | 'paused' | 'error' | 'done';

interface DeskPilotBuddyProps {
  state?: BuddyState;
  size?: number;
  dashed?: boolean;
  className?: string;
}

const PALETTE: Record<BuddyState, { top: string; bottom: string; glow: string }> = {
  idle: { top: '#FF704D', bottom: '#F24726', glow: 'rgba(255, 92, 53, 0.32)' },
  listening: { top: '#FF704D', bottom: '#F24726', glow: 'rgba(255, 92, 53, 0.44)' },
  thinking: { top: '#FF7856', bottom: '#F04927', glow: 'rgba(255, 110, 74, 0.42)' },
  working: { top: '#FF704D', bottom: '#EE4423', glow: 'rgba(255, 92, 53, 0.48)' },
  paused: { top: '#FBBF24', bottom: '#D97706', glow: 'rgba(245, 158, 11, 0.45)' },
  error: { top: '#FB7185', bottom: '#E11D48', glow: 'rgba(225, 29, 72, 0.45)' },
  done: { top: '#FF704D', bottom: '#F24726', glow: 'rgba(255, 92, 53, 0.38)' },
};

export const DeskPilotBuddy: React.FC<DeskPilotBuddyProps> = ({
  state = 'idle',
  size = 44,
  dashed = false,
  className = '',
}) => {
  const palette = PALETTE[state];
  const uid = React.useId().replace(/:/g, '');

  return (
    <div
      className={`relative inline-flex items-center justify-center select-none ${
        state === 'error' ? 'animate-dp-shake' : ''
      } ${className}`}
      style={{ width: size, height: size }}
    >
      {state === 'listening' && !dashed && (
        <>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-full border-2 border-[#FF5A36]/55 animate-dp-ring"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-full border-2 border-[#FF5A36]/35 animate-dp-ring-delayed"
          />
        </>
      )}

      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        style={
          dashed
            ? undefined
            : { filter: `drop-shadow(0 6px 14px ${palette.glow})` }
        }
      >
        <defs>
          <linearGradient id={`dp-grad-${uid}`} x1="12" y1="10" x2="52" y2="56" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={palette.top} />
            <stop offset="100%" stopColor={palette.bottom} />
          </linearGradient>
          <clipPath id={`dp-clip-${uid}`}>
            <path d="M12 10 L46 21 C54 24 57 34 54 43 C51 52 41 57 31 54 C21 51 16 42 15 31 L12 10 Z" />
          </clipPath>
        </defs>

        {dashed ? (
          <path
            d="M12 10 L46 21 C54 24 57 34 54 43 C51 52 41 57 31 54 C21 51 16 42 15 31 L12 10 Z"
            fill="rgba(255, 92, 53, 0.10)"
            stroke="#FF5A36"
            strokeWidth="2.5"
            strokeDasharray="5 4"
            strokeLinejoin="round"
          />
        ) : (
          <g>
            <path
              d="M12 10 L46 21 C54 24 57 34 54 43 C51 52 41 57 31 54 C21 51 16 42 15 31 L12 10 Z"
              fill={`url(#dp-grad-${uid})`}
              stroke="#FFFFFF"
              strokeWidth="3.2"
              strokeLinejoin="round"
            />
            <ellipse
              cx="27"
              cy="28"
              rx="8"
              ry="4.2"
              transform="rotate(34 27 28)"
              fill="rgba(255,255,255,0.28)"
            />

            {state === 'thinking' && (
              <g clipPath={`url(#dp-clip-${uid})`}>
                <rect
                  x="0"
                  y="0"
                  width="22"
                  height="72"
                  fill="rgba(255,255,255,0.42)"
                  className="animate-dp-shimmer"
                />
              </g>
            )}

            {state === 'paused' && (
              <g fill="#FFFFFF">
                <rect x="30" y="30" width="4" height="13" rx="1.5" />
                <rect x="37" y="30" width="4" height="13" rx="1.5" />
              </g>
            )}

            {state === 'error' && (
              <g fill="#FFFFFF">
                <rect x="33.5" y="28" width="4" height="10.5" rx="2" />
                <circle cx="35.5" cy="43" r="2.3" />
              </g>
            )}

            {state === 'done' && (
              <path
                d="M28.5 36.5 L33.5 41.5 L42.5 31.5"
                stroke="#FFFFFF"
                strokeWidth="3.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
          </g>
        )}
      </svg>
    </div>
  );
};

export const DeskPilotLogoMark: React.FC<{ size?: number }> = ({ size = 22 }) => (
  <DeskPilotBuddy state="idle" size={size} />
);
