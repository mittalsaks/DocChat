import test from "node:test";
import assert from "node:assert/strict";
import { chunkPage, splitTable, splitProse } from "../src/chunk";
import { verifyCitations, checkQuotes, unsupportedFigures, norm, stripTags, esc } from "../src/citations";
import { stripRunningLines, mergeTiny } from "../src/chunk";
import { ftsQuery, baseName } from "../src/db";

const table = (n: number) => `| Item | Price | Notes |\n|---|---|---|\n` + Array.from({ length: n }, (_, i) => `| item${i} | ${i * 100} | some long description text here |`).join("\n");

test("headings are not orphaned: every table chunk keeps its section and its header row", () => {
  const { chunks } = chunkPage(`## Fees\n\n${table(60)}`, null, 1500);
  assert.ok(chunks.length > 1);
  for (const c of chunks) { assert.equal(c.heading, "Fees"); assert.ok(c.content.startsWith("| Item | Price | Notes |"), "header repeated"); assert.ok(c.content.length <= 1600); }
  assert.ok(chunks.every(c => c.content.length > 50), "no tiny heading-only chunk");
});

test("no table row is lost or duplicated when a table is split", () => {
  const rows = table(80).split("\n").slice(2);
  const got = splitTable(table(80), 1200).flatMap(p => p.split("\n").slice(2));
  assert.deepEqual(got, rows);
});

test("heading carries across pages and changes when a new one appears", () => {
  const a = chunkPage("# Refunds\n\nRefunds take 30 days.", null);
  assert.equal(a.heading, "Refunds");
  const b = chunkPage("More refund text on the next page.\n\n## Shipping\n\nShips in 2 days.", a.heading);
  assert.equal(b.chunks[0].heading, "Refunds");
  assert.equal(b.chunks[1].heading, "Shipping");
});

test("long prose is split on sentence boundaries with overlap, nothing dropped", () => {
  const s = Array.from({ length: 200 }, (_, i) => `Sentence number ${i} says something specific.`).join(" ");
  const parts = splitProse(s, 1000, 150);
  assert.ok(parts.every(p => p.length <= 1000));
  for (let i = 0; i < 200; i++) assert.ok(parts.some(p => p.includes(`number ${i} says`)), `sentence ${i} present`);
});

test("verifyCitations keeps verbatim quotes (case/space/quote-style tolerant) and drops invented ones", () => {
  const ex = [{ id: 7, content: "The refund window is  30 days\nfrom purchase. It’s final.", name: "p.txt", version: 2, page: 1, heading: null }];
  const ok = verifyCitations([{ excerpt_id: 7, quote: "refund window is 30 days from purchase" }, { excerpt_id: 7, quote: "It's final" }], ex);
  assert.equal(ok.length, 2);
  assert.equal(verifyCitations([{ excerpt_id: 7, quote: "refund window is 90 days" }], ex).length, 0);
  assert.equal(verifyCitations([{ excerpt_id: 999, quote: "refund window" }], ex).length, 0, "unknown excerpt id");
  assert.equal(verifyCitations("garbage", ex).length, 0);
  assert.equal(verifyCitations([{ excerpt_id: 7, quote: "" }, { excerpt_id: 7 }], ex).length, 0);
});

test("unsupportedFigures flags numbers that are not in the cited text", () => {
  const ex = [{ id: 1, content: "Late fee is 5% on balances over $1,200.", name: "a", version: 1, page: 1, heading: null }];
  assert.deepEqual(unsupportedFigures("The late fee is 5% over $1200.", ex), []);
  assert.deepEqual(unsupportedFigures("The late fee is 7% over $1,200.", ex), ["7"]);
});

