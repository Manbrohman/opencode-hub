interface BrandMarkProps {
  size?: number
  className?: string
}

// Delegation Hub mark (master: docs/images/logo.svg) — amber orchestrator ring
// with the five subagent satellites in their graph colours. Brand colours are
// fixed so the mark looks identical across theme presets.
export default function BrandMark({ size = 24, className }: BrandMarkProps): React.JSX.Element {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={className}
      style={{ display: 'block', flexShrink: 0 }}
      aria-hidden="true"
      focusable="false"
    >
      <g stroke="#34445c" strokeWidth="2.6" strokeLinecap="round">
        <line x1="32" y1="32" x2="32" y2="10" />
        <line x1="32" y1="32" x2="52.9" y2="25.2" />
        <line x1="32" y1="32" x2="44.9" y2="49.8" />
        <line x1="32" y1="32" x2="19.1" y2="49.8" />
        <line x1="32" y1="32" x2="11.1" y2="25.2" />
      </g>
      <circle cx="32" cy="32" r="11" fill="#f5a623" />
      <circle cx="32" cy="32" r="4.5" fill="#0a0e14" />
      <circle cx="32" cy="10" r="5" fill="#3b82f6" />
      <circle cx="52.9" cy="25.2" r="5" fill="#8b5cf6" />
      <circle cx="44.9" cy="49.8" r="5" fill="#ec4899" />
      <circle cx="19.1" cy="49.8" r="5" fill="#14b8a6" />
      <circle cx="11.1" cy="25.2" r="5" fill="#22c55e" />
    </svg>
  )
}
