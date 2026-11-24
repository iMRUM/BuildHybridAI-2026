# Text assistants eval (`tools/texteval`)

A local Chrome page that grades the text assistants (spec §10.3) on Gemini Nano and on cloud models: the plain-English rule writer (P37) and the away digest / Ask-your-home (P36). Design: `docs/superpowers/specs/2026-11-21-p48-text-assistants-eval-design.md`.

## Run

```bash
npm --prefix web run texteval:quota   # http://localhost:5181, quota project (free until Sun 2026-11-22 23:59 PT (Mon 00:00 PT))
npm --prefix web run texteval         # judged project: cloud runs need "main project" ticked
npm --prefix web run test:texteval    # type check + unit tests (no live calls)
```

- In a worktree, set `TEXTEVAL_ENV_DIR=<main checkout>/web` (or `HARNESS_ENV_DIR`) to reuse the gitignored `.env.local` / `.env.quota.local` with the App Check debug token.
- Nano needs a Chrome with the Prompt API ready (`chrome://on-device-internals`). The page skips the nano target and says why when it is not.
- Open the page in its **own window**: P46's harness tab must stay visible (Chrome stalls hidden video), and this page must not cover it.
- The page refuses quota calls after 2026-11-23 07:59 UTC, and re-checks before every call.

## Cases

- `cases/homes.json`: three homes (rooms, cameras, mics).
- `cases/rules.json`: rule-writer sentences with expected modality, rooms (`"all"` = every room with a source of that kind), actions to include or exclude, allowed severities, cooldown, or `ok: false` (must be rejected).
- `cases/logs.json`: digest and Ask cases with their own event logs (short specs; `logEvents` fills the rest), words the answer must and must not contain, whether it must start with "I don't know", and reference facts for the judge. `budget` shrinks the compact-log budget to exercise trimming.
- Every run uses a fixed "now" (`NOW_MS`, 2026-11-21 18:00 UTC) and UTC times. `src/data.test.ts` checks the files.

## Grading

- **Rule writer:** the reply goes through the app's `parseRuleDraft`; a case passes when every expected property holds.
- **Digest / Ask (P56):** each case runs through the app's own `answerDigest` / `answerAsk` (`web/src/inference/text/answer.ts`): the model picks numbered log lines and the app writes the answer, retrying once in the cloud when the pick can't be read (counted as "cloud retries" in the report). Then fixed checks (mentions, forbidden words, "I don't know", ≤4 / ≤3 sentences, no markdown), then, only if they pass, the judge (`gemini-3.8-flash`, temperature 0) scores faithfulness and completeness against the log and the reference. Pass = faithful ≥ 4 and complete ≥ 3. The judge also grades its own model's answers, a possible bias noted in the report.
- Errors and 60 s timeouts are fails, counted apart.
- Cost per answer uses the real token counts and `src/pricing.ts` (the harness's table plus extras). The judge's cost is shown apart.

## Output

**Copy as markdown** gives the table and the Nano-vs-cloud disagreements. **Download JSON** saves the raw run; committed runs live in `results/`. `window.__texteval` exposes the cases and `lastRun` for automation.
