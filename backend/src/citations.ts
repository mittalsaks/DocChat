// Pure verification helpers (unit-tested). The model is never trusted: its quotes are checked against our own data.
export const norm = (s: string) =>
  s.normalize("NFKC").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-")
   .replace(/\s+/g, " ").trim().toLowerCase();

export type Excerpt = { id: number; content: string; name: string; version: number; page: number; heading: string | null };
export type RawCitation = { excerpt_id?: unknown; quote?: unknown };

const Q: Record<string, string> = { "\u2018": "'", "\u2019": "'", "\u201C": '"', "\u201D": '"', "\u2013": "-", "\u2014": "-" };

/** Normalised text plus, for every normalised char, its index in `text` (so a match can be highlighted in the original). */
function normWithMap(text: string) {
  let out = ""; const map: number[] = []; let lastSpace = true;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (/\s/.test(ch)) { if (!lastSpace) { out += " "; map.push(i); lastSpace = true; } continue; }
    for (const c of (Q[ch] ?? ch).toLowerCase()) { out += c; map.push(i); }
    lastSpace = false;
  }
  if (out.endsWith(" ")) { out = out.slice(0, -1); map.pop(); }
  return { out, map };
}

export type QuoteCheck = { excerptId: number; quote: string; ok: boolean; start?: number; end?: number; passage: string };

/**
 * Checks EVERY quote the model proposed (not just the good ones) so the UI can show why a quote was kept or dropped.
 * `start`/`end` index into `passage` (the NFKC-normalised stored text), which is what the UI highlights.
 */
export function checkQuotes(raw: unknown, excerpts: Excerpt[]): QuoteCheck[] {
  const byId = new Map(excerpts.map(e => [e.id, e]));
  const out: QuoteCheck[] = [];
  for (const c of Array.isArray(raw) ? (raw as RawCitation[]) : []) {
    const ex = byId.get(Number(c?.excerpt_id));
    const quote = typeof c?.quote === "string" ? c.quote.trim() : "";
    if (!ex) continue;
    const passage = ex.content.normalize("NFKC");
    const { out: hay, map } = normWithMap(passage);
    const needle = normWithMap(quote.normalize("NFKC")).out;
    const at = needle.length >= 10 || (needle.length >= 3 && /\d/.test(needle)) ? hay.indexOf(needle) : -1;
    out.push(at < 0 ? { excerptId: ex.id, quote, ok: false, passage }
      : { excerptId: ex.id, quote, ok: true, passage, start: map[at], end: map[at + needle.length - 1] + 1 });
  }
  return out;
}

export function verifyCitations(raw: unknown, excerpts: Excerpt[]) {
  const byId = new Map(excerpts.map(e => [e.id, e]));
  const out: { document: string; version: number; page: number; section: string | null; quote: string; excerptId: number }[] = [];
  const seen = new Set<string>();
  for (const q of checkQuotes(raw, excerpts)) {
    if (!q.ok) continue;                                   // unverifiable -> dropped
    const ex = byId.get(q.excerptId)!;
    const key = ex.id + "|" + norm(q.quote);
    if (seen.has(key)) continue; seen.add(key);
    out.push({ document: ex.name, version: ex.version, page: ex.page, section: ex.heading, quote: q.quote, excerptId: ex.id });
  }
  return out;
}

/** Numbers that are real figures: list markers ("1."), version labels ("v2", "version 2") and locators ("page 3") are not. */
const numbersIn = (s: string) => (s
  .replace(/^\s*\d+[.)]\s+/gm, " ")
  .replace(/\b(?:v|version|page|pages|p\.|section|§)\s*\d+\b/gi, " ")
  .match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map(n => n.replace(/,/g, "").replace(/\.$/, ""));

/** Figures in the answer that do not appear in the cited chunks. Surfaced as a warning, never silently trusted. */
export function unsupportedFigures(answer: string, citedExcerpts: Excerpt[]): string[] {
  const hay = numbersIn(citedExcerpts.map(e => e.content).join(" "));
  const have = new Set(hay);
  return [...new Set(numbersIn(answer))].filter(n => !have.has(n));
}

/** Keep user-controlled strings (file names) from breaking out of the prompt's XML-ish delimiters. */
export const esc = (s: string) => s.replace(/[<>"&\n\r]/g, " ").slice(0, 200);
export const stripTags = (s: string) => s.replace(/<\/?\s*excerpt[^>]*>/gi, "");
