---
name: migration-testcase-generation
description: STEP 5 of a doc-less migration — generate testcases covering ALL recovered specs and knowledge, pinning the expected behavior of the system before it is migrated. Produces seedable, comparable testcases (success, boundary, negative/error, partial-failure, auth) with one or more cases per spec rule, plus a runtime profile. Recommended — validate the testcases against the ORIGINAL source first so they provably capture real behavior. Outputs migration/<workflow>/04-behaviors and 05-tests.
version: 1.1.0
last_updated: 2026-06-14
hooks:
  pre:
    - name: mcp-health-check
      timeout: 10s
  phase:
    phase_1_behaviors:
      post: [progress-reporter]
    phase_2_testcases:
      post: [progress-reporter]
    phase_3_runtime_and_validate:
      post: [progress-reporter]
---

# Migration Testcase Generation

Turn every recovered spec rule and behavior into an executable, comparable testcase. These testcases are the **migration oracle** — step 7 runs them against the migrated code to prove correctness. So coverage must be complete (every rule has a case) and each case must capture real behavior, not an assumption.

## Output Language

Vietnamese narration by default; keep symbols/paths/case-ids unchanged.

## When To Use

- **Step 5** of `migration-orchestrator`, after specs are generated (and, ideally, after the human living-docs step).
- Whenever you must pin legacy behavior as tests before porting/refactoring.

## Critical Rule — testcases must capture REAL behavior

A testcase has an `expected` block derived from the spec. Before trusting it as the migration oracle, **run it against the original source** and confirm it passes — recorded in `05-tests/source-results.json` with `mode: live`. A testcase that has never been validated against real behavior can encode a wrong assumption and silently approve a wrong migration. If the original source cannot be run, mark the case `validation: spec-only` and flag the correctness risk.

## Required Inputs

- `02-spec/<workflow>.workflow.json` + business rules from `01-knowledge/business-rules.json` (the coverage checklist).
- `02-spec/integration-contracts.json` (mockable seams).
- `03-impact/risk-register.json` (which areas need the most coverage).
- Runtime access to the source (HTTP base url, or the existing test suite).

## MCP Tool Profile (verified)

- graph_mcp: `query_subgraph` / `search_by_code` / `trace_flow` to enumerate branches, guards, error throws so no error-path is missed; `list_possible_calls` for adapter/factory seams to mock.
- mind_mcp (if docs exist): `sequential_search` for ordered procedures, `hybrid_search` for expected-behavior wording.

## Workflow

### Phase 1 — Behavior cards from specs + knowledge
1. Walk **every** spec rule and recovered behavior; derive observable cases: success, boundary, negative/error, partial-failure, auth-denied. Use graph tracing to confirm each branch exists in code (esp. error throws, fallbacks like synthetic-id, per-target partial failure).
2. Emit one card per behavior in `04-behaviors/behavior-cards/*.json`: `id`, `ruleAnchorId` (links back to the spec rule), `intent`, `preconditions`, `trigger`, `expectedOutcome`, `sideEffects` (db rows, external calls), `evidence`. Index in `04-behaviors/behaviors.json`.

### Phase 2 — Testcase generation
1. Convert each card into a testcase: `seed` (db rows + `externalMocks` for integration seams), `request` (method/path/auth/body), `expected` (status, body contains/shape, db assertions, external calls), `comparison` (`ignoreFields`, `normalize` for ids/timestamps/url-origin).
2. Cover every integration sink from impact analysis as explicit `externalCalls` assertions.
3. Emit `05-tests/golden-cases/*.json` + `index.json`. Every spec rule's `anchorId` must appear in at least one case (coverage map in `index.json`).

### Phase 3 — Runtime profile + validate on original source (use the real runner)
Drive the existing deterministic runner — do NOT hand-type HTTP. See `migration-orchestrator/references/runtime-and-runners.md` for the full contract.
1. Emit `05-tests/golden-cases/index.json` in the runner's shape (`{ workflowId, cases:[{id, behaviorId, kind, path, absolutePath}] }`) and `05-tests/runtime-profile.json` (source/target `kind/root/startCommand/healthUrl/baseUrl/seedStrategy`, aligned to the existing shape).
2. Start the original NestJS source (`npm run dev:backend`, wait for `:3000/health`); optionally start `tools/migration-copilot/runners/mock-runtime-server.mjs` for external deps. Then run `tools/migration-copilot/runners/http-golden-runner.mjs` with `MIGRATION_COPILOT_BASE_URL`, `MIGRATION_COPILOT_CASES_INDEX`, `MIGRATION_COPILOT_RESULTS_PATH=…/source-results.json`, `MIGRATION_COPILOT_RUNNER_SIDE=source`, `MIGRATION_COPILOT_SEED_COMMAND=…/file-seed-hook.mjs`.
3. Set `source-results.json` `mode: live`. Reconcile any case whose `expected` disagrees with real `observed` (real behavior wins; update the case + note the spec gap).
4. **Side-effect caveat:** the HTTP runner only checks status + body-key presence (`observed.database`/`externalCalls` stay empty). For rules about persisted rows or external calls (e.g. `SyncOperation`/`SyncHistory`, `ClusterAdapter.updateWorkloadImage`), assert them from the mock-runtime store / a read-only introspection endpoint and record under the case; otherwise mark the case `sideEffects: unverified`.
5. If an existing source test (`*.spec.ts`) already encodes a behavior, run it as ground truth and link it in the card evidence.

### Fallback (degraded)
- Cannot run source: still generate full cases, set each `validation: spec-only`, set `source-results.json.mode = simulated`, and flag the correctness risk in the report. The kit does not claim correctness from spec-only cases.

## Output Contract

- Behavior cards + testcases with seeds, comparison rules, evidence, and `ruleAnchorId` back-links.
- `index.json` with a **rule → testcase coverage map** (no uncovered rule).
- `runtime-profile.json`; `source-results.json` with `mode` and real `observed` when live.

Quality gates:
- Every spec rule (and business rule) maps to ≥1 testcase (completeness / tính đủ).
- Error/partial-failure/auth paths have cases, not only happy paths.
- Each case is seedable and deterministic under its `comparison.normalize`.
- Cases are validated on the original source (`mode: live`) before being used as the oracle, or explicitly flagged `spec-only`.

## Integration With Other Skills

- Consumes `migration-spec-recovery` + `migration-knowledge-recovery` + `migration-impact-analysis`.
- Feeds `migration-plan` (coverage map) and `migration-parity-reconciliation` (the cases re-run on the migrated code).
- May reuse `testcase-create-utc` / `testcase-create-itc` for formatting conventions.
