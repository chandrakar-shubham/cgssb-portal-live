# Trusted scoring cutover: policy decision record

**Status:** BLOCKED — assessment-owner scoring policy decision required  
**Scope:** Proposed migration from browser-side exam scoring to the trusted scoring Worker  
**Production impact:** None. This record does not authorize a cutover, merge, Worker deployment, Firestore-rule change, or production data migration.

## Executive finding

The trusted Worker is not yet a drop-in replacement for the active exam submission path. The active `src/App.tsx` handler calls `calculateExamScore` with test-level marks and penalties. The Worker resolves question-level overrides and falls back to test-level values. Their defaults and zero-value semantics also differ. These differences can change candidate marks, maximum marks, percentages, and result analytics.

The correct policy cannot be inferred safely from implementation details. An assessment owner must select the authoritative rule and confirm whether already-published tests were authored with test-level or question-level scoring values as their intended contract.

## Observed implementations

| Concern | Current App.tsx / examScoring.ts | Trusted Worker |
|---|---|---|
| Marks source | One test-level `marksPerQuestion` value for every question | Question-level `marks` when present; otherwise test-level default |
| Negative marks source | One test-level `negativeMarksPerQuestion` value for every question | Question-level `negativeMarks` when present; otherwise test-level default |
| Missing test marks | App caller uses `marksPerQuestion || 1` | Test definition defaults to 1 |
| Missing test negative marks | App caller uses `negativeMarksPerQuestion || 0` | Test definition defaults to one-third of default marks |
| Explicit zero test marks | App caller's `|| 1` changes zero to 1 | Nullish fallback preserves zero |
| Explicit zero question marks | The App calculation does not use per-question marks | Worker preserves zero |
| Unsupported formats | App supports broader exam formats in its current domain | Worker fails closed for non-single-answer types |
| Overall negative score | Floors net score at zero | Floors net score at zero |
| Subject score | Floors each subject score at zero | Floors each subject score at zero |
| Precision | Net score / deductions rounded to 2 decimals; max score is unrounded; percentage rounded to 2 decimals | Aggregate score, deduction and max score rounded to 2 decimals; percentage rounded to 2 decimals |

Relevant implementation locations:
- `src/App.tsx`: active submit handler and its `||` defaults
- `src/app/examScoring.ts`: test-level scoring and subject analytics
- `services/trusted-scoring-worker/src/trustedTestDefinition.mjs`: trusted test defaults and per-question validation
- `services/trusted-scoring-worker/src/scoring.mjs`: authoritative per-question scoring

## Concrete divergence examples

1. **Question-level overrides:** two questions each carry 1 mark and 0.25 negative marks, while the test-level defaults are 2 and 0.5. With one correct and one incorrect response, the App scores 1.50 / 4.00 and deducts 0.50. The Worker scores 0.75 / 2.00 and deducts 0.25.
2. **Missing negative-mark policy:** with a 1-mark question and an incorrect answer, the App handler defaults the penalty to 0. The Worker defaults it to one-third of the marks (rounded in the aggregate). Candidate scores differ.
3. **Explicit zero test marks:** the App handler's `0 || 1` fallback treats zero as 1. The Worker preserves zero.
4. **Question types:** the active exam engine supports matching, assertion/reason and multi-statement interactions; the Worker intentionally rejects those types until a scoring contract is implemented.

These are policy-level differences, not merely formatting differences. A silent migration could alter historical comparability and candidate outcomes.

## Decision required from assessment owner

Please choose and document one policy:

### Policy A — Preserve the active App contract
- Test-level marks and negative marks apply uniformly to all questions.
- Missing negative marks mean zero.
- Explicit zero test marks remain subject to a clarified rule; the current App caller accidentally converts zero to one.
- Question-level overrides are ignored or rejected.
- The Worker must reproduce the App's intended (not accidental) semantics exactly.

### Policy B — Adopt per-question scoring as authoritative
- Question-level marks and negative marks apply when present.
- Missing question-level values fall back to test-level values.
- Missing test-level negative marks use a separately approved default (zero or one-third; must be explicit).
- Explicit zero is a valid value and remains zero.
- Published test data must be audited before activation to detect unintended/malformed overrides.

### Policy C — Versioned hybrid policy
- Each published test carries an explicit scoring-policy version.
- Existing tests retain their approved legacy interpretation.
- New tests use the new per-question policy only after authoring validation.
- The Worker rejects tests with missing or unsupported policy versions rather than guessing.

**Recommendation for engineering safety:** Policy C offers the clearest migration and audit trail if legacy tests have mixed authoring conventions. This is a technical recommendation only; it is not an assessment-owner decision or authorization to change candidate scoring.

## Required gates before cutover

