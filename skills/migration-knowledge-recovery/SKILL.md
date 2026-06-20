---
name: migration-knowledge-recovery
description: STEP 2 of a doc-less migration — recover the knowledge AND business rules of a system directly from source code when no documentation exists. Produces module map, API inventory, domain/database model, candidate workflows, and an explicit business-rule list (status transitions, validations, fallbacks, persistence semantics), using graph_mcp for code structure and mind_mcp only if docs exist. Runs after impact analysis, before spec generation. Outputs evidence-backed JSON inventories under migration/<workflow>/01-knowledge.
version: 1.1.0
last_updated: 2026-06-14
hooks:
  pre:
    - name: mcp-health-check
      timeout: 10s
  phase:
    phase_1_modules:
      pre: [mcp-health-check]
      post: [progress-reporter]
    phase_2_api_domain:
      post: [progress-reporter]
    phase_3_workflows:
      post: [progress-reporter]
---

# Migration Knowledge Recovery

Reconstruct the structural facts of a codebase from source + MCP, with evidence for every claim. This is the foundation the spec, impact, behavior, and codegen phases all build on, so accuracy and traceable evidence matter more than breadth.

## Output Language

Human-readable narration in Vietnamese by default. Keep symbols, file paths, API names, table/column names unchanged.

## When To Use

- **Step 2** of `migration-orchestrator`, after `migration-impact-analysis`.
- You need a verified module/API/domain inventory AND the business rules for a workflow before generating its spec.

## Required Inputs

- `repository_root`, `workflow_id`, `target_stack`.
- `03-impact/*` (dependency map + entry points already discovered in step 1).
- MCP mode from `00-intake/mcp-health.json`.

## MCP Tool Profile (verified)

Follow `migration-orchestrator/references/migration-mcp-playbook.md`. Primary tools here:

- graph_mcp: `activate_project` with the repository parser/database, `listup_symbols_matching_file_path`, `listup_class_matching_path`, `search_functions`, `search_by_code`, `semantic_search`, `get_node_details`, `query_subgraph`, `trace_flow`/`reconstruct_flow` (recover control/data flow for business rules), `find_path_between_module`, `get_api_call_chain`, `find_workflows_containing`.
- mind_mcp (only if docs exist): `hybrid_search`, `query_graph_rag_relation` to attach intent/domain terms. If the docs collection is empty, recover rules from code and mark intent confidence accordingly.

## Workflow

### Phase 1 — Module map (graph-first)
1. `activate_project` to load the code graph.
2. For the target workflow, seed from any known entry file with `listup_symbols_matching_file_path`; otherwise `search_by_code` on route prefixes (e.g. `/api/<area>`) and controller/decorator strings.
3. `query_subgraph` outward from each entry symbol to capture the real call chain (controller → service → repository/adapter → external client).
4. `find_path_between_module` to capture cross-module integration edges.
5. Emit `01-knowledge/module-map.json`: modules, owning files, entry points, internal/external edges, each with evidence labels.

### Phase 2 — API inventory + domain/DB model
1. For each handler symbol, `get_node_details` to capture method, route, auth guards/middleware, request/response shape. Cross-check route strings with `search_by_code`.
2. Resolve persistence: find entity/model definitions (`search_functions` / `search_by_code` on entity names), recover table, columns, types, unique constraints, relations. Record both ORM-level and physical names.
3. Emit `01-knowledge/api-inventory.json` and `01-knowledge/domain-model.json`.

### Phase 3 — Workflow candidates
1. `find_workflows_containing` / `analyze_workflow_impact` (if available) to group endpoints + services + entities into named workflows.
2. `mind_mcp.hybrid_search` for feature names/intent to label and rank candidates (skip if docs empty).
3. Emit `01-knowledge/workflow-candidates.json` with `confidence` per candidate and the chosen `workflow_id` highlighted.

### Phase 4 — Business rules (the heart of step 2)
1. For each handler/service in the call chain, `trace_flow` / `reconstruct_flow` + `query_subgraph` to walk every branch and recover the **rules the code enforces**: status transitions (pending→completed/partial/failed), per-item iteration semantics, validations, normalization, fallbacks (e.g. synthetic-id lookup), persistence-on-success-and-failure, auth requirements (guards/middleware).
2. For each rule, cite the exact source location and (if docs exist) any `mind_mcp` rationale. Mark intent confidence `low/medium` when inferred from code alone — that is expected for doc-less projects.
3. Emit `01-knowledge/business-rules.json`: `[{ id, statement, mechanism, evidence[], confidence }]`. This list is the spine of step 3 (spec) and step 5 (testcases).

### Fallback (degraded)
- No graph_mcp: use `rg`/file reads to map controllers→services→entities by import graph and read branches manually; mark confidence `medium`.
- No mind_mcp: derive workflow names + rule intent from code/route/test names; mark `low`; push naming/intent uncertainty to `gaps`.

## Output Contract

Artifacts: `module-map.json`, `api-inventory.json`, `domain-model.json`, `workflow-candidates.json`, `business-rules.json`. Each includes:
- `evidence`: MCP labels + `sourceFiles`.
- `confidence`: high|medium|low per recovered group.
- `gaps`: anything unresolved (e.g. dynamic routes, reflection, runtime-built queries).

Quality gates:
- Every endpoint in `api-inventory.json` cites at least one graph_mcp/source evidence label.
- Every entity field maps to a source definition or is flagged inferred.
- No workflow candidate is asserted without an entry point + ≥1 downstream symbol.
- Every business rule cites a source location; error/fallback paths are covered, not only happy paths.

## Integration With Other Skills

- Consumes `migration-impact-analysis` (step 1 dependency map + entry points).
- Feeds `migration-spec-recovery` (knowledge + business rules → specs) and `migration-testcase-generation` (rules → testcases).
- Consumes the shared playbook in `migration-orchestrator`.
