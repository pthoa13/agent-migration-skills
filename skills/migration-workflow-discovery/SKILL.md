---
name: migration-workflow-discovery
description: STEP P0 (program scope, runs once before any per-workflow migration) — scan the ENTIRE source via graph_mcp to enumerate ALL workflows/feature slices, assign every controller/endpoint/module/entity to exactly one workflow, prove no source code is orphaned, and emit a dependency-ordered migration backlog. This is the program-level completeness (tính đủ) anchor: you cannot claim a full-project migration without it. Outputs migration/_program/.
version: 1.0.0
last_updated: 2026-06-15
hooks:
  pre:
    - name: mcp-health-check
      timeout: 10s
  phase:
    phase_1_enumerate:
      pre: [mcp-health-check]
      post: [progress-reporter]
    phase_2_assign_and_orphan_check:
      post: [progress-reporter]
    phase_3_backlog:
      post: [progress-reporter]
---

# Migration Workflow Discovery

Before migrating anything, answer "what are ALL the workflows in this system, and have we accounted for every piece of source?" The per-workflow pipeline guarantees correctness/completeness *within* a slice; this skill guarantees completeness *across* the whole program — that the set of slices covers the entire codebase with no orphan. Run it once at repo scope; its backlog drives every subsequent `migration-orchestrator` run.

## Output Language

Vietnamese narration by default; keep symbols/paths/module names unchanged.

## When To Use

- **Step P0** — the very first thing in a full-project migration, before any single-workflow run.
- Whenever you need an authoritative inventory of every feature slice and proof that nothing is unaccounted for.

## Relationship to other skills

- This is **program scope** (whole repo). `migration-knowledge-recovery` is **workflow scope** (one slice, deep). Discovery produces the authoritative workflow list; knowledge-recovery later goes deep on each chosen workflow. The per-workflow `workflow-candidates.json` becomes a refinement of this inventory, not the source of truth.

## Required Inputs

- `repository_root`; MCP mode from `00-intake/mcp-health.json` (run intake/audit first if absent).

## MCP Tool Profile (verified)

- graph_mcp (`hyper-graph`): `activate_project` with the repository parser/database, `list_up_entrypoint` (all entry points), `find_workflows_containing` / `find_screen_workflows` / `analyze_workflow_impact` (workflow grouping), `search_by_code` (route prefixes / decorators), `listup_symbols_matching_file_path` (controllers→symbols), `query_subgraph` + `find_path_between_module` (module coupling), `compute_scc` + `topological_sort` + `plan_file_dependency_order` (program migration order), `semantic_search`.
- mind_mcp (only if docs exist): `hybrid_search` to attach feature names/intent. If docs are empty, derive names from modules/routes.

## Workflow

### Phase 1 — Enumerate every workflow
1. `activate_project`. Enumerate all entry points (`list_up_entrypoint`) and all controllers (`search_by_code` on `@Controller`, route prefixes; `listup_symbols_matching_file_path` per `*.controller.ts`).
2. Group endpoints + their service/repository/entity reach into named workflows using `find_workflows_containing` / `analyze_workflow_impact`; fall back to framework/module boundaries (for example `src/modules/<m>` in modular backends) when the graph has no explicit workflow index.
3. For each workflow record: `id`, `name`, `modules[]`, `controllers[]`, `endpoints[]`, `entities[]`, `externalDependencies[]`, rough `size` (symbol/endpoint count), `confidence`, `evidence[]`.

### Phase 2 — Assign-everything + orphan check (the completeness gate)
1. Build a **coverage ledger**: every controller, every endpoint, every module, and every entity in the repo → the workflow it belongs to. A unit may belong to exactly one primary workflow (shared units are noted as `shared`).
2. Compute `orphans`: any controller/endpoint/module/entity assigned to NO workflow. **Program completeness requires `orphans` to be empty.** If non-empty, either create a workflow for them or justify exclusion (e.g. health endpoint) explicitly.
3. Cross-check counts against the repo (number of `*.controller.ts`, entities) so nothing is silently dropped.

### Phase 3 — Dependency-ordered migration backlog
1. Determine cross-workflow dependencies via `find_path_between_module` + `compute_scc` (cycles) + `topological_sort` / `plan_file_dependency_order`.
2. Emit a backlog ordering shared/leaf workflows first (e.g. auth/users → sites → environments → app-instances → services → monitoring …), each with `status: pending`.

## Output Contract — `migration/_program/`

- `workflow-inventory.json` — `{ workflows: [{ id, name, modules, controllers, endpoints, entities, externalDependencies, size, confidence, evidence }] }`
- `coverage-ledger.json` — `{ assignments: [{ unit, type: controller|endpoint|module|entity, workflowId, shared }], orphans: [] }`  ← `orphans` MUST be empty
- `migration-backlog.json` — `{ order: [{ rank, workflowId, dependsOn[], status }], cycles: [] }`
- `program-dashboard.md` — overview table: workflow → size → status → gate progress.

Quality gates (**Program Inventory Complete**):
- Every controller/endpoint/module/entity appears in `coverage-ledger.json`; `orphans` is empty (or every exclusion is justified).
- Counts reconcile with the actual repo (no silently dropped module).
- Backlog is dependency-ordered with cycles flagged.
- Every workflow entry cites graph_mcp/source evidence.

## Integration With Other Skills

- Feeds `migration-orchestrator`: run the orchestrator once per `workflowId` from `migration-backlog.json`, in order. The program is fully migrated only when every backlog item reaches Verified + Reconciled + Traceable.
- A program-level driver (loop over the backlog) can consume this directly.
