"use client";
import { useEffect, useRef, useState } from "react";
import { api, ApiError, Me } from "../lib/api";

export default function Header({ me, onLogout }: { me: Me; onLogout: () => void }) {
  const label = me.name || me.email;
  const [danger, setDanger] = useState(false); const [typed, setTyped] = useState(""); const [err, setErr] = useState("");
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => { // close the menu on outside click or Escape
    const off = (e: MouseEvent) => { if (menu.current?.open && !menu.current.contains(e.target as Node)) menu.current.open = false; };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && menu.current) menu.current.open = false; };
    document.addEventListener("mousedown", off); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", off); document.removeEventListener("keydown", esc); };
  }, []);
  const logout = async () => { await api("/auth/logout", { method: "POST" }).catch(() => {}); onLogout(); };
  const erase = async () => {
    try { await api("/auth/account", { method: "DELETE" }); onLogout(); }
    catch (e) { if (e instanceof ApiError && e.status === 401) onLogout(); else setErr((e as Error).message); }
  };
  return (
    <header className="flex items-center justify-between border-b border-line bg-panel px-4 py-2.5 md:px-6">
      <div className="flex items-center gap-2.5">
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-accent text-sm font-bold text-bg">D</span>
        <span className="font-semibold">DocChat</span>
        <span className="hidden text-sm text-mute sm:inline">· ask your documents, with sources</span>
      </div>
      <details ref={menu} className="relative">
        <summary className="flex cursor-pointer list-none items-center gap-2 rounded-full border border-line py-1 pl-1 pr-3 text-sm hover:bg-panel">
          {me.avatar
            ? <img src={me.avatar} alt="" referrerPolicy="no-referrer" className="h-7 w-7 rounded-full object-cover" />
            : <span className="grid h-7 w-7 place-items-center rounded-full bg-accent text-xs font-semibold uppercase text-bg">{label[0]}</span>}
          <span className="max-w-[10rem] truncate sm:max-w-[16rem]">{label}</span>
        </summary>
        <div className="anim-pop absolute right-0 z-20 mt-2 w-72 origin-top-right rounded-xl border border-line bg-raised p-2 text-sm shadow-lg">
          <p className="truncate px-3 py-1.5 text-xs text-mute">{me.email}</p>
          <button onClick={logout} className="w-full rounded-lg px-3 py-2 text-left hover:bg-raised">Log out</button>
          <button onClick={() => setDanger(d => !d)} className="w-full rounded-lg px-3 py-2 text-left text-rose hover:bg-rose/10">Delete my account and all data…</button>
          {danger && (
            <div className="m-1 space-y-2 rounded-lg border border-rose/40 bg-rose/10 p-3">
              <p className="text-xs">This permanently erases your account, every document, and every embedding. Type <b>DELETE</b> to confirm.</p>
              <input value={typed} onChange={e => setTyped(e.target.value)} aria-label="Type DELETE to confirm" className="w-full rounded-lg border border-line bg-raised p-2" />
              {err && <p className="text-xs text-rose">{err}</p>}
              <button disabled={typed !== "DELETE"} onClick={erase} className="w-full rounded-lg bg-rose py-2 font-semibold text-bg disabled:opacity-40">Erase everything</button>
            </div>)}
        </div>
      </details>
    </header>);
}
