# Architecture rules (the AI must follow these; tests enforce most of them)
1. Every SQL query touching documents/chunks MUST filter by user_id. All data access lives in backend/src/db.ts. (test: "privacy")
2. Document text never goes in the system prompt. It goes in a delimited user-message block as DATA; delimiters and file names are sanitised (citations.ts: stripTags/esc). (test: "prompt hardening")
3. The LLM has no tools. Output is JSON; the frontend renders it as plain text (no HTML injection).
4. Retrieval only searches documents with status='active'. (test: "versions")
5. Delete is a hard delete via FK cascade, for a version, a whole document, or the account. No answer caches. (tests: "delete", "account deletion")
6. Every citation quote must be verified against the retrieved chunk, else dropped; no verified citation => refusal. Numbers in the answer that are absent from the cited text produce a visible warning. (tests: "verification")
7. Page numbers come from our own page batching, never from the model's numbering. A PDF is saved only if every page was transcribed. (tests: "long PDF", "truncated")
8. Secrets only in .env (gitignored). The API refuses to start with a weak JWT_SECRET.
9. Provider code (model calls) lives only in backend/src/gemini.ts.

10. Auth: never treat a bcrypt match as success without also checking the stored hash exists (the timing-equaliser DUMMY_HASH is a real hash). Google login requires verified email + matching `state`, and clears the password when linking. (tests: google.test.ts)

# Working style
- Run `npm test` in backend/ after every change. If a rule above has no test, add one first.
- Prefer small pure functions (chunk.ts, citations.ts) so behaviour can be unit-tested without a model.
