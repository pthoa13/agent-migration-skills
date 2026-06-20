import { resolve } from 'node:path';

export function createContext(options = {}) {
  const workflowId = options.workflow ?? null;
  if (!workflowId) {
    throw new Error('Missing required option: --workflow');
  }

  return {
    repoPath: resolve(options.repo ?? process.cwd()),
    workspacePath: resolve(options.workspace ?? `migration/${workflowId}`),
    workflowId,
    targetStack: options.target ?? 'unknown',
    sourceStack: options.sourceStack ?? 'unknown',
    sourceRoot: options.sourceRoot ?? null,
    targetRoot: options.targetRoot ?? null,
    now: () => new Date().toISOString(),
  };
}
