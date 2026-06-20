import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import { join } from 'node:path';

import { parseArgs } from './args.mjs';
import { createContext } from './context.mjs';
import { readRegistry } from './registry.mjs';
import {
  ensureDir,
  pathExists,
  readJson,
  REQUIRED_ARTIFACTS,
  WORKSPACE_DIRS,
  writeJson,
} from './artifacts.mjs';

const execAsync = promisify(exec);

export async function runCli(argv = process.argv.slice(2)) {
  const { command, options } = parseArgs(argv);

  if (command === 'help' || options.help) {
    return { exitCode: 0, command: 'help', message: usage() };
  }

  if (command === 'list-registry') {
    const registry = await readRegistry();
    return {
      exitCode: 0,
      command,
      ...registry,
      message: [
        'Migration Copilot registry:',
        `  agents: ${registry.agents.length}`,
        `  skills: ${registry.skills.length}`,
      ].join('\n'),
    };
  }

  if (command === 'init') {
    return initWorkspace(createContext(options));
  }

  if (command === 'validate-workspace') {
    return validateWorkspace(createContext(options));
  }

  if (command === 'run-source') {
    return runExternalRunner(createContext(options), { side: 'source', command: commandOption(options) });
  }

  if (command === 'run-target') {
    return runExternalRunner(createContext(options), { side: 'target', command: commandOption(options) });
  }

  throw new Error(`Unknown command: ${command}`);
}

export async function main(argv = process.argv.slice(2)) {
  try {
    const result = await runCli(argv);
    if (result.message) {
      console.log(result.message);
    } else {
      console.log(JSON.stringify(result, null, 2));
    }
    process.exitCode = result.exitCode ?? 0;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

async function initWorkspace(context) {
  const artifacts = [];
  artifacts.push(await ensureDir(context.workspacePath));

  for (const dir of WORKSPACE_DIRS) {
    artifacts.push(await ensureDir(join(context.workspacePath, dir)));
  }

  artifacts.push(
    await writeJson(join(context.workspacePath, 'project-config.json'), {
      kitId: 'migration-copilot-generic',
      workflowId: context.workflowId,
      repoPath: context.repoPath,
      workspacePath: context.workspacePath,
      sourceStack: context.sourceStack,
      targetStack: context.targetStack,
      sourceRoot: context.sourceRoot,
      targetRoot: context.targetRoot,
      createdAt: context.now(),
    }),
  );

  artifacts.push(
    await writeJson(join(context.workspacePath, '00-intake', 'pipeline-state.json'), {
      kitId: 'migration-copilot-generic',
      workflowId: context.workflowId,
      targetStack: context.targetStack,
      updatedAt: context.now(),
      currentStage: 'initialized',
      gates: {
        intake_complete: { status: 'pending' },
        mcp_ready_or_degraded: { status: 'pending' },
        spec_recovered: { status: 'pending' },
        impact_known: { status: 'pending' },
        behavior_locked: { status: 'pending' },
        plan_approved: { status: 'pending' },
        target_implemented: { status: 'pending' },
        target_tested: { status: 'pending' },
        gaps_reconciled: { status: 'pending' },
        traceability_ready: { status: 'pending' },
      },
      history: [{ event: 'workspace_initialized', at: context.now() }],
    }),
  );

  return {
    exitCode: 0,
    command: 'init',
    workflowId: context.workflowId,
    workspacePath: context.workspacePath,
    artifacts,
  };
}

async function validateWorkspace(context) {
  const checks = [];

  for (const [id, pathOrResolver] of REQUIRED_ARTIFACTS) {
    const relativePath = typeof pathOrResolver === 'function' ? pathOrResolver(context) : pathOrResolver;
    const fullPath = join(context.workspacePath, relativePath);
    checks.push({
      id,
      status: (await pathExists(fullPath)) ? 'passed' : 'failed',
      path: relativePath,
    });
  }

  const failed = checks.filter((check) => check.status !== 'passed');
  const validation = {
    generatedAt: context.now(),
    workflowId: context.workflowId,
    status: failed.length === 0 ? 'valid' : 'invalid',
    summary: {
      total: checks.length,
      passed: checks.length - failed.length,
      failed: failed.length,
    },
    checks,
  };

  const artifact = await writeJson(join(context.workspacePath, '00-intake', 'workspace-validation.json'), validation);

  return {
    exitCode: validation.status === 'valid' ? 0 : 1,
    command: 'validate-workspace',
    workflowId: context.workflowId,
    status: validation.status,
    summary: validation.summary,
    checks,
    artifacts: [artifact],
  };
}

async function runExternalRunner(context, { side, command }) {
  if (!command) {
    throw new Error(`Missing required option: --runner-command or --${side}-runner-command`);
  }

  const casesIndexPath = join(context.workspacePath, '05-tests', 'golden-cases', 'index.json');
  if (!(await pathExists(casesIndexPath))) {
    throw new Error(`Missing golden cases index: ${casesIndexPath}`);
  }

  const resultsPath = join(context.workspacePath, '05-tests', `${side}-results.json`);
  const invocationPath = join(context.workspacePath, '05-tests', `${side}-runner-invocation.json`);
  const startedAt = context.now();

  const env = {
    ...process.env,
    MIGRATION_COPILOT_WORKFLOW: context.workflowId,
    MIGRATION_COPILOT_RUNNER_SIDE: side,
    MIGRATION_COPILOT_CASES_INDEX: casesIndexPath,
    MIGRATION_COPILOT_RESULTS_PATH: resultsPath,
  };

  const { stdout, stderr } = await execAsync(command, {
    cwd: context.repoPath,
    env,
    maxBuffer: 10 * 1024 * 1024,
  });

  const results = await readJson(resultsPath);
  const passed = (results.results ?? []).filter((result) => result.status === 'passed').length;
  const failed = (results.results ?? []).length - passed;

  const invocation = {
    mode: 'external-command',
    side,
    command,
    workflowId: context.workflowId,
    casesIndexPath,
    resultsPath,
    exitCode: 0,
    summary: { total: (results.results ?? []).length, passed, failed },
    stdout,
    stderr,
    startedAt,
    finishedAt: context.now(),
  };

  const artifact = await writeJson(invocationPath, invocation);

  return {
    exitCode: failed === 0 ? 0 : 1,
    command: `run-${side}`,
    workflowId: context.workflowId,
    side,
    resultsPath,
    artifacts: [resultsPath, artifact],
    summary: invocation.summary,
  };
}

function commandOption(options) {
  return options.runnerCommand ?? options.sourceRunnerCommand ?? options.targetRunnerCommand;
}

function usage() {
  return `migration-copilot

Usage:
  migration-copilot init --workflow <id> [--repo <path>] [--workspace <path>] [--target <stack>] [--source-root <path>] [--target-root <path>]
  migration-copilot validate-workspace --workflow <id> [--repo <path>] [--workspace <path>]
  migration-copilot run-source --workflow <id> --runner-command "node ./runner.mjs" [--repo <path>] [--workspace <path>]
  migration-copilot run-target --workflow <id> --runner-command "node ./runner.mjs" [--repo <path>] [--workspace <path>]
  migration-copilot list-registry
`;
}
