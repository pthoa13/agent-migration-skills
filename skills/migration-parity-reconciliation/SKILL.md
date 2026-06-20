---
name: migration-parity-reconciliation
description: STEP 7 of a doc-less migration — re-run the generated testcases against the migrated (new) source to verify it, compare results to the expected/original-source behavior, classify and reconcile every gap, refine, and emit a traceability matrix and migration report. This is the gate that establishes correctness (tính đúng) and full coverage (tính đủ). Outputs migration/<workflow>/05-tests, 07-gap, 08-living-docs, report.md, dashboard.json.
version: 1.1.0
last_updated: 2026-06-14
hooks:
  pre:
    - name: mcp-health-check
      timeout: 10s
  phase:
    phase_1_run_target:
      post: [progress-reporter]
    phase_2_compare:
      post: [progress-reporter]
    phase_3_reconcile:
      post: [progress-reporter]
    phase_4_traceability_report:
      post: [progress-reporter]
---

# Migration Parity & Reconciliation

Close the loop: run the locked cases on the migrated target, compare against the real source results, and decide what to do about every difference. The migration's correctness claim rests entirely on this comparison being between **two real runs**, and its completeness claim rests on the traceability matrix having no orphans.

## Output Language

Vietnamese narration by default; keep symbols/paths/case-ids unchanged.

## When To Use

- **Step 7** of `migration-orchestrator`, after the migrated code is built (Target Implemented).

## Critical Rule — verify against real behavior

The migration is correct only when testcases that **capture real behavior** pass on the migrated code. Two checks:
- `target-results.json` must be `mode: live` (testcases actually executed against the migrated C#).
- The testcases must themselves be trustworthy — ideally validated on the original source in step 5 (`source-results.json mode: live`). If the cases are `spec-only`, the correctness claim is weaker; say so. Comparing a simulated target to a spec-only expectation proves little — flag it and keep the **Verified** gate **amber/red**.

## Required Inputs

- `05-tests/golden-cases/*`, `05-tests/source-results.json` (from step 5, ideally `live`).
- The built migrated target + `05-tests/runtime-profile.json`.
- `06-migration/coverage-map.json` (for completeness checking).

## Workflow

### Phase 1 — Run testcases on the new source (use the real runner + target harness)
Drive the same deterministic runner used in step 5, now against the migrated target. See `migration-orchestrator/references/runtime-and-runners.md`.
1. Build and start the migrated API using `05-tests/runtime-profile.json` (`target.root`, `target.startCommand`, `target.healthUrl`); wait for health. Reuse the same `mock-runtime-server` + seed store as step 5 so external deps behave identically.
2. Run `tools/migration-copilot/runners/http-golden-runner.mjs` with the SAME `MIGRATION_COPILOT_CASES_INDEX`, `MIGRATION_COPILOT_BASE_URL=http://localhost:5000`, `MIGRATION_COPILOT_RESULTS_PATH=…/target-results.json`, `MIGRATION_COPILOT_RUNNER_SIDE=target`, `MIGRATION_COPILOT_SEED_COMMAND=…/file-seed-hook.mjs`. Record `target-results.json` with `mode` + real `observed`.
3. Alternative: host the cases in-process with the target stack's test harness (for example xUnit `WebApplicationFactory` for ASP.NET Core); the HTTP runner above is the language-agnostic default. Apply the same side-effect caveat as step 5 (assert persisted rows / external calls from the mock store, else mark `sideEffects: unverified`).

### Phase 2 — Verify / compare
1. For each case, compare target `observed` vs the expected behavior — against `source-results.json observed` where step 5 captured a live original-source run, otherwise against the case `expected` — under the case's `comparison` rules (`ignoreFields`, `normalize`). Compare status, body shape/content, db side effects, and external calls.
2. Emit `05-tests/parity-results.json`: per case `matched | gap`, with the diff for gaps. Summarize matched/total/gaps.

### Phase 3 — Reconcile & refine gaps
1. Classify each gap: `defect-in-target` (fix codegen), `acceptable-divergence` (record reason, e.g. id/timestamp formatting already normalized), or `open` (owner + reason + follow-up).
2. Loop fixes back to `migration-codegen` where the gap is a target defect; re-run until matched or consciously accepted.
3. Emit `07-gap/open-gaps.json`, `07-gap/parity-report.md`, `07-gap/reconciliation-log.md`.

### Phase 4 — Traceability + report
1. Build `08-living-docs/traceability-matrix.md`: one row per behavior linking spec rule ↔ source symbol/file ↔ testcase ↔ target symbol/file ↔ source result ↔ target result ↔ parity ↔ gap. If the human ran living-docs on the Hyper Dev UI (step 4), enrich rows via `livingdoc_get_links_for_symbol` / `livingdoc_get_links_for_document`; otherwise link in-repo artifacts.
2. Flag any behavior with no row (completeness hole) and any matched row backed by non-live results (correctness hole).
3. Emit `dashboard.json` (gate states + counts) and `report.md` (honest summary incl. live/spec-only mode and open gaps).

### Fallback (degraded)
- Migrated target cannot run live: record `target-results.json.mode = simulated`, keep **Verified** **amber**, and state clearly in the report that correctness is unproven.

## Output Contract

- `parity-results.json`, `open-gaps.json`, `reconciliation-log.md`.
- `traceability-matrix.md` with no orphan behaviors.
- `dashboard.json` + `report.md` reflecting true gate states.

Quality gates:
- **Verified** green only when `target-results.json` is `mode: live` and the testcases were validated on the original source (else amber + noted).
- **Reconciled** green only when every gap has a decision.
- **Traceable** green only when every behavior + coverage-map unit has a matrix row and no matched row relies on simulated/spec-only data.

## Integration With Other Skills

- Consumes `migration-testcase-generation` (cases + source results), `migration-codegen` (migrated target), and `migration-plan` (coverage map).
- Loops fixes back to `migration-codegen`.
- Final report can feed `document-writer` conventions.
