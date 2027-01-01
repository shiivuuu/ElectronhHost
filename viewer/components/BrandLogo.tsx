import { useId } from 'react';

interface BrandLogoProps {
  size?: number;
  theme?: 'light' | 'dark';
}

export function BrandLogo({ size = 32, theme = 'light' }: BrandLogoProps) {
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
      style={{ display: 'block', flexShrink: 0 }}
    >
      <defs>
        <linearGradient id={`vtile-${uid}`} x1="8" y1="4" x2="56" y2="60" gradientUnits="userSpaceOnUse">
          {isLight ? (
            <>
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="55%" stopColor="#F5F3FF" />
              <stop offset="100%" stopColor="#FDF4F5" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#262530" />
              <stop offset="100%" stopColor="#111116" />
            </>
          )}
        </linearGradient>
        <linearGradient id={`vleft-${uid}`} x1="11" y1="15" x2="31" y2="47" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#C4B5FD" stopOpacity={isLight ? '0.48' : '0.22'} />
          <stop offset="100%" stopColor="#6366F1" stopOpacity={isLight ? '0.82' : '0.42'} />
        </linearGradient>
        <linearGradient id={`vright-${uid}`} x1="53" y1="19" x2="33" y2="49" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#C4B5FD" stopOpacity={isLight ? '0.52' : '0.24'} />
          <stop offset="100%" stopColor="#6366F1" stopOpacity={isLight ? '0.82' : '0.44'} />
        </linearGradient>
        <linearGradient id={`vwave-${uid}`} x1="13" y1="33" x2="51" y2="33" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FB923C" stopOpacity="0.1" />
          <stop offset="50%" stopColor="#FFFBEB" stopOpacity="1" />
          <stop offset="100%" stopColor="#FB923C" stopOpacity="0.1" />
        </linearGradient>
      </defs>

      <rect
        x="3"
        y="3"
        width="58"
        height="58"
        rx="15"
        fill={`url(#vtile-${uid})`}
        stroke={isLight ? 'rgba(167,139,250,0.28)' : 'rgba(255,255,255,0.16)'}
        strokeWidth="1.2"
      />
      <path
        d="M12.2 18.8C12.2 16.4 14.1 14.9 16.4 15.5L28.5 19.1C30.1 19.6 31.2 21 31.2 22.7V40.8C31.2 42.6 29.9 44.1 28.1 44.4L16.4 46.8C14.1 47.3 12.2 45.6 12.2 43.2V18.8Z"
        fill={`url(#vleft-${uid})`}
        stroke="#818CF8"
        strokeWidth="1.2"
      />
      <path
        d="M51.8 22.4C51.8 20.1 49.9 18.6 47.6 19.2L35.5 22.8C33.9 23.3 32.8 24.7 32.8 26.4V42.4C32.8 44.2 34.1 45.7 35.9 46L47.6 48.2C49.9 48.7 51.8 47 51.8 44.6V22.4Z"
        fill={`url(#vright-${uid})`}
        stroke="#818CF8"
        strokeWidth="1.2"
      />
      <path
        d="M12.5 32.8C19 28.8 25.5 29.8 32 33.2C38.5 36.6 45 37.2 51.5 33.4V38.8C45 41.8 38.5 40.2 32 36.4C25.5 32.6 19 32.8 12.5 37.4V32.8Z"
        fill={`url(#vwave-${uid})`}
      />
    </svg>
  );
}
