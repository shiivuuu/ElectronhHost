export function BrandLogo({ size = 32 }: { size?: number }) {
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
        <linearGradient id="ehv-hex-stroke" x1="10" y1="8" x2="54" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="50%" stopColor="#A855F7" />
          <stop offset="100%" stopColor="#FB923C" />
        </linearGradient>
        <linearGradient id="ehv-hex-fill" x1="12" y1="6" x2="52" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#162238" />
          <stop offset="100%" stopColor="#0C1322" />
        </linearGradient>
      </defs>

      <path
        d="M32 4L56 18V46L32 60L8 46V18L32 4Z"
        fill="url(#ehv-hex-fill)"
        stroke="url(#ehv-hex-stroke)"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      <ellipse cx="32" cy="32" rx="18" ry="7.5" transform="rotate(-24 32 32)" stroke="url(#ehv-hex-stroke)" strokeWidth="1.8" />
      <ellipse cx="32" cy="32" rx="18" ry="7.5" transform="rotate(34 32 32)" stroke="url(#ehv-hex-stroke)" strokeWidth="1.8" />
      <ellipse cx="32" cy="32" rx="18" ry="7.5" transform="rotate(90 32 32)" stroke="url(#ehv-hex-stroke)" strokeWidth="1.8" />

      <circle cx="17" cy="28" r="2.1" fill="#38BDF8" />
      <circle cx="44" cy="22" r="2.1" fill="#A855F7" />
      <circle cx="46" cy="40" r="2.1" fill="#FB923C" />
      <circle cx="32" cy="49" r="2.1" fill="#F59E0B" />

      <circle cx="32" cy="32" r="2" fill="#E0F2FE" />
      <path d="M27.8 28.5C26.2 30.3 26.2 33.7 27.8 35.5" stroke="#38BDF8" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M36.2 28.5C37.8 30.3 37.8 33.7 36.2 35.5" stroke="#FB923C" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}
