"use client";
import { useEffect, useState } from "react";
import { api, API } from "../lib/api";
import Hero3D from "./Hero3D";

type Mode = "login" | "signup";
const points = [
  ["Every answer shows its source", "Document, version, page and the exact quote, machine-checked against your file."],
  ["No answer beats a wrong answer", "If your documents don't clearly say it, you get a clear “not found”, never a guess."],
  ["Private by construction", "Your documents and everything derived from them are visible only to you. Delete means gone."],
];
const field = "mt-1 w-full rounded-xl border border-line bg-raised px-3.5 py-3 text-[15px] text-fg outline-none transition placeholder:text-mute focus:border-accent focus:ring-4 focus:ring-accent/20";

export default function AuthForm({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState(""); const [pw, setPw] = useState(""); const [show, setShow] = useState(false);
  const [err, setErr] = useState<{ text: string; hint?: Mode } | null>(null); const [busy, setBusy] = useState(false);

  const [google, setGoogle] = useState(false);
  useEffect(() => {
    api<{ google: boolean }>("/auth/config").then(c => setGoogle(c.google)).catch(() => {});
    const q = new URLSearchParams(window.location.search).get("auth_error");   // set by the API after a failed Google sign-in
    if (q) { setErr({ text: q }); window.history.replaceState({}, "", "/"); }
  }, []);

  const switchTo = (m: Mode) => { setMode(m); setErr(null); };
  const submit = async () => {
    if (!email.trim() || !pw) return setErr({ text: "Enter your email and password." });
    if (mode === "signup" && pw.length < 8) return setErr({ text: "Use a password of 8 or more characters." });
    setBusy(true); setErr(null);
    try { await api(`/auth/${mode}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: pw }) }); onDone(); }
    catch (e: any) {
      if (e.status === 401) setErr({ text: "That email and password don't match an account.", hint: "signup" });
      else if (e.status === 409) setErr({ text: "That email already has an account.", hint: "login" });
      else setErr({ text: e.message });
    } finally { setBusy(false); }
  };

  return (
    <main className="grid min-h-screen md:grid-cols-[1.05fr_1fr]">
      <section className="relative hidden flex-col justify-between overflow-hidden border-r border-line bg-[#070b17] p-14 text-fg md:flex">
        <div className="orb -right-24 -top-24 h-96 w-96 bg-jade/100/30" />
        <div className="orb -bottom-32 left-10 h-80 w-80 bg-jade/15" style={{ animationDelay: "-5s" }} />
        <div className="relative z-10 flex items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-accent font-bold text-bg">D</span>
          <span className="font-semibold">DocChat</span>
        </div>
        <div className="pointer-events-auto relative z-10 -my-6 h-[430px]"><Hero3D /></div>
        <div className="relative z-10">
          <h1 className="anim-fade-up text-5xl font-semibold leading-[1.1] tracking-tight">Ask your files.<br /><span className="text-amber">Trust the answer.</span></h1>
          <ul className="mt-8 max-w-md space-y-4">
            {points.map(([t, d], i) => (
              <li key={t} className="anim-fade-up flex gap-3" style={{ animationDelay: `${150 + i * 120}ms` }}><span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-accent" /><div><p className="font-medium">{t}</p><p className="mt-0.5 text-sm leading-relaxed text-mute">{d}</p></div></li>))}
          </ul>
        </div>
      </section>

      <section className="flex items-center justify-center bg-bg p-6">
        <form onSubmit={e => { e.preventDefault(); submit(); }} className="w-full max-w-sm">
          <div className="mb-6 flex items-center gap-2.5 md:hidden">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-accent font-bold text-bg">D</span><span className="text-lg font-semibold">DocChat</span>
          </div>
          <div role="tablist" className="mb-6 grid grid-cols-2 rounded-xl bg-raised p-1 text-sm font-medium">
            {(["login", "signup"] as Mode[]).map(m => (
              <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => switchTo(m)}
                className={`rounded-lg py-2 transition ${mode === m ? "bg-line text-fg shadow-sm" : "text-mute hover:text-fg"}`}>{m === "login" ? "Log in" : "Create account"}</button>))}
          </div>
          <h2 className="text-2xl font-semibold tracking-tight">{mode === "login" ? "Welcome back" : "Create your account"}</h2>
          <p className="mt-1 text-sm text-mute">{mode === "login" ? "Log in to see your documents." : "It takes a few seconds. No email verification."}</p>

          {google && (
            <>
              <a href={`${API}/auth/google`} className="mt-6 flex w-full items-center justify-center gap-3 rounded-xl border border-white/10 bg-white px-4 py-3 text-[15px] font-semibold text-slate-900 transition hover:bg-slate-200 active:scale-[.98]">
                <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9c4.4-4.1 7-10.1 7-17.6z"/><path fill="#FBBC05" d="M10.5 28.7A14.5 14.5 0 0 1 9.5 24c0-1.6.3-3.2.8-4.7l-7.9-6.1A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.8l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>
                Continue with Google
              </a>
              <div className="my-5 flex items-center gap-3 text-xs text-mute"><span className="h-px flex-1 bg-line" />or use email<span className="h-px flex-1 bg-line" /></div>
            </>)}
          <label className={`${google ? "" : "mt-6 "}block text-sm font-medium`}>Email
            <input autoFocus type="email" autoComplete="email" className={field} value={email} onChange={e => setEmail(e.target.value)} placeholder="you@company.com" />
          </label>
          <label className="mt-4 block text-sm font-medium">Password {mode === "signup" && <span className="font-normal text-mute">(8+ characters)</span>}
            <div className="relative">
              <input type={show ? "text" : "password"} autoComplete={mode === "login" ? "current-password" : "new-password"} className={field + " pr-16"} value={pw} onChange={e => setPw(e.target.value)} />
              <button type="button" onClick={() => setShow(s => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-mute hover:text-fg">{show ? "Hide" : "Show"}</button>
            </div>
          </label>

          <div role="alert" className="mt-4 min-h-[3.25rem] text-sm">
            {err && (
              <p className="rounded-xl border border-rose/40 bg-rose/10 px-3 py-2 text-rose">
                {err.text}{" "}
                {err.hint && <button type="button" onClick={() => switchTo(err.hint!)} className="font-medium underline">{err.hint === "signup" ? "New here? Create an account" : "Log in instead"}</button>}
              </p>)}
          </div>

          <button disabled={busy} type="submit" className="mt-2 w-full rounded-xl bg-accent px-4 py-3 font-semibold text-bg transition hover:brightness-110 active:scale-[.98] disabled:opacity-60">
            {busy ? "Please wait…" : mode === "login" ? "Log in" : "Create account"}
          </button>
        </form>
      </section>
    </main>);
}
