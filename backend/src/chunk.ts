// Pure functions (no I/O) so they can be unit-tested.
export type Chunk = { content: string; heading: string | null };

const HEADING = /^#{1,6}\s+(.+?)\s*#*\s*$/;
const isTableBlock = (b: string) => b.trimStart().startsWith("|");

/** Split long prose on a sentence/space boundary, with a small overlap so facts on the boundary survive. */
export function splitProse(text: string, max: number, overlap = 150): string[] {
  const out: string[] = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(start + max, text.length);
    if (end < text.length) {
      const window = text.slice(start, end);
      const cut = Math.max(window.lastIndexOf(". "), window.lastIndexOf("\n"), window.lastIndexOf("? "), window.lastIndexOf("! "));
      const space = window.lastIndexOf(" ");
      const at = cut > max * 0.5 ? cut + 1 : space > max * 0.5 ? space : -1;
      if (at > 0) end = start + at;
    }
    out.push(text.slice(start, end).trim());
    if (end >= text.length) break;
    start = Math.max(end - overlap, start + 1);
  }
  return out.filter(Boolean);
}

/**
 * Repeated page furniture (running headers, footers, "Company name" on every page) matches almost every question
 * and crowds real content out of the top results. A short non-table line that appears on many pages is removed.
 */
export function stripRunningLines(pages: { page: number; text: string }[]): { page: number; text: string }[] {
  if (pages.length < 4) return pages;
  const seen = new Map<string, Set<number>>();
  const pageNo = /^(page\s+)?\d+(\s*(of|\/)\s*\d+)?$/i;               // "7", "Page 7", "7 / 20": always furniture
  const key = (l: string) => pageNo.test(l.trim()) ? "#pageno" : l.trim().toLowerCase();
  for (const p of pages) for (const l of p.text.split("\n")) {
    const k = key(l);
    if (k && k.length <= 80 && !l.trim().startsWith("|")) (seen.get(k) ?? seen.set(k, new Set()).get(k)!).add(p.page);
  }
  const min = Math.max(3, Math.ceil(pages.length * 0.4));
  const furniture = new Set([...seen].filter(([, s]) => s.size >= min).map(([k]) => k));
  if (!furniture.size) return pages;
  return pages.map(p => ({ page: p.page, text: p.text.split("\n").filter(l => !furniture.has(key(l))).join("\n") }));
}

/** Chunks with almost no text (a lone heading or label) are merged into the next chunk on the page, else the previous one. */
export function mergeTiny<T extends { page: number; heading: string | null; content: string }>(items: T[], min = 60): T[] {
  const out: T[] = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.content.length >= min || items.length === 1) { out.push(it); continue; }
    const next = items[i + 1];
    if (next && next.page === it.page) { items[i + 1] = { ...next, content: it.content + "\n\n" + next.content }; continue; }
    const prev = out[out.length - 1];
    if (prev && prev.page === it.page) prev.content += "\n\n" + it.content;   // else: nothing useful to attach to, drop it
  }
  return out;
}

/** A table too big for one chunk is split by rows; the header row is repeated in every piece. */
export function splitTable(block: string, max: number): string[] {
  const lines = block.split("\n");
  const header = lines.slice(0, 2).join("\n");
  const pieces: string[] = [];
  let cur = header;
  for (const line of lines.slice(2)) {
    if (cur.length + 1 + line.length > max && cur !== header) { pieces.push(cur); cur = header; }
    cur += "\n" + line;
  }
  if (cur !== header) pieces.push(cur);
  return pieces;
}

/**
 * Chunk one page of markdown. Tables stay whole where possible, and every chunk remembers the
 * nearest heading above it (`startHeading` carries it across page boundaries).
 */
export function chunkPage(text: string, startHeading: string | null = null, max = 1500): { chunks: Chunk[]; heading: string | null } {
  const chunks: Chunk[] = [];
  let heading = startHeading;
  let cur = ""; let curHeading = heading;
  const flush = () => { if (cur.trim()) chunks.push({ content: cur.trim(), heading: curHeading }); cur = ""; };

  for (const raw of text.split(/\n{2,}/)) {
    let block = raw.trim();
    if (!block) continue;
    const lines = block.split("\n");
    // Leading heading line(s): update the section and keep the rest of the block as content.
    while (lines.length && HEADING.test(lines[0].trim())) {
      flush();
      heading = lines.shift()!.trim().match(HEADING)![1];
    }
    block = lines.join("\n").trim();
    if (!block) continue;

    if (!cur) curHeading = heading;
    if (cur && cur.length + 2 + block.length > max) { flush(); curHeading = heading; }

    if (block.length > max) {
      flush(); curHeading = heading;
      const pieces = isTableBlock(block) ? splitTable(block, max) : splitProse(block, max);
      pieces.forEach(p => chunks.push({ content: p, heading }));
    } else cur = cur ? cur + "\n\n" + block : block;
  }
  flush();
  return { chunks, heading };
}
