# Agent Migration Skills

Portable agents and skills for evidence-driven, doc-less software migrations. The kit helps an agent recover behavior from source code, lock it with characterization tests, migrate to a target stack, and prove parity with traceable artifacts.

## Quick Install

Use dry-run first:

```bash
npx github:ptrhoa/agent-migration-skills install --target claude --scope local --with-tools --dry-run
```

Install into the current project:

```bash
npx github:ptrhoa/agent-migration-skills install --target claude --scope local --with-tools
```

After publishing to npm, the same command becomes:

```bash
npx agent-migration-skills install --target claude --scope local --with-tools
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
npx github:ptrhoa/agent-migration-skills list
npx github:ptrhoa/agent-migration-skills doctor --target claude --scope local
npx github:ptrhoa/agent-migration-skills install --target claude --scope local --dry-run
npx github:ptrhoa/agent-migration-skills install --target claude --scope local --with-tools
npx github:ptrhoa/agent-migration-skills install --target claude --scope local --force
```

Use `--cwd <path>` to install into another project directory.

Use `--with-tools` to copy deterministic runner helpers into `tools/migration-copilot/runners`. The migration skills reference these runners when validating source and target behavior.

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

