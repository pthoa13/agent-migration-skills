---
name: migration-orchestrator
description: Drive an end-to-end legacy-to-new-stack migration when only source code exists and there is no documentation or knowledge base. Recovers spec from code via graph_mcp/mind_mcp, locks original behavior with characterization tests, migrates to the target stack, and proves parity. Use when asked to migrate a system, port a service to another language/framework, or reconstruct and re-implement behavior with both correctness (tính đúng) and completeness (tính đủ). Orchestrates the migration-* skill suite.
version: 1.0.0
last_updated: 2026-06-14
hooks:
  pre:
    - name: skill-chain-verification          # template/hooks/orchestrator-hooks.yaml
      timeout: 10s
      required_skills:
        - migration-impact-analysis
        - migration-knowledge-recovery
        - migration-spec-recovery
        - migration-testcase-generation
        - migration-plan
        - migration-codegen
        - migration-parity-reconciliation
    - name: mcp-health-check
      timeout: 10s
    - name: input-validation
      scope: [repository_root, workflow_id, target_stack]
  phase:
    phase_0_intake:
      post: [progress-reporter]
    phase_1_recover:
      pre: [mcp-health-check]
      post: [progress-reporter]
    phase_2_lock_behavior:
      post: [progress-reporter]
    phase_3_migrate:
      post: [progress-reporter]
    phase_4_parity:
      post: [progress-reporter]
---

# Migration Orchestrator

Run a safe, evidence-driven migration of a system whose only reliable artifact is its source code. The orchestrator does not migrate code itself — it routes work to the specialized `migration-*` skills in the right order, enforces SDLC gates between them, and refuses to advance on green-but-fake evidence.

## Core Principle

> Migration is correct only when the **new system reproduces the observed behavior of the old system**, and complete only when **every recovered behavior is traced from source → spec → test → target → parity result**. A passing test that was generated from an assumed expectation proves nothing. Ground every claim in MCP evidence or a real execution.

`tính đúng` (correctness) is proven by **parity of real source vs. real target runs** over characterization tests.
`tính đủ` (completeness) is proven by a **traceability matrix with no orphan behaviors** and an explicit gap register.

## When To Use

- Migrating/porting a system to a new language or framework with no spec or docs (only source).
- Reconstructing the behavior of a legacy service before re-implementing it.
- Any task framed as "migrate X to Y and make sure nothing breaks."

## Avoid Using When

- A single isolated bug fix (use `bug-impact-analyzer`).
- Greenfield feature design with no legacy behavior to preserve.

## Required Inputs

- `repository_root`: path to the source repository.
- `workflow_id`: the slice to migrate first (e.g. `service-synchronization`, `sites-management`). Prefer one workflow end-to-end over many half-done.
- `target_stack`: e.g. `csharp` (ASP.NET Core + EF Core).
- Optional: `source_base_url`, `target_base_url` for live runners.

## MCP Is the Source of Truth

The active knowledge base is exposed through two MCP servers (see `references/migration-mcp-playbook.md`):

- **graph_mcp** = `hyper-graph` server → tools `mcp__hyper-graph__*` (code graph: symbols, callers/callees, paths, workflows).
- **mind_mcp** = `hyper-mind` server → tools `mcp__hyper-mind__*` (indexed docs/specs: requirements, business rules, procedures).

**The premise is doc-less migration**: legacy systems usually have no spec. So **graph_mcp (the code graph) is the primary source of truth**; mind_mcp (docs) is *opportunistic enrichment* and is frequently empty. Operating modes (see playbook):

- **code-graph mode (default & expected)**: graph populated, docs empty. Fully sufficient — correctness comes from structure + real-run parity, not docs. Do NOT mark gates amber just because mind is empty.
- **enriched mode**: both populated; use mind to recover intent/rationale on top of the graph.
- **code-first-degraded**: graph also unavailable → local `rg`/file reads only, downgrade confidence, record the limitation.

`mind_mcp is never on the correctness path` — missing docs ⇒ recover intent from code + push uncertainty to `openQuestions`, then let real-run parity be the proof. Activate `graph_mcp` with the parser/database that matches the current repository; for example, TypeScript projects commonly use `parser_type="ts"` with `db="neo4j"` when that graph backend is available.

## Migration Flow (the 7-step strategy)

This is the authoritative order. Each step ends at a gate; do not cross a red gate. **Step 4 (Living Docs) is run by the human on the Hyper Dev UI**, not automated by this kit — the kit produces living-docs-ready specs and hands off.

