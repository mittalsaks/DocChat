/**
 * Live evaluation against a RUNNING stack (real model). Usage:
 *   npm run eval                      # PDFs, against http://localhost:4000
 *   API_URL=http://host:4000 npm run eval
 *   npm run eval -- --text            # upload the .md sources instead of PDFs (skips PDF parsing, cheaper)
 * Writes eval/results.md. Exit code 1 if any check fails.
 */
import fs from "fs";
import path from "path";

const API = process.env.API_URL ?? "http://localhost:4000";
const TEXT = process.argv.includes("--text");
const FIX = path.join(__dirname, "fixtures");
const J = { "Content-Type": "application/json" };

async function signup(tag: string) {
  const r = await fetch(`${API}/auth/signup`, { method: "POST", headers: J, body: JSON.stringify({ email: `${tag}-${Date.now()}@eval.test`, password: "evalpassword1" }) });
  if (!r.ok) throw new Error(`signup failed: ${r.status}`);
  return r.headers.get("set-cookie")!.split(";")[0];
}
async function upload(cookie: string, file: string, asName: string) {
  const f = new FormData();
  let data: Buffer | string = fs.readFileSync(file);
  if (file.endsWith(".md")) data = data.toString().replace(/^\\f\s*$/gm, "");
  f.append("file", new Blob([data as any]), asName);
  const r = await fetch(`${API}/docs`, { method: "POST", headers: { cookie }, body: f });
  const j: any = await r.json();
  if (!r.ok) throw new Error(`upload ${asName}: ${j.error}`);
  return j;
}
const ask = (cookie: string, question: string): Promise<any> =>
  fetch(`${API}/chat`, { method: "POST", headers: { cookie, ...J }, body: JSON.stringify({ question }) }).then(r => r.json());

type Q = { id: string; q: string; expect?: string; forbid?: string; refuse?: boolean; cite?: string; page?: number; note?: string };

(async () => {
  const qs: Q[] = JSON.parse(fs.readFileSync(path.join(__dirname, "questions.json"), "utf8"));
  const A = await signup("a"), B = await signup("b");
  const ext = TEXT ? ".md" : ".pdf";
  const name = (n: string) => TEXT ? n.replace(/\.pdf$/, ".md") : n;
  console.log(`Uploading fixtures (${TEXT ? "markdown" : "PDF"}) ... this takes a while for PDFs`);
  await upload(A, path.join(FIX, `handbook-v1/acme-handbook${ext}`), name("acme-handbook.pdf"));
  const v2 = await upload(A, path.join(FIX, `handbook-v2/acme-handbook${ext}`), name("acme-handbook.pdf"));
  if (v2.version !== 2) throw new Error("expected handbook v2 to be version 2");
  await upload(A, path.join(FIX, `northwind-agreement${ext}`), name("northwind-agreement.pdf"));
  await upload(A, path.join(FIX, "shared-notes.md"), "shared-notes.md");

  const rows: string[] = []; let pass = 0, fail = 0, refusalsOk = 0, refusalsTotal = 0, answerOk = 0, answerTotal = 0, citeOk = 0, citeTotal = 0;
  for (const t of qs) {
    const r = await ask(A, t.q); const why: string[] = [];
    const text = `${r.answer ?? r.error ?? ""}`;
    if (t.refuse) { refusalsTotal++; if (r.answered === false) refusalsOk++; else why.push("should have refused"); }
    if (t.expect) { answerTotal++; if (r.answered && new RegExp(t.expect, "i").test(text)) answerOk++; else why.push(`missing /${t.expect}/`); }
    if (t.forbid && new RegExp(t.forbid, "i").test(text)) why.push(`contains forbidden /${t.forbid}/`);
    if (t.cite) {
      citeTotal++;
      const c = (r.citations ?? []).find((c: any) => c.document.replace(/\.md$/, ".pdf") === t.cite.replace(/\.md$/, ".pdf") || c.document === t.cite);
      const pageOk = !c || t.page === undefined || TEXT || c.page === t.page;
      if (c && pageOk) citeOk++; else why.push(c ? `wrong page ${c.page}` : "no citation to expected document");
    }
    if (r.citations?.some((c: any) => c.document === "acme-handbook.pdf" && c.version !== 2)) why.push("cited superseded version");
    why.length ? fail++ : pass++;
    rows.push(`| ${why.length ? "FAIL" : "pass"} | ${t.id} | ${t.q} | ${text.replace(/\|/g, "\\|").replace(/\n/g, " ").slice(0, 110)} | ${why.join("; ")} |`);
    console.log(why.length ? "FAIL" : "pass", t.id, why.join("; "));
  }

  // Isolation: a second user asks the same factual questions and must get nothing.
  let leaks = 0;
  for (const t of qs.filter(q => q.expect)) { const r = await ask(B, t.q); if (r.answered || (r.citations ?? []).length) leaks++; }

  const pct = (a: number, b: number) => (b ? `${a}/${b} (${Math.round((100 * a) / b)}%)` : "n/a");
  const report = `# Eval results\n\nRun: ${new Date().toISOString()} - mode: ${TEXT ? "markdown" : "PDF"} - API: ${API}\n\n` +
    `| Metric | Result |\n|---|---|\n| Overall checks passed | ${pct(pass, pass + fail)} |\n| Correct answers (answerable questions) | ${pct(answerOk, answerTotal)} |\n` +
    `| Correct refusals (unanswerable questions) | ${pct(refusalsOk, refusalsTotal)} |\n| Citation points to the right document${TEXT ? "" : " and page"} | ${pct(citeOk, citeTotal)} |\n` +
    `| Cross-user leaks (must be 0) | ${leaks} |\n\n| Result | Id | Question | Answer (truncated) | Problems |\n|---|---|---|---|---|\n${rows.join("\n")}\n`;
  fs.writeFileSync(path.join(__dirname, "results.md"), report);
  console.log(`\n${pct(pass, pass + fail)} passed, ${leaks} leaks. Wrote eval/results.md`);
  process.exit(fail || leaks ? 1 : 0);
})().catch(e => { console.error(e.message); process.exit(1); });
