'use client';

export function BrandLogo({ size = 24 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      {/* Left leaf (Original) */}
      <path
        d="M3.5 6.5C3.5 5.39543 4.39543 4.5 5.5 4.5H11.5C12.8807 4.5 14 5.61929 14 7V23.5C14 22.3954 13.1046 21.5 12 21.5H5.5C4.39543 21.5 3.5 20.6046 3.5 19.5V6.5Z"
        fill="var(--bg-surface)"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinejoin="round"
      />
      {/* Right leaf (Translated — subtly tinted) */}
      <path
        d="M24.5 6.5C24.5 5.39543 23.6046 4.5 22.5 4.5H16.5C15.1193 4.5 14 5.61929 14 7V23.5C14 22.3954 14.8954 21.5 16 21.5H22.5C23.6046 21.5 24.5 20.6046 24.5 19.5V6.5Z"
        fill="var(--accent-soft)"
        stroke="var(--accent)"
        strokeWidth="1.65"
        strokeLinejoin="round"
      />
      {/* Left leaf text lines */}
      <path
        d="M6.75 9.5H11.25M6.75 12.75H11.25M6.75 16H9.75"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
        opacity="0.65"
      />
      {/* Right leaf text lines */}
      <path
        d="M16.75 9.5H21.25M16.75 12.75H21.25M16.75 16H20"
        stroke="var(--accent)"
        strokeWidth="1.35"
        strokeLinecap="round"
      />
    </svg>
  );
}
