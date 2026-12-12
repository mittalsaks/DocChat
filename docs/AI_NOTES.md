# AI setup and where the AI was wrong

**Tools:** Claude (Claude Code / chat) for scaffolding and review; Gemini inside the product. The rules the AI had to follow are in `CLAUDE.md`. I treated generated code as untrusted: every rule got a test, and I ran the tests against deliberately broken code to prove they bite.

## Main prompts (paraphrased)
1. "Build a multi-tenant RAG app. Rules: user_id on every query, retrieval only from active versions, quotes verified against chunks, hard delete by FK cascade, document text is data. Put all SQL in one file."
2. "Review this repo against the six user needs in the brief; list concrete bugs with reproduction."
3. "Make the PDF path safe for 100+ page documents."

## Where the AI was wrong (and how I caught it)
**1. The chunker orphaned table headings, and the PDF path could silently truncate.** The first generated version transcribed the whole PDF in one model call and trusted the model's own `<<<PAGE n>>>` markers. Two problems, both invisible in the happy path: (a) a long PDF that hits the output limit just comes back shorter, with no error, so the app would "know" 40 pages of a 90-page contract and happily answer; (b) the chunker flushed a section heading as its own 7-character chunk before an oversized table, so table chunks lost the context ("Fees") that makes them findable.
*How I caught it:* I ran `chunkPage` on a synthetic 60-row table under a `## Fees` heading and printed the chunks (`[7, 1472, 1494, 246]` characters: the 7 is the orphaned heading). For (a) I read the page-marker logic and asked "what happens if the model stops early?". Fixes: 8-page batches with page numbers taken from batch position, a completeness check that fails the upload (and saves nothing), heading carried into every chunk; regression tests `headings are not orphaned`, `long PDF`, `truncated`.

**2. Keyword search that rarely fired.** Generated code used `plainto_tsquery`, which ANDs every word, so any natural question longer than a few words returned zero keyword hits and hybrid search quietly degraded to vector-only. Caught by reading the SQL semantics rather than by a failing test; fixed with an OR-ed query built from sanitised tokens (`ftsQuery`, unit-tested including a quoting/injection case).

**3. README claimed things the code did not do.** The generated README said PDFs were parsed "via Claude PDF input" (the code used Gemini), and the eval section was a TODO. Caught during review by diffing README claims against code; every claim in the current README now names a test.

**4. A login bypass the AI introduced while adding Google sign-in.** To equalise login timing for unknown emails the code compares the typed password against a dummy bcrypt hash. When Google-only accounts (no password hash) were added, a Google-only account hit the same path: typing the dummy's own plaintext made `bcrypt.compare` return true, and the check `!r.rows[0] || !ok` let it through. I spotted it while reasoning about what a `null` hash does to that line. The fix is to require the stored hash to exist. I then added a regression test (`a Google-only account cannot be entered with a password, including the dummy`) and confirmed it bites: with the fix reverted, that test fails.

**5. Proving the tests bite.** I removed the `user_id` filter from the search query on purpose: 8 of 20 tests failed (the suite has since grown to 39), including the privacy test. That is the check I trust most.
