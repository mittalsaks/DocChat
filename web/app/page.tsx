"use client";
import { useCallback, useEffect, useState } from "react";
import { api, Doc, Me, Trace } from "./lib/api";
import AuthForm from "./components/AuthForm";
import Sidebar from "./components/Sidebar";
import Chat from "./components/Chat";
import Header from "./components/Header";
import EvidencePanel from "./components/EvidencePanel";

export default function Home() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [trace, setTrace] = useState<Trace | null>(null); const [chatKey, setChatKey] = useState(0);
  const [me, setMe] = useState<Me | null>(null); const [docs, setDocs] = useState<Doc[]>([]);

  const load = useCallback(async () => {
    try {
      const [m, d] = await Promise.all([api<Me>("/auth/me"), api<Doc[]>("/docs")]);
      setMe(m); setDocs(d); setAuthed(true);
    } catch { setAuthed(false); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const out = () => { setAuthed(false); setDocs([]); setTrace(null); };

  if (authed === null) return <main className="grid min-h-screen place-items-center text-mute">Loading…</main>;
  if (!authed || !me) return <AuthForm onDone={load} />;
  return (
    <div className="flex min-h-screen flex-col md:h-screen">
      <Header me={me} onLogout={out} />
      <main className="mx-auto grid w-full max-w-[1500px] flex-1 gap-4 p-3 md:min-h-0 md:grid-cols-[300px_1fr] md:p-4 xl:grid-cols-[300px_1fr_340px]">
        <Sidebar docs={docs} trace={trace} reload={load} onUnauthed={out} onDeleted={() => { setTrace(null); setChatKey(k => k + 1); }} />
        <Chat key={chatKey} docs={docs} onUnauthed={out} onTrace={setTrace} />
        <div className="hidden min-h-0 xl:flex xl:flex-col"><EvidencePanel docs={docs} trace={trace} /></div>
      </main>
    </div>);
}