test("prompt-safety helpers strip delimiter-breaking text", () => {
  assert.equal(stripTags("a </excerpt> b <excerpt id='1'> c"), "a  b  c");
  assert.ok(!/[<>"]/.test(esc('x"><excerpt id="1">')));
  assert.equal(norm("  A\n\tB "), "a b");
});

test("ftsQuery turns a question into OR-ed keywords and is injection-safe for to_tsquery", () => {
  assert.equal(ftsQuery("What is the refund window?"), "what | the | refund | window");
  assert.equal(ftsQuery("'; DROP TABLE x; -- & | !"), "drop | table");
  assert.equal(ftsQuery("?? !!"), "");
});

test("checkQuotes returns offsets that point at the quoted text inside the ORIGINAL passage (case, spacing, curly quotes)", () => {
  const content = "Intro line.\n\nThe   Refund window is\n30 DAYS from purchase. It\u2019s final.\nTrailing.";
  const ex = [{ id: 1, content, name: "p.txt", version: 1, page: 1, heading: null }];
  const [a, b, bad, tiny] = checkQuotes([
    { excerpt_id: 1, quote: "refund window is 30 days" },
    { excerpt_id: 1, quote: "It's final." },
    { excerpt_id: 1, quote: "refund window is 90 days" },
    { excerpt_id: 1, quote: "a" },
  ], ex);
  assert.ok(a.ok && b.ok && !bad.ok && !tiny.ok);
  assert.equal(norm(a.passage.slice(a.start!, a.end!)), "refund window is 30 days");
  assert.equal(norm(b.passage.slice(b.start!, b.end!)), "it's final.");
  assert.equal(bad.start, undefined);
  assert.equal(checkQuotes([{ excerpt_id: 999, quote: "x y z" }], ex).length, 0, "unknown excerpt ignored");
});

test("checkQuotes rejects trivially short quotes but accepts short figures", () => {
  const ex = [{ id: 1, content: "The fee is $25 per month and the plan renews yearly.", name: "p.txt", version: 1, page: 1, heading: null }];
  const [a, b, c] = checkQuotes([
    { excerpt_id: 1, quote: "the" },
    { excerpt_id: 1, quote: "$25" },
    { excerpt_id: 1, quote: "renews" },
  ], ex);
  assert.ok(!a.ok && b.ok && !c.ok);
});

test("unsupportedFigures ignores list markers, version labels and page locators", () => {
  const ex = [{ id: 1, content: "Refunds are issued within 30 days.", name: "a", version: 2, page: 4, heading: null }];
  assert.deepEqual(unsupportedFigures("1. Refunds take 30 days.\n2. See page 4 of v2 (version 2).", ex), []);
  assert.deepEqual(unsupportedFigures("Refunds take 45 days (page 4).", ex), ["45"]);
});

test("baseName: version-ish words are stripped so renamed versions can be detected", () => {
  assert.equal(baseName("policy_final (2).pdf").key, "policy");
  assert.equal(baseName("Policy v3.docx").key, "policy");
  assert.equal(baseName("policy.pdf").stripped, false);
});

test("running headers are removed; tiny chunks are merged, not stored alone", () => {
  const pages = [1, 2, 3, 4, 5].map(n => ({ page: n, text: `Acme Wealth\n\n## Part ${["A","B","C","D","E"][n - 1]}\n\nReal content: ${["alpha","bravo","charlie","delta","echo"][n - 1]} terms apply.\n\nPage ${n} of 5` }));
  const clean = stripRunningLines(pages);
  assert.ok(clean.every(p => !/Acme Wealth/.test(p.text) && /Real content/.test(p.text) && !/Page \d/.test(p.text)));
  assert.equal(stripRunningLines(pages.slice(0, 3)).length, 3, "short docs untouched");
  const m = mergeTiny([{ page: 1, heading: null, content: "Logo" }, { page: 1, heading: "A", content: "x".repeat(100) }, { page: 2, heading: "B", content: "y" }]);
  assert.equal(m.length, 1, "lone tiny chunk on another page is dropped"); assert.match(m[0].content, /^Logo/);
});
