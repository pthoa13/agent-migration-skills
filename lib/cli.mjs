import { constants as fsConstants } from 'node:fs';
import { access, copyFile, mkdir, readdir, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PACKAGE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const AGENTS_ROOT = join(PACKAGE_ROOT, 'agents');
const SKILLS_ROOT = join(PACKAGE_ROOT, 'skills');
const TOOLS_ROOT = join(PACKAGE_ROOT, 'tools');

const TARGETS = new Set(['claude', 'copilot', 'codex']);
const SCOPES = new Set(['local', 'global']);

export async function run(argv = []) {
  const { command, options } = parseArgs(argv);

  if (command === 'help' || options.help) {
    return {
      exitCode: 0,
      message: usage(),
    };
  }

  if (command === 'list') {
    return listAssets();
  }

  if (command === 'doctor') {
    return doctor(options);
  }

  if (command === 'install') {
    return install(options);
  }

  throw new Error(`Unknown command: ${command}`);
}

export async function main(argv = process.argv.slice(2)) {
  try {
    const result = await run(argv);
    if (result.message) {
      console.log(result.message);
    } else {
      console.log(formatResult(result));
    }
    process.exitCode = result.exitCode ?? 0;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

async function install(options = {}) {
  const target = String(options.target ?? 'claude').toLowerCase();
  const scope = String(options.scope ?? 'local').toLowerCase();
  const cwd = resolve(options.cwd ?? process.cwd());
  const force = Boolean(options.force);
  const dryRun = Boolean(options.dryRun);
  const withTools = Boolean(options.withTools);

  validateTargetAndScope(target, scope);

  const destinations = resolveDestinations({ target, scope, cwd });
  const operations = [
    ...(destinations.agentsDir ? await plannedCopies(AGENTS_ROOT, destinations.agentsDir, 'agent') : []),
    ...(destinations.skillsDir ? await plannedCopies(SKILLS_ROOT, destinations.skillsDir, 'skill') : []),
    ...(withTools ? await plannedCopies(TOOLS_ROOT, join(cwd, 'tools'), 'tool') : []),
  ];

  if (!dryRun) {
    for (const operation of operations) {
      await assertCanWrite(operation.destination, force);
    }

    for (const operation of operations) {
      await mkdir(dirname(operation.destination), { recursive: true });
      await copyFile(operation.source, operation.destination);
    }
  }

  return {
    exitCode: 0,
    command: 'install',
    target,
    scope,
    cwd,
    dryRun,
    force,
    withTools,
    installed: summarizeOperations(operations),
    destinations,
    operations,
    message: formatInstallSummary({ target, scope, dryRun, operations, destinations }),
  };
}

async function listAssets() {
  const agents = await topLevelFiles(AGENTS_ROOT, '.md');
  const skills = await topLevelDirectories(SKILLS_ROOT);

  return {
    exitCode: 0,
    command: 'list',
    agents,
    skills,
    message: [
      'Migration agents:',
      ...agents.map((agent) => `  - ${agent}`),
      '',
      'Migration skills:',
      ...skills.map((skill) => `  - ${skill}`),
    ].join('\n'),
  };
}

async function doctor(options = {}) {
  const target = String(options.target ?? 'claude').toLowerCase();
  const scope = String(options.scope ?? 'local').toLowerCase();
  const cwd = resolve(options.cwd ?? process.cwd());

  validateTargetAndScope(target, scope);

  const assets = await listAssets();
  const destinations = resolveDestinations({ target, scope, cwd });
  const checks = [
    {
      id: 'agents-present',
      status: assets.agents.length > 0 ? 'passed' : 'failed',
      detail: `${assets.agents.length} agent files bundled`,
    },
    {
      id: 'skills-present',
      status: assets.skills.length > 0 ? 'passed' : 'failed',
      detail: `${assets.skills.length} skill directories bundled`,
    },
    {
      id: 'destination-resolved',
      status: destinations.skillsDir || destinations.agentsDir ? 'passed' : 'failed',
      detail: JSON.stringify(destinations),
    },
  ];
  const failed = checks.filter((check) => check.status !== 'passed');

  return {
    exitCode: failed.length === 0 ? 0 : 1,
    command: 'doctor',
    target,
    scope,
    cwd,
    checks,
    message: [
      `Doctor: ${failed.length === 0 ? 'ok' : 'failed'}`,
      ...checks.map((check) => `  - ${check.id}: ${check.status} (${check.detail})`),
    ].join('\n'),
  };
}

function parseArgs(argv) {
  const [command = 'help', ...rest] = argv;
  const options = {};

  for (let index = 0; index < rest.length; index += 1) {
    const token = rest[index];
    if (!token.startsWith('--')) {
      throw new Error(`Unexpected argument: ${token}`);
    }

    const key = toCamelCase(token.slice(2));
    const next = rest[index + 1];
    if (!next || next.startsWith('--')) {
      options[key] = true;
    } else {
      options[key] = next;
      index += 1;
    }
  }

  return { command, options };
}

function validateTargetAndScope(target, scope) {
  if (!TARGETS.has(target)) {
    throw new Error(`Unknown target: ${target}. Expected one of: ${[...TARGETS].join(', ')}`);
  }

  if (!SCOPES.has(scope)) {
    throw new Error(`Unknown scope: ${scope}. Expected one of: ${[...SCOPES].join(', ')}`);
  }

  if (target === 'copilot' && scope === 'global') {
    throw new Error('Copilot skills are project-local; use --target copilot --scope local');
  }
}

function resolveDestinations({ target, scope, cwd }) {
  if (target === 'claude') {
    const root = scope === 'global' ? join(homedir(), '.claude') : join(cwd, '.claude');
    return {
      agentsDir: join(root, 'agents'),
      skillsDir: join(root, 'skills'),
    };
  }

  if (target === 'copilot') {
    return {
      agentsDir: null,
      skillsDir: join(cwd, '.github', 'skills'),
    };
  }

  const root = scope === 'global' ? join(homedir(), '.codex') : join(cwd, '.codex');
  return {
    agentsDir: null,
    skillsDir: join(root, 'skills'),
  };
}

async function plannedCopies(sourceRoot, destinationRoot, kind) {
  const files = await walkFiles(sourceRoot);
  return files.map((source) => ({
    kind,
    source,
    destination: join(destinationRoot, relative(sourceRoot, source)),
  }));
}

async function assertCanWrite(path, force) {
  try {
    await access(path, fsConstants.F_OK);
  } catch (error) {
    if (error.code === 'ENOENT') {
      return;
    }
    throw error;
  }

  if (!force) {
    throw new Error(`Refusing to overwrite existing file: ${path}. Re-run with --force to replace it.`);
  }
}

async function walkFiles(root) {
  const files = [];

  async function visit(dir) {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = join(dir, entry.name);
      if (entry.isDirectory()) {
        await visit(fullPath);
      } else if (entry.isFile()) {
        files.push(fullPath);
      }
    }
  }

  await visit(root);
  return files.sort();
}

async function topLevelFiles(root, extension) {
  const entries = await readdir(root, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(extension))
    .map((entry) => entry.name)
    .sort();
}

async function topLevelDirectories(root) {
  const entries = await readdir(root, { withFileTypes: true });
  return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
}

function summarizeOperations(operations) {
  return operations.reduce(
    (summary, operation) => {
      if (operation.kind === 'agent') {
        summary.agents += 1;
      } else if (operation.kind === 'skill') {
        summary.skills += 1;
      } else if (operation.kind === 'tool') {
        summary.tools += 1;
      }
      return summary;
    },
    { agents: 0, skills: 0, tools: 0 },
  );
}

function formatInstallSummary({ target, scope, dryRun, operations, destinations }) {
  const summary = summarizeOperations(operations);
  const verb = dryRun ? 'Would install' : 'Installed';
  return [
    `${verb} ${summary.agents} agent files, ${summary.skills} skill files, and ${summary.tools} tool files for ${target} (${scope}).`,
    destinations.agentsDir ? `Agents: ${destinations.agentsDir}` : null,
    destinations.skillsDir ? `Skills: ${destinations.skillsDir}` : null,
  ]
    .filter(Boolean)
    .join('\n');
}

function formatResult(result) {
  return JSON.stringify(result, null, 2);
}

function usage() {
  return `agent-migration-skills

Usage:
  npx agent-migration-skills install [--target claude|copilot|codex] [--scope local|global] [--cwd <path>] [--dry-run] [--force] [--with-tools]
  npx agent-migration-skills list
  npx agent-migration-skills doctor [--target claude|copilot|codex] [--scope local|global] [--cwd <path>]

Defaults:
  target: claude
  scope: local
  cwd: current working directory
`;
}

function toCamelCase(value) {
  return value.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
}
