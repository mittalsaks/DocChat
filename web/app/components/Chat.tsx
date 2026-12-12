"use client";
import { useEffect, useRef, useState } from "react";
import { api, ApiError, Cite, Doc, Msg, Trace, where } from "../lib/api";
import TracePanel from "./TracePanel";

const SUGGESTIONS = ["Summarise the key obligations in this document", "What are the fees or prices, and what do they depend on?", "What are the deadlines or notice periods?"];

/** Reveals the (already verified) answer word by word. The answer is complete before it is shown, so this is purely visual. */
function Typewriter({ text, onDone }: { text: string; onDone: () => void }) {
  const [n, setN] = useState(0);
  const words = text.split(/(\s+)/);
  const reduce = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  useEffect(() => {
    if (reduce) { setN(words.length); onDone(); return; }
    const t = setInterval(() => setN(k => { if (k + 2 >= words.length) { clearInterval(t); onDone(); return words.length; } return k + 2; }), 22);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  return <>{words.slice(0, n).join("")}</>;
}

function CiteChip({ c, i, active, onClick }: { c: Cite; i: number; active: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} aria-expanded={active}
      className={`rounded-full border px-2.5 py-1 text-xs transition ${active ? "border-amber bg-accent text-bg" : "border-line bg-panel hover:bg-raised"}`}>
      <span className="font-semibold">{i + 1}</span> {c.document} v{c.version} · {where(c.document, c.page)}
    </button>);
}

function Bot({ m }: { m: Extract<Msg, { role: "bot" }> }) {
  const [open, setOpen] = useState<number | null>(null);
  const [done, setDone] = useState(false);
  if (!m.answered) return (
    <div className="anim-fade-up max-w-[85%] rounded-2xl rounded-tl-sm border border-line bg-raised px-4 py-3 text-sm">
      <p className={m.error ? "text-rose" : "text-fg"}>{m.text}</p>
      {!m.error && <p className="mt-1 text-xs text-mute">Nothing in your current documents clearly says this. Try rephrasing, or upload the document that covers it.</p>}
      {m.trace && !m.error && <div className="mt-2"><TracePanel trace={m.trace} /></div>}
    </div>);
  return (
    <div className="anim-fade-up max-w-[85%] space-y-2">
      {m.rewritten && <p className="text-xs text-mute">Understood as: <i>{m.rewritten}</i></p>}
      <div className="rounded-2xl rounded-tl-sm border border-line bg-panel px-4 py-3 text-[15px] font-serif leading-relaxed shadow-sm whitespace-pre-wrap"><Typewriter text={m.text} onDone={() => setDone(true)} /></div>
      {done && <>{m.warnings.map((w, i) => <p key={i} role="note" className="rounded-lg border border-amber/40 bg-amber/10 px-3 py-2 text-xs text-amber">⚠ {w}</p>)}
      <div className="flex flex-wrap gap-1.5">{m.cites.map((c, i) => <CiteChip key={i} c={c} i={i} active={open === i} onClick={() => setOpen(open === i ? null : i)} />)}</div>
      {open !== null && m.cites[open] && (
        <blockquote className="rounded-lg border-l-4 border-amber bg-amber/10 px-3 py-2 text-sm">
          <p className="text-xs font-medium text-amber">{m.cites[open].document} · version {m.cites[open].version} · {where(m.cites[open].document, m.cites[open].page)}{m.cites[open].section ? ` · ${m.cites[open].section}` : ""}</p>
          <p className="mt-1 text-fg">“{m.cites[open].quote}”</p>
        </blockquote>)}
      {m.trace && <TracePanel trace={m.trace} />}</>}
    </div>);
}

export default function Chat({ docs, onUnauthed, onTrace }: { docs: Doc[]; onUnauthed: () => void; onTrace: (t: Trace | null) => void }) {
  const [msgs, setMsgs] = useState<Msg[]>([]); const [q, setQ] = useState(""); const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const hasDocs = docs.some(d => d.status === "active");
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs, busy]);

  const send = async (text = q) => {
    const question = text.trim(); if (!question || busy) return;
    const history = msgs.slice(-6).map(m => ({ role: m.role, text: m.text }));
    setQ(""); setBusy(true); setMsgs(m => [...m, { role: "user", text: question }]);
    try {
      const r = await api("/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question, history }) });
      setMsgs(m => [...m, { role: "bot", text: r.answer, answered: r.answered, cites: r.citations ?? [], warnings: r.warnings ?? [], rewritten: r.rewritten, trace: r.trace }]);
      onTrace(r.trace ?? null);
    } catch (e: any) {
      if (e instanceof ApiError && e.status === 401) return onUnauthed();
      setMsgs(m => [...m, { role: "bot", text: e.message, answered: false, cites: [], warnings: [], error: true }]);
    } finally { setBusy(false); }
  };

  return (
    <section className="flex h-[75vh] min-h-0 flex-col overflow-hidden rounded-2xl md:h-auto border border-line bg-panel shadow-sm">
      <div className="flex-1 space-y-4 overflow-y-auto bg-bg/60 p-4 md:p-6" aria-live="polite">
        {msgs.length === 0 && (
          <div className="mx-auto mt-[12vh] max-w-md text-center">
            <div className="anim-float mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-accent/15 text-2xl text-accent ring-1 ring-accent/40 shadow-xl shadow-accent/20" aria-hidden>{hasDocs ? "?" : "↑"}</div>
            <h2 className="text-xl font-semibold tracking-tight">{hasDocs ? "Ask anything about your documents" : "Upload a document to begin"}</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-mute">{hasDocs ? "Answers come with the exact source quote. If it isn't in your files, you'll be told." : "Use the panel on the left: a PDF, Word, TXT or Markdown file. Then ask questions here."}</p>
            {hasDocs && <div className="mt-4 flex flex-col gap-2">{SUGGESTIONS.map(s => <button key={s} onClick={() => send(s)} className="rounded-xl border border-line bg-panel px-3 py-2 text-sm hover:bg-raised">{s}</button>)}</div>}
          </div>)}
        {msgs.map((m, i) => m.role === "user"
          ? <div key={i} className="flex justify-end"><div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-accent px-4 py-2 text-sm font-medium text-bg">{m.text}</div></div>
          : <Bot key={i} m={m} />)}
        {busy && <div className="flex items-center gap-1.5 text-sm text-mute" role="status"><span className="flex gap-1">{[0, 150, 300].map(d => <span key={d} className="h-1.5 w-1.5 animate-bounce rounded-full bg-accent" style={{ animationDelay: `${d}ms` }} />)}</span> Searching your documents…</div>}
        <div ref={end} />
      </div>
      <form onSubmit={e => { e.preventDefault(); send(); }} className="flex gap-2 border-t border-line bg-panel p-3">
        <input value={q} onChange={e => setQ(e.target.value)} maxLength={1000} aria-label="Your question"
          placeholder={hasDocs ? "Ask about your documents…" : "Upload a document first"} disabled={!hasDocs}
          className="flex-1 rounded-xl border border-line bg-raised px-3.5 py-3 text-fg outline-none transition placeholder:text-mute focus:border-accent focus:ring-4 focus:ring-accent/20 disabled:opacity-50" />
        <button disabled={busy || !q.trim() || !hasDocs} className="rounded-xl bg-accent px-6 font-medium font-semibold text-bg hover:brightness-110 disabled:opacity-40">Ask</button>
      </form>
    </section>);
}
