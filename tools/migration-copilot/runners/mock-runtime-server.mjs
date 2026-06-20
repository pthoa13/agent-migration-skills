#!/usr/bin/env node
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const port = Number(process.env.MIGRATION_COPILOT_MOCK_PORT ?? 45870);
const host = process.env.MIGRATION_COPILOT_MOCK_HOST ?? '127.0.0.1';
const seedStorePath = requireEnv('MIGRATION_COPILOT_SEED_STORE_PATH');

const server = createServer(async (request, response) => {
  const seedStore = await readSeedStore();

  if (request.method === 'GET' && request.url === '/health') {
    sendJson(response, 200, { ok: true, seedStoreLoaded: Boolean(seedStore.caseId) });
    return;
  }

  if (request.method === 'GET' && request.url === '/api/sites') {
    const sites = seedStore.database?.rancher_sites ?? [];
    sendJson(response, 200, sites.map(redactSite));
    return;
  }

  if (request.method === 'POST' && request.url === '/api/sites') {
    const body = await readJsonBody(request);
    sendJson(response, 201, {
      id: body.id ?? 'site-created',
      name: body.name,
      url: body.url,
      active: body.active ?? true,
      hasToken: Boolean(body.token),
    });
    return;
  }

  if (request.method === 'POST' && request.url === '/api/services/sync') {
    const body = await readJsonBody(request);
    const shouldFail = seedStore.externalMocks?.clusterAdapter?.updateWorkloadImage?.success === false;
    sendJson(response, 200, {
      id: 'sync-operation-1',
      status: shouldFail ? 'partial' : 'completed',
      startTime: new Date().toISOString(),
      endTime: new Date().toISOString(),
      results: (body.serviceIds ?? []).flatMap((serviceId) =>
        (body.targetAppInstanceIds ?? []).map((targetAppInstanceId) => ({
          serviceId,
          targetAppInstanceId,
          previousImageTag: 'previous',
          newImageTag: 'next',
          status: shouldFail ? 'failed' : 'success',
          error: shouldFail ? 'Cluster API update failed: mock failure' : null,
        })),
      ),
    });
    return;
  }

  if (request.method === 'GET' && request.url === '/api/services/sync/history') {
    sendJson(response, 200, seedStore.database?.sync_history ?? []);
    return;
  }

  if (request.method === 'GET' && request.url === '/api/services/compare') {
    sendJson(response, 200, []);
    return;
  }

  sendJson(response, 404, { message: `No mock route for ${request.method} ${request.url}` });
});

server.listen(port, host);
process.on('SIGTERM', () => server.close(() => process.exit(0)));
process.on('SIGINT', () => server.close(() => process.exit(0)));

async function readSeedStore() {
  try {
    return JSON.parse(await readFile(seedStorePath, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') {
      return { database: {}, externalMocks: {} };
    }
    throw error;
  }
}

function redactSite(site) {
  const { token, ...rest } = site;
  return {
    ...rest,
    hasToken: Boolean(token),
  };
}

async function readJsonBody(request) {
  let text = '';
  for await (const chunk of request) {
    text += chunk;
  }
  return text ? JSON.parse(text) : {};
}

function sendJson(response, status, body) {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify(body));
}

function requireEnv(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}
