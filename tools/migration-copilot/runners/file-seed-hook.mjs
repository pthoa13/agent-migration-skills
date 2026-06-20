#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';

const seedStorePath = requireEnv('MIGRATION_COPILOT_SEED_STORE_PATH');
const seedPath = requireEnv('MIGRATION_COPILOT_CASE_SEED_PATH');
const mocksPath = process.env.MIGRATION_COPILOT_CASE_MOCKS_PATH;

const seed = JSON.parse(await readFile(seedPath, 'utf8'));
const mocks = mocksPath ? JSON.parse(await readFile(mocksPath, 'utf8')) : {};

await writeFile(
  seedStorePath,
  `${JSON.stringify(
    {
      updatedAt: new Date().toISOString(),
      caseId: process.env.MIGRATION_COPILOT_CASE_ID ?? null,
      casePath: process.env.MIGRATION_COPILOT_CASE_PATH ?? null,
      database: seed.database ?? {},
      externalMocks: seed.externalMocks ?? mocks,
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
