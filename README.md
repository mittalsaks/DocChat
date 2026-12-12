# Chat With Your Documents

Sign up, upload PDFs, Word (.docx) or text files, and ask questions in plain language. Every answer shows **where it came from** (document, version, page, exact quote), your documents are **private**, newer versions **replace** older ones, tables survive parsing, hostile documents are treated as **data not instructions**, and delete means **gone**.

TypeScript throughout: Next.js 14 + Tailwind (web), Express (api), Postgres + pgvector.

## Run it (one command)

```bash
# 1. create .env (asks for a Gemini API key; free key: https://aistudio.google.com/apikey)
.\setup.ps1          # Windows PowerShell      (macOS/Linux: bash setup.sh)
# 2. start everything
docker compose up --build
# web http://localhost:3000    api http://localhost:4000
```

**Tests need no Docker and no API key** (in-memory Postgres + pgvector, fake model API):
```bash
cd backend && npm install && npm test        # 39 tests: unit + end-to-end over real HTTP and real SQL
```
**Live evaluation against the real model** (stack running): `cd backend && npm run eval` (writes `eval/results.md`; `-- --text` skips PDF parsing).

## Interface
Dark theme throughout. The right-hand **evidence panel** (wide screens) draws, for every question, a verified-quotes gauge, a retrieval funnel (searched > quotes proposed > verified > used) and a scatter of the passages by meaning-similarity vs relevance; the left shows a per-page heat-strip for each document and the library donut shows passages per document. All charts are dependency-free SVG computed from the request's own trace (nothing stored).

## See how an answer was found (explainability)
Every answer has a **"How this answer was found"** panel: the passages searched with their relevance bars (meaning score + keyword hit), which ones were used, and a **side-by-side quote check**: what the model quoted vs. your stored text with the verified span highlighted (or a red "not found" for a rejected quote). Refusals say *why* (nothing close / model declined / quotes unverifiable). A **page heat-strip** under each document shows which pages the last question looked at. This is computed per request from your own data and **not stored**. Tests: `trace: ...` in `e2e.test.ts`, `checkQuotes` in `unit.test.ts`.

