export const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export type Me = { email: string; name: string | null; avatar: string | null };
export type Doc = { id: number; name: string; version: number; status: "active" | "superseded"; lineage: string; pages: number; created_at: string; chunks: number };
export type Cite = { document: string; version: number; page: number; section: string | null; quote: string };
export type TraceChunk = { id: number; document: string; version: number; page: number; section: string | null; snippet: string; vecSim: number | null; kwHit: boolean; score: number; cited: boolean };
export type TraceQuote = { document: string; version: number; page: number; quote: string; passage: string; ok: boolean; start?: number; end?: number };
export type Trace = { outcome: "answered" | "no_match" | "model_declined" | "unverified" | "unreadable"; retrieved: TraceChunk[]; quotes: TraceQuote[] };
export type Msg =
  | { role: "user"; text: string }
  | { role: "bot"; text: string; answered: boolean; cites: Cite[]; warnings: string[]; rewritten?: string; error?: boolean; trace?: Trace };

export class ApiError extends Error { constructor(msg: string, public status: number, public data?: any) { super(msg); } }

/** One fetch wrapper: always JSON in/out, always a readable error message, session cookie included. */
export async function api<T = any>(path: string, opts: RequestInit = {}): Promise<T> {
  let r: Response;
  try { r = await fetch(API + path, { credentials: "include", ...opts }); }
  catch { throw new ApiError("Can't reach the server. Is it running?", 0); }
  let body: any = null;
  try { body = await r.json(); } catch { /* non-JSON body */ }
  if (!r.ok) throw new ApiError(body?.error ?? `Request failed (${r.status})`, r.status, body);
  return body as T;
}

export const isPdf = (name: string) => /\.pdf$/i.test(name);
export const where = (name: string, page: number) => (isPdf(name) ? `p.${page}` : `§${page}`);
