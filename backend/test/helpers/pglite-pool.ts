// Test-only: swaps the `pg` Pool for an in-memory Postgres (PGlite + pgvector) so the whole suite
// runs with no Docker and no API key. SQL is exactly what production runs.
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite/vector";

export const db = new PGlite({ extensions: { vector } });

async function run(text: string, params?: unknown[]) {
  if (params === undefined) { const rs = await db.exec(text); const last = rs[rs.length - 1]; return { rows: last?.rows ?? [], rowCount: last?.affectedRows ?? 0 }; }
  const r = await db.query(text, params as any[]);
  return { rows: r.rows as any[], rowCount: r.affectedRows ?? r.rows.length };
}

class FakePool {
  query = run;
  async connect() { return { query: run, release() {} }; }
  async end() {}
}
// eslint-disable-next-line @typescript-eslint/no-var-requires
require("pg").Pool = FakePool;
