"use client";
import { useState } from "react";
import { Trace, TraceQuote, where } from "../lib/api";

const WHY: Record<Trace["outcome"], string> = {
  answered: "",
  no_match: "Nothing in your documents was close enough to this question, so no answer was attempted.",
  model_declined: "Passages were found, but the model judged that none of them clearly answers the question, so it said so instead of guessing.",
  unverified: "The model proposed an answer, but none of its quotes could be found in your documents. The answer was withheld.",
  unreadable: "The model's reply could not be read reliably, so no answer was shown.",
};

function Step({ n, label, value, delay }: { n: number; label: string; value: string; delay: number }) {
  return (
    <div className="anim-fade-up flex-1 rounded-lg border border-line bg-panel px-3 py-2" style={{ animationDelay: `${delay}ms` }}>
      <p className="text-[10px] font-semibold uppercase tracking-wider text-mute">Step {n}</p>
      <p className="text-sm font-semibold">{value}</p><p className="text-[11px] text-mute">{label}</p>
    </div>);
}

/** Shows the stored passage with the verified quote highlighted, so "verified" is something you can see, not take on trust. */
function Passage({ q }: { q: TraceQuote }) {
  const t = q.passage;
  if (!q.ok || q.start === undefined || q.end === undefined) return <p className="text-xs text-mute">{t.slice(0, 220)}{t.length > 220 ? "…" : ""}</p>;
  const from = Math.max(0, q.start - 110), to = Math.min(t.length, q.end + 110);
  return (
    <p className="text-xs leading-relaxed text-fg">
      {from > 0 && "…"}{t.slice(from, q.start)}<mark className="rounded bg-amber px-0.5 text-fg">{t.slice(q.start, q.end)}</mark>{t.slice(q.end, to)}{to < t.length && "…"}
    </p>);
}

export default function TracePanel({ trace }: { trace: Trace }) {
  const [all, setAll] = useState(false);
  const rows = all ? trace.retrieved : trace.retrieved.slice(0, 5);
  const used = trace.retrieved.filter(c => c.cited).length;
  const okQ = trace.quotes.filter(q => q.ok).length;
  return (
    <details className="group rounded-xl border border-line bg-panel text-sm">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-xs font-medium text-fg hover:bg-raised">
        <span>How this {trace.outcome === "answered" ? "answer" : "result"} was found</span>
        <span className="flex items-center gap-2 text-mute">
          {trace.retrieved.length > 0 && <span>{trace.retrieved.length} searched</span>}
          {trace.quotes.length > 0 && <span className={okQ === trace.quotes.length ? "text-jade" : "text-amber"}>{okQ}/{trace.quotes.length} quotes verified</span>}
          <span className="transition group-open:rotate-180" aria-hidden>▾</span>
        </span>
      </summary>
      <div className="space-y-4 border-t border-line p-3">
        {WHY[trace.outcome] && <p className="rounded-lg bg-amber/10 px-3 py-2 text-xs text-amber">{WHY[trace.outcome]}</p>}

        <div className="flex gap-2">
          <Step n={1} delay={0} value={`${trace.retrieved.length} passages`} label="found in your documents" />
          <Step n={2} delay={120} value={`${trace.quotes.length} quote${trace.quotes.length === 1 ? "" : "s"}`} label="proposed by the model" />
          <Step n={3} delay={240} value={`${okQ} verified`} label="matched your stored text" />
        </div>

        {trace.retrieved.length > 0 && (
          <div>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-mute">Passages searched, best first</p>
            <ul className="space-y-1.5">
              {rows.map((c, i) => (
                <li key={c.id} className={`rounded-lg border px-2.5 py-1.5 ${c.cited ? "border-jade bg-jade/10" : "border-line bg-panel"}`}>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="min-w-0 truncate font-medium">{c.cited && <span className="mr-1 text-jade">✓</span>}{c.document} v{c.version} · {where(c.document, c.page)}{c.section ? ` · ${c.section}` : ""}</span>
                    <span className="shrink-0 text-[10px] text-mute">
                      {c.vecSim !== null && <span title="Similarity of meaning (cosine)">meaning {c.vecSim.toFixed(2)}</span>}
                      {c.kwHit && <span className="ml-2 rounded bg-line px-1" title="Shared exact keywords">keywords ✓</span>}
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-line" aria-label={`relevance ${Math.round(c.score * 100)}%`}>
                    <div className={`bar h-full rounded-full ${c.cited ? "bg-jade" : "bg-mute/60"}`} style={{ width: `${Math.max(4, c.score * 100)}%`, animationDelay: `${i * 60}ms` }} />
                  </div>
                  <p className="mt-1 truncate text-[11px] text-mute">{c.snippet}</p>
                </li>))}
            </ul>
            {trace.retrieved.length > 5 && <button onClick={() => setAll(a => !a)} className="mt-2 text-xs font-medium text-jade underline">{all ? "Show fewer" : `Show all ${trace.retrieved.length}`}</button>}
          </div>)}

        {trace.quotes.length > 0 && (
          <div>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-mute">Quote check: model vs. your document</p>
            <div className="space-y-2">
              {trace.quotes.map((q, i) => (
                <div key={i} className="anim-fade-up grid gap-2 sm:grid-cols-2" style={{ animationDelay: `${i * 140}ms` }}>
                  <div className="rounded-lg border border-line bg-panel p-2.5">
                    <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-mute">The model quoted</p>
                    <p className="text-xs italic text-fg">“{q.quote}”</p>
                  </div>
                  <div className={`rounded-lg border p-2.5 ${q.ok ? "border-jade/40 bg-jade/10" : "border-rose/50 bg-rose/10"}`}>
                    <p className={`mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider ${q.ok ? "text-jade" : "text-rose"}`}>
                      <span className="anim-pop inline-block" style={{ animationDelay: `${300 + i * 140}ms` }}>{q.ok ? "✓ Found in" : "✗ Not found in"}</span> {q.document} · {where(q.document, q.page)}
                    </p>
                    <Passage q={q} />
                  </div>
                </div>))}
            </div>
          </div>)}
      </div>
    </details>);
}
