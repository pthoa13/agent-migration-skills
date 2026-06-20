---
name: migration-impact-analysis
description: STEP 1 of a doc-less migration — analyze the source code and trace its impact, dependencies, and safe migration order, using graph_mcp call/dependency tracing. Runs first, before knowledge/spec recovery, to map the system and its blast radius. Discovers entry points itself (list_up_entrypoint/search_by_code), then traces callers/callees/paths and computes a dependency-ordered migration plan. Reuses the bug-impact-analyzer tracing recipe. Outputs migration/<workflow>/03-impact.
version: 1.1.0
last_updated: 2026-06-14
hooks:
  pre:
    - name: mcp-health-check
      timeout: 10s
  phase:
    phase_1_trace:
      pre: [mcp-health-check]
      post: [progress-reporter]
    phase_2_risk_order:
      post: [progress-reporter]
---

# Migration Impact Analysis

Before re-implementing a workflow, know its blast radius: what calls it, what it calls, where state and side effects live, and therefore what regression coverage and migration ordering are needed. This is the same dependency-tracing problem as bug impact — so it reuses that engine.

## Output Language

Vietnamese narration by default; keep symbols/paths unchanged.

## When To Use

- **Step 1** of `migration-orchestrator`, before knowledge/spec recovery. This step performs the initial source analysis and produces the dependency map everything else builds on.
- To decide migration order across coupled modules and to size regression risk.

## Reuse bug-impact-analyzer

Use `bug-impact-analyzer` Phase 2 (graph tracing) and its `references/mcp-bug-playbook.md` for dependency tracing. The difference is framing: the seed is the **system/workflow entry points** (discovered here), and the output feeds migration ordering instead of a fix plan.

## MCP Tool Profile (verified)

- graph_mcp: `activate_project` with the repository parser/database; `list_up_entrypoint`, `search_by_code`, `find_callers_of_endpoint`, `get_api_call_chain` (discover entry points + API chains); `query_subgraph` (callers/callees), `find_paths` (entry→output), `find_path_between_module` (cross-module coupling), `list_possible_calls` (callbacks/indirect dispatch), `analyze_workflow_impact`, `find_workflows_containing`.
- **Migration order**: `compute_scc` (find dependency cycles), `topological_sort`, `plan_function_dependency_order`, `plan_file_dependency_order` — the engine for a safe porting sequence.
- mind_mcp (only if docs exist): `hybrid_search` / `query_graph_rag_relation` for business criticality/SLA context that raises risk. Skip cleanly when empty.

## Workflow

### Phase 1 — Discover + trace dependency reach
1. `activate_project`, then discover entry points: `list_up_entrypoint` and/or `search_by_code` on route prefixes; `get_api_call_chain` / `find_callers_of_endpoint` to bridge controller → service → client.
2. `query_subgraph` upstream (callers, API surfaces) and downstream (services, repositories, external clients), bounded to depth ≤ 5.
3. `find_paths` from entry point to each persistence/external-call sink → integration seams to mock and assert later.
4. `find_path_between_module` for every cross-module edge → coupling that affects migration order.
5. `list_possible_calls` where the source uses factories/strategy/adapter/callbacks/dynamic dispatch (e.g. `ClusterAdapterFactory`) — easy to miss, high-risk.
6. Emit `03-impact/<workflow>.impact.json` (nodes, edges, depth, centrality, side-effect sinks).

### Phase 2 — Risk register + migration order
1. Per impacted area: mechanism, observable symptom, regression risk (high/med/low + reason), suggested test scope (golden-api, db-integration, adapter-contract, error-path, security). Mark high-reach/low-coverage areas.
2. Derive **migration order** with `compute_scc` (flag cycles) then `topological_sort` / `plan_function_dependency_order`: leaf dependencies (entities, adapters) → services → controllers.
3. Emit `03-impact/risk-register.json` and `03-impact/migration-order.json`.

### Fallback (degraded)
- No graph_mcp: static import-graph via `rg` + manual call tracing; mark reach `partial`, confidence `medium/low`.

## Output Contract

- `<workflow>.impact.json`: machine-readable graph with evidence labels and `PARTIAL` markers where limits were hit.
- `risk-register.json`: one entry per impacted area with confidence.
- `migration-order.json`: ordered list with rationale and flagged cycles.

Quality gates:
- Every impacted area cites at least one MCP evidence label.
- Every external/persistence sink on a path is listed as a parity assertion target.
- Indirect dispatch (factories/adapters/callbacks) is explicitly addressed or marked N/A.

## Integration With Other Skills

- Reuses `bug-impact-analyzer` for tracing.
- Runs first (no spec needed); feeds `migration-knowledge-recovery` (where to look), `migration-testcase-generation` (test scope), and `migration-plan` (dependency order).
