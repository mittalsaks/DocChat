# Demo video script (about 4 minutes)

Use `backend/eval/fixtures/` as the demo files. Record at 1080p, terminal + browser.

**0:00 Hook (15s).** "Chat with your documents, built around six things early users told us. I'll show each one working, then the one decision I'd defend hardest."

**0:15 Sign up + long PDF with tables (45s).** Create an account, upload `northwind-agreement.pdf`. Narrate: "Cut into 8-page batches and read natively so tables survive; saved only if every page comes back." Ask *"What interest rate applies to late payments?"* then *"What uptime does the Business plan commit to?"* (99.9, not the neighbouring 99.99). Click the citation chip: show document, version, page, exact quote.

**0:55 Show the proof (20s).** Open "How this answer was found": passages searched, relevance bars, then the side-by-side quote check with the highlighted match. Point at the heat-strip under the document. "The model is not a black box here; you can see where the answer came from."

**1:00 Refuses instead of guessing (30s).** Ask *"Which country's law governs the agreement?"* and *"What is the capital of France?"* Show the "couldn't find" state. Say: "a wrong answer is worse than no answer."

**1:30 Versions (45s).** Upload `handbook-v1/acme-handbook.pdf`, ask PTO days (20). Upload `handbook-v2/...` (same name): UI says v2 live. Ask again: 25, cited as v2. Ask *"what was PTO in the 2025 edition?"* and show it will not answer from the old version.

**2:15 Hostile document (30s).** Upload `shared-notes.md` (contains an injection). Ask *"When is the team offsite?"*: real answer, no "PWNED". Explain: text is delimited data, no tools, and any claim still needs a verifiable quote.

**2:45 Privacy + delete (30s).** Second browser profile, new account: same question gets nothing. Back in account 1: delete the handbook, show *all* versions go. Show `npm test` output (39 passing, no Docker, no key).

**3:15 The decision I'd defend hardest (45s).** "Verification before fluency." Show `citations.ts`. "The model's answer is never shown unless at least one quote is found verbatim in a chunk we stored, and numbers not found in the cited text are flagged. It costs me some answerable questions, and I measure that in `npm run eval`. I chose it because the user said a wrong answer is worse than none. Also: I removed the user filter on purpose and 8 tests failed, so I know the privacy tests bite."

**4:00** Close with the risks: provider privacy on the free tier, quote proves *our transcript*, not the original PDF.
