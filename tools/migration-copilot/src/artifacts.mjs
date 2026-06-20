import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export const WORKSPACE_DIRS = [
  '00-intake',
  '01-knowledge',
  '02-spec',
  '03-impact',
  '04-behaviors',
  '05-tests',
  '06-migration',
  '07-gap',
  '08-living-docs',
];

export const REQUIRED_ARTIFACTS = [
  ['project-config', 'project-config.json'],
  ['pipeline-state', '00-intake/pipeline-state.json'],
  ['project-profile', '00-intake/project-profile.json'],
  ['module-map', '01-knowledge/module-map.json'],
  ['api-inventory', '01-knowledge/api-inventory.json'],
  ['domain-model', '01-knowledge/domain-model.json'],
  ['workflow-spec', ({ workflowId }) => `02-spec/${workflowId}.workflow.json`],
  ['api-contract', '02-spec/api-contract.json'],
  ['integration-contracts', '02-spec/integration-contracts.json'],
  ['impact-report', ({ workflowId }) => `03-impact/${workflowId}.impact.json`],
  ['risk-register', '03-impact/risk-register.json'],
  ['behavior-index', '04-behaviors/behaviors.json'],
  ['golden-index', '05-tests/golden-cases/index.json'],
  ['runtime-profile', '05-tests/runtime-profile.json'],
  ['source-results', '05-tests/source-results.json'],
  ['target-results', '05-tests/target-results.json'],
  ['parity-results', '05-tests/parity-results.json'],
  ['open-gaps', '07-gap/open-gaps.json'],
  ['traceability-matrix', '08-living-docs/traceability-matrix.md'],
];

export async function ensureDir(path) {
  await mkdir(path, { recursive: true });
  return path;
}

export async function writeJson(path, value) {
  await ensureDir(dirname(path));
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  return path;
}

export async function readJson(path) {
  return JSON.parse(await readFile(path, 'utf8'));
}

export async function pathExists(path) {
  try {
    await stat(path);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') {
      return false;
    }
    throw error;
  }
}

export async function walkFiles(root) {
  if (!(await pathExists(root))) {
    return [];
  }

  const files = [];
  async function visit(dir) {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        await visit(path);
      } else if (entry.isFile()) {
        files.push(path);
      }
    }
  }

  await visit(root);
  return files.sort();
}
