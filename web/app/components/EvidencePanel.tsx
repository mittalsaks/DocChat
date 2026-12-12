"use client";
import { Doc, Trace } from "../lib/api";
import { Donut, Funnel, Gauge, Scatter } from "./Viz";

const OUTCOME: Record<Trace["outcome"], { text: string; cls: string }> = {
  answered: { text: "Answered and verified", cls: "bg-jade/15 text-jade" },
  no_match: { text: "Nothing close enough", cls: "bg-amber/15 text-amber" },
  model_declined: { text: "Not clearly in your files", cls: "bg-amber/15 text-amber" },
  unverified: { text: "Withheld: quotes not found", cls: "bg-rose/15 text-rose" },
  unreadable: { text: "Withheld: unreadable reply", cls: "bg-rose/15 text-rose" },
};

const Card = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="rounded-2xl border border-line bg-panel p-4"><h3 className="mb-3 text-sm font-semibold">{title}</h3>{children}</section>);

export default function EvidencePanel({ docs, trace }: { docs: Doc[]; trace: Trace | null }) {
  const live = docs.filter(d => d.status === "active");
  const parts = live.map(d => ({ label: d.name, value: d.chunks }));
  const passages = parts.reduce((a, p) => a + p.value, 0), pages = live.reduce((a, d) => a + d.pages, 0);
  const okQ = trace?.quotes.filter(q => q.ok).length ?? 0, nQ = trace?.quotes.length ?? 0;
  const used = trace?.retrieved.filter(c => c.cited).length ?? 0;

  return (
    <aside className="flex min-h-0 flex-col gap-4 overflow-y-auto">
      <Card title="Your library">
        {live.length === 0
          ? <p className="text-sm text-mute">Upload a document and its passages will show up here.</p>
          : <><Donut parts={parts} center={String(live.length)} sub={live.length === 1 ? "document" : "documents"} />
              <p className="mt-3 text-xs text-mute">{pages} pages cut into {passages} searchable passages. Only the live version of each document is searched.</p></>}
      </Card>

      <Card title="Last question">
        {!trace
          ? <p className="text-sm text-mute">Ask something. This panel shows how the answer was found: what was searched, what survived, and whether the quotes check out.</p>
          : <div className="space-y-5">
              <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-medium ${OUTCOME[trace.outcome].cls}`}>{OUTCOME[trace.outcome].text}</span>
              {nQ > 0 && <Gauge value={okQ / nQ} label="Quotes verified" sub={`${okQ} of ${nQ} found word for word in your file`} color={okQ === nQ ? "#34d399" : "#fbbf24"} />}
              <Funnel steps={[
                { label: "Passages searched", value: trace.retrieved.length, color: "#8ea2ff" },
                { label: "Quotes proposed", value: nQ, color: "#fbbf24" },
                { label: "Quotes verified", value: okQ, color: "#34d399" },
                { label: "Passages used", value: used, color: "#22d3ee" }]} />
              {trace.retrieved.length > 0 && (
                <div>
                  <p className="mb-1 text-xs font-medium">Where the passages landed</p>
                  <Scatter points={trace.retrieved.map(c => ({ x: c.vecSim ?? 0, y: c.score, cited: c.cited, kw: c.kwHit, label: `${c.document} v${c.version}, ${/\.pdf$/i.test(c.document) ? "p." : "§"}${c.page}` }))} />
                  <p className="mt-1 flex flex-wrap gap-x-3 text-[11px] text-mute">
                    <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-jade" />used in answer</span>
                    <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-accent" />keyword match</span>
                    <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-[#5b6896]" />meaning only</span>
                  </p>
                </div>)}
            </div>}
      </Card>
    </aside>);
}