## Google sign-in (optional, 3 minutes)
The "Continue with Google" button appears only when configured. In [Google Cloud Console](https://console.cloud.google.com/apis/credentials): **Create credentials > OAuth client ID > Web application**, add the authorised redirect URI `http://localhost:4000/auth/google/callback`, then put `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env` (or answer the prompts in `setup.ps1`) and restart. If the consent screen is in "Testing" mode, add your Google account under **Test users**.
Design: server-side authorization-code flow (the client secret never reaches the browser), random `state` cookie for CSRF, only **verified** Google emails accepted. If a password account with that email already exists, Google is linked to it **and its password is cleared**, because email signup doesn't verify ownership and otherwise someone could pre-register a victim's address and keep access (account pre-hijacking). Covered by `backend/test/google.test.ts` (fake Google, 7 tests).

## How it works

```mermaid
flowchart LR
  U[Upload] --> V[validate type, size, magic bytes] --> P["split PDF into 8-page batches<br/>(pdf-lib)"]
  P --> T["Gemini reads each batch natively<br/>tables -> markdown, 3 in parallel"] --> C["heading-aware chunking<br/>tables kept whole, header repeated"]
  C --> E[embed] --> DB[(Postgres + pgvector<br/>user_id on every row)]
  Q[Question] --> R["rewrite follow-ups<br/>(history used only here)"] --> S["hybrid search: vector + keyword, RRF<br/>WHERE user_id AND status='active'"]
  DB --> S --> A["answer from excerpts only (JSON)"] --> VER["verify every quote against the chunk<br/>check numbers; else refuse"] --> OUT[answer + citations + warnings]
```

## The six things users told us, and what I did

| Users said | Decision | Proven by test |
|---|---|---|
| "A wrong answer is worse than no answer; show me the source" | The model must quote; **each quote is checked against the stored chunk**, unverifiable answers become "I couldn't find this". Numbers in the answer that aren't in the cited text raise a visible warning. | `verification`, `unanswerable` |
| "My documents are private" | `user_id` on every row and in every query, single data layer, per-user rate limits, no shared caches, no content in logs. | `privacy` (B cannot see, cite, delete or "replace" A's docs) |
| "I upload newer versions" | Same filename = new version. A renamed file that looks like a newer version (`policy_final (2).pdf` vs `policy.pdf`) triggers a "replace it?" prompt instead of silently leaving both live; the dropdown still works too. Old versions are excluded from retrieval, and the UI says so. Identical re-uploads are rejected (SHA-256). | `versions` |
| "Long PDFs full of tables" | PDFs are cut into 8-page batches and read natively by a multimodal model so tables become markdown tables. **Page numbers come from batch position, not model output.** Tables are never split mid-row; if split, the header row repeats; each chunk knows its section heading. A PDF is saved only if every page came back. | `long PDF`, `truncated`, chunk unit tests |
| "I don't know what's in documents others wrote" | Document text is untrusted DATA in a delimited user message, delimiter-breaking text and file names are sanitised, no tools, JSON out, plain-text rendering. Transcription prompt also forbids following document instructions. | `prompt hardening`, `eval` injection case |
| "When I delete, it's gone" | Hard delete with FK cascade (the on-screen conversation is cleared too): removing a document removes **all its versions**, chunks and embeddings; single versions can be removed (rolls back to the previous); **Delete my account** erases everything. No answer cache exists. | `delete`, `account deletion` |

## Decisions and trade-offs
- **Refuse over guess.** The system would rather say "not found" than be fluent and wrong. Cost: some answerable questions get refused (see eval).
- **Exact vector search, no ANN index.** An HNSW/IVF index with a `user_id` filter can silently drop a small tenant's vectors (post-filtering). Exact scan of one user's rows is correct and fast at this scale. At scale: partition by tenant or use iterative scans.
- **Hybrid retrieval** (vector + keyword, reciprocal-rank fusion) because exact terms (clause numbers, SKUs, names) are where pure embeddings fail.
- **Multimodal PDF reading instead of a text extractor** so merged cells, multi-column layouts and scans survive; pdf-lib only counts and slices pages.
- **Synchronous upload.** Simple and honest ("nothing saved unless every page is read"); a queue is the first thing I'd add (below).
- **Model provider isolated in one file** (`gemini.ts`). The default model is a preference list resolved against your key at startup, because Google retires model versions on a schedule.
- **Word files** are parsed locally (mammoth, tables kept as markdown tables), no model call.
- **Auth:** email+password (bcrypt, httpOnly SameSite=Lax cookie, rate limits, equalised login timing) and Google sign-in (above).
- **UI motion is decoration, never a trust signal:** the 3D hero is pure CSS (no WebGL, no dependency), respects `prefers-reduced-motion`, and the answer typewriter only animates text that was already fully verified.
- **Chat history is deliberately not persisted.** A stored transcript is derived data that would have to be erased when a source document is deleted; "delete means gone" is worth more than scrollback.

## What I chose not to build (and why)
OAuth/teams/sharing (each adds a privacy surface), background job queue + progress UI, streaming answers, OCR tuning, multi-language, answer caching (would violate "gone when deleted"), per-answer LLM-as-judge. Scope went to the six requirements.

## Biggest risks
1. **Provider privacy.** The free Gemini tier may use submitted data to improve Google's models. That conflicts with "my documents are private". For real customers: paid tier or a no-training provider (only `gemini.ts` changes).
2. **"Verified" is narrower than "true".** A quote is proven to exist in *our transcription* of the PDF, not in the original file, and a quote can be real but misread. Mitigations: batching, completeness check, citations always visible; not eliminated. A human-checkable page viewer is the next feature.
3. **Complex tables / scans** can be mis-transcribed; no per-table confidence yet.
4. **Prompt injection** is mitigated in layers, never solved; quote verification limits damage because injected claims must still quote a real chunk.
5. **Upload cost/latency:** a 150-page PDF is ~19 model calls. Needs a queue, quotas and progress.
6. **Operational:** single Postgres, no backups, no audit log, in-memory rate limits (per process).

## AI setup
See [`CLAUDE.md`](CLAUDE.md) (rules the AI had to follow; most are enforced by tests). Main prompts and the build log are in [`docs/AI_NOTES.md`](docs/AI_NOTES.md), including **where the AI was wrong and how I caught it**.

## Repo map
`backend/src`: `db.ts` (all SQL), `chunk.ts` (pure), `citations.ts` (pure), `ingest.ts`, `chat.ts`, `gemini.ts`, `auth.ts`, `index.ts` - `backend/test` (unit, e2e, fakes) - `backend/eval` (fixtures, 23 questions, runner) - `web/app` (UI) - `docs/DEMO.md` (video script).
