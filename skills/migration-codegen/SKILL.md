---
name: migration-codegen
description: STEP 6 (execute phase) of a doc-less migration — execute the approved migration plan by generating the target architecture and faithfully translating each unit's real logic into the new stack (default NodeJS/NestJS to C#/.NET), driven by the recovered spec, the plan's coverage map, and graph_mcp symbol details so the output reproduces source behavior rather than being a template stub. Runs after migration-plan is approved. Outputs target project code plus migration/<workflow>/06-migration status.
version: 1.1.0
last_updated: 2026-06-14
hooks:
  pre:
    - name: mcp-health-check
      timeout: 10s
    - name: migration-scope-validation        # template/hooks/migration-hooks.yaml
      migration_type: nodejs_to_csharp
      source_root: "<source-root>"
      target_root: "<target-root>"
      validate_target_namespace: true
      on_failure: abort                        # never write target code with an invalid/unwritable scope
  phase:
    phase_1_architecture:
      post: [progress-reporter]
    phase_2_translate:
      pre: [mcp-health-check]
      post: [progress-reporter]
---

# Migration Codegen

Produce target-stack code that **reproduces the locked behavior**, translating the real source logic — not a hardcoded skeleton. Every generated unit must trace to a spec rule and a behavior card; anything left as a stub must be flagged, never presented as migrated.

## Output Language

Vietnamese narration by default; keep symbols/types/paths unchanged.

## When To Use

- **Step 6 (execute phase)** of `migration-orchestrator`, after `migration-plan` is approved.
- To scaffold the target solution and port a workflow into it per the plan.

## Anti-pattern (do not do this)

- Returning hardcoded demo data (`ResolveSourceService → "demo-service"`), empty handlers (`return Ok(Array.Empty())`), or dropping persistence/auth that the spec requires. If the source persists `SyncOperation`/`SyncHistory`, the target must too. If the source has a synthetic-id fallback, the target must implement it or the gap must be logged.

## Required Inputs

- `06-migration/migration-plan.md` + `coverage-map.json` (the contract to execute, in order).
- `02-spec/<workflow>.workflow.json`, `api-contract.json`, `integration-contracts.json`.
- `05-tests/golden-cases/*` (the acceptance target each unit must satisfy).
- `03-impact/migration-order.json` (translate leaves → services → controllers).

## NodeJS/NestJS → C#/.NET mapping

| NodeJS/NestJS | C#/.NET |
| --- | --- |
| Nest controller | ASP.NET Core controller / Minimal API endpoint |
| Injectable service | Application service (DI-registered) |
| TypeORM entity | EF Core entity + `DbContext` mapping |
| TypeORM repository | `DbContext`/repository wrapper |
| DTO + class-validator | DTO + FluentValidation / DataAnnotations |
| Guard | Authorization policy / middleware / filter |
| Cron service | `BackgroundService` / Quartz / Hangfire |
| Axios/external client | typed `HttpClient` / Refit |
| Jest/Supertest | xUnit + `WebApplicationFactory` |
| OpenAPI decorators | Swashbuckle annotations |

## Workflow

### Phase 1 — Target architecture
1. Lay out the solution per layer (Api / Application / Domain / Infrastructure / CharacterizationTests). Record `06-migration/target-architecture.json`.
2. Define DI registrations, `DbContext`, and the external-client interfaces that correspond to the integration seams (so golden-case `externalMocks` map to injectable fakes).

### Phase 2 — Faithful translation (in migration order)
1. For each symbol to port, `get_symbol`/`get_node_details` on the source to read its exact logic; translate semantics — control flow, error handling, status transitions, normalization, fallbacks, persistence writes — not just signatures.
2. Preserve auth requirements from the spec (e.g. JWT + 2FA → authorization policy).
3. Persist the same domain mutations (operation/history rows) the source persists.
4. Implement external interactions behind the interfaces from Phase 1 so they are mockable in tests.
5. Record `06-migration/module-status.json`: each generated file → source symbol(s) → spec rule(s) → `status: migrated | partial | stub` with reason.

### Fallback (degraded)
- If a source behavior cannot be fully recovered, generate the closest faithful version, mark it `partial`/`stub` in module-status, and create an open gap — do not silently simplify.

## Output Contract

- Target code under the target root, organized by layer, that builds.
- `target-architecture.json` and `module-status.json` with full source→target traceability.

Quality gates:
- No handler returns placeholder/empty data for a behavior that has a testcase.
- Persistence and auth required by the spec are present or explicitly logged as gaps.
- Every generated file maps to ≥1 source symbol and ≥1 spec rule from the plan's coverage map.
- Every coverage-map unit is produced (`migrated`) or accounted for (`partial`/`stub` + gap).
- Target builds and the target runner can load the testcases (handoff to step 7).

## Integration With Other Skills

- Consumes `migration-plan` (the contract), `migration-spec-recovery`, `migration-testcase-generation`, `migration-impact-analysis`.
- Feeds `migration-parity-reconciliation` (the migrated code that testcases run against).
