---
name: migration-spec-recovery
description: STEP 3 of a doc-less migration — generate an evidence-backed functional specification from recovered knowledge and business rules (intent, actors, preconditions, rules, API contract, integration contracts). Writes specs in a LIVING-DOCS-READY form (stable anchors per rule/endpoint) so the human can link them to source on the Hyper Dev UI in step 4. Runs after knowledge recovery. Outputs migration/<workflow>/02-spec.
version: 1.1.0
last_updated: 2026-06-14
hooks:
  pre:
    - name: mcp-health-check
      timeout: 10s
  phase:
    phase_1_intent_rules:
      pre: [mcp-health-check]
      post: [progress-reporter]
    phase_2_contracts:
      post: [progress-reporter]
---

# Migration Spec Recovery

Turn recovered knowledge into a specification that is true to the code, not to assumptions. The spec is the contract the migration must preserve; an over-confident or invented rule here corrupts every downstream phase. Prefer "openQuestion" over a guessed rule.

## Output Language

Vietnamese narration by default; keep symbols/paths/API/field names unchanged.

## When To Use

- **Step 3** of `migration-orchestrator`, after `migration-knowledge-recovery`.
- You need a re-implementable, living-docs-ready spec for a workflow whose only source of truth is code.

## Required Inputs

- `01-knowledge/*` (module map, api inventory, domain model, workflow candidates, **business-rules.json**).
- `03-impact/*` (rule blast radius).
- `repository_root`, `workflow_id`.

## MCP Tool Profile

- mind_mcp (primary for intent): `hybrid_search`, `sequential_search`, `query_graph_rag_relation`, `query_worksheet`, `get_paragraph_text`.
- graph_mcp (primary for structure & rule evidence): `get_symbol`, `get_node_details`, `query_subgraph`, `find_paths`, `search_by_code` (to locate the exact branch/guard/validation that encodes a rule).

## Workflow

### Phase 1 — Intent, actors, rules
1. State **intent** in one sentence; back it with `mind_mcp.hybrid_search` results and the entry-point evidence from knowledge recovery.
2. Recover **actors / auth**: read guards/middleware via `get_node_details`; record auth requirements (e.g. JWT + 2FA) with evidence.
3. Recover **business rules** by tracing branches: for each rule, cite the exact code location (`search_by_code` / `query_subgraph`) that enforces it. Examples to look for: status transitions, fallbacks, per-item iteration semantics, persistence-on-success-and-failure, normalization steps, synthetic-ID handling.
4. For ordered procedures, use `mind_mcp.sequential_search`. Where code and docs disagree, apply the playbook conflict rule (structure→graph, intent→mind) and note it.

### Phase 2 — Contracts
1. **API contract**: per endpoint — method, path, auth, request schema, response schema(s) and status codes, error shapes. Derive from `api-inventory.json` + DTO/validator source.
2. **Integration contracts**: external systems (DBs, cluster/Rancher/K8s APIs, HTTP clients) — the exact calls made, inputs, and expected outcomes (used later as mockable seams).
3. Emit `02-spec/<workflow>.workflow.json`, `02-spec/api-contract.json`, `02-spec/integration-contracts.json`.

### Phase 3 — Make specs living-docs-ready (handoff to step 4)
The human will link these specs to source on the **Hyper Dev UI** (step 4 — not automated here). To make that linking clean:
1. Give every `rule` and `endpoint` a **stable anchor id** (e.g. `RULE-sync-status-transition`, `API-post-sync`) that is durable across edits.
2. Keep each rule a single, atomic, testable statement with its source `evidence` (file + symbol) attached — these become the link anchors.
3. Emit `02-spec/living-docs-handoff.md`: the anchor → source-symbol/file map and short instructions for running living-docs on the UI. Do NOT call `livingdoc_*` write tools — linking is the human's step.

### Fallback (degraded)
- No mind_mcp: recover intent/rules purely from code + tests; mark intent `medium`, business reasoning `low`; expand `openQuestions`. This does not block the spec — code-derived rules + later testcase validation carry correctness.

## Output Contract

`<workflow>.workflow.json` must include:
- `intent`, `actors`, `preconditions`, `rules[]` (each with `anchorId` + `evidence`), `api` (endpoints with `anchorId` + responses + evidence), `domain` (primary + related entities), `externalDependencies`, `confidence`, and `openQuestions[]`.
- plus `living-docs-handoff.md` mapping anchors → source.

Quality gates:
- Every `rule` has a stable `anchorId` and cites at least one source/graph evidence label.
- Every recovered business rule from `01-knowledge/business-rules.json` appears as a spec rule (completeness — no dropped rule).
- Every endpoint lists its response status codes with evidence.
- `openQuestions` is non-empty unless trivially simple — unknowns are surfaced, not hidden.
- `confidence` never `high` while `openQuestions` contains correctness-affecting items.

## Integration With Other Skills

- Consumes `migration-knowledge-recovery` (knowledge + business rules) and `migration-impact-analysis` (blast radius).
- Hands off to the human living-docs step (Hyper Dev UI), then feeds `migration-testcase-generation` (rules → testcases) and `migration-plan` / `migration-codegen` (contract → target).
