// The Credwyn logo: a heavy C ring (radius 17, 11 thick, opened at 44°) with a teal square at its opening, beside the
// "credwyn" wordmark whose full stop is the same square. Navy and teal; on dark grounds the ring turns white.

const ARC = "M44.23 20.19 A17 17 0 1 0 44.23 43.81";

export function LogoMark({ size = 28, ring = "var(--indigo)", square = "var(--palm)", title }:
  { size?: number; ring?: string; square?: string; title?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role={title ? "img" : undefined}
      aria-label={title} aria-hidden={title ? undefined : true} focusable="false">
      <path d={ARC} fill="none" stroke={ring} strokeWidth={11} />
      <rect x={41} y={28} width={8} height={8} rx={1.5} fill={square} />
    </svg>
  );
}

export function Logo({ size = 26, dark = false }: { size?: number; dark?: boolean }) {
  return (
    <span className={`logo${dark ? " logo-dark" : ""}`} style={{ fontSize: size * 0.82 }}>
      <LogoMark size={size} ring={dark ? "var(--on-dark)" : "var(--indigo)"} />
      <span className="logo-word">credwyn<span className="logo-dot" aria-hidden="true" /></span>
    </span>
  );
}
