# Artifact Schemas

Concrete shapes for every artifact in `migration/<workflow>/`, so outputs are consistent across runs and agents. JSON-ish with `// comments`; treat optional fields as nullable. Every artifact carries an `evidence` array using the labels from `migration-mcp-playbook.md`.

## Common building blocks

```jsonc
"evidence": ["graph_mcp:search_functions:<ServiceSymbol>", "source_file:<source-root>/.../<file>"]
"confidence": "high | medium | low | unavailable"
"anchorId": "RULE-sync-status-transition"   // stable across edits; used for living-docs + traceability
```

## 00-intake

`project-profile.json`
```jsonc
{ "repo": "<repo-name>", "languages": ["ts"], "frameworks": ["nestjs"],
  "tests": { "framework": "jest", "files": 12 }, "api": { "style": "rest", "basePath": "/api" },
  "db": { "orm": "typeorm", "engine": "postgres" }, "deploy": ["docker"],
  "docs": { "present": false } }                 // doc-less is the norm
```

`mcp-health.json`
```jsonc
{ "mode": "code-graph",                           // code-graph | enriched | code-first-degraded
  "graphMcp": { "reachable": true, "parser": "ts", "db": "neo4j", "projectId": "<project-id>" },
  "mindMcp": { "reachable": true, "collection": "<collection>", "docCount": 0 },  // empty is expected in doc-less mode
  "checkedAt": "<iso>" }
```

`pipeline-state.json` — see the State & resume section of `SKILL.md`.

## 03-impact (STEP 1)

`<workflow>.impact.json`
```jsonc
{ "workflowId": "...", "entryPoints": [{ "symbol": "ServicesController::post_sync", "evidence": [] }],
  "nodes": [{ "id": "ServicesService::syncServices/2", "kind": "method", "centrality": 0.8 }],
  "edges": [{ "from": "...", "to": "...", "type": "calls" }],
  "sideEffectSinks": [{ "kind": "db|external", "target": "SyncHistory", "via": "syncHistoryRepository.save", "evidence": [] }],
  "partial": false, "evidence": [] }
```

`risk-register.json`
```jsonc
{ "areas": [{ "id": "RISK-sync-partial", "area": "syncServices", "mechanism": "per-target loop, partial failure",
   "regressionRisk": "high", "reason": "...", "testScope": ["golden-api","error-path","db-integration"],
   "confidence": "high", "evidence": [] }] }
```

`migration-order.json`
```jsonc
{ "order": [{ "rank": 1, "unit": "Service entity", "reason": "leaf dependency" }],
  "cycles": [{ "members": ["A","B"], "break": "introduce interface" }],
  "tooling": ["graph_mcp:compute_scc", "graph_mcp:topological_sort"] }
```

## 01-knowledge (STEP 2)

`api-inventory.json`
```jsonc
{ "endpoints": [{ "method": "POST", "path": "/api/services/sync", "handler": "ServicesController::post_sync",
   "auth": ["JwtAuthGuard","Require2FAGuard"], "request": "SyncServicesDto",
   "responses": [200,400], "evidence": [] }] }
```

`domain-model.json`
```jsonc
{ "primaryEntity": "Service",
  "entities": [{ "name": "SyncHistory", "table": "sync_history",
    "fields": [{ "name": "status", "type": "string" }], "relations": [{ "to": "SyncOperation", "kind": "many-to-one" }],
    "evidence": [] }] }
```

`business-rules.json`  ← spine of step 3 + step 5
```jsonc
{ "rules": [{ "id": "RULE-sync-status-transition",
   "statement": "A sync operation ends completed, partial, or failed depending on per-target results.",
   "mechanism": "status computed after the per-target loop; persisted to SyncOperation",
   "evidence": ["graph_mcp:query_subgraph:ServicesService::syncServices", "source_file:.../sync-services.ts"],
   "confidence": "high" }] }
```

## 02-spec (STEP 3)

