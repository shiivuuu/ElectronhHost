export function BrandLogo({ size = 36 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="eh-orbit-1" x1="6" y1="32" x2="58" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#48F0D2" />
          <stop offset="50%" stopColor="#38BDF8" />
          <stop offset="100%" stopColor="#2563EB" />
        </linearGradient>
        <linearGradient id="eh-orbit-2" x1="16" y1="8" x2="48" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="55%" stopColor="#818CF8" />
          <stop offset="100%" stopColor="#6366F1" />
        </linearGradient>
        <linearGradient id="eh-orbit-3" x1="48" y1="8" x2="16" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F472B6" />
          <stop offset="55%" stopColor="#C084FC" />
          <stop offset="100%" stopColor="#6366F1" />
        </linearGradient>
        <linearGradient id="eh-core" x1="20" y1="20" x2="44" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#60A5FA" />
          <stop offset="100%" stopColor="#4F46E5" />
        </linearGradient>
      </defs>

      <rect x="2" y="2" width="60" height="60" rx="16" fill="#0B1120" />

      <ellipse
        cx="32"
        cy="32"
        rx="24"
        ry="9.5"
        stroke="url(#eh-orbit-1)"
        strokeWidth="2.4"
      />
      <ellipse
        cx="32"
        cy="32"
        rx="24"
        ry="9.5"
        transform="rotate(58 32 32)"
        stroke="url(#eh-orbit-2)"
        strokeWidth="2.4"
      />
      <ellipse
        cx="32"
        cy="32"
        rx="24"
        ry="9.5"
        transform="rotate(-58 32 32)"
        stroke="url(#eh-orbit-3)"
        strokeWidth="2.4"
      />

      <circle cx="19.5" cy="24.5" r="2.6" fill="#4DC3FF" />
      <circle cx="44" cy="23.5" r="2.6" fill="#F472B6" />
      <circle cx="53.5" cy="34.5" r="2.6" fill="#48F0B4" />

      <circle cx="32" cy="32" r="10.5" fill="url(#eh-core)" />
      <path
        d="M29.2 26.8C29.2 25.95 30.15 25.45 30.88 25.9L38.3 30.6C38.98 31.02 38.98 32 38.3 32.42L30.88 37.12C30.15 37.57 29.2 37.07 29.2 36.22V26.8Z"
        fill="#FFFFFF"
      />
    </svg>
  );
}
