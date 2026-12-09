import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

test('the desktop server listens privately and requires its dedicated API credential', async t => {
  const { startStudioServer } = await import('../server/index.mjs');
  const dataDir = await mkdtemp(join(tmpdir(), 'widgetcraft-api-test-'));
  t.after(() => rm(dataDir, { recursive: true, force: true }));
  const { server, url } = await startStudioServer({ port: 0, dataDir, apiToken: 'desktop-test-token' });
  t.after(() => new Promise(resolve => server.close(resolve)));
  assert.equal(server.address().address, '127.0.0.1');
  assert.equal((await fetch(`${url}/api/health`)).status, 403);
  const headers = { 'X-WidgetCraft-Session': 'desktop-test-token' };
  const response = await fetch(`${url}/api/health`, { headers });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  assert.equal((await fetch(`${url}/api/health`, {
    headers: { ...headers, Origin: 'https://other.invalid' },
  })).status, 403);
});
