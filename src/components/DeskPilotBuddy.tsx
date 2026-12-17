import React from 'react';

export type BuddyState = 'idle' | 'listening' | 'thinking' | 'working' | 'paused' | 'error' | 'done';

interface DeskPilotBuddyProps {
  state?: BuddyState;
  size?: number;
  dashed?: boolean;
  className?: string;
}

const PALETTE: Record<BuddyState, { top: string; bottom: string; glow: string }> = {
  idle: { top: '#FF734F', bottom: '#F04523', glow: 'rgba(255, 92, 53, 0.34)' },
  listening: { top: '#FF734F', bottom: '#F04523', glow: 'rgba(255, 92, 53, 0.46)' },
  thinking: { top: '#FF7C5A', bottom: '#F04927', glow: 'rgba(255, 110, 74, 0.44)' },
  working: { top: '#FF734F', bottom: '#EC4221', glow: 'rgba(255, 92, 53, 0.50)' },
  paused: { top: '#FBBF24', bottom: '#D97706', glow: 'rgba(245, 158, 11, 0.45)' },
  error: { top: '#FB7185', bottom: '#E11D48', glow: 'rgba(225, 29, 72, 0.45)' },
  done: { top: '#FF734F', bottom: '#F04523', glow: 'rgba(255, 92, 53, 0.40)' },
};

const DELTA_OUTER_PATH = 'M13 10.5 L54.5 32 L13 53.5 L23.5 32 Z';
const DELTA_INNER_DART = 'M25.5 22 L42 32 L25.5 42 L30 32 Z';

export const DeskPilotBuddy: React.FC<DeskPilotBuddyProps> = ({
  state = 'idle',
  size = 44,
  dashed = false,
  className = '',
}) => {
  const palette = PALETTE[state];
  const uid = React.useId().replace(/:/g, '');
  const showInnerDart = state === 'idle' || state === 'listening' || state === 'thinking' || state === 'working';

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
          <linearGradient id={`dp-grad-${uid}`} x1="12" y1="10" x2="54" y2="54" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={palette.top} />
            <stop offset="100%" stopColor={palette.bottom} />
          </linearGradient>
          <clipPath id={`dp-clip-${uid}`}>
            <path d={DELTA_OUTER_PATH} />
          </clipPath>
        </defs>

        {dashed ? (
          <g>
            <path
              d={DELTA_OUTER_PATH}
              fill="rgba(255, 92, 53, 0.10)"
              stroke="#FF5A36"
              strokeWidth="2.4"
              strokeDasharray="5 4"
              strokeLinejoin="round"
            />
            <path
              d={DELTA_INNER_DART}
              fill="rgba(255, 92, 53, 0.18)"
              stroke="#FF5A36"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
          </g>
        ) : (
          <g>
            <path
              d={DELTA_OUTER_PATH}
              fill={`url(#dp-grad-${uid})`}
              stroke="#FFFFFF"
              strokeWidth="2.4"
              strokeLinejoin="round"
            />

            {showInnerDart && (
              <path
                d={DELTA_INNER_DART}
                fill="#FFFFFF"
                strokeLinejoin="round"
              />
            )}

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
                <rect x="26.5" y="25.5" width="3.8" height="13" rx="1.5" />
                <rect x="32.5" y="25.5" width="3.8" height="13" rx="1.5" />
              </g>
            )}

            {state === 'error' && (
              <g fill="#FFFFFF">
                <rect x="29.5" y="24" width="3.8" height="10.2" rx="1.9" />
                <circle cx="31.4" cy="38.5" r="2.2" />
              </g>
            )}

            {state === 'done' && (
              <path
                d="M25.5 32.5 L30 37 L39.5 27"
                stroke="#FFFFFF"
                strokeWidth="3.5"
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
