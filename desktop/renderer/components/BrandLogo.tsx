export function BrandLogo({ size = 34 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="eh-bg" x1="4" y1="2" x2="36" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="55%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#4F46E5" />
        </linearGradient>
        <linearGradient id="eh-glass" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="rgba(255,255,255,0.45)" />
          <stop offset="100%" stopColor="rgba(255,255,255,0.05)" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="36" height="36" rx="11" fill="url(#eh-bg)" />
      <rect
        x="2.5"
        y="2.5"
        width="35"
        height="35"
        rx="10.5"
        stroke="url(#eh-glass)"
        strokeWidth="1"
      />
      <rect
        x="9"
        y="12"
        width="22"
        height="15"
        rx="3.5"
        stroke="white"
        strokeWidth="2"
        fill="rgba(255,255,255,0.12)"
      />
      <path
        d="M15 30.5H25"
        stroke="white"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M15.5 21.5C17.5 19.2 22.5 19.2 24.5 21.5"
        stroke="white"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <circle cx="20" cy="23.5" r="1.4" fill="white" />
    </svg>
  );
}
