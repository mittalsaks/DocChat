import { Router, Request, Response, NextFunction } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import { rateLimit } from "express-rate-limit";
import { pool } from "./pool";
import { deleteAccount, userExists } from "./db";

const SECRET = () => process.env.JWT_SECRET!;
export const router = Router();
const site = () => (["lax", "strict", "none"].includes(process.env.COOKIE_SAMESITE ?? "") ? process.env.COOKIE_SAMESITE : "lax") as "lax" | "strict" | "none";
const cookieOpts = () => ({ httpOnly: true, sameSite: site(), secure: process.env.COOKIE_SECURE === "true" || site() === "none", maxAge: 7 * 864e5 });
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 12); // equalises login timing for unknown emails

const authLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 30, standardHeaders: true, legacyHeaders: false, message: { error: "Too many attempts, try again in a few minutes." } });
const issue = (res: Response, uid: number) => res.cookie("t", jwt.sign({ uid }, SECRET(), { expiresIn: "7d" }), cookieOpts());

router.post("/signup", authLimiter, async (req, res) => {
  const email = String(req.body?.email ?? "").trim().toLowerCase(); const password = String(req.body?.password ?? "");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || password.length < 8 || password.length > 200)
    return res.status(400).json({ error: "Enter a valid email and a password of 8+ characters." });
  try {
    const r = await pool.query("INSERT INTO users(email,password_hash) VALUES($1,$2) RETURNING id", [email, await bcrypt.hash(password, 12)]);
    issue(res, r.rows[0].id).json({ ok: true, email });
  } catch (e: any) {
    if (e?.code === "23505") return res.status(409).json({ error: "That email is already registered. Try logging in." });
    console.error("signup failed:", e?.message); res.status(500).json({ error: "Could not create the account." });
  }
});

router.post("/login", authLimiter, async (req, res) => {
  const email = String(req.body?.email ?? "").trim().toLowerCase();
  const r = await pool.query("SELECT id,password_hash FROM users WHERE email=$1", [email]);
  const hash: string | null = r.rows[0]?.password_hash ?? null;     // null for unknown emails AND Google-only accounts
  const ok = await bcrypt.compare(String(req.body?.password ?? ""), hash ?? DUMMY_HASH);
  if (!hash || !ok) return res.status(401).json({ error: "Invalid email or password." }); // never trust `ok` alone: DUMMY_HASH is a real hash
  issue(res, r.rows[0].id).json({ ok: true, email });
});

router.post("/logout", (_q, res) => res.clearCookie("t", { ...cookieOpts(), maxAge: undefined }).json({ ok: true }));

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const id = (jwt.verify(req.cookies?.t, SECRET()) as any).uid;
    if (!(await userExists(id))) throw new Error("gone");
    (req as any).uid = id;
    next();
  } catch { res.status(401).json({ error: "Not signed in" }); }
}

router.get("/me", requireAuth, async (req, res) => {
  const r = await pool.query("SELECT email,name,avatar_url FROM users WHERE id=$1", [(req as any).uid]);
  r.rows[0] ? res.json({ email: r.rows[0].email, name: r.rows[0].name, avatar: r.rows[0].avatar_url }) : res.status(401).json({ error: "Not signed in" });
});

// Right to erasure: removes the user, every document, chunk and embedding (FK cascade).
router.delete("/account", requireAuth, async (req, res) => {
  await deleteAccount((req as any).uid);
  res.clearCookie("t", { ...cookieOpts(), maxAge: undefined }).json({ ok: true });
});

