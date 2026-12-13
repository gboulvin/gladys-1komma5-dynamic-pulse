import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createApi } from '../src/api.js';
import { SYSTEM_ID, createFakeCloud, tempDataDir } from './support/fakeCloud.js';

async function setup(token = 'configured-token') {
  const cloud = createFakeCloud();
  const dataDir = await tempDataDir();
  let current = token;
  const api = createApi({ getRefreshToken: () => current, fetchImpl: cloud.fetchImpl, dataDir });
  return { cloud, dataDir, api, setToken: (value) => (current = value) };
}

test('the access token is fetched once and sent as a bearer', async () => {
  const { cloud, api } = await setup();
  await api.getSystems();
  await api.getLiveOverview(SYSTEM_ID);
  assert.equal(cloud.calls.filter((c) => c.url.endsWith('/oauth/token')).length, 1);
  const refresh = cloud.calls[0];
  assert.equal(refresh.body.grant_type, 'refresh_token');
  assert.equal(refresh.body.refresh_token, 'configured-token');
  assert.equal(cloud.calls[1].headers.Authorization, 'Bearer access-1');
});

test('getSystems maps the account systems', async () => {
  const { api } = await setup();
  assert.deepEqual(await api.getSystems(), [
    { id: SYSTEM_ID, name: 'Home', dynamicPulseCompatible: true },
  ]);
});

test('getMarketPrices asks for 15-minute buckets with millisecond ISO dates', async () => {
  const { cloud, api } = await setup();
  await api.getMarketPrices(
    SYSTEM_ID,
    new Date('2026-03-10T00:00:00Z'),
    new Date('2026-03-11T23:59:59Z'),
  );
  const { url } = cloud.calls.at(-1);
  assert.match(url, /\/api\/v5\/systems\/.+\/charts\/market-prices/);
  assert.match(url, /from=2026-03-10T00%3A00%3A00.000Z/);
  assert.match(url, /resolution=15m/);
});

test('setAutoMode posts the manual-override flag, inverted', async () => {
  const { cloud, api } = await setup();
  await api.setAutoMode(SYSTEM_ID, true);
  const call = cloud.calls.at(-1);
  assert.equal(call.method, 'POST');
  assert.deepEqual(call.body, { manualSettings: {}, overrideAutoSettings: false });
  await api.setAutoMode(SYSTEM_ID, false);
  assert.equal(cloud.calls.at(-1).body.overrideAutoSettings, true);
});

test('a refused refresh token fails without echoing the token', async () => {
  const { cloud, api } = await setup('super-secret');
  cloud.state.rejectToken = true;
  await assert.rejects(api.getSystems(), (err) => {
    assert.equal(err.status, 403);
    assert.ok(!err.message.includes('super-secret'));
    return true;
  });
});

test('no configured token fails before any request', async () => {
  const { cloud, api } = await setup('');
  await assert.rejects(api.getSystems(), /No refresh token/);
  assert.equal(cloud.calls.length, 0);
});

test('a rotated refresh token is stored, used next time, and dropped when the config changes', async () => {
  const { cloud, dataDir, api, setToken } = await setup('configured-token');
  cloud.state.rotate = true;
  await api.getSystems();
  const stored = JSON.parse(await readFile(path.join(dataDir, 'token.json'), 'utf8'));
  assert.equal(stored.refresh_token, 'rotated-token');

  // A fresh client (restart) starts from the rotated token...
  const restarted = createApi({
    getRefreshToken: () => 'configured-token',
    fetchImpl: cloud.fetchImpl,
    dataDir,
  });
  await restarted.getSystems();
  assert.equal(
    cloud.calls.filter((c) => c.body?.grant_type).at(-1).body.refresh_token,
    'rotated-token',
  );

  // ...unless the user pasted a new one.
  setToken('new-token');
  const renewed = createApi({
    getRefreshToken: () => 'new-token',
    fetchImpl: cloud.fetchImpl,
    dataDir,
  });
  await renewed.getSystems();
  assert.equal(
    cloud.calls.filter((c) => c.body?.grant_type).at(-1).body.refresh_token,
    'new-token',
  );
});

test('a 401 renews the token and retries once', async () => {
  const cloud = createFakeCloud();
  let first = true;
  const fetchImpl = async (url, options) => {
    if (String(url).includes('/api/v2/systems') && first) {
      first = false;
      return new Response('{}', { status: 401 });
    }
    return cloud.fetchImpl(url, options);
  };
  const api = createApi({ getRefreshToken: () => 't', fetchImpl, dataDir: await tempDataDir() });
  assert.equal((await api.getSystems()).length, 1);
  assert.equal(cloud.calls.filter((c) => c.url.endsWith('/oauth/token')).length, 2);
});
