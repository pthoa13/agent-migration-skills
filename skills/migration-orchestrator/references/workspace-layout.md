# Migration Workspace Layout

Canonical artifact tree. Every `migration-*` skill reads and writes here. One directory per workflow keeps a migration auditable and resumable.

```
migration/<workflow_id>/
  00-intake/
    project-profile.json        # language, framework, tests, API, DB, deploy
    source-inventory.json       # files/symbols relevant to the workflow
    mcp-health.json             # { mode, graphMcp, mindMcp } from a REAL audit call
    pipeline-state.json         # orchestrator-owned gate state machine (resumable)
  01-knowledge/                 # STEP 2
    module-map.json             # modules, owners, entry points (graph_mcp evidence)
    api-inventory.json          # endpoints: method, path, auth, handler, evidence
    domain-model.json           # entities, fields, relations, persistence
    workflow-candidates.json    # discovered workflows + confidence
    business-rules.json         # [{id, statement, mechanism, evidence[], confidence}]
  02-spec/                      # STEP 3
    <workflow>.workflow.json     # intent, actors, rules (with anchorId), api contract, confidence, openQuestions
    api-contract.json
    integration-contracts.json
    living-docs-handoff.md       # STEP 4 handoff: anchor -> source map for the Hyper Dev UI
  03-impact/                    # STEP 1 (runs first)
    <workflow>.impact.json       # dependency graph, callers/callees, blast radius
    risk-register.json           # per-area risk + reason + test scope
    migration-order.json         # safe ordering (compute_scc + topological_sort)
  04-behaviors/                 # STEP 5
    behaviors.json               # index of behavior cards
    behavior-cards/*.json        # one observable behavior each (incl. error paths), with ruleAnchorId
  05-tests/                     # STEP 5 (gen + validate) and STEP 7 (re-run)
    golden-cases/*.json          # seedable, comparable testcases; index.json has rule->case coverage map
    runtime-profile.json         # how to start/health/seed source & target
    source-results.json          # original-source behavior validated in step 5 (mode: live|simulated)
    target-results.json          # migrated-code behavior from step 7
    parity-results.json          # matched/gaps per case
  06-migration/                 # STEP 6
    migration-plan.md            # ordered, per-unit plan (correctness + completeness)
    coverage-map.json            # rule <-> testcase <-> target-unit table
    target-architecture.json     # target project layout + mapping decisions
    module-status.json           # which files were generated, from which spec rule
  07-gap/
    open-gaps.json
    parity-report.md
    reconciliation-log.md        # decision per gap: fix | accept | open(owner,reason)
  08-living-docs/
    traceability-matrix.md       # spec ↔ source ↔ behavior ↔ test ↔ target ↔ gap
    links-report.json
  dashboard.json                 # gate states + counts
  report.md                      # human-readable migration report
```

## Evidence requirement

Every JSON artifact carries an `evidence` field listing the MCP labels (see `migration-mcp-playbook.md`) and `sourceFiles` used. An artifact with no evidence is treated as a draft, not a recovered fact.

## Mode honesty

- `source-results.json` (step 5, original source) / `target-results.json` (step 7, migrated code) must record `mode`. Only `mode: live` satisfies the **Behavior Pinned** / **Verified** gates.
- A testcase validated only against the spec (never run on the original source) is `validation: spec-only` — allowed for speed but weakens the correctness claim and must be flagged in `report.md`.
- `simulated` runs are allowed for fast iteration but mark the gate **amber**.

## Traceability matrix shape

| Behavior | Spec rule (anchorId) | Source symbol/file | Testcase | Target symbol/file | Source result | Target result | Parity | Gap |
|---|---|---|---|---|---|---|---|---|

No behavior or coverage-map unit may be missing a row (completeness / tính đủ). No row may show `matched` parity unless backed by a live target run against testcases that capture real behavior (correctness / tính đúng).
