// The ONLY file that talks to the model provider. Swap this file to change provider.
const BASE = process.env.GEMINI_BASE ?? "https://generativelanguage.googleapis.com/v1beta";
// Google retires models on a schedule, so the default is a preference list, resolved against the key at startup (checkModels).
const PREFERRED = ["gemini-3.5-flash", "gemini-3.6-flash", "gemini-2.5-flash", "gemini-2.5-flash-lite"];
export let MODEL = process.env.GEMINI_MODEL ?? PREFERRED[0];
export const EMBED_MODEL = "gemini-embedding-001";
export const EMBED_DIMS = 1024;

export class ProviderError extends Error {}

async function gfetch(path: string, body: unknown, tries = 4): Promise<any> {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(`${BASE}/${path}`, {
        method: "POST",
        headers: { "x-goog-api-key": (process.env.GEMINI_API_KEY ?? "").trim(), "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(180_000),
      });
      if (r.ok) return await r.json();
      if (r.status !== 429 && r.status < 500) {
        const why = await r.json().then((j: any) => String(j?.error?.message ?? "")).catch(() => "");
        throw new ProviderError(`Model provider rejected the request (${r.status}) for ${path.split(":")[0]}${why ? `: ${why.slice(0, 200)}` : ""}`);
      }
      last = new ProviderError(`Model provider unavailable (${r.status})`);
    } catch (e) {
      if (e instanceof ProviderError) throw e;
      const c = (e as any)?.cause?.code ?? (e as any)?.name ?? "unknown";
      console.error("provider fetch failed:", c, (e as any)?.cause?.message ?? (e as any)?.message);
      last = new ProviderError(`Could not reach the model provider (${c})`);
    }
    if (i < tries - 1) await new Promise(res => setTimeout(res, 2000 * (i + 1))); // free-tier rate limits
  }
  throw last;
}

export type Generated = { text: string; truncated: boolean };

export async function generate(system: string, parts: unknown[], opts: { json?: boolean; maxTokens?: number } = {}): Promise<Generated> {
  const d = await gfetch(`models/${MODEL}:generateContent`, {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts }],
    generationConfig: { maxOutputTokens: opts.maxTokens ?? 8192, temperature: 0, ...(opts.json ? { responseMimeType: "application/json" } : {}) },
  });
  const cand = d.candidates?.[0];
  if (!cand) throw new ProviderError("The model returned no answer (the content may have been blocked)");
  const text = (cand.content?.parts ?? []).map((p: any) => p.text ?? "").join("");
  return { text, truncated: cand.finishReason === "MAX_TOKENS" };
}

export async function embed(texts: string[], type: "document" | "query"): Promise<number[][]> {
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += 50) {
    const d = await gfetch(`models/${EMBED_MODEL}:batchEmbedContents`, {
      requests: texts.slice(i, i + 50).map(t => ({
        model: `models/${EMBED_MODEL}`, content: { parts: [{ text: t }] },
        taskType: type === "query" ? "RETRIEVAL_QUERY" : "RETRIEVAL_DOCUMENT", outputDimensionality: EMBED_DIMS,
      })),
    });
    out.push(...d.embeddings.map((e: any) => e.values as number[]));
  }
  return out;
}

export async function checkModels() {
  if (process.env.GEMINI_BASE || !process.env.GEMINI_API_KEY) return;
  try {
    const r = await fetch(`${BASE}/models?pageSize=200`, { headers: { "x-goog-api-key": process.env.GEMINI_API_KEY.trim() }, signal: AbortSignal.timeout(10_000) });
    if (!r.ok) return console.warn(`model check skipped (${r.status}): is GEMINI_API_KEY valid?`);
    const list = ((await r.json()) as any).models as { name: string; supportedGenerationMethods?: string[] }[] ?? [];
    const has = (n: string, m: string) => list.some(x => x.name === `models/${n}` && x.supportedGenerationMethods?.includes(m));
    if (!has(MODEL, "generateContent")) {
      const alt = list.filter(x => x.supportedGenerationMethods?.includes("generateContent") && /flash/.test(x.name)).map(x => x.name.slice(7));
      const pick = process.env.GEMINI_MODEL ? undefined : PREFERRED.find(m => has(m, "generateContent")) ?? alt.find(n => /^gemini-[\d.]+-flash$/.test(n));
      if (pick) { console.warn(`Model "${MODEL}" is not available for this key; using "${pick}".`); MODEL = pick; }
      else console.warn(`WARNING: GEMINI_MODEL "${MODEL}" is not available for this key. Set GEMINI_MODEL in .env to one of: ${alt.slice(0, 6).join(", ") || "(none found)"}`);
    }
    if (!has(EMBED_MODEL, "batchEmbedContents")) console.warn(`WARNING: embedding model "${EMBED_MODEL}" is not available for this key.`);
  } catch (e: any) { console.warn("model check skipped (could not reach the provider):", e?.cause?.code ?? e?.name); }
}
