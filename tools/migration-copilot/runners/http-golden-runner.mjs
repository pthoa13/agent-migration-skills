#!/usr/bin/env node
import { exec } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { promisify } from 'node:util';

const execAsync = promisify(exec);

const baseUrl = requireEnv('MIGRATION_COPILOT_BASE_URL').replace(/\/+$/, '');
const casesIndexPath = requireEnv('MIGRATION_COPILOT_CASES_INDEX');
const resultsPath = requireEnv('MIGRATION_COPILOT_RESULTS_PATH');
const workflowId = process.env.MIGRATION_COPILOT_WORKFLOW ?? 'unknown';
const side = process.env.MIGRATION_COPILOT_RUNNER_SIDE ?? 'unknown';
const seedCommand = process.env.MIGRATION_COPILOT_SEED_COMMAND;

const index = JSON.parse(await readFile(casesIndexPath, 'utf8'));
const results = [];

for (const testCaseRef of index.cases ?? []) {
  const testCase = JSON.parse(await readFile(testCaseRef.absolutePath, 'utf8'));
  const request = testCase.request ?? {};
  const url = `${baseUrl}${materializePath(request.path ?? '/')}`;
  const startedAt = new Date().toISOString();
  const seed = await applySeedHook(testCase, testCaseRef);

  if (seed.status === 'failed') {
    results.push({
      id: testCase.id,
      behaviorId: testCase.behaviorId,
      status: 'failed',
      seed,
      observed: {
        status: null,
        body: null,
        database: [],
        externalCalls: [],
      },
      error: seed.error,
      request: {
        method: request.method ?? 'GET',
        url,
      },
      startedAt,
      finishedAt: new Date().toISOString(),
    });
    continue;
  }

  try {
    const response = await fetch(url, {
      method: request.method ?? 'GET',
      headers: request.headers ?? {},
      body: request.body == null ? undefined : JSON.stringify(request.body),
    });
    const body = await parseResponseBody(response);
    const passed = response.status === testCase.expected?.status && bodyMatches(body, testCase.expected?.body);
    results.push({
      id: testCase.id,
      behaviorId: testCase.behaviorId,
      status: passed ? 'passed' : 'failed',
      observed: {
        status: response.status,
        body,
        database: [],
        externalCalls: [],
      },
      seed,
      expected: {
        status: testCase.expected?.status,
        body: testCase.expected?.body ?? {},
      },
      request: {
        method: request.method ?? 'GET',
        url,
      },
      startedAt,
      finishedAt: new Date().toISOString(),
    });
  } catch (error) {
    results.push({
      id: testCase.id,
      behaviorId: testCase.behaviorId,
      status: 'failed',
      observed: {
        status: null,
        body: null,
        database: [],
        externalCalls: [],
      },
      seed,
      error: error.message,
      request: {
        method: request.method ?? 'GET',
        url,
      },
      startedAt,
      finishedAt: new Date().toISOString(),
    });
  }
}

await writeFile(
  resultsPath,
  `${JSON.stringify(
    {
      workflowId: index.workflowId ?? workflowId,
      runner: 'http-golden-runner',
      side,
      baseUrl,
      results,
    },
    null,
    2,
  )}\n`,
  'utf8',
);

function requireEnv(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

async function applySeedHook(testCase, testCaseRef) {
  const seedPayload = testCase.seed ?? { database: {}, externalMocks: {} };
  const seedPath = `${resultsPath}.${sanitizeFilePart(testCase.id)}.seed.json`;
  const mocksPath = `${resultsPath}.${sanitizeFilePart(testCase.id)}.mocks.json`;
  await writeFile(seedPath, `${JSON.stringify(seedPayload, null, 2)}\n`, 'utf8');
  await writeFile(mocksPath, `${JSON.stringify(seedPayload.externalMocks ?? {}, null, 2)}\n`, 'utf8');

  if (!seedCommand) {
    return {
      status: 'skipped',
      seedPath,
      mocksPath,
      reason: 'MIGRATION_COPILOT_SEED_COMMAND not set',
    };
  }

  try {
    const { stdout, stderr } = await execAsync(seedCommand, {
      env: {
        ...process.env,
        MIGRATION_COPILOT_CASE_ID: testCase.id,
        MIGRATION_COPILOT_CASE_PATH: testCaseRef.absolutePath,
        MIGRATION_COPILOT_CASE_SEED_PATH: seedPath,
        MIGRATION_COPILOT_CASE_MOCKS_PATH: mocksPath,
      },
    });
    return {
      status: 'passed',
      command: seedCommand,
      seedPath,
      mocksPath,
      stdout: stdout.trim(),
      stderr: stderr.trim(),
    };
  } catch (error) {
    return {
      status: 'failed',
      command: seedCommand,
      seedPath,
      mocksPath,
      error: error.message,
      stdout: error.stdout?.trim?.() ?? '',
      stderr: error.stderr?.trim?.() ?? '',
    };
  }
}

function sanitizeFilePart(value) {
  return String(value).replace(/[^A-Za-z0-9_.-]/g, '_');
}

function materializePath(path) {
  return path
    .replaceAll('{id}', 'site-1')
    .replaceAll('{serviceId}', 'service-1')
    .replaceAll('{appInstanceId}', 'app-instance-1');
}

async function parseResponseBody(response) {
  const text = await response.text();
  if (!text) {
    return null;
  }
  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    return JSON.parse(text);
  }
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function bodyMatches(body, expectedBody = {}) {
  if (!expectedBody || Object.keys(expectedBody).length === 0) {
    return true;
  }
  if (Array.isArray(expectedBody.contains)) {
    if (body == null || typeof body !== 'object' || Array.isArray(body)) {
      return false;
    }
    return expectedBody.contains.every((key) => Object.prototype.hasOwnProperty.call(body, key));
  }
  if (expectedBody.type === 'array') {
    return Array.isArray(body);
  }
  return true;
}
