import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJson } from './artifacts.mjs';

const TOOL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const REGISTRY_ROOT = join(TOOL_ROOT, 'registry');

export async function readRegistry() {
  const [agents, skills] = await Promise.all([
    readJson(join(REGISTRY_ROOT, 'agents.json')),
    readJson(join(REGISTRY_ROOT, 'skills.json')),
  ]);

  return {
    agents: agents.agents ?? [],
    skills: skills.skills ?? [],
  };
}
