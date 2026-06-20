# Runtime & Runners — executing testcases for real

This is the bridge between the LLM-driven skills (which *produce* testcases) and the deterministic runner (which *executes* them). Steps 5 and 7 MUST use this to satisfy the correctness gates — hand-typed HTTP is not acceptable as gate evidence.

The deterministic runner already exists: `tools/migration-copilot/runners/http-golden-runner.mjs`. Do not reinvent it; drive it.

## The runner contract (verified against the code)

`http-golden-runner.mjs` reads a cases index, executes each case's HTTP request, compares the response, and writes a results JSON.

### Environment variables

| Var | Required | Meaning |
| --- | --- | --- |
| `MIGRATION_COPILOT_BASE_URL` | yes | base URL of the running server (e.g. `http://localhost:3000`) |
| `MIGRATION_COPILOT_CASES_INDEX` | yes | absolute path to `05-tests/golden-cases/index.json` |
| `MIGRATION_COPILOT_RESULTS_PATH` | yes | absolute path to write results JSON |
| `MIGRATION_COPILOT_WORKFLOW` | no | workflow id (labels output) |
| `MIGRATION_COPILOT_RUNNER_SIDE` | no | `source` or `target` (labels output) |
| `MIGRATION_COPILOT_SEED_COMMAND` | no | command run before each case to apply `seed.database` + `seed.externalMocks` |

### Index shape (`05-tests/golden-cases/index.json`)

```json
{
  "workflowId": "service-synchronization",
  "cases": [
    { "id": "services.sync.success", "behaviorId": "services.sync.success",
      "kind": "golden-api",
      "path": "migration/.../golden-cases/services.sync.success.json",
      "absolutePath": "/abs/.../services.sync.success.json" }
  ]
}
```

### Per-case shape the runner consumes

- `request`: `{ method, path, headers, body }`. Path tokens are materialized: `{id}`→`site-1`, `{serviceId}`→`service-1`, `{appInstanceId}`→`app-instance-1` (keep seeds consistent with these ids, or use literal ids in the path).
- `expected`: `{ status, body }`. **Body comparison is shallow**: the runner only checks `expected.body.contains` (array of keys that must be present) or `expected.body.type === "array"`. It does NOT compare values.
- `seed`: `{ database, externalMocks }` — handed to `MIGRATION_COPILOT_SEED_COMMAND`.

### Results shape it writes

```json
{ "workflowId": "...", "runner": "http-golden-runner", "side": "source|target",
  "baseUrl": "...",
  "results": [ { "id", "behaviorId", "status": "passed|failed",
    "observed": { "status", "body", "database": [], "externalCalls": [] },
    "seed", "expected", "request", "startedAt", "finishedAt" } ] }
```

## IMPORTANT correctness limitation

The HTTP runner verifies **HTTP status + presence of body keys only**. `observed.database` and `observed.externalCalls` are always empty — the runner cannot see DB rows or outbound calls by itself. So a green run proves the API contract, NOT the side effects (e.g. that `SyncOperation`/`SyncHistory` rows were written, or `ClusterAdapter.updateWorkloadImage` was called).

