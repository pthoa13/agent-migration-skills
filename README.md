# Agent Migration Skills

Portable agents and skills for evidence-driven, doc-less software migrations. The kit helps an agent recover behavior from source code, lock it with characterization tests, migrate to a target stack, and prove parity with traceable artifacts.

## Quick Install

Use dry-run first:

```bash
npx agent-migration-skills install --target claude --scope local --with-tools --dry-run
```

Install into the current project:

```bash
npx agent-migration-skills install --target claude --scope local --with-tools
```

GitHub installs are also supported:

```bash
npx github:pthoa13/agent-migration-skills install --target claude --scope local --with-tools
```

The installer refuses to overwrite existing files unless you pass `--force`.

## Install Targets

| Target | Scope | Destination |
| --- | --- | --- |
| `claude` | `local` | `.claude/agents` and `.claude/skills` in the current project |
| `claude` | `global` | `~/.claude/agents` and `~/.claude/skills` |
| `copilot` | `local` | `.github/skills` in the current project |
| `codex` | `local` | `.codex/skills` in the current project |
| `codex` | `global` | `~/.codex/skills` |

Agents are Claude Code subagents, so `copilot` and `codex` targets install skills only.

## Commands

```bash
npx agent-migration-skills list
npx agent-migration-skills doctor --target claude --scope local
npx agent-migration-skills install --target claude --scope local --dry-run
npx agent-migration-skills install --target claude --scope local --with-tools
npx agent-migration-skills install --target claude --scope local --force
```

Use `--cwd <path>` to install into another project directory.

Use `--with-tools` to copy migration-copilot runtime support into the project:

```text
tools/migration-copilot/bin/
tools/migration-copilot/registry/
tools/migration-copilot/runners/
tools/migration-copilot/src/
tools/migration-copilot/test/
```

The registry files document agent/skill routing metadata. The runner files execute characterization and parity cases. The `bin/` and `src/` folders provide the generic `migration-copilot` CLI for workspace initialization, validation, registry inspection, and external runner execution.

## Migration Copilot CLI

After installing with `--with-tools`, use the local CLI from the project:

```bash
node tools/migration-copilot/bin/migration-copilot.mjs init --workflow auth --target csharp --source-root src/api --target-root target/AuthService
node tools/migration-copilot/bin/migration-copilot.mjs validate-workspace --workflow auth --workspace migration/auth
node tools/migration-copilot/bin/migration-copilot.mjs list-registry
```

The package also exposes a binary when used directly through npm:

```bash
npx -p agent-migration-skills migration-copilot init --workflow auth --target csharp
npx -p agent-migration-skills migration-copilot validate-workspace --workflow auth
```

The CLI is intentionally generic. It creates and validates migration workspace artifacts, but it does not recover business rules or generate target code by itself; agents and skills still do the reasoning-heavy work.

## Included Agents

- `migration-orchestrator`
- `workflow-discovery-agent`
- `impact-mapper-agent`
- `knowledge-recovery-agent`
- `spec-analyst-agent`
- `behavior-test-agent`
- `migration-engineer-agent`
- `fit-gap-reconciliation-agent`

## Included Skills

- `migration-workflow-discovery`
- `migration-orchestrator`
- `migration-impact-analysis`
- `migration-knowledge-recovery`
- `migration-spec-recovery`
- `migration-testcase-generation`
- `migration-plan`
- `migration-codegen`
- `migration-parity-reconciliation`

## Migration Flow

1. Discover all workflows and ensure no source modules are orphaned.
2. Recover API, domain, workflow, and business-rule knowledge from code.
3. Generate evidence-backed specs with stable anchors.
4. Generate characterization test cases from recovered behavior.
5. Plan the migration with full rule-to-test-to-target coverage.
6. Generate or port target code.
7. Run the same tests against the migrated target and reconcile every gap.

The kit treats the code graph as the source of truth. Document search is useful enrichment, but empty docs are normal for doc-less migrations and should not block correctness.

## Development

```bash
npm test
node bin/agent-migration-skills.mjs doctor --cwd .
```

## Version Notes

- `0.1.x`: installer, agents, skills, migration-copilot registry metadata, deterministic runners.
- `0.2.x`: generic `migration-copilot` CLI added, including `init`, `validate-workspace`, `list-registry`, `run-source`, and `run-target`.
