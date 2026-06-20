# Migration Pipeline Runbook

Canonical, copy-paste runbook for the doc-less migration SDLC kit. Two scopes: **program** (P0, run once) then **workflow** (7 steps, run per backlog item). Replace `service-synchronization` with your target workflow.

Invocation per host: Claude Code → agent name (`workflow-discovery-agent`, …) or skill `/migration-…`; Copilot-compatible hosts → installed skills under `.github/skills`; Codex-compatible hosts → installed skills under `.codex/skills`. Heavy detail lives in each installed `migration-*/SKILL.md`; the prompts below are triggers that reference them.

## Overview

| # | Scope | Agent / Skill | Input | Output | Gate |
|---|---|---|---|---|---|
| P0 | program | `workflow-discovery-agent` / `migration-workflow-discovery` | repo | `migration/_program/{workflow-inventory, coverage-ledger, migration-backlog}.json`, `program-dashboard.md` | Program Inventory Complete (orphans empty) |
| 0 | workflow | `migration-orchestrator` | repo, workflowId, target | `00-intake/{project-profile, mcp-health, pipeline-state}.json` | Intake Complete + MCP Audited |
| 1 | workflow | `impact-mapper-agent` / `migration-impact-analysis` | project-profile | `03-impact/{*.impact, risk-register, migration-order}.json` | Impact Known |
| 2 | workflow | `knowledge-recovery-agent` / `migration-knowledge-recovery` | `03-impact/*` | `01-knowledge/{module-map, api-inventory, domain-model, workflow-candidates, business-rules}.json` | Knowledge Recovered |
| 3 | workflow | `spec-analyst-agent` / `migration-spec-recovery` | `01-knowledge/*` | `02-spec/{*.workflow, api-contract, integration-contracts}.json` + `living-docs-handoff.md` | Spec Recoverable + Living-Docs-Ready |
| 4 | workflow | **HUMAN — Hyper Dev UI** | specs + handoff | living-docs links | (confirm handoff) |
| 5 | workflow | `behavior-test-agent` / `migration-testcase-generation` | `02-spec/*`, business-rules | `04-behaviors/*`, `05-tests/golden-cases/* + index.json`, `runtime-profile.json`, `source-results.json` (live) | Behavior Pinned |
| 6a | workflow | `migration-engineer-agent` / `migration-plan` | specs, rules, coverage | `06-migration/{coverage-map.json, migration-plan.md}` | Plan Approved |
| 6b | workflow | `migration-engineer-agent` / `migration-codegen` | plan + coverage-map | `<target-root>/*`, `06-migration/{target-architecture, module-status}.json` | Target Implemented |
| 7 | workflow | `fit-gap-reconciliation-agent` / `migration-parity-reconciliation` | golden-cases, source-results, C# target | `05-tests/target-results.json`, `parity-results.json`, `07-gap/*`, `08-living-docs/traceability-matrix.md`, `dashboard.json`, `report.md` | Verified + Reconciled + Traceable |

Full project = run P0 once, then loop the 7 steps for each `workflowId` in `migration-backlog.json` order, into one shared target root.

```
workflow-discovery-agent <repo>            # P0: inventory + backlog (once)  -> ensures COMPLETENESS
for workflowId in migration-backlog order:
    migration-orchestrator <workflowId>    # 7 steps per workflow            -> ensures CORRECTNESS per slice
```

---

## Prompts

### P0 — Discover all workflows (run once; ensures COMPLETENESS)
```
Run STEP P0 (program scope) for this repo: follow the installed migration-workflow-discovery skill.
Use hyper-graph with the repository parser/database: list_up_entrypoint, search_by_code(route decorators/prefixes), find_workflows_containing, query_subgraph, find_path_between_module, compute_scc, topological_sort, plan_file_dependency_order.
Assign EVERY controller/endpoint/module/entity to a workflow; coverage-ledger.json orphans MUST be empty; reconcile counts vs the real repo.
Write migration/_program/{workflow-inventory.json, coverage-ledger.json, migration-backlog.json, program-dashboard.md}.
STOP at gate "Program Inventory Complete" and show the workflow list + recommended migration order.
```
Then take the first `workflowId` from `migration-backlog.json` and run the workflow loop below.

### Step 0 — Intake & MCP audit
```
Migrate workflow "<workflow-id>" (<source-stack> -> <target-stack>, doc-less). Read the installed migration-orchestrator skill.
Confirm MCP: list_parsers/list_databases on hyper-graph, list_qdrant_collections on hyper-mind.
Write migration/<workflow-id>/00-intake/{project-profile.json, mcp-health.json, pipeline-state.json}.
STOP at gates "Intake Complete + MCP Audited".
```