| Step | Purpose | Skill to invoke | Gate to pass |
| --- | --- | --- | --- |
| 0. Intake & MCP audit | repo shape + activate code graph | (this skill) | **Intake Complete**, **MCP Audited** |
| 1. Analyze + trace impact/dependency | map the system, blast radius, dependency & migration order | `migration-impact-analysis` | **Impact Known** |
| 2. Recover knowledge + business rules | what the code does and the rules it enforces | `migration-knowledge-recovery` | **Knowledge Recovered** |
| 3. Generate specs from knowledge | evidence-backed, living-docs-ready specs | `migration-spec-recovery` | **Spec Recoverable** |
| 4. Living Docs (specs ↔ source) | link specs to code — **manual, Hyper Dev UI** | — (human; kit hands off) | **Specs Living-Docs-Ready** |
| 5. Generate testcases from all specs + knowledge | full-coverage testcases pinning expected behavior | `migration-testcase-generation` | **Behavior Pinned** |
| 6. Plan + execute migration (correct & complete) | migration plan, then faithful codegen to C# | `migration-plan` → `migration-codegen` | **Plan Approved**, **Target Implemented** |
| 7. Re-run testcases on the new source, verify, gaps | run tests on the migrated code, reconcile, report | `migration-parity-reconciliation` | **Verified**, **Reconciled**, **Traceable** |

### Step 0 — Intake & MCP audit
1. Detect repo shape: language, framework, tests, API surface, DB, deploy. Write `00-intake/project-profile.json`.
2. Audit MCP by **actually calling**: `mcp__hyper-graph__list_parsers` + `list_databases` + `activate_project`, and `mcp__hyper-mind__list_qdrant_collections` + `list_source_ids`. Record `00-intake/mcp-health.json` with `mode: code-graph | enriched | code-first-degraded`. An empty docs collection is expected and OK.

### Step 1 — Analyze source + trace impact/dependency
- Invoke `migration-impact-analysis` first (it does the initial source analysis): entry points, dependency graph, blast radius, risk, and **migration order** via `compute_scc`/`topological_sort`/`plan_function_dependency_order`. Reuses `bug-impact-analyzer` tracing recipe.
- Gate **Impact Known**: dependency + risk + ordered migration plan exist with evidence.

### Step 2 — Recover knowledge + business rules
- Invoke `migration-knowledge-recovery` → module map, API inventory, domain/DB model, workflow candidates, **and business rules** (status transitions, fallbacks, validation, persistence semantics), each cited to source.
- Gate **Knowledge Recovered**: inventories + business-rule list exist with evidence.

### Step 3 — Generate specs from knowledge
- Invoke `migration-spec-recovery` → `02-spec/<workflow>.workflow.json` (+ api/integration contracts) with intent, rules, `confidence`, `openQuestions`, written **living-docs-ready** (stable anchors per rule/endpoint).
- Gate **Spec Recoverable**: evidence-backed spec with stated confidence.

### Step 4 — Living Docs (manual, Hyper Dev UI)
- The kit STOPS automating here. Output specs structured for living-docs linking. The human runs living-docs (specs ↔ source) on the Hyper Dev UI.
- When links exist later, downstream steps may consume them via `livingdoc_*` tools (graph) / `livingdoc_*` (mind) for richer traceability.
- Gate **Specs Living-Docs-Ready**: specs have stable anchors and an evidence map; handoff note written.

### Step 5 — Generate testcases from all specs + knowledge
- Invoke `migration-testcase-generation` → testcases covering **every** spec rule + recovered behavior (success, boundary, negative/error, partial-failure, auth), seedable and comparable.
- Recommended for correctness: run the generated testcases against the **original source** first to confirm they capture true behavior (`source-results.json mode: live`). This is how you prove the testcases are right before trusting them as the migration oracle.
- Gate **Behavior Pinned**: testcases exist for every spec rule; ideally validated on the original source.

### Step 6 — Plan + execute migration (ensure correctness & completeness)
- Invoke `migration-plan` → a migration plan that maps every spec rule + testcase to a target unit, in dependency order, with explicit correctness (every rule covered by a testcase) and completeness (no orphan rule) checks. May follow `create-implementation-plan` conventions.
- Then invoke `migration-codegen` → faithful C#/.NET translation executing the plan (NOT a template stub).
- Gates **Plan Approved** (no uncovered rule) and **Target Implemented** (builds + runner loads testcases).

### Step 7 — Re-run testcases on the new source, verify & find gaps
- Invoke `migration-parity-reconciliation` → run the testcases against the **migrated C# code**, compare to expected (and to original-source results where captured), classify and reconcile every gap, build the traceability matrix and report.
- Gates **Verified** (testcases run on new source), **Reconciled** (every gap decided), **Traceable** (matrix has no orphan behavior).

## SDLC Gates (authoritative)