To actually prove side effects (required for this workflow's correctness):
1. Run external dependencies through `tools/migration-copilot/runners/mock-runtime-server.mjs` + `file-seed-hook.mjs`, which record seeded state and observed mock calls into a JSON store.
2. After the runner finishes, the skill (LLM step) reads that store (and/or a read-only DB-introspection endpoint) and asserts the expected DB rows + external calls from the golden case's `expected.database` / `expected.externalCalls`. Record these as explicit assertions in `parity-results.json`.
3. If side-effect assertions are not performed, mark those cases `sideEffects: unverified` and downgrade the correctness claim in `report.md`. Do not report a side-effect rule as proven on HTTP evidence alone.

## runtime-profile.json (align to existing shape)

`05-tests/runtime-profile.json` describes how to start/health/seed/run each side. Keep this shape; the concrete commands below are examples and should be adapted to the source and target stack:

```jsonc
{
  "workflowId": "...", "targetStack": "csharp", "requiresManualStart": true,
  "source": {
    "kind": "nodejs-nestjs-http", "root": "<source-root>",
    "startCommand": "<start-source-command>",
    "healthUrl": "http://localhost:3000/health", "baseUrl": "http://localhost:3000",
    "seedStrategy": { "mode": "golden-case-seed-contract", "source": "05-tests/golden-cases/*.json" }
  },
  "target": {
    "kind": "csharp-aspnet-http", "root": "<target-root>",
    "startCommand": "<start-target-command>",
    "healthUrl": "http://localhost:5000/health", "baseUrl": "http://localhost:5000",
    "seedStrategy": { "mode": "golden-case-seed-contract", "source": "05-tests/golden-cases/*.json" }
  },
  "gates": ["source responds at healthUrl", "target responds at healthUrl",
            "both runners write results", "parity has zero open gaps or reconciliation explains them"]
}
```

## Step 5 — run cases on the REAL source

```bash
# 1. start the source (separate terminal / background) and wait for health
<start-source-command>         # serves http://localhost:3000 (example)
# 2. (optional) start the mock runtime + seed store for external deps
MIGRATION_COPILOT_SEED_STORE_PATH=/tmp/mig-seed.json \
MIGRATION_COPILOT_MOCK_PORT=45870 \
  node tools/migration-copilot/runners/mock-runtime-server.mjs &
# 3. run the golden cases against the live source
MIGRATION_COPILOT_BASE_URL=http://localhost:3000 \
MIGRATION_COPILOT_CASES_INDEX="$PWD/migration/<wf>/05-tests/golden-cases/index.json" \
MIGRATION_COPILOT_RESULTS_PATH="$PWD/migration/<wf>/05-tests/source-results.json" \
MIGRATION_COPILOT_RUNNER_SIDE=source \
MIGRATION_COPILOT_WORKFLOW=<wf> \
MIGRATION_COPILOT_SEED_COMMAND="node tools/migration-copilot/runners/file-seed-hook.mjs" \
  node tools/migration-copilot/runners/http-golden-runner.mjs
```

Then set `source-results.json` `mode: live`, reconcile any case where `observed` ≠ `expected` (real behavior wins; fix the case + note the spec gap), and assert side effects per the limitation section.

## Step 7 — run the SAME cases on the migrated target

```bash
# 1. build + start the migrated API and wait for health
<build-target-command>
<start-target-command>         # serves http://localhost:5000 (example)
# 2. run the identical golden cases against the target server
MIGRATION_COPILOT_BASE_URL=http://localhost:5000 \
MIGRATION_COPILOT_CASES_INDEX="$PWD/migration/<wf>/05-tests/golden-cases/index.json" \
MIGRATION_COPILOT_RESULTS_PATH="$PWD/migration/<wf>/05-tests/target-results.json" \
MIGRATION_COPILOT_RUNNER_SIDE=target \
MIGRATION_COPILOT_WORKFLOW=<wf> \
MIGRATION_COPILOT_SEED_COMMAND="node tools/migration-copilot/runners/file-seed-hook.mjs" \
  node tools/migration-copilot/runners/http-golden-runner.mjs
```

Compare `target-results.json` against `source-results.json` (preferred) or `expected`, per each case's `comparison` rules, then reconcile. Alternatively, the target stack's in-process test harness can host the cases; the HTTP runner above is the language-agnostic default.

## CLI wrapper (future 0.2.x)

Version `0.1.x` of `agent-migration-skills` installs the registry metadata and deterministic runners, not the full `migration-copilot` CLI. After the generic CLI ships in `0.2.x`, the same runs will also be available through a command like:

```bash
node tools/migration-copilot/bin/migration-copilot.mjs run-source \
  --repo . --target csharp --workspace migration/<wf> --workflow <wf> \
  --source-runner-command "node tools/migration-copilot/runners/http-golden-runner.mjs"
```

For `0.1.x`, use the direct runner commands above. The CLI wrapper remains documented here as the target shape for the generic CLI release.
