---
name: migration-plan
description: STEP 6 (plan phase) of a doc-less migration — produce a migration plan that guarantees correctness and completeness before any target code is written. Maps every recovered spec rule and testcase to a concrete target unit, sequences the work in dependency order, and proves no rule/behavior is left uncovered. Follows create-implementation-plan conventions. Outputs migration/<workflow>/06-migration/migration-plan.md and coverage-map.json.
version: 1.0.0
last_updated: 2026-06-14
hooks:
  pre:
    - name: mcp-health-check
      timeout: 10s
    - name: migration-scope-validation        # template/hooks/migration-hooks.yaml
      migration_type: nodejs_to_csharp
      source_root: "<source-root>"
      target_root: "<target-root>"
    - name: dependency-graph-check             # migration-order must exist + graph reachable
  phase:
    phase_1_coverage_map:
      post: [progress-reporter]
    phase_2_sequence_plan:
      post: [progress-reporter]
---

# Migration Plan

Plan the port so that correctness (tính đúng) and completeness (tính đủ) are guaranteed *by construction*, not discovered late. The plan is the contract `migration-codegen` executes and `migration-parity-reconciliation` verifies.

## Output Language

Vietnamese narration by default; keep symbols/types/paths unchanged.

## When To Use

- **Step 6 (plan phase)** of `migration-orchestrator`, after testcases are generated, before `migration-codegen`.

## Required Inputs

- `02-spec/<workflow>.workflow.json` (rules with `anchorId`), `api-contract.json`, `integration-contracts.json`.
- `01-knowledge/business-rules.json`, `domain-model.json`.
- `05-tests/golden-cases/index.json` (rule → testcase coverage map).
- `03-impact/migration-order.json` (dependency-ordered sequence).

## MCP Tool Profile (verified)

- graph_mcp: `compute_scc`, `topological_sort`, `plan_function_dependency_order`, `plan_file_dependency_order` to confirm/refine the build order; `get_node_details` to size each unit; `get_api_call_chain` to keep endpoint→service→client units coherent.

## Workflow

### Phase 1 — Coverage map (correctness + completeness proof)
1. Build a table linking **every** spec rule `anchorId` + business rule → the testcase(s) that cover it → the target unit (class/method/endpoint) that will implement it → the NodeJS→C# mapping applied.
2. Flag any rule with **no testcase** (testcase gap → back to step 5) or **no target unit** (coverage gap). The plan is not approvable while either list is non-empty.
3. Emit `06-migration/coverage-map.json`.

### Phase 2 — Sequenced plan
1. Order the target units using the dependency order (entities → infrastructure/adapters → application services → controllers), with cycles from `compute_scc` called out and broken explicitly.
2. For each unit: source symbol(s), target file, NodeJS→C# mapping decisions, persistence/auth obligations from the spec, the testcases it must satisfy, and risks from the risk register.
3. Define the target architecture skeleton (Api / Application / Domain / Infrastructure / Tests), DI registrations, `DbContext`, and external-client interfaces that mirror the integration seams (so testcase `externalMocks` map to injectable fakes).
4. Emit `06-migration/migration-plan.md` following `create-implementation-plan` conventions.

## Output Contract

- `migration-plan.md`: ordered, per-unit plan with mappings, obligations, and the testcases each unit must pass.
- `coverage-map.json`: rule ↔ testcase ↔ target-unit table.

Quality gates (**Plan Approved**):
- Every spec rule + business rule appears in the coverage map with ≥1 testcase AND ≥1 target unit. No uncovered rule (completeness).
- Every persistence/auth obligation in the spec is assigned to a target unit (no silently dropped behavior).
- Build order is acyclic or cycles are explicitly broken.

## Integration With Other Skills

- Follows `create-implementation-plan` conventions.
- Consumes steps 1–5 outputs; feeds `migration-codegen` (executes the plan) and `migration-parity-reconciliation` (verifies coverage).
