import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { run } from '../lib/cli.mjs';

test('dry-run reports planned Claude local install without writing files', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'agent-migration-skills-'));

  try {
    const result = await run(['install', '--target', 'claude', '--scope', 'local', '--cwd', cwd, '--dry-run']);

    assert.equal(result.exitCode, 0);
    assert.equal(result.dryRun, true);
    assert.equal(result.operations.some((op) => op.destination.includes('.claude/agents')), true);
    assert.equal(result.operations.some((op) => op.destination.includes('.claude/skills')), true);
    assert.equal(await pathMissing(join(cwd, '.claude')), true);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test('install copies migration agents and skills to Claude local project folders', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'agent-migration-skills-'));

  try {
    const result = await run(['install', '--target', 'claude', '--scope', 'local', '--cwd', cwd]);

    assert.equal(result.exitCode, 0);
    assert.equal(result.installed.agents > 0, true);
    assert.equal(result.installed.skills > 0, true);

    const agent = await readFile(join(cwd, '.claude', 'agents', 'migration-orchestrator.md'), 'utf8');
    const skill = await readFile(join(cwd, '.claude', 'skills', 'migration-orchestrator', 'SKILL.md'), 'utf8');

    assert.match(agent, /migration-orchestrator/);
    assert.match(agent, /\.claude\/skills\/migration-orchestrator\/SKILL\.md/);
    assert.match(skill, /Migration Orchestrator/);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test('install refuses to overwrite existing files unless force is provided', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'agent-migration-skills-'));
  const destination = join(cwd, '.claude', 'agents', 'migration-orchestrator.md');

  try {
    await run(['install', '--target', 'claude', '--scope', 'local', '--cwd', cwd]);
    await writeFile(destination, 'local edit\n', 'utf8');

    await assert.rejects(
      () => run(['install', '--target', 'claude', '--scope', 'local', '--cwd', cwd]),
      /Refusing to overwrite/,
    );

    const forced = await run(['install', '--target', 'claude', '--scope', 'local', '--cwd', cwd, '--force']);
    assert.equal(forced.exitCode, 0);
    assert.notEqual(await readFile(destination, 'utf8'), 'local edit\n');
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test('install can include deterministic migration runner tools', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'agent-migration-skills-'));

  try {
    const result = await run(['install', '--target', 'claude', '--scope', 'local', '--cwd', cwd, '--with-tools']);

    assert.equal(result.exitCode, 0);
    assert.equal(result.installed.tools > 0, true);

    const runner = await readFile(
      join(cwd, 'tools', 'migration-copilot', 'runners', 'http-golden-runner.mjs'),
      'utf8',
    );
    assert.match(runner, /MIGRATION_COPILOT_BASE_URL/);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test('install includes the generic migration-copilot CLI, registry, runners, source, and tests', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'agent-migration-skills-'));

  try {
    const result = await run(['install', '--target', 'claude', '--scope', 'local', '--cwd', cwd, '--with-tools']);

    assert.equal(result.exitCode, 0);
    assert.equal(result.installed.tools > 0, true);

    const agentsRegistry = JSON.parse(
      await readFile(join(cwd, 'tools', 'migration-copilot', 'registry', 'agents.json'), 'utf8'),
    );
    const skillsRegistry = JSON.parse(
      await readFile(join(cwd, 'tools', 'migration-copilot', 'registry', 'skills.json'), 'utf8'),
    );

    assert.equal(agentsRegistry.agents.some((agent) => agent.id === 'migration_orchestrator'), true);
    assert.equal(skillsRegistry.skills.some((skill) => skill.id === 'migration-codegen'), true);
    assert.equal(await pathMissing(join(cwd, 'tools', 'migration-copilot', 'bin', 'migration-copilot.mjs')), false);
    assert.equal(await pathMissing(join(cwd, 'tools', 'migration-copilot', 'src', 'cli.mjs')), false);
    assert.equal(await pathMissing(join(cwd, 'tools', 'migration-copilot', 'test', 'cli.test.mjs')), false);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

async function pathMissing(path) {
  try {
    await readFile(path);
    return false;
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'EISDIR') {
      try {
        const { stat } = await import('node:fs/promises');
        await stat(path);
        return false;
      } catch (inner) {
        return inner.code === 'ENOENT';
      }
    }
    throw error;
  }
}
