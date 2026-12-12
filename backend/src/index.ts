import express, { NextFunction, Request, Response } from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import crypto from "crypto";
import multer from "multer";
import { rateLimit } from "express-rate-limit";
import { router as auth, requireAuth } from "./auth";
import { listDocs, saveDocument, deleteDoc, findDup, dupMsg, findSimilar, Conflict } from "./db";
import { parseAndChunk, IngestError } from "./ingest";
import { ProviderError, checkModels } from "./gemini";
import { answer, Turn } from "./chat";
import { migrate } from "./migrate";

export const app = express();
app.set("trust proxy", Number(process.env.TRUST_PROXY ?? 0));
app.use(helmet());
app.use(cors({ origin: process.env.WEB_ORIGIN, credentials: true }));
app.use(express.json({ limit: "100kb" }));
app.use(cookieParser());

const MAX_BYTES = 10 * 1024 * 1024;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_BYTES, files: 1 } });
const perUser = (windowMs: number, limit: number, error: string) =>
  rateLimit({ windowMs, limit, keyGenerator: req => String((req as any).uid), validate: false, standardHeaders: true, legacyHeaders: false, message: { error } });
const uploadLimiter = perUser(10 * 60_000, 20, "Too many uploads, slow down.");
const chatLimiter = perUser(60_000, 30, "Too many questions, slow down.");
const uid = (req: Request) => (req as any).uid as number;

app.get("/health", (_q, res) => res.json({ ok: true }));
app.use("/auth", auth);

app.get("/docs", requireAuth, async (req, res) => res.json(await listDocs(uid(req))));

app.post("/docs", requireAuth, uploadLimiter, upload.single("file"), async (req, res, next) => {
  const f = req.file;
  if (!f || !/\.(pdf|txt|md|docx)$/i.test(f.originalname)) return res.status(400).json({ error: "Upload a .pdf, .docx, .txt or .md file (max 10MB)." });
  if (/\.docx$/i.test(f.originalname) && f.buffer.subarray(0, 2).toString() !== "PK") return res.status(400).json({ error: "That file is not a valid .docx." });
  if (/\.pdf$/i.test(f.originalname) && f.buffer.subarray(0, 5).toString() !== "%PDF-") return res.status(400).json({ error: "That file is not a valid PDF." });
  const name = Buffer.from(f.originalname, "latin1").toString("utf8").replace(/[\\/]/g, "_").slice(0, 200); // multer decodes names as latin1
  const replacesId = req.body?.replaces ? Number(req.body.replaces) : undefined;
  try {
    const sha256 = crypto.createHash("sha256").update(f.buffer).digest("hex");
    const dup = await findDup(uid(req), sha256);
    if (dup) throw new Conflict(dupMsg(dup));
    if (replacesId === undefined && req.body?.separate !== "1") {
      const sim = await findSimilar(uid(req), name);
      if (sim) return res.status(409).json({ error: `"${name}" looks like a newer version of "${sim.name}" (v${sim.version}). Choose whether it replaces it.`, similar: sim });
    }
    const { chunks, pages } = await parseAndChunk(name, f.buffer);
    res.json(await saveDocument(uid(req), name, { replacesId, sha256, pages }, chunks));
  } catch (e) { next(e); }
});

app.delete("/docs/:id", requireAuth, async (req, res) => {
  const n = await deleteDoc(uid(req), Number(req.params.id), req.query.scope !== "version");
  n ? res.json({ ok: true, deleted: n }) : res.status(404).json({ error: "Not found" });
});

app.post("/chat", requireAuth, chatLimiter, async (req, res, next) => {
  const q = String(req.body?.question ?? "").trim().slice(0, 1000);
  if (!q) return res.status(400).json({ error: "Question required" });
  const history: Turn[] = (Array.isArray(req.body?.history) ? req.body.history : []).slice(-6)
    .filter((t: any) => (t?.role === "user" || t?.role === "bot") && typeof t.text === "string")
    .map((t: any) => ({ role: t.role, text: t.text.slice(0, 500) }));
  try { res.json(await answer(uid(req), q, history)); } catch (e) { next(e); }
});

// One place that turns errors into clean JSON (never HTML, never stack traces, never document text).
app.use((e: any, _req: Request, res: Response, _next: NextFunction) => {
  if (e instanceof multer.MulterError) return res.status(e.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({ error: e.code === "LIMIT_FILE_SIZE" ? "File too large (max 10MB)." : "Bad upload." });
  if (e instanceof IngestError) return res.status(422).json({ error: e.message });
  if (e instanceof Conflict) return res.status(409).json({ error: e.message });
  if (e instanceof ProviderError) return res.status(502).json({ error: e.message });
  console.error("unhandled:", e?.message ?? e);
  res.status(500).json({ error: "Something went wrong on our side." });
});

export async function start(port = 4000) {
  const s = process.env.JWT_SECRET ?? "";
  if (s.length < 32 || s.startsWith("change-me")) throw new Error("JWT_SECRET must be set to a random string of 32+ chars (run setup.sh / setup.ps1).");
  if (!process.env.GEMINI_API_KEY && !process.env.GEMINI_BASE) throw new Error("GEMINI_API_KEY is not set (run setup.sh / setup.ps1, or put it in .env).");
  await migrate();
  await checkModels();
  const server = app.listen(port, () => console.log(`API on :${port}`));
  server.requestTimeout = 15 * 60_000; // big PDFs take minutes to transcribe
  return server;
}

if (require.main === module) start().catch(e => { console.error(e.message); process.exit(1); });
