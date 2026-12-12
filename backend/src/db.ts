import { pool } from "./pool";

// ALL data access is scoped by user_id in this file (CLAUDE.md rule 1).
const vec = (v: number[]) => `[${v.join(",")}]`;

export class Conflict extends Error {}
export const dupMsg = (d: { name: string; version: number }) => `This exact file is already uploaded as ${d.name} (v${d.version}).`;

export const listDocs = (userId: number) =>
  pool.query(
    `SELECT d.id, d.name, d.version, d.status, d.lineage, d.pages, d.created_at,
            (SELECT count(*)::int FROM chunks c WHERE c.document_id = d.id AND c.user_id = $1) AS chunks
     FROM documents d WHERE d.user_id = $1 ORDER BY d.lineage, d.version DESC`, [userId]).then(r => r.rows);

export const findDup = (userId: number, sha: string) =>
  pool.query("SELECT name, version FROM documents WHERE user_id=$1 AND sha256=$2 AND status='active'", [userId, sha]).then(r => r.rows[0] as { name: string; version: number } | undefined);

export const userExists = (userId: number) =>
  pool.query("SELECT 1 FROM users WHERE id=$1", [userId]).then(r => r.rows.length === 1);

export type NewChunk = { page: number; heading: string | null; content: string; embedding: number[] };

export async function saveDocument(userId: number, name: string, opts: { replacesId?: number; sha256: string; pages: number }, chunks: NewChunk[]) {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await c.query("SELECT pg_advisory_xact_lock($1)", [userId]); // serialize concurrent uploads of one user's versions

    const dup = await c.query("SELECT name, version FROM documents WHERE user_id=$1 AND sha256=$2 AND status='active'", [userId, opts.sha256]);
    if (dup.rows[0]) throw new Conflict(dupMsg(dup.rows[0]));

    let lineage = name;
    if (opts.replacesId != null) {
      const r = await c.query("SELECT lineage FROM documents WHERE id=$1 AND user_id=$2", [opts.replacesId, userId]);
      if (!r.rows[0]) throw new Conflict("The document you chose to replace was not found.");
      lineage = r.rows[0].lineage;
    } else {
      const r = await c.query("SELECT lineage FROM documents WHERE user_id=$1 AND name=$2 ORDER BY version DESC LIMIT 1", [userId, name]);
      if (r.rows[0]) lineage = r.rows[0].lineage;
    }
    const prev = await c.query("SELECT COALESCE(MAX(version),0) v FROM documents WHERE user_id=$1 AND lineage=$2", [userId, lineage]);
    await c.query("UPDATE documents SET status='superseded' WHERE user_id=$1 AND lineage=$2", [userId, lineage]);
    const version = prev.rows[0].v + 1;
    const d = await c.query(
      "INSERT INTO documents(user_id,name,version,lineage,sha256,pages) VALUES($1,$2,$3,$4,$5,$6) RETURNING id",
      [userId, name, version, lineage, opts.sha256, opts.pages]);
    await c.query(
      `INSERT INTO chunks(user_id,document_id,page,heading,content,embedding)
       SELECT $1, $2, t.p, t.h, t.c, t.e::vector FROM unnest($3::int[], $4::text[], $5::text[], $6::text[]) AS t(p,h,c,e)`,
      [userId, d.rows[0].id, chunks.map(x => x.page), chunks.map(x => x.heading), chunks.map(x => x.content), chunks.map(x => vec(x.embedding))]);
    await c.query("COMMIT");
    return { id: d.rows[0].id as number, version, replaced: prev.rows[0].v > 0 };
  } catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); }
}

