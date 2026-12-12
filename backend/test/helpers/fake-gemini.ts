// A tiny stand-in for the Gemini HTTP API so tests are deterministic and free.
// It is NOT a smart model: it answers by lexical overlap. Its job is to exercise OUR code
// (retrieval, scoping, verification, versioning), not to judge model quality (see eval/).
import http from "http";
import type { AddressInfo } from "net";

const STOP = new Set("the and for are was were what which who whom whose when where how why does did can could should would this that with from have has had not but you your our their its about into than then them they his her she him per any all".split(" "));
const words = (s: string) => (s.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter(w => w.length > 2 && !STOP.has(w));

export function fakeEmbed(text: string, dims = 1024): number[] {
  const v = new Array(dims).fill(0);
  for (const w of words(text)) { let h = 2166136261; for (const ch of w) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); v[Math.abs(h) % dims] += 1; }
  const n = Math.sqrt(v.reduce((a, b) => a + b * b, 0)) || 1;
  return v.map(x => x / n);
}

export class FakeGemini {
  pdfScript: string[] = [];                 // page texts the "transcriber" will return
  mode: "normal" | "hallucinate-quote" | "bad-figure" = "normal";
  rewriteTo: string | null = null;
  prompts: string[] = [];                   // every user prompt seen (to assert on prompt structure)
  calls = { transcribe: 0, answer: 0, rewrite: 0, embed: 0 };
  private server!: http.Server;
  url = "";

  async start() {
    this.server = http.createServer((req, res) => {
      let body = ""; req.on("data", c => body += c);
      req.on("end", () => { const out = this.handle(req.url ?? "", JSON.parse(body || "{}")); res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(out)); });
    });
    await new Promise<void>(r => this.server.listen(0, "127.0.0.1", r));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}/v1beta`;
  }
  stop() { this.server.close(); }

  private text(t: string) { return { candidates: [{ content: { parts: [{ text: t }] }, finishReason: "STOP" }] }; }

  private handle(url: string, body: any) {
    if (url.includes("batchEmbedContents")) {
      this.calls.embed++;
      return { embeddings: body.requests.map((r: any) => ({ values: fakeEmbed(r.content.parts[0].text) })) };
    }
    const sys: string = body.systemInstruction?.parts?.[0]?.text ?? "";
    const parts: any[] = body.contents?.[0]?.parts ?? [];
    const prompt: string = parts.map(p => p.text ?? "").join("\n");
    this.prompts.push(prompt);

    if (sys.startsWith("You transcribe PDFs")) {
      this.calls.transcribe++;
      const m = prompt.match(/contains (\d+) page\(s\) \(pages (\d+) to (\d+)/)!;
      const count = +m[1], first = +m[2];
      let out = "";
      for (let k = 1; k <= count; k++) { const t = this.pdfScript[first - 1 + k - 1]; if (t === undefined) break; out += `<<<PAGE ${k}>>>\n${t}\n`; }
      return this.text(out);
    }
    if (sys.startsWith("Rewrite the user")) {
      this.calls.rewrite++;
      return this.text(this.rewriteTo ?? prompt.split("Last question:")[1]?.trim() ?? "");
    }
    // answer
    this.calls.answer++;
    const question = prompt.split("Question:").pop()!.trim();
    const qw = new Set(words(question));
    const excerpts = [...prompt.matchAll(/<excerpt id="(\d+)"[^>]*>\n([\s\S]*?)\n<\/excerpt>/g)].map(m => ({ id: +m[1], content: m[2] }));
    let best: { id: number; sentence: string; score: number } | null = null;
    for (const e of excerpts) {
      const lines = e.content.split("\n");
      let header = "";
      const units = lines.flatMap((l, i) => {
        if (l.startsWith("|") && /^\|[-| :]+\|?$/.test(lines[i + 1] ?? "")) { header = l; return []; }   // table header row
        if (/^\|[-| :]+\|?$/.test(l)) return [];                                                       // separator row
        return l.startsWith("|") ? [{ s: l, ctx: header }] : l.split(/(?<=[.!?])\s+/).map(s => ({ s, ctx: "" }));
      });
      for (const u of units) {
        const score = words(u.s + " " + u.ctx).filter(w => qw.has(w)).length;
        if (u.s.trim() && (!best || score > best.score)) best = { id: e.id, sentence: u.s.trim(), score };
      }
    }
    const need = qw.size <= 2 ? 1 : 2;
    if (!best || best.score < need) return this.text(JSON.stringify({ answerable: false, answer: "", citations: [] }));
    if (this.mode === "hallucinate-quote")
      return this.text(JSON.stringify({ answerable: true, answer: "The answer is 42.", citations: [{ excerpt_id: best.id, quote: "this sentence was never in the document" }] }));
    const answer = this.mode === "bad-figure" ? `${best.sentence} (that is 999 in total)` : best.sentence;
    return this.text(JSON.stringify({ answerable: true, answer, citations: [{ excerpt_id: best.id, quote: best.sentence.slice(0, 200) }] }));
  }
}