- [ ] Assessment owner signs off on one policy and all defaults/zero semantics.
- [ ] Inventory published test metadata and canonical question scoring fields in a non-production environment. Do not export answer keys or student records into the audit report.
- [ ] Build differential fixtures from representative published tests, including zero, omitted, fractional and per-question override cases.
- [ ] Add parity tests for every supported question type and result field.
- [ ] Resolve subject normalization, per-subject score floors, and rounding/max-score precision.
- [ ] Verify submission receipt, review, history, leaderboard, analytics and offline retry compatibility with existing UI consumers.
- [ ] Run synthetic-account integration tests against a dedicated non-production Firebase project.
- [ ] Rehearse idempotent retry, partial failure, rollback and feature-flag disablement.
- [ ] Run load/concurrency tests against the complete trusted submission path, not just static/read-only pages.
- [ ] Obtain explicit operator approval before production cutover.

## Current safeguards

The trusted-scoring feature remains fail-closed. The live `App.tsx` submission handler has not been switched. The Worker is not deployed, production Firestore rules have not been changed, and no production attempt data has been migrated by this work.

## Existing capacity evidence — 2026-12-06 audit

The repository contains a successful distributed **10,000 virtual-user read-only HTTP run**:

- Workflow: [Phase 8 Distributed 10000-VU Promotion Gate](https://github.com/chandrakar-shubham/cgssb-portal-live/actions/runs/38043270055)
- Executed: 2026-10-10; branch: `main`; commit: `941c2de4bba7dd2e45f2e963f86ceb5fa2ca3728`
- Shape: 8 independent shards × 1,250 virtual users, 60 seconds, Firebase Hosting read-only routes; no authentication or writes.
- Aggregate: 551,309 HTTP requests, 66 errors (0.01%), 8,981.7 requests/second, conservative maximum shard p95 27.3 ms; aggregate acceptance passed (error rate ≤1%, p95 ≤2,000 ms).
- All eight shard jobs and the aggregate job completed successfully.

This is valid evidence that the read-only Hosting routes handled that test profile at that point in time. It is **not** evidence of 10,000 authenticated students starting exams, submitting answers, invoking trusted scoring, reading review/history, or writing Firestore attempts. It also predates the current PR's student projection and trusted-scoring changes. The release gate therefore remains: rerun an appropriately controlled load test against the integrated, non-production student journey before trusted-scoring cutover. Do not infer current end-to-end exam capacity from the October read-only result.

The current PR head at the time of this audit is `683fd2b27be83bcb510df9a5adca9bf27db0f898`. On 2026-12-06, CGSSB Firebase Spark CI #931 and Build Integrity #1284 passed on this exact commit. The CI suite includes projection allowlist/type-validation tests, published manifest resolution tests, trusted receipt/submission/review orchestration tests, and static 5k/7.5k/10k promotion-guard checks. These static guards are not new live load runs.

## Student projection hardening status — 2026-12-06

The isolated student-safe projection path now applies explicit top-level and nested allowlists. It validates nested option, statement, matching-column and PYQ appearance fields; validates scalar string/number fields and string arrays; and rejects malformed structured values rather than copying them. Regression tests cover nested answer-key/internal-field injection and malformed value types. The shared published-test manifest resolver rejects unpublished tests, invalid/duplicate question IDs, and question-count mismatches before any projection reads. The isolated loader and trusted review/submission orchestration tests pass in CI.

These are isolated components and CI tests only. The active `src/App.tsx` start/submit flow still uses `loadExamSessionQuestions` against canonical `questions` and browser-side `calculateExamScore`. The student-safe loader is not yet wired into that live flow. The Worker compatibility guard now accepts MCQ plus matching, assertion/reason and multi-statement display formats only when they use the renderer's single A-D answer contract. This is not multi-select or free-text grading support. Do not tighten canonical-question Firestore reads or switch the live loader/submission handler until those integrations and all release gates above are complete.

## Client/Worker question-type preflight parity — 2026-12-06

The isolated student-client compatibility guard previously accepted only the literal `mcq` type, while the Worker scorer accepted the verified single-answer aliases `single`, `single-choice`, `mcq`, `multiple-choice`, and the legacy empty type. This could reject a valid single-answer test before submission even though the Worker could score it.

- Updated `src/app/trustedScoringCompatibility.ts` to use the same normalized alias set as the Worker (case-insensitive).
- Added integrated trusted-journey regression coverage for all accepted aliases, including uppercase `MCQ`.
- Structured types (`matching`, `assertion_reason`, `multi_statement`) remain rejected before submission; this change does not invent their grading semantics.
- Both workflows passed on commit `82a0299b91d261ae6b9b118b2cea2c16d744c9c3`:
  - [CGSSB Firebase Spark CI #934](https://github.com/chandrakar-shubham/cgssb-portal-live/actions/runs/47649466873)
  - [Build Integrity & Verification #1287](https://github.com/chandrakar-shubham/cgssb-portal-live/actions/runs/47649466887)

This is a preflight compatibility correction only. The active `App.tsx` submission path remains browser-scored; the trusted Worker is not deployed or enabled. Assessment-owner scoring policy, full question-type parity, non-production Firestore integration, and end-to-end authenticated load testing remain release blockers.

## Structured question presentation compatibility — 2026-12-06

Source inspection confirmed that `QuestionRenderer` renders the matching, assertion/reason and multi-statement stems separately, but all three use the same shared option grid as MCQ. The UI labels it “Select one option”, calls `onSelectOption(optLabel)`, and compares the selected A-D label with the canonical `correctOption`. Therefore these are structured *presentation* types with a single keyed answer in the active exam UI, not independent multi-answer scoring algorithms.

The trusted path now allows these three types under that exact contract:
- `src/app/trustedScoringCompatibility.ts` accepts the three normalized type values while continuing to require 2–4 unique A-D options.
- `services/trusted-scoring-worker/src/trustedTestDefinition.mjs` accepts the same type values and still requires a canonical A-D `correctOption`.
- `services/trusted-scoring-worker/src/scoring.mjs` applies the same one-key A-D grading primitive to these types.
- Regression tests cover the trusted definition, scoring primitive, and integrated student preflight; unsupported formats such as essay, multiple-correct and drag-and-drop remain rejected.

This does **not** claim support for true multi-select matching, free-text answers, drag-and-drop, or question-specific partial-credit algorithms. If a future question format changes the response shape or grading semantics, it must receive a separate versioned contract and tests before being enabled.

No candidate scoring formula, marks/penalty default, zero semantics, rounding, or subject aggregation policy was changed. The assessment-owner decision gate remains in force.

### CI verification for structured question presentation support

The compatibility implementation and regression suite passed both workflows on commit `7aaf7260cac3ea0534c1685f9ac674aaa5e85739`:
- [CGSSB Firebase Spark CI](https://github.com/chandrakar-shubham/cgssb-portal-live/actions/runs/47650750793) — success.
- [Build Integrity & Verification](https://github.com/chandrakar-shubham/cgssb-portal-live/actions/runs/47650750799) — success.

Verified in that run: Worker security tests, trusted student journey tests, Firestore emulator authorization tests, TypeScript validation, read-bound guards, 5k/7.5k/10k promotion guards, and production bundle build/artifact integrity. These are CI and emulator checks; they are not a live Firebase integration, Worker deployment, or authenticated 10,000-student load test.


## Subject taxonomy parity audit — 2026-12-06

A direct comparison of the active App and trusted Worker found a subject-analytics compatibility gap. The App's `calculateExamScore` calls `normalizeSubjectName(q.subject, questionText)` from `src/utils/taxonomyMigration.ts`; the Worker currently keeps a non-empty raw `question.subject` and substitutes `General` for a blank subject.

Verified examples:
- `Chhattisgarh Special Knowledge` is normalized by the App to `Chhattisgarh General Studies`, while the Worker retains `Chhattisgarh Special Knowledge`.
- An empty/whitespace subject is normalized by the App to `Chhattisgarh General Studies`, while the Worker emits `General`.
- In the trusted submission service, these become two separate persisted `sectorAnalysis` entries; the App combines them under one normalized subject.

Regression coverage now exists at both the pure Worker scoring level and the actual `submitTrustedAttempt` service/persistence boundary. The tests intentionally document the mismatch and do not change candidate-visible results.

**Cutover implication:** subject aggregation is not yet compatible. Before activation, the project needs one approved, shared taxonomy contract (including context-sensitive combined-subject handling and blank-subject fallback), used consistently by App scoring, Worker question results, and persisted subject analytics. Do not apply an ad-hoc label map or silently rewrite historical attempts. The existing assessment-owner scoring-policy gate remains separate and still applies.

The audit test commit `db7a1243a8b87af078b2b90b2333a026474fa920` passed both CI workflows:
- [CGSSB Firebase Spark CI](https://github.com/chandrakar-shubham/cgssb-portal-live/actions/runs/47658776787) — success.
- [Build Integrity & Verification](https://github.com/chandrakar-shubham/cgssb-portal-live/actions/runs/47658776873) — success.

The follow-up service-level regression test is in commit `3c9424d2640f45bfbb831ee4da491281b12b290c`; its CI result is pending. No production scoring behavior, attempt data, Firestore rules, or deployment has been changed.
