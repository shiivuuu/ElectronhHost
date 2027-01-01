import { useId } from 'react';

interface BrandLogoProps {
  size?: number;
  theme?: 'light' | 'dark';
}

export function BrandLogo({ size = 38, theme = 'dark' }: BrandLogoProps) {
  const rawId = useId();
  const uid = rawId.replace(/:/g, '');
  const isLight = theme === 'light';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      style={{
        display: 'block',
        flexShrink: 0,
        transition: 'transform 0.25s cubic-bezier(0.22, 1, 0.36, 1)',
      }}
    >
      <defs>
        <linearGradient id={`tile-${uid}`} x1="8" y1="4" x2="56" y2="60" gradientUnits="userSpaceOnUse">
          {isLight ? (
            <>
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="55%" stopColor="#F5F3FF" />
              <stop offset="100%" stopColor="#FDF4F5" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#262530" />
              <stop offset="55%" stopColor="#18181F" />
              <stop offset="100%" stopColor="#111116" />
            </>
          )}
        </linearGradient>

        <linearGradient id={`tile-rim-${uid}`} x1="12" y1="4" x2="52" y2="60" gradientUnits="userSpaceOnUse">
          {isLight ? (
            <>
              <stop offset="0%" stopColor="rgba(255,255,255,0.95)" />
              <stop offset="100%" stopColor="rgba(167,139,250,0.22)" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="rgba(255,255,255,0.22)" />
              <stop offset="100%" stopColor="rgba(255,255,255,0.04)" />
            </>
          )}
        </linearGradient>

        <radialGradient id={`glow-${uid}`} cx="50%" cy="54%" r="44%">
          <stop offset="0%" stopColor="#FDE68A" stopOpacity={isLight ? '0.85' : '0.9'} />
          <stop offset="45%" stopColor="#FDBA74" stopOpacity={isLight ? '0.45' : '0.42'} />
          <stop offset="100%" stopColor="#A78BFA" stopOpacity="0" />
        </radialGradient>

        <linearGradient id={`left-glass-${uid}`} x1="11" y1="15" x2="31" y2="47" gradientUnits="userSpaceOnUse">
          {isLight ? (
            <>
              <stop offset="0%" stopColor="#C4B5FD" stopOpacity="0.48" />
              <stop offset="65%" stopColor="#818CF8" stopOpacity="0.72" />
              <stop offset="100%" stopColor="#6366F1" stopOpacity="0.82" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#A78BFA" stopOpacity="0.22" />
              <stop offset="65%" stopColor="#6366F1" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#4F46E5" stopOpacity="0.42" />
            </>
          )}
        </linearGradient>

        <linearGradient id={`right-glass-${uid}`} x1="53" y1="19" x2="33" y2="49" gradientUnits="userSpaceOnUse">
          {isLight ? (
            <>
              <stop offset="0%" stopColor="#C4B5FD" stopOpacity="0.52" />
              <stop offset="65%" stopColor="#818CF8" stopOpacity="0.74" />
              <stop offset="100%" stopColor="#6366F1" stopOpacity="0.82" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#A78BFA" stopOpacity="0.24" />
              <stop offset="65%" stopColor="#6366F1" stopOpacity="0.36" />
              <stop offset="100%" stopColor="#4F46E5" stopOpacity="0.44" />
            </>
          )}
        </linearGradient>

        <linearGradient id={`left-stroke-${uid}`} x1="11" y1="15" x2="31" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={isLight ? '#A5B4FC' : '#C4B5FD'} />
          <stop offset="55%" stopColor="#818CF8" />
          <stop offset="100%" stopColor="#FDBA74" />
        </linearGradient>

        <linearGradient id={`right-stroke-${uid}`} x1="53" y1="19" x2="32" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={isLight ? '#A5B4FC' : '#C4B5FD'} />
          <stop offset="55%" stopColor="#818CF8" />
          <stop offset="100%" stopColor="#FDBA74" />
        </linearGradient>

        <linearGradient id={`wave-${uid}`} x1="13" y1="33" x2="51" y2="33" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FB923C" stopOpacity="0.1" />
          <stop offset="30%" stopColor="#FDBA74" stopOpacity="0.85" />
          <stop offset="50%" stopColor="#FFFBEB" stopOpacity="1" />
          <stop offset="72%" stopColor="#FDBA74" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#FB923C" stopOpacity="0.1" />
        </linearGradient>

        <filter id={`blur-${uid}`} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="3.2" />
        </filter>

        <clipPath id={`clip-panels-${uid}`}>
          <path d="M12 18.8C12 16.4 13.9 14.9 16.2 15.5L28.5 19.1C30.1 19.6 31.2 21 31.2 22.7V40.8C31.2 42.6 29.9 44.1 28.1 44.4L16.2 46.8C13.9 47.3 12 45.6 12 43.2V18.8Z" />
          <path d="M52 22.4C52 20.1 50.1 18.6 47.8 19.2L35.5 22.8C33.9 23.3 32.8 24.7 32.8 26.4V42.4C32.8 44.2 34.1 45.7 35.9 46L47.8 48.2C50.1 48.7 52 47 52 44.6V22.4Z" />
        </clipPath>
      </defs>

      {/* Squircle Base */}
      <rect
        x="3"
        y="3"
        width="58"
        height="58"
        rx="15"
        fill={`url(#tile-${uid})`}
        stroke={`url(#tile-rim-${uid})`}
        strokeWidth="1.2"
      />

      {/* Ambient Warm Bridge Glow */}
      <circle cx="32" cy="34" r="16" fill={`url(#glow-${uid})`} filter={`url(#blur-${uid})`} />

      {/* 3D Extruded Outer Edges */}
      <path
        d="M11 19.2C11 16.6 13.2 14.9 15.7 15.6L28.2 19.2C29.8 19.7 30.8 21.1 30.8 22.8V40.8C30.8 42.6 29.5 44.1 27.8 44.5L15.7 46.9C13.2 47.4 11 45.7 11 43.1V19.2Z"
        fill={isLight ? 'rgba(99,102,241,0.32)' : 'rgba(129,140,248,0.22)'}
      />
      <path
        d="M53 22.8C53 20.2 50.8 18.5 48.3 19.2L35.8 22.8C34.2 23.3 33.2 24.7 33.2 26.4V42.4C33.2 44.2 34.5 45.7 36.2 46.1L48.3 48.3C50.8 48.8 53 47.1 53 44.5V22.8Z"
        fill={isLight ? 'rgba(99,102,241,0.32)' : 'rgba(129,140,248,0.22)'}
      />

      {/* Left Glass Panel */}
      <path
        d="M12.2 18.8C12.2 16.4 14.1 14.9 16.4 15.5L28.5 19.1C30.1 19.6 31.2 21 31.2 22.7V40.8C31.2 42.6 29.9 44.1 28.1 44.4L16.4 46.8C14.1 47.3 12.2 45.6 12.2 43.2V18.8Z"
        fill={`url(#left-glass-${uid})`}
        stroke={`url(#left-stroke-${uid})`}
        strokeWidth="1.2"
      />

      {/* Right Glass Panel */}
      <path
        d="M51.8 22.4C51.8 20.1 49.9 18.6 47.6 19.2L35.5 22.8C33.9 23.3 32.8 24.7 32.8 26.4V42.4C32.8 44.2 34.1 45.7 35.9 46L47.6 48.2C49.9 48.7 51.8 47 51.8 44.6V22.4Z"
        fill={`url(#right-glass-${uid})`}
        stroke={`url(#right-stroke-${uid})`}
        strokeWidth="1.2"
      />

      {/* Connecting Golden-Peach Light Wave (clipped inside panels + bridge) */}
      <g clipPath={`url(#clip-panels-${uid})`}>
        <path
          d="M11 32.8C18 28.4 25 29.6 32 33.2C39 36.8 46 37.5 53 33.4V39.2C46 42.2 39 40.4 32 36.4C25 32.4 18 32.6 11 37.8V32.8Z"
          fill={`url(#wave-${uid})`}
        />
      </g>

      {/* Bright Center Bridge Core */}
      <ellipse
        cx="32"
        cy="34.2"
        rx="4.2"
        ry="2.2"
        fill="#FFFBEB"
        opacity="0.92"
        filter={`url(#blur-${uid})`}
      />
      <path
        d="M27.5 31.8C30 32.4 34 34.2 36.5 35.6"
        stroke="#FFFBEB"
        strokeWidth="1.8"
        strokeLinecap="round"
        opacity="0.95"
      />
    </svg>
  );
}
