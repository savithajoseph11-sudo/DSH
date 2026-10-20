import type { IconProps } from '@deepseek-ai/dsh-client-ui-primitives'

/**
 * Dedicated Agent Status Monitor glyph.
 * Renders an activity pulse / heartbeat line with live indicator.
 */
export function StatusMonitorIcon({ size = 16, className }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      className={className}
      viewBox="0 0 16 16"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {/* Activity pulse path */}
      <path
        d="M1.5 8.5H4.25L6 4.75L8.5 12.25L10.5 6.75L12 8.5H14.5"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Live status dot */}
      <circle cx="12" cy="3.5" r="1.5" fill="currentColor" />
    </svg>
  )
}

/**
 * 36px Artwork icon matching the plugin's package icon.svg for plugin manager lists.
 */
export function StatusMonitorArtwork({ size = 36, className }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      className={className}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <circle cx="18" cy="18" r="14" fill="url(#statusMonGrad)" fillOpacity="0.85" />
      <path
        d="M8 18H13L16 11L20 25L23 18H28"
        stroke="#FFFFFF"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="28" cy="18" r="2.2" fill="#22C55E" stroke="#FFFFFF" strokeWidth="1.2" />
      <defs>
        <linearGradient id="statusMonGrad" x1="18" y1="4" x2="18" y2="32" gradientUnits="userSpaceOnUse">
          <stop stopColor="#3B82F6" />
          <stop offset="1" stopColor="#1D4ED8" />
        </linearGradient>
      </defs>
    </svg>
  )
}
