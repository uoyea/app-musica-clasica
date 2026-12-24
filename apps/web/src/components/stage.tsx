/** Escenario y butacas en semicírculo: el motivo del logo, como adorno. */
const ROWS = [64, 94, 124, 154, 184, 214, 244, 274, 304, 334, 364, 394];

export function Stage({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 520 300" aria-hidden="true" className={`text-gold ${className}`}>
      <path d="M220 0A40 40 0 0 0 300 0Z" fill="currentColor" />
      <g fill="none" stroke="currentColor" strokeLinecap="round">
        {ROWS.map((radius, index) => (
          <path
            key={radius}
            d={`M${260 - radius} 0A${radius} ${radius} 0 0 0 ${260 + radius} 0`}
            strokeWidth={index % 2 === 0 ? 3 : 1.4}
            strokeOpacity={Math.max(1 - index * 0.14, 0.15)}
          />
        ))}
      </g>
    </svg>
  );
}