| Gate | Required evidence |
| --- | --- |
| Intake Complete | project profile incl. language, framework, tests, API, DB, docs inventory. |
| MCP Audited | mcp-health records mode (code-graph/enriched/degraded) + what was reachable. |
| Impact Known | dependency graph + risk register + ordered migration plan with evidence. |
| Knowledge Recovered | module/api/domain inventories + business-rule list, each cited to source. |
| Spec Recoverable | evidence-backed spec with stated confidence, living-docs-ready. |
| Specs Living-Docs-Ready | specs have stable anchors + evidence map; handoff note written. |
| Behavior Pinned | testcases cover every spec rule; ideally validated on original source. |
| Plan Approved | migration plan maps every rule+testcase to a target unit; no uncovered rule. |
| Target Implemented | target code builds and the runner can load/execute the testcases. |
| Verified | testcases executed against the migrated code with recorded results. |
| Reconciled | every gap has a decision or stays explicitly open with owner/reason. |
| Traceable | matrix links spec ↔ source ↔ testcase ↔ target ↔ result ↔ gap, no orphans. |

A gate is **red** if its evidence is missing, simulated, or self-referential. Report red gates honestly; do not advance. **Correctness (tính đúng)** = testcases that capture real behavior pass on the migrated code. **Completeness (tính đủ)** = every recovered rule/behavior is traced end-to-end with no orphan.

## Workspace Layout

All artifacts live under `migration/<workflow_id>/`. See `references/workspace-layout.md` for the full tree. Each artifact records the MCP query labels and source files used as evidence.

## State & resume (orchestrator-owned)

The orchestrator owns step 0 (intake) and the pipeline state machine. It writes `00-intake/project-profile.json`, `00-intake/source-inventory.json`, and `00-intake/pipeline-state.json`. The migration is **resumable**: on entry, read `pipeline-state.json`, find the first step whose gate is not green, and continue there — never redo green steps.

`pipeline-state.json` schema:

```jsonc
{
  "workflowId": "service-synchronization",
  "targetStack": "csharp",
  "mcpMode": "code-graph",                 // code-graph | enriched | code-first-degraded
  "updatedAt": "<iso8601>",
  "currentStep": 1,                          // 0..7
  "gates": {                                  // one entry per gate
    "Intake Complete":        { "status": "green",  "evidence": "00-intake/project-profile.json", "at": "<iso>" },
    "MCP Audited":            { "status": "green",  "evidence": "00-intake/mcp-health.json" },
    "Impact Known":           { "status": "amber",  "evidence": "03-impact/...", "note": "cycles flagged" },
    "Knowledge Recovered":    { "status": "red",    "evidence": null },
    "Spec Recoverable":       { "status": "red" },
    "Specs Living-Docs-Ready":{ "status": "red" },
    "Behavior Pinned":        { "status": "red" },
    "Plan Approved":          { "status": "red" },
    "Target Implemented":     { "status": "red" },
    "Verified":               { "status": "red" },
    "Reconciled":             { "status": "red" },
    "Traceable":              { "status": "red" }
  },
  "history": [ { "step": 0, "agent": "migration-orchestrator", "ranAt": "<iso>", "result": "green" } ]
}
```

Status values: `green` (evidence present, live/real), `amber` (present but simulated/spec-only/partial — record why), `red` (missing). After each delegated step, update the relevant gate(s) + append to `history`. Validate with `scripts/validate_workspace.py`.

## Output Contract

- A short status table of all gates (green/amber/red) with one-line evidence each.
- The next recommended action.
- For demos: be explicit about `live` vs `simulated` runs and `full` vs `degraded` MCP mode. Honesty about mode beats a fake-green dashboard.

## Integration With Other Skills

Phase skills, in flow order: `migration-impact-analysis` (step 1) → `migration-knowledge-recovery` (step 2) → `migration-spec-recovery` (step 3) → [human living-docs on Hyper Dev UI, step 4] → `migration-testcase-generation` (step 5) → `migration-plan` → `migration-codegen` (step 6) → `migration-parity-reconciliation` (step 7).

- `bug-impact-analyzer` — reused by `migration-impact-analysis` for dependency tracing recipes.
- `create-implementation-plan` — `migration-plan` follows its conventions.
- `testcase-create-utc` / `testcase-create-itc` — reusable conventions for `migration-testcase-generation`.

## References

- `references/migration-mcp-playbook.md` — graph_mcp/mind_mcp tool maps, query sequences, evidence labels, operating modes.
- `references/workspace-layout.md` — canonical `migration/<workflow>/` artifact tree.
- `references/runtime-and-runners.md` — how to execute testcases for real (http-golden-runner contract, NestJS + C# harness, side-effect caveat). Steps 5 & 7 depend on this.
- `references/artifact-schemas.md` — JSON schemas for every artifact.
- `references/examples/` — worked example artifacts (grounded in `service-synchronization`).
- `scripts/validate_workspace.py` — gate / coverage / orphan validator for a `migration/<workflow>/` workspace.