// ---------------------------------------------------------------- Google sign-in (OAuth 2.0 authorization-code flow)
// Server-side flow: the browser only ever sees redirects; the client secret never leaves the API.
const G = () => ({
  auth: process.env.GOOGLE_AUTH_URL ?? "https://accounts.google.com/o/oauth2/v2/auth",
  token: process.env.GOOGLE_TOKEN_URL ?? "https://oauth2.googleapis.com/token",
  userinfo: process.env.GOOGLE_USERINFO_URL ?? "https://openidconnect.googleapis.com/v1/userinfo",
});
const googleOn = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
const redirectUri = () => `${process.env.API_PUBLIC_URL ?? "http://localhost:4000"}/auth/google/callback`;
const stateCookie = () => ({ httpOnly: true, sameSite: "lax" as const, secure: process.env.COOKIE_SECURE === "true", maxAge: 10 * 60_000 });
const same = (a: string, b: string) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

router.get("/config", (_q, res) => res.json({ google: googleOn() }));

router.get("/google", authLimiter, (_req, res) => {
  if (!googleOn()) return res.status(404).json({ error: "Google sign-in is not configured." });
  const state = crypto.randomBytes(24).toString("hex");          // CSRF protection: must come back unchanged
  res.cookie("g_state", state, stateCookie());
  const u = new URL(G().auth);
  u.search = new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!, redirect_uri: redirectUri(), response_type: "code", scope: "openid email profile", state, prompt: "select_account" }).toString();
  res.redirect(u.toString());
});

router.get("/google/callback", authLimiter, async (req, res) => {
  const web = process.env.WEB_ORIGIN ?? "http://localhost:3000";
  const fail = (m: string) => res.clearCookie("g_state").redirect(`${web}/?auth_error=${encodeURIComponent(m)}`);
  const { code, state, error } = req.query;
  if (error) return fail("Google sign-in was cancelled.");
  const expected = String(req.cookies?.g_state ?? "");
  if (typeof code !== "string" || typeof state !== "string" || !expected || !same(state, expected)) return fail("Sign-in expired or was invalid. Please try again.");
  try {
    const t = await fetch(G().token, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, signal: AbortSignal.timeout(15_000),
      body: new URLSearchParams({ code, client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, redirect_uri: redirectUri(), grant_type: "authorization_code" }) });
    if (!t.ok) return fail("Google rejected the sign-in.");
    const { access_token } = (await t.json()) as { access_token?: string };
    const ui = await fetch(G().userinfo, { headers: { Authorization: `Bearer ${access_token}` }, signal: AbortSignal.timeout(15_000) });
    if (!ui.ok) return fail("Could not read your Google profile.");
    const info = (await ui.json()) as { sub?: string; email?: string; email_verified?: boolean; name?: string; picture?: string };
    if (!info.sub || !info.email || info.email_verified !== true) return fail("Your Google email is not verified.");
    const email = info.email.toLowerCase();

    let id: number | undefined = (await pool.query("SELECT id FROM users WHERE google_sub=$1", [info.sub])).rows[0]?.id;
    if (id) await pool.query("UPDATE users SET name=$2, avatar_url=$3 WHERE id=$1", [id, info.name ?? null, info.picture ?? null]);
    else {
      const byEmail = (await pool.query("SELECT id FROM users WHERE email=$1", [email])).rows[0];
      if (byEmail) {
        // Link to the existing account. Our email/password signup does not verify email ownership, so we also CLEAR the
        // password: otherwise someone could pre-register a victim's address and keep access after the victim signs in with Google.
        id = byEmail.id;
        await pool.query("UPDATE users SET google_sub=$2, password_hash=NULL, name=COALESCE($3,name), avatar_url=$4 WHERE id=$1", [id, info.sub, info.name ?? null, info.picture ?? null]);
      } else {
        id = (await pool.query("INSERT INTO users(email,google_sub,name,avatar_url) VALUES($1,$2,$3,$4) RETURNING id", [email, info.sub, info.name ?? null, info.picture ?? null])).rows[0].id;
      }
    }
    res.clearCookie("g_state"); issue(res, id!).redirect(web);
  } catch (e: any) { console.error("google sign-in failed:", e?.message); fail("Google sign-in failed. Please try again."); }
});