`<workflow>.workflow.json`
```jsonc
{ "id": "...", "name": "...", "intent": "...", "actors": ["authenticated-user-with-2fa"],
  "preconditions": ["JWT valid","2FA satisfied"],
  "rules": [{ "anchorId": "RULE-sync-status-transition", "statement": "...", "evidence": [], "confidence": "high" }],
  "api": { "endpoints": [{ "anchorId": "API-post-sync", "method": "POST", "path": "/api/services/sync",
    "auth": ["JwtAuthGuard","Require2FAGuard"], "responses": [200,400], "evidence": [] }] },
  "domain": { "primaryEntity": "Service", "relatedEntities": ["SyncOperation","SyncHistory"] },
  "externalDependencies": ["<external-api>", "<message-bus-or-adapter>"],
  "confidence": "high", "openQuestions": ["partial sync -> 200 partial vs non-2xx?"] }
```

`living-docs-handoff.md` — markdown table: `anchorId | statement | source symbol | source file`, plus UI instructions.

## 04-behaviors / 05-tests (STEP 5)

`behavior-cards/<id>.json`
```jsonc
{ "id": "services.sync.success", "ruleAnchorId": "RULE-sync-status-transition", "intent": "...",
  "preconditions": [], "trigger": "POST /api/services/sync",
  "expectedOutcome": "200 with operation summary; status completed",
  "sideEffects": { "database": ["sync_operations status=completed","sync_history status=success"],
                   "externalCalls": ["ClusterAdapter.updateWorkloadImage"] }, "evidence": [] }
```

`golden-cases/<id>.json` — must match the runner contract (`runtime-and-runners.md`):
```jsonc
{ "id": "services.sync.success", "behaviorId": "services.sync.success", "ruleAnchorId": "RULE-sync-status-transition",
  "workflowId": "service-synchronization", "kind": "golden-api",
  "seed": { "database": { "services": [/* rows */], "app_instances": [/* rows */] },
            "externalMocks": { "clusterAdapter": { "updateWorkloadImage": { "success": true } } } },
  "request": { "method": "POST", "path": "/api/services/sync", "auth": "admin-with-2fa",
               "headers": { "content-type": "application/json" }, "body": { /* ... */ } },
  "expected": { "status": 200, "body": { "contains": ["id","status","results"] },
                "database": ["sync_operations status=completed","sync_history status=success"],
                "externalCalls": ["ClusterAdapter.updateWorkloadImage"] },
  "comparison": { "ignoreFields": ["id","createdAt","updatedAt"], "normalize": ["url-origin","date-time"] },
  "validation": "live | spec-only", "evidence": [] }
```

`golden-cases/index.json` — exact runner shape: `{ workflowId, cases: [{ id, behaviorId, kind, path, absolutePath }] }`.
The `index.json` also carries a coverage map: `"coverage": { "RULE-sync-status-transition": ["services.sync.success","services.sync.partial-failure"] }`.

`source-results.json` / `target-results.json` — runner output shape (`runtime-and-runners.md`), plus a top-level `"mode": "live | simulated"`.

`parity-results.json`
```jsonc
{ "workflowId": "...", "summary": { "total": 6, "matched": 5, "gaps": 1 },
  "cases": [{ "id": "...", "result": "matched | gap", "diff": null,
              "sideEffects": "verified | unverified" }] }
```

## 06-migration (STEP 6)

`coverage-map.json`  ← the correctness+completeness proof
```jsonc
{ "rows": [{ "ruleAnchorId": "RULE-sync-status-transition",
   "testcases": ["services.sync.success","services.sync.partial-failure"],
   "targetUnit": "ServiceSyncService.SyncServicesAsync", "mapping": "Injectable service -> Application service",
   "status": "planned | migrated | partial | stub" }],
  "uncoveredRules": [], "unmappedRules": [] }       // both MUST be empty to pass Plan Approved
```

`module-status.json`
```jsonc
{ "files": [{ "target": "<target-root>/<target-file>",
   "sourceSymbols": ["ServicesService::syncServices/2"], "ruleAnchorIds": ["RULE-sync-status-transition"],
   "status": "migrated | partial | stub", "reason": null }] }
```

## 08-living-docs

`traceability-matrix.md` — one row per behavior + coverage-map unit (columns in `workspace-layout.md`). No orphan rows; no `matched` row backed by simulated/spec-only data.