### Step 1 — Analyze + impact/dependency
```
Run STEP 1 for "<workflow-id>": follow the installed migration-impact-analysis skill.
hyper-graph: discover entry points, trace callers/callees/paths, compute order (compute_scc/topological_sort/plan_function_dependency_order).
Write 03-impact/{<workflow-id>.impact.json, risk-register.json, migration-order.json} with MCP evidence labels.
STOP at gate "Impact Known".
```

### Step 2 — Recover knowledge + business rules
```
Run STEP 2 for "<workflow-id>": follow the installed migration-knowledge-recovery skill, consume 03-impact/*.
Use trace_flow/reconstruct_flow/query_subgraph to extract business rules (status transitions, fan-out, persist-on-success-and-failure, synthetic-id fallback, normalize, not-found), each cited to source.
Write 01-knowledge/{module-map,api-inventory,domain-model,workflow-candidates,business-rules}.json. Cover error paths.
STOP at gate "Knowledge Recovered".
```

### Step 3 — Generate specs (living-docs-ready)
```
Run STEP 3 for "<workflow-id>": follow the installed migration-spec-recovery skill, consume 01-knowledge/* (esp. business-rules.json).
Give every rule/endpoint a stable anchorId + evidence; mind empty -> infer intent from code, set confidence, fill openQuestions.
Write 02-spec/{<workflow-id>.workflow.json, api-contract.json, integration-contracts.json, living-docs-handoff.md}.
STOP at gates "Spec Recoverable + Specs Living-Docs-Ready".
```

### Step 4 — Living Docs (HUMAN, Hyper Dev UI)
```
[do not send to an agent] Use 02-spec/living-docs-handoff.md to link specs <-> source on the Hyper Dev UI, then proceed to Step 5.
```

### Step 5 — Generate testcases + validate on the original source
```
Run STEP 5 for "<workflow-id>": follow the installed migration-testcase-generation skill and references/runtime-and-runners.md.
One+ testcase per spec rule -> 05-tests/golden-cases/* + index.json (rule->case coverage), runtime-profile.json.
VALIDATE live: start the source service from `runtime-profile.json`, run tools/migration-copilot/runners/http-golden-runner.mjs RUNNER_SIDE=source -> source-results.json (mode: live). Real behavior wins over expected; assert side-effects from the mock store or mark sideEffects: unverified.
STOP at gate "Behavior Pinned" with the coverage map.
```

### Step 6a — Plan
```
Run STEP 6 PLAN for "<workflow-id>": follow the installed migration-plan skill.
Write 06-migration/coverage-map.json (every rule+testcase -> target unit, source->target mapping, dependency order) + migration-plan.md.
Do NOT approve while uncoveredRules/unmappedRules non-empty.
STOP at gate "Plan Approved".
```

### Step 6b — Codegen C#
```
Run STEP 6 EXECUTE for "<workflow-id>": follow the installed migration-codegen skill, execute migration-plan.md in order.
Translate faithfully for the target stack. NO demo stubs/empty handlers/dropped persistence -- mark incomplete as partial/stub + log gap.
Write <target-root>/* + 06-migration/{target-architecture.json, module-status.json}. Ensure the target build passes.
STOP at gate "Target Implemented".
```

### Step 7 — Re-run testcases on C#, verify, gaps
```
Run STEP 7 for "<workflow-id>": follow the installed migration-parity-reconciliation skill.
Build + run the target API, reuse same mock/seed as step 5, run http-golden-runner RUNNER_SIDE=target -> target-results.json (mode: live).
Compare target vs source-results per comparison rules -> parity-results.json; reconcile each gap (defect->fix via codegen+rerun; acceptable->reason; open->owner).
Write 07-gap/*, 08-living-docs/traceability-matrix.md, dashboard.json, report.md.
STOP at gates "Verified + Reconciled + Traceable" and show the final table.
```

### Gate check (between/after steps)
```bash
python3 .claude/skills/migration-orchestrator/scripts/validate_workspace.py migration/<workflow-id>
```

### Run one whole workflow in a single shot
```
/migration-orchestrator service-synchronization
```

---

## The two winning conditions

- **Correctness (tính đúng):** testcases that capture real behavior (validated live on the original source, step 5) pass on the migrated C# (step 7, `mode: live`). Simulated/spec-only/self-referential results never fully satisfy a gate.
- **Completeness (tính đủ):** P0 leaves no orphan source; every recovered rule -> spec -> testcase -> target unit -> result has a traceability-matrix row; every gap has a decision. `validate_workspace.py` must not report RED.
