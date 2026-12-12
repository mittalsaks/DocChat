import fs from "fs";
import path from "path";
import { pool } from "./pool";

export async function migrate(retries = 20) {
  const sql = fs.readFileSync(path.join(__dirname, "../sql/schema.sql"), "utf8");
  for (let i = 0; ; i++) {
    try { await pool.query(sql); return; }
    catch (e) { if (i >= retries) throw e; await new Promise(r => setTimeout(r, 1500)); }
  }
}
