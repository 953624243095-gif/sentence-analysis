export function LogoMark({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="sai-gold-grad" x1="4" y1="3" x2="28" y2="29" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F8E6A0" />
          <stop offset="48%" stopColor="#D4AF37" />
          <stop offset="100%" stopColor="#8C6508" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="28" height="28" rx="7" className="fill-[#14120E] dark:fill-[#0F0E0B]" stroke="url(#sai-gold-grad)" strokeWidth="1.5" />
      <path
        d="M16 7L23.5 16L16 25L8.5 16L16 7Z"
        stroke="url(#sai-gold-grad)"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path
        d="M16 7V25M8.5 16H23.5"
        stroke="url(#sai-gold-grad)"
        strokeWidth="1.1"
        strokeOpacity="0.65"
      />
      <circle cx="16" cy="16" r="2.2" fill="url(#sai-gold-grad)" />
    </svg>
  );
}
