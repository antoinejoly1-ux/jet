/**
 * A trend as Mercury draws it: a fine accent line over a soft fill that fades
 * down, no gridlines. Server-safe SVG; it scales to its box.
 */
export function AreaChart({
  values,
  height = 120,
  label,
  className,
}: {
  values: number[];
  height?: number;
  /** What the curve shows, for screen readers. */
  label: string;
  className?: string;
}) {
  const w = 600;
  const pts = values.length > 1 ? values : [values[0] ?? 0, values[0] ?? 0];
  const max = Math.max(...pts);
  const min = Math.min(0, ...pts);
  const span = max - min || 1;
  const x = (i: number) => (i / (pts.length - 1)) * w;
  const y = (v: number) => 6 + (1 - (v - min) / span) * (height - 12);
  const line = pts.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const id = `ac-${label.replace(/[^a-z0-9]/gi, "").slice(0, 24)}`;
  return (
    <svg
      viewBox={`0 0 ${w} ${height}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={label}
      className={className}
      style={{ width: "100%", height }}
    >
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.16" />
          <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L${w},${height} L0,${height} Z`} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke="var(--accent)" strokeWidth="1.75" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
