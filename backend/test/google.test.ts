// Google sign-in flow end to end (fake Google). Run: npm test
import "./helpers/pglite-pool";
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { FakeGoogle } from "./helpers/fake-google";
import { FakeGemini } from "./helpers/fake-gemini";

const google = new FakeGoogle(); const gem = new FakeGemini();
let API = ""; let server: any; const WEB = "http://localhost:3000";
before(async () => {
  await google.start(); await gem.start();
  Object.assign(process.env, {
    GEMINI_BASE: gem.url, GEMINI_API_KEY: "t", JWT_SECRET: "z".repeat(40), WEB_ORIGIN: WEB,
    GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret",
    GOOGLE_AUTH_URL: google.url + "/auth", GOOGLE_TOKEN_URL: google.url + "/token", GOOGLE_USERINFO_URL: google.url + "/userinfo",
  });
  const { start } = await import("../src/index");
  server = await start(0); API = `http://127.0.0.1:${server.address().port}`;
  process.env.API_PUBLIC_URL = API;
});
after(() => { server.close(); google.stop(); gem.stop(); setTimeout(() => process.exit(0), 50); });

const cookiesOf = (r: Response) => r.headers.getSetCookie().map(c => c.split(";")[0]);
const manual = (url: string, cookie = "") => fetch(url, { redirect: "manual", headers: cookie ? { cookie } : {} });

/** Drives the real browser sequence: /auth/google -> Google consent -> /auth/google/callback. Returns the final redirect + session cookie. */
async function googleLogin(tamperState = false) {
  const start = await manual(`${API}/auth/google`);
  assert.equal(start.status, 302);
  const stateCookie = cookiesOf(start).find(c => c.startsWith("g_state="))!;
  const toGoogle = new URL(start.headers.get("location")!);
  assert.equal(toGoogle.searchParams.get("client_id"), "test-client");
  assert.equal(toGoogle.searchParams.get("scope"), "openid email profile");
  const consent = await manual(toGoogle.toString());
  const back = new URL(consent.headers.get("location")!);
  if (tamperState) back.searchParams.set("state", "forged");
  const cb = await manual(back.toString(), stateCookie);
  const session = cookiesOf(cb).find(c => c.startsWith("t=") && c.length > 4);
  return { location: cb.headers.get("location")!, session };
}
const me = (cookie: string) => fetch(`${API}/auth/me`, { headers: { cookie } });
const J = { "Content-Type": "application/json" };

test("config advertises Google when configured", async () => {
  assert.deepEqual(await (await fetch(`${API}/auth/config`)).json(), { google: true });
});

test("Google sign-in creates an account, a session, and carries name + avatar", async () => {
  const r = await googleLogin();
  assert.equal(r.location, WEB); assert.ok(r.session);
  const j: any = await (await me(r.session!)).json();
  assert.equal(j.email, "g@test.com"); assert.equal(j.name, "Gee Tester"); assert.match(j.avatar, /example\.test/);
  const again = await googleLogin();                                   // second login = same account, no duplicate
  const j2: any = await (await me(again.session!)).json();
  assert.equal(j2.email, "g@test.com");
});

test("CSRF: a forged or missing state is rejected and no session is issued", async () => {
  const bad = await googleLogin(true);
  assert.match(bad.location, /auth_error=/); assert.equal(bad.session, undefined);
  const noCookie = await manual(`${API}/auth/google/callback?code=x&state=y`);
  assert.match(noCookie.headers.get("location")!, /auth_error=/);
});

test("unverified Google email is refused", async () => {
  google.profile = { sub: "g-2", email: "unv@test.com", email_verified: false, name: "U" };
  const r = await googleLogin();
  assert.match(r.location, /auth_error=/); assert.equal(r.session, undefined);
  google.profile = { sub: "g-1", email: "g@test.com", email_verified: true, name: "Gee Tester" };
});

test("linking: Google login onto an existing password account keeps the data and disables the old password", async () => {
  const su = await fetch(`${API}/auth/signup`, { method: "POST", headers: J, body: JSON.stringify({ email: "link@test.com", password: "password123" }) });
  const pwCookie = cookiesOf(su).find(c => c.startsWith("t="))!;
  const f = new FormData(); f.append("file", new Blob(["The linked account owns this fact about otters."]), "o.txt");
  await fetch(`${API}/docs`, { method: "POST", headers: { cookie: pwCookie }, body: f });

  google.profile = { sub: "g-link", email: "link@test.com", email_verified: true, name: "Link" };
  const r = await googleLogin();
  const docs: any[] = await (await fetch(`${API}/docs`, { headers: { cookie: r.session! } })).json();
  assert.equal(docs.length, 1, "same account, documents intact");
  const old = await fetch(`${API}/auth/login`, { method: "POST", headers: J, body: JSON.stringify({ email: "link@test.com", password: "password123" }) });
  assert.equal(old.status, 401, "pre-registered password can no longer be used (anti pre-hijacking)");
});

test("a Google-only account cannot be entered with a password, including the timing-equaliser dummy", async () => {
  for (const pw of ["", "password123", "not-a-real-password"]) {
    const r = await fetch(`${API}/auth/login`, { method: "POST", headers: J, body: JSON.stringify({ email: "g@test.com", password: pw }) });
    assert.equal(r.status, 401, `password ${JSON.stringify(pw)}`);
  }
});

test("a failed token exchange never creates a session", async () => {
  process.env.GOOGLE_CLIENT_SECRET = "wrong";
  const r = await googleLogin();
  process.env.GOOGLE_CLIENT_SECRET = "test-secret";
  assert.match(r.location, /auth_error=/); assert.equal(r.session, undefined);
});
