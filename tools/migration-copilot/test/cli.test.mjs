import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { runCli } from '../src/cli.mjs';

test('init creates a generic migration workspace without project-specific names', async () => {
  const root = await mkdtemp(join(tmpdir(), 'migration-copilot-generic-'));
  const repo = join(root, 'repo');
  const workspace = join(root, 'migration', 'auth');

  try {
    await mkdir(repo, { recursive: true });

    const result = await runCli([
      'init',
      '--repo',
      repo,
      '--workspace',
      workspace,
      '--workflow',
      'auth',
      '--target',
      'csharp',
      '--source-root',
      'src/api',
      '--target-root',
      'target/AuthService',
    ]);

    assert.equal(result.exitCode, 0);
    assert.equal(result.workflowId, 'auth');

    const config = JSON.parse(await readFile(join(workspace, 'project-config.json'), 'utf8'));
    const state = JSON.parse(await readFile(join(workspace, '00-intake', 'pipeline-state.json'), 'utf8'));

    assert.equal(config.workflowId, 'auth');
    assert.equal(config.sourceRoot, 'src/api');
    assert.equal(config.targetRoot, 'target/AuthService');
    assert.equal(state.workflowId, 'auth');
    assert.equal(JSON.stringify(config).includes('RancherHub'), false);
    assert.equal(JSON.stringify(state).includes('sites-management'), false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('validate-workspace reports missing artifacts for an incomplete workflow', async () => {
  const root = await mkdtemp(join(tmpdir(), 'migration-copilot-validate-'));
  const repo = join(root, 'repo');
  const workspace = join(root, 'migration', 'auth');

  try {
    await mkdir(repo, { recursive: true });
    await runCli(['init', '--repo', repo, '--workspace', workspace, '--workflow', 'auth', '--target', 'csharp']);

    const result = await runCli([
      'validate-workspace',
      '--repo',
      repo,
      '--workspace',
      workspace,
      '--workflow',
      'auth',
      '--target',
      'csharp',
    ]);

    assert.equal(result.exitCode, 1);
    assert.equal(result.status, 'invalid');
    assert.equal(result.checks.some((check) => check.id === 'workflow-spec' && check.status === 'failed'), true);

    const validation = JSON.parse(await readFile(join(workspace, '00-intake', 'workspace-validation.json'), 'utf8'));
    assert.equal(validation.workflowId, 'auth');
    assert.equal(validation.status, 'invalid');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('list-registry reads bundled agent and skill metadata', async () => {
  const result = await runCli(['list-registry']);

  assert.equal(result.exitCode, 0);
  assert.equal(result.agents.some((agent) => agent.id === 'migration_orchestrator'), true);
  assert.equal(result.skills.some((skill) => skill.id === 'migration-codegen'), true);
});

test('run-source executes an external runner command with the golden-case environment', async () => {
  const root = await mkdtemp(join(tmpdir(), 'migration-copilot-runner-'));
  const repo = join(root, 'repo');
  const workspace = join(root, 'migration', 'auth');
  const casePath = join(workspace, '05-tests', 'golden-cases', 'auth.login.success.json');
  const runnerPath = join(root, 'runner.mjs');

  try {
    await mkdir(join(workspace, '05-tests', 'golden-cases'), { recursive: true });
    await mkdir(repo, { recursive: true });
    await writeFile(
      casePath,
      JSON.stringify({
        id: 'auth.login.success',
        behaviorId: 'auth.login.success',
        request: { method: 'POST', path: '/api/auth/login' },
        expected: { status: 200, body: { contains: ['token'] } },
      }),
      'utf8',
    );
    await writeFile(
      join(workspace, '05-tests', 'golden-cases', 'index.json'),
      JSON.stringify({
        workflowId: 'auth',
        cases: [{ id: 'auth.login.success', behaviorId: 'auth.login.success', kind: 'golden-api', absolutePath: casePath }],
      }),
      'utf8',
    );
    await writeFile(
      runnerPath,
      `
import { readFile, writeFile } from 'node:fs/promises';
const index = JSON.parse(await readFile(process.env.MIGRATION_COPILOT_CASES_INDEX, 'utf8'));
await writeFile(process.env.MIGRATION_COPILOT_RESULTS_PATH, JSON.stringify({
  workflowId: process.env.MIGRATION_COPILOT_WORKFLOW,
  runner: 'fixture-runner',
  side: process.env.MIGRATION_COPILOT_RUNNER_SIDE,
  results: index.cases.map((testCase) => ({ id: testCase.id, behaviorId: testCase.behaviorId, status: 'passed', observed: { status: 200, body: {} } }))
}, null, 2));
`,
      'utf8',
    );

    const result = await runCli([
      'run-source',
      '--repo',
      repo,
      '--workspace',
      workspace,
      '--workflow',
      'auth',
      '--runner-command',
      `node ${runnerPath}`,
    ]);

    assert.equal(result.exitCode, 0);

    const results = JSON.parse(await readFile(join(workspace, '05-tests', 'source-results.json'), 'utf8'));
    const invocation = JSON.parse(await readFile(join(workspace, '05-tests', 'source-runner-invocation.json'), 'utf8'));

    assert.equal(results.runner, 'fixture-runner');
    assert.equal(results.side, 'source');
    assert.equal(invocation.mode, 'external-command');
    assert.equal(invocation.side, 'source');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
