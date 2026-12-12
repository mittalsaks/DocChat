"use client";
// Dependency-free SVG charts. Every number shown comes from the request's own trace (nothing is stored).

export const PALETTE = ["#8ea2ff", "#34d399", "#fbbf24", "#fb7185", "#22d3ee", "#c084fc", "#f97316", "#a3e635"];

/** Ring gauge, 0..1. */
export function Gauge({ value, label, sub, color = "#34d399" }: { value: number; label: string; sub: string; color?: string }) {
  const r = 38, c = 2 * Math.PI * r, v = Math.max(0, Math.min(1, value));
  return (
    <div className="flex items-center gap-4">
      <svg width="96" height="96" viewBox="0 0 96 96" role="img" aria-label={`${label}: ${Math.round(v * 100)}%`}>
        <circle cx="48" cy="48" r={r} fill="none" stroke="#273360" strokeWidth="9" />
        <circle cx="48" cy="48" r={r} fill="none" stroke={color} strokeWidth="9" strokeLinecap="round" transform="rotate(-90 48 48)"
          strokeDasharray={c} strokeDashoffset={c * (1 - v)} style={{ transition: "stroke-dashoffset .9s cubic-bezier(.2,.7,.2,1)" }} />
        <text x="48" y="53" textAnchor="middle" fontSize="20" fontWeight="600" fill="#e8ecf8">{Math.round(v * 100)}%</text>
      </svg>
      <div><p className="text-sm font-semibold">{label}</p><p className="text-xs text-mute">{sub}</p></div>
    </div>);
}

/** Donut: share of passages per document. */
export function Donut({ parts, center, sub }: { parts: { label: string; value: number }[]; center: string; sub: string }) {
  const total = parts.reduce((a, p) => a + p.value, 0) || 1, r = 42, c = 2 * Math.PI * r;
  let acc = 0;
  return (
    <div className="flex items-center gap-4">
      <svg width="112" height="112" viewBox="0 0 112 112" role="img" aria-label="Passages per document">
        <circle cx="56" cy="56" r={r} fill="none" stroke="#273360" strokeWidth="14" />
        {parts.map((p, i) => {
          const len = (p.value / total) * c, start = acc; acc += len;
          return <circle key={i} cx="56" cy="56" r={r} fill="none" stroke={PALETTE[i % PALETTE.length]} strokeWidth="14"
            strokeDasharray={`${Math.max(len - 2, 0)} ${c}`} strokeDashoffset={-start} transform="rotate(-90 56 56)"><title>{p.label}: {p.value} passages</title></circle>;
        })}
        <text x="56" y="56" textAnchor="middle" fontSize="20" fontWeight="600" fill="#e8ecf8">{center}</text>
        <text x="56" y="72" textAnchor="middle" fontSize="9" fill="#8f9bbd">{sub}</text>
      </svg>
      <ul className="min-w-0 flex-1 space-y-1 text-xs">
        {parts.slice(0, 6).map((p, i) => (
          <li key={i} className="flex items-center gap-2"><span className="h-2 w-2 shrink-0 rounded-sm" style={{ background: PALETTE[i % PALETTE.length] }} />
            <span className="truncate" title={p.label}>{p.label}</span><span className="ml-auto text-mute">{p.value}</span></li>))}
      </ul>
    </div>);
}

/** Funnel: how many candidates survive each stage. */
export function Funnel({ steps }: { steps: { label: string; value: number; color: string }[] }) {
  const max = Math.max(1, ...steps.map(s => s.value));
  return (
    <ul className="space-y-2">
      {steps.map((s, i) => (
        <li key={i}>
          <div className="mb-0.5 flex justify-between text-xs"><span className="text-mute">{s.label}</span><span className="font-semibold">{s.value}</span></div>
          <div className="h-2.5 overflow-hidden rounded-full bg-line"><div className="bar h-full rounded-full" style={{ width: `${Math.max(s.value ? 3 : 0, (s.value / max) * 100)}%`, background: s.color, animationDelay: `${i * 120}ms` }} /></div>
        </li>))}
    </ul>);
}

/** Scatter: meaning similarity (x) vs. fused relevance (y). Bigger ring = used in the answer. */
export function Scatter({ points }: { points: { x: number; y: number; cited: boolean; kw: boolean; label: string }[] }) {
  const W = 300, H = 170, L = 30, B = 24, T = 8, R = 8;
  const xs = points.map(p => p.x), lo = Math.max(0, Math.min(...xs) - 0.05), hi = Math.min(1, Math.max(...xs) + 0.05);
  const sx = (v: number) => L + ((v - lo) / Math.max(hi - lo, 0.01)) * (W - L - R), sy = (v: number) => T + (1 - v) * (H - T - B);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Passages by meaning similarity and relevance">
      {[0, 0.5, 1].map(v => <g key={v}><line x1={L} x2={W - R} y1={sy(v)} y2={sy(v)} stroke="#273360" strokeDasharray="3 4" /><text x={L - 6} y={sy(v) + 3} textAnchor="end" fontSize="9" fill="#8f9bbd">{v}</text></g>)}
      <text x={(L + W - R) / 2} y={H - 4} textAnchor="middle" fontSize="9" fill="#8f9bbd">meaning similarity {lo.toFixed(2)} to {hi.toFixed(2)}</text>
      <text x="8" y={H / 2} fontSize="9" fill="#8f9bbd" transform={`rotate(-90 8 ${H / 2})`} textAnchor="middle">relevance</text>
      {points.map((p, i) => (
        <g key={i} className="anim-pop" style={{ animationDelay: `${i * 40}ms`, transformOrigin: `${sx(p.x)}px ${sy(p.y)}px` }}>
          {p.cited && <circle cx={sx(p.x)} cy={sy(p.y)} r="9" fill="none" stroke="#34d399" strokeWidth="1.5" />}
          <circle cx={sx(p.x)} cy={sy(p.y)} r={p.cited ? 5 : 4} fill={p.cited ? "#34d399" : p.kw ? "#8ea2ff" : "#5b6896"}><title>{p.label}{p.cited ? " (used in answer)" : ""}</title></circle>
        </g>))}
    </svg>);
}
