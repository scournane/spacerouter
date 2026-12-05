// The SpaceRouter mark: a medical cross between two pairs of signal arcs. Drawn in currentColor.
export function LogoMark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" aria-hidden className={className}>
      <path
        d="M11.15 8H12.85a0.75 0.75 0 0 1 0.75 0.75V10.4H15.25a0.75 0.75 0 0 1 0.75 0.75V12.85a0.75 0.75 0 0 1 -0.75 0.75H13.6V15.25a0.75 0.75 0 0 1 -0.75 0.75H11.15a0.75 0.75 0 0 1 -0.75 -0.75V13.6H8.75a0.75 0.75 0 0 1 -0.75 -0.75V11.15a0.75 0.75 0 0 1 0.75 -0.75H10.4V8.75a0.75 0.75 0 0 1 0.75 -0.75Z"
        fill="currentColor"
      />
      <path
        d="M16.98 7.82A6.5 6.5 0 0 1 16.98 16.18M7.02 16.18A6.5 6.5 0 0 1 7.02 7.82M19.66 5.57A10 10 0 0 1 19.66 18.43M4.34 18.43A10 10 0 0 1 4.34 5.57"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  )
}

// Mark plus the SpaceRouter name, for the top-left corner.
export function Logo({ size = 26, className }: { size?: number; className?: string }) {
  return (
    <span className={className ? `inline-flex items-center gap-2.5 ${className}` : 'inline-flex items-center gap-2.5'}>
      <LogoMark size={size} />
      <span className="font-semibold tracking-[-0.02em]">SpaceRouter</span>
    </span>
  )
}