/** Hard delete (FK cascade removes chunks + embeddings). allVersions=true removes the whole lineage. */
export async function deleteDoc(userId: number, id: number, allVersions: boolean) {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const d = await c.query("SELECT lineage, status FROM documents WHERE id=$1 AND user_id=$2", [id, userId]);
    if (!d.rows[0]) { await c.query("ROLLBACK"); return 0; }
    const del = allVersions
      ? await c.query("DELETE FROM documents WHERE user_id=$1 AND lineage=$2", [userId, d.rows[0].lineage])
      : await c.query("DELETE FROM documents WHERE id=$1 AND user_id=$2", [id, userId]);
    if (!allVersions && d.rows[0].status === "active") // deleting the live version rolls back to the previous one
      await c.query(`UPDATE documents SET status='active' WHERE id = (SELECT id FROM documents WHERE user_id=$1 AND lineage=$2 ORDER BY version DESC LIMIT 1)`, [userId, d.rows[0].lineage]);
    await c.query("COMMIT");
    return del.rowCount ?? 0;
  } catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); }
}

export const deleteAccount = (userId: number) => pool.query("DELETE FROM users WHERE id=$1", [userId]).then(r => r.rowCount);

/** Natural-language question -> OR-ed keyword query (plainto_tsquery ANDs every word, which almost never matches a question). */
export function ftsQuery(question: string): string {
  const seen = new Set<string>();
  for (const t of question.toLowerCase().match(/[a-z0-9]+/g) ?? []) if (t.length > 2) seen.add(t);
  return [...seen].join(" | ");
}

export type Hit = { id: number; page: number; heading: string | null; content: string; name: string; version: number; sim: number; rrf: number; vecSim: number | null; kwHit: boolean };

export async function hybridSearch(userId: number, question: string, qEmb: number[], k = 14) {
  const base = `FROM chunks c JOIN documents d ON d.id=c.document_id WHERE c.user_id=$1 AND d.user_id=$1 AND d.status='active'`;
  const sel = `SELECT c.id,c.page,c.heading,c.content,d.name,d.version`;
  const v = await pool.query(`${sel}, 1-(c.embedding <=> $2::vector) AS sim ${base} ORDER BY c.embedding <=> $2::vector LIMIT 24`, [userId, vec(qEmb)]);
  const q = ftsQuery(question);
  const t = q ? await pool.query(`${sel}, ts_rank(c.tsv, to_tsquery('english',$2)) AS sim ${base} AND c.tsv @@ to_tsquery('english',$2) ORDER BY sim DESC LIMIT 24`, [userId, q]) : { rows: [] as any[] };

  const merged = new Map<number, Hit>();   // reciprocal rank fusion
  const entry = (r: any) => merged.get(r.id) ?? { ...r, sim: 0, rrf: 0, vecSim: null, kwHit: false } as Hit;
  v.rows.forEach((r: any, i: number) => { const e = entry(r); e.rrf += 1 / (60 + i); e.vecSim = Number(r.sim); e.sim = e.vecSim; merged.set(r.id, e); });
  t.rows.forEach((r: any, i: number) => { const e = entry(r); e.rrf += 1 / (60 + i); e.kwHit = true; merged.set(r.id, e); });
  return {
    chunks: [...merged.values()].sort((a, b) => b.rrf - a.rrf).slice(0, k),
    bestSim: Number(v.rows[0]?.sim ?? 0),
    ftsHits: t.rows.length,
  };
}

/** "policy.pdf" and "policy_final (2).pdf" are probably the same document: strip version-ish words and compare. */
const NOISE = /^(v\d+|final|copy|new|newer|latest|old|updated|revised|draft|rev\d*|\d{4}|\d{1,2}|\d{8})$/;
export function baseName(name: string): { key: string; stripped: boolean } {
  const toks = name.toLowerCase().replace(/\.[a-z0-9]+$/, "").split(/[^a-z0-9]+/).filter(Boolean);
  const kept = toks.filter(t => !NOISE.test(t));
  return { key: kept.join(" "), stripped: kept.length !== toks.length };
}
/** A live document with a different name that looks like an earlier version of this upload. */
export async function findSimilar(userId: number, name: string) {
  const mine = baseName(name);
  if (!mine.key) return undefined;
  const rows = (await pool.query("SELECT id, name, version FROM documents WHERE user_id=$1 AND status='active'", [userId])).rows as { id: number; name: string; version: number }[];
  return rows.find(d => d.name !== name && baseName(d.name).key === mine.key && (mine.stripped || baseName(d.name).stripped));
}
