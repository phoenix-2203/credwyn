// Pieces of the editorial landing page (P40) that need no data: the passport security print and section heads.
import type { ReactNode } from "react";

/** A hypotrochoid: the curve a passport's guilloche security print is made of. */
function rose(R: number, r: number, d: number, turns: number): string {
  const steps = turns * 720;
  let p = "";
  for (let i = 0; i <= steps; i++) {
    const t = (i * Math.PI) / 360;
    const x = (R - r) * Math.cos(t) + d * Math.cos(((R - r) / r) * t);
    const y = (R - r) * Math.sin(t) - d * Math.sin(((R - r) / r) * t);
    p += `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return p;
}
const ROSES = [rose(420, 120, 190, 6), rose(330, 77, 150, 7), rose(250, 55, 105, 11)];

/** The hero's background: three layered rosettes in fine teal line, like the security print on a passport page. */
export function Guilloche({ className = "" }: { className?: string }) {
  return (
    <svg className={`guilloche ${className}`} viewBox="-550 -550 1100 1100" aria-hidden="true" focusable="false">
      {ROSES.map((d, i) => <path key={i} d={d} fill="none" strokeWidth={[0.8, 0.7, 0.6][i]} />)}
    </svg>
  );
}

/** A numbered section head: § 01 and a label in a narrow ruled column, the headline beside it. */
export function SectionHead({ n, label, id, children, sub }: { n: number; label: string; id: string; children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="ed-head">
      <p className="ed-num"><b>§ {String(n).padStart(2, "0")}</b>{label}</p>
      <div>
        <h2 id={id}>{children}</h2>
        {sub && <p className="ed-sub">{sub}</p>}
      </div>
    </div>
  );
}
