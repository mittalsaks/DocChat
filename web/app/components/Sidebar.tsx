"use client";
import { useRef, useState } from "react";
import { api, ApiError, Doc, Trace } from "../lib/api";

type Props = { docs: Doc[]; trace: Trace | null; reload: () => Promise<void>; onUnauthed: () => void; onDeleted: () => void };

/** One cell per page: tinted by how relevant the last question found it, solid green where an answer quote came from. */
function HeatStrip({ doc, trace }: { doc: Doc; trace: Trace }) {
  const hits = trace.retrieved.filter(c => c.document === doc.name && c.version === doc.version);
  if (!hits.length) return null;
  const score = new Map<number, number>(); const cited = new Set<number>();
  hits.forEach(c => { score.set(c.page, Math.max(score.get(c.page) ?? 0, c.score)); if (c.cited) cited.add(c.page); });
  const n = Math.max(doc.pages, ...hits.map(c => c.page));
  return (
    <div className="mt-2" aria-label="Pages the last question looked at">
      <div className="flex h-6 items-end gap-px">
        {Array.from({ length: n }, (_, i) => {
          const p = i + 1, sc = score.get(p), isCited = cited.has(p);
          return <span key={p} title={`${/\.pdf$/i.test(doc.name) ? "Page" : "Section"} ${p}${isCited ? " · used in the answer" : sc ? " · looked at" : ""}`}
            className={`cell min-w-[3px] flex-1 rounded-sm ${isCited ? "bg-jade ring-1 ring-jade" : sc ? "bg-accent/50" : "bg-line"}`}
            style={{ height: isCited ? "100%" : sc ? `${40 + sc * 40}%` : "22%", animationDelay: `${Math.min(i, 40) * 12}ms`, opacity: sc && !isCited ? 0.45 + sc * 0.5 : 1 }} />;
        })}
      </div>
      <p className="mt-1 text-[10px] text-mute">Last question: <span className="font-medium text-jade">solid</span> = used in answer, light = looked at</p>
    </div>);
}

