"use client";
import { useRef } from "react";

/** Pure CSS 3D scene: three layered "documents" and floating proof chips that tilt with the mouse. No WebGL, no dependencies. */
export default function Hero3D() {
  const ref = useRef<HTMLDivElement>(null);
  const move = (e: React.MouseEvent) => {
    const el = ref.current; if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty("--ry", `${((e.clientX - r.left) / r.width - 0.5) * 24}deg`);
    el.style.setProperty("--rx", `${-((e.clientY - r.top) / r.height - 0.5) * 18}deg`);
  };
  const reset = () => { ref.current?.style.setProperty("--ry", "0deg"); ref.current?.style.setProperty("--rx", "0deg"); };

  return (
    <div className="scene flex h-full w-full items-center justify-center" onMouseMove={move} onMouseLeave={reset} aria-hidden>
      <div ref={ref} className="stage">
        <div className="card3d card-back p-6">
          <div className="line w-1/2" /><div className="line mt-4 w-full" /><div className="line mt-3 w-5/6" /><div className="line mt-3 w-2/3" />
        </div>
        <div className="card3d card-mid p-6">
          <div className="line w-2/5" />
          <div className="mt-5 grid grid-cols-3 gap-2 text-[10px] text-slate-300/80">
            {["Plan", "Fee", "Seats", "Starter", "$19", "3", "Business", "$249", "50"].map((c, i) => <div key={i} className={`rounded bg-white/10 px-2 py-1.5 ${i < 3 ? "font-semibold text-accent" : ""} ${i === 7 ? "!bg-accent/30 text-white" : ""}`}>{c}</div>)}
          </div>
          <div className="line mt-5 w-full" /><div className="line hl mt-3 w-4/5" /><div className="line mt-3 w-3/5" />
        </div>
        <div className="card3d card-front p-4 text-[13px] leading-snug">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-mute">Answer</p>
          <p className="mt-1 font-medium">The Business plan costs <span className="rounded bg-amber px-1 text-bg">249 USD</span> per month.</p>
          <p className="mt-2 rounded-lg border-l-4 border-amber bg-amber/10 px-2 py-1.5 text-[12px] text-fg">“Business | 249 USD | 50 | 5 USD”</p>
        </div>
        <span className="chip3d chip-a">✓ quote verified</span>
        <span className="chip3d chip-b">p.2 · v2 live</span>
        <span className="chip3d chip-c">private to you</span>
      </div>
    </div>);
}
