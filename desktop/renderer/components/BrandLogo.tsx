export function BrandLogo({ size = 38 }: { size?: number }) {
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
        <linearGradient id="eh-hex-stroke" x1="10" y1="8" x2="54" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="50%" stopColor="#A855F7" />
          <stop offset="100%" stopColor="#FB923C" />
        </linearGradient>
        <linearGradient id="eh-hex-fill" x1="12" y1="6" x2="52" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#162238" />
          <stop offset="100%" stopColor="#0C1322" />
        </linearGradient>
        <linearGradient id="eh-wave" x1="22" y1="32" x2="42" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="50%" stopColor="#C084FC" />
          <stop offset="100%" stopColor="#FB923C" />
        </linearGradient>
      </defs>

      <path
        d="M32 4L56 18V46L32 60L8 46V18L32 4Z"
        fill="url(#eh-hex-fill)"
        stroke="url(#eh-hex-stroke)"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      <path
        d="M32 9.5L51.2 20.6V43.4L32 54.5L12.8 43.4V20.6L32 9.5Z"
        stroke="rgba(255,255,255,0.12)"
        strokeWidth="1"
        strokeLinejoin="round"
      />

      <ellipse
        cx="32"
        cy="32"
        rx="18"
        ry="7.5"
        transform="rotate(-24 32 32)"
        stroke="url(#eh-hex-stroke)"
        strokeWidth="1.8"
        strokeOpacity="0.9"
      />
      <ellipse
        cx="32"
        cy="32"
        rx="18"
        ry="7.5"
        transform="rotate(34 32 32)"
        stroke="url(#eh-hex-stroke)"
        strokeWidth="1.8"
        strokeOpacity="0.9"
      />
      <ellipse
        cx="32"
        cy="32"
        rx="18"
        ry="7.5"
        transform="rotate(90 32 32)"
        stroke="url(#eh-hex-stroke)"
        strokeWidth="1.8"
        strokeOpacity="0.9"
      />

      <circle cx="17" cy="28" r="2.1" fill="#38BDF8" />
      <circle cx="44" cy="22" r="2.1" fill="#A855F7" />
      <circle cx="46" cy="40" r="2.1" fill="#FB923C" />
      <circle cx="32" cy="49" r="2.1" fill="#F59E0B" />

      <circle cx="32" cy="32" r="2" fill="#E0F2FE" />
      <path
        d="M27.8 28.5C26.2 30.3 26.2 33.7 27.8 35.5"
        stroke="#38BDF8"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <path
        d="M25.2 26.5C22.8 29.3 22.8 34.7 25.2 37.5"
        stroke="#38BDF8"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeOpacity="0.8"
      />
      <path
        d="M36.2 28.5C37.8 30.3 37.8 33.7 36.2 35.5"
        stroke="#FB923C"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <path
        d="M38.8 26.5C41.2 29.3 41.2 34.7 38.8 37.5"
        stroke="#FB923C"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeOpacity="0.8"
      />
    </svg>
  );
}