export default function Sidebar({ docs, trace, reload, onUnauthed, onDeleted }: Props) {
  const [files, setFiles] = useState<File[]>([]);
  const [progress, setProgress] = useState("");
  const [replaces, setReplaces] = useState("");
  const [busy, setBusy] = useState(false); const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [drag, setDrag] = useState(false);
  const [confirm, setConfirm] = useState<{ doc: Doc; scope: "all" | "version" } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  type Sim = { id: number; name: string; version: number };
  const [similar, setSimilar] = useState<{ file: string; sim: Sim } | null>(null);
  const choice = useRef<((c: "replace" | "separate" | "skip") => void) | null>(null);
  const decide = (file: string, sim: Sim) => new Promise<"replace" | "separate" | "skip">(res => { setSimilar({ file, sim }); choice.current = c => { setSimilar(null); res(c); }; });

  const live = docs.filter(d => d.status === "active");
  const lineages = [...new Set(docs.map(d => d.lineage))].map(l => docs.filter(d => d.lineage === l).sort((a, b) => b.version - a.version));

  const fail = (e: any) => { if (e instanceof ApiError && e.status === 401) onUnauthed(); else setNote({ ok: false, text: e.message }); };

  const pick = (list?: FileList | null) => { const f = Array.from(list ?? []); if (f.length) { setFiles(f); setReplaces(""); setNote(null); } };
  const upload = async () => {
    if (!files.length) return;
    setBusy(true); setNote(null);
    const problems: string[] = []; let okCount = 0; let lastVersion = 1;
    for (const [i, file] of files.entries()) {
      setProgress(files.length > 1 ? `Reading ${file.name} (${i + 1} of ${files.length})…` : "Reading pages and tables…");
      const fd = new FormData(); fd.append("file", file); if (replaces && files.length === 1) fd.append("replaces", replaces);
      try {
        let j: { version: number };
        try { j = await api<{ version: number }>("/docs", { method: "POST", body: fd }); }
        catch (e) {
          const sim = e instanceof ApiError && e.status === 409 ? e.data?.similar as Sim | undefined : undefined;
          if (!sim) throw e;
          const c = await decide(file.name, sim);                        // a renamed file that looks like a newer version: ask, never guess
          if (c === "skip") { problems.push(`${file.name}: not uploaded.`); continue; }
          if (c === "replace") fd.set("replaces", String(sim.id)); else fd.set("separate", "1");
          j = await api<{ version: number }>("/docs", { method: "POST", body: fd });
        }
        okCount++; lastVersion = j.version;
      } catch (e) { if (e instanceof ApiError && e.status === 401) { setBusy(false); return onUnauthed(); } problems.push(`${file.name}: ${(e as Error).message}`); }
    }
    setNote(problems.length
      ? { ok: false, text: (okCount ? `${okCount} uploaded. ` : "") + problems.join(" ") }
      : { ok: true, text: files.length > 1 ? `All ${okCount} documents are ready.` : lastVersion > 1 ? `Saved as version ${lastVersion}. Older versions are no longer used for answers.` : "Ready. You can ask questions now." });
    setFiles([]); if (input.current) input.current.value = "";
    setBusy(false); setProgress(""); await reload();
  };
  const doDelete = async () => {
    if (!confirm) return;
    try { await api(`/docs/${confirm.doc.id}?scope=${confirm.scope}`, { method: "DELETE" }); setConfirm(null); onDeleted(); setNote({ ok: true, text: "Deleted permanently. The conversation was cleared too." }); await reload(); }
    catch (e) { setConfirm(null); fail(e); }
  };

  return (
    <aside className="flex min-h-0 flex-col gap-4 overflow-y-auto rounded-2xl border border-line bg-panel p-4 shadow-sm">
      <div>
        <h2 className="font-semibold">Your documents</h2>
        <p className="text-xs text-mute">PDF, Word (.docx), TXT or Markdown, up to 10 MB. Tables are preserved.</p>
      </div>

      <div
        onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
        onDrop={e => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files); }}
        className={`rounded-xl border-2 border-dashed px-4 py-6 text-center text-sm transition ${drag ? "border-jade bg-jade/10" : "border-line bg-panel hover:border-jade"}`}>
        <input ref={input} id="file" type="file" multiple accept=".pdf,.docx,.txt,.md" className="sr-only" onChange={e => pick(e.target.files)} />
        <div className="mx-auto mb-2 grid h-10 w-10 place-items-center rounded-full bg-jade/15 text-lg text-jade" aria-hidden>↑</div>
        <label htmlFor="file" className="cursor-pointer font-medium text-jade underline">Choose files</label> <span className="text-mute">or drop them here</span>
        {files.map((f, i) => <p key={i + f.name} className="anim-fade-up mt-2 truncate font-medium" title={f.name}>{f.name}</p>)}
      </div>

      {similar && (
        <div role="alertdialog" className="rounded-xl border border-amber/40 bg-amber/10 p-3 text-sm">
          <p><b>{similar.file}</b> looks like a newer version of <b>{similar.sim.name}</b> (v{similar.sim.version}). Replace it? The old version will no longer be used for answers.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button onClick={() => choice.current?.("replace")} className="rounded-lg bg-accent px-3 py-1.5 font-semibold text-bg">Yes, replace it</button>
            <button onClick={() => choice.current?.("separate")} className="rounded-lg border border-line bg-panel px-3 py-1.5">No, keep both</button>
            <button onClick={() => choice.current?.("skip")} className="rounded-lg border border-line bg-panel px-3 py-1.5">Cancel upload</button>
          </div>
        </div>)}

      {files.length > 0 && (
        <div className="space-y-2 text-sm">
          {live.length > 0 && files.length === 1 && (
            <label className="block">Is this a newer version of something you uploaded?
              <select value={replaces} onChange={e => setReplaces(e.target.value)} className="mt-1 w-full rounded-lg border border-line bg-raised p-2">
                <option value="">Auto: same file name = new version</option>
                {live.map(d => <option key={d.id} value={d.id}>New version of: {d.name} (v{d.version})</option>)}
              </select>
            </label>)}
          <button onClick={upload} disabled={busy} className="w-full rounded-lg bg-accent px-4 py-2 font-semibold text-bg hover:brightness-110 disabled:opacity-60">
            {busy ? "Working…" : files.length > 1 ? `Upload ${files.length} files` : "Upload"}
          </button>
          {busy && (
            <div className="anim-fade-up flex items-center gap-3 rounded-xl bg-panel p-3" role="status">
              <div className="scanner" aria-hidden><i /><i /><i /><i /><i /></div>
              <div><p className="text-sm font-medium">{progress}</p><p className="text-xs text-mute">Long PDFs can take a minute or two. Nothing is saved unless every page is read.</p></div>
            </div>)}
        </div>)}

      <p aria-live="polite" className={`text-sm ${note ? (note.ok ? "text-jade" : "text-rose") : "hidden"}`}>{note?.text}</p>

      <ul className="space-y-3">
        {lineages.length === 0 && <li className="text-sm text-mute">No documents yet.</li>}
        {lineages.map(vs => {
          const [top, ...older] = vs;
          return (
            <li key={top.lineage} className="anim-slide-in tilt rounded-xl border border-line bg-panel p-3 text-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-medium" title={top.name}>{top.name}</p>
                  <p className="text-xs text-mute">
                    <span className="rounded bg-jade/15 px-1.5 py-0.5 font-medium text-jade">v{top.version} live</span>{" "}
                    {top.pages} {/\.pdf$/i.test(top.name) ? "page" : "section"}{top.pages === 1 ? "" : "s"} · {top.chunks} passage{top.chunks === 1 ? "" : "s"}
                  </p>
                </div>
                <button onClick={() => setConfirm({ doc: top, scope: "all" })} className="text-xs text-rose hover:underline" aria-label={`Delete ${top.name}`}>Delete</button>
              </div>
              {trace && <HeatStrip doc={top} trace={trace} />}
              {older.length > 0 && (
                <details className="mt-2 text-xs text-mute">
                  <summary className="cursor-pointer">{older.length} older version{older.length > 1 ? "s" : ""} (not used for answers)</summary>
                  <ul className="mt-1 space-y-1">
                    {older.map(o => (
                      <li key={o.id} className="flex justify-between"><span>v{o.version} · {o.name}</span>
                        <button onClick={() => setConfirm({ doc: o, scope: "version" })} className="text-rose hover:underline">Delete</button></li>))}
                  </ul>
                </details>)}
            </li>);
        })}
      </ul>

      {confirm && (
        <div role="alertdialog" className="rounded-xl border border-rose/40 bg-rose/10 p-3 text-sm">
          <p>{confirm.scope === "all"
            ? `Permanently delete "${confirm.doc.name}" and all its versions? Its text and embeddings are erased, and this conversation is cleared.`
            : `Permanently delete version ${confirm.doc.version}?`}</p>
          <div className="mt-2 flex gap-2">
            <button onClick={doDelete} className="rounded-lg bg-rose px-3 py-1.5 font-semibold text-bg">Delete forever</button>
            <button onClick={() => setConfirm(null)} className="rounded-lg border border-line bg-panel px-3 py-1.5">Cancel</button>
          </div>
        </div>)}

    </aside>);
}
