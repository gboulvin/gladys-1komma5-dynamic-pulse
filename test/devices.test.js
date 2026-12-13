import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEVICE_POLL_FREQUENCIES } from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { DEVICE_BLUEPRINTS, buildDiscoveredDevices } from '../src/devices/index.js';
import { dynamicPulse, FEATURE } from '../src/devices/dynamicPulse.js';
import { createRuntime, parseLive } from '../src/runtime.js';
import {
  LIVE,
  NOW,
  SYSTEM_ID,
  createFakeCloud,
  priceSeries,
  tempDataDir,
} from './support/fakeCloud.js';

const system = { id: SYSTEM_ID, name: 'Home' };

async function setup(cloudOptions) {
  const gladys = createFakeGladys();
  const cloud = createFakeCloud(cloudOptions);
  const runtime = createRuntime({
    gladys,
    fetchImpl: cloud.fetchImpl,
    dataDir: await tempDataDir(),
    now: () => NOW,
  });
  runtime.setConfig({ refresh_token: 'tok' });
  return { gladys, cloud, runtime };
}

test('every blueprint exposes the required shape', () => {
  for (const bp of DEVICE_BLUEPRINTS) {
    assert.equal(typeof bp.key, 'string');
    assert.equal(typeof bp.deviceExternalId, 'function');
    assert.equal(typeof bp.buildDevice, 'function');
  }
});

test('Gladys accepts the discovery payload', async () => {
  const gladys = createFakeGladys();
  await gladys.publishDiscoveredDevices(buildDiscoveredDevices(gladys, [system]));
  assert.equal(gladys.fake.discoveredDevices.length, 1);
});

test('the external ids are built from the system id, never its name', () => {
  const gladys = createFakeGladys();
  const renamed = dynamicPulse.buildDevice(gladys, { ...system, name: 'Other name' });
  assert.equal(renamed.external_id, dynamicPulse.buildDevice(gladys, system).external_id);
  assert.equal(renamed.external_id, gladys.externalIds('dynamic-pulse', SYSTEM_ID).device);
});

test('every feature carries the columns Gladys needs to create it', () => {
  const gladys = createFakeGladys();
  const [device] = buildDiscoveredDevices(gladys, [system]);
  assert.equal(device.poll_frequency, DEVICE_POLL_FREQUENCIES.EVERY_MINUTES);
  for (const feature of device.features) {
    assert.ok(feature.name.length > 0);
    assert.ok(Number.isFinite(feature.min) && Number.isFinite(feature.max));
    assert.ok(feature.min <= feature.max, feature.name);
    assert.equal(typeof feature.read_only, 'boolean');
    assert.equal(typeof feature.has_feedback, 'boolean');
  }
  // The feature keys the code publishes are all declared.
  for (const key of Object.values(FEATURE)) {
    assert.ok(
      device.features.some((f) => f.external_id.endsWith(key)),
      key,
    );
  }
});

test('parseLive converts the cloud overview', () => {
  assert.deepEqual(parseLive(LIVE), {
    online: true,
    pv: 3200,
    grid: -120,
    house: 900,
    batteryPercent: 45.5,
  });
  assert.equal(parseLive(null), null);
  assert.equal(parseLive({ status: 'OFFLINE' }).online, false);
});

test('refresh publishes the prices and the live values', async () => {
  const { gladys, runtime } = await setup();
  await runtime.refresh(system);
  const ids = gladys.externalIds('dynamic-pulse', SYSTEM_ID);
  const published = Object.fromEntries(
    gladys.fake.states.map((s) => [s.device_feature_external_id, s.state]),
  );
  assert.equal(published[ids.feature(FEATURE.PRICE)], 0.1);
  assert.equal(published[ids.feature(FEATURE.CHEAPEST_NOW)], 1);
  assert.equal(published[ids.feature(FEATURE.PV_POWER)], 3200);
  assert.equal(published[ids.feature(FEATURE.BATTERY_LEVEL)], 45.5);
  assert.equal(published[ids.feature(FEATURE.ONLINE)], 1);
});

test('the live data survives a failing price endpoint, and vice versa', async () => {
  const { gladys, runtime } = await setup({ failPrices: true });
  await runtime.refresh(system);
  const keys = gladys.fake.states.map((s) => s.device_feature_external_id);
  assert.ok(keys.some((k) => k.endsWith(FEATURE.PV_POWER)));
  assert.ok(!keys.some((k) => k.endsWith(FEATURE.PRICE)));
});

test('refresh throws when the cloud answers nothing at all', async () => {
  const { cloud } = await setup();
  const original = cloud.fetchImpl;
  const failing = createRuntime({
    gladys: createFakeGladys(),
    fetchImpl: async (url, options) =>
      String(url).includes('/charts/') || String(url).includes('/live-')
        ? new Response('{}', { status: 500 })
        : original(url, options),
    dataDir: await tempDataDir(),
    now: () => NOW,
  });
  failing.setConfig({ refresh_token: 'tok' });
  await assert.rejects(failing.refresh(system), /HTTP 500/);
});

test('scene events never fire on the first read, nor on an unchanged state', async () => {
  const { gladys, runtime } = await setup();
  await runtime.refresh(system);
  assert.equal(gladys.fake.sceneEvents.length, 0, 'the first read sets the baseline');
  await runtime.refresh(system);
  assert.equal(gladys.fake.sceneEvents.length, 0, 'an unchanged state fires nothing');
});

test('a price turning negative fires negative_price_started with the device', async () => {
  const { gladys, cloud } = await setup();
  let current = new Date('2026-03-10T10:05:00Z');
  const runtime = createRuntime({
    gladys,
    fetchImpl: cloud.fetchImpl,
    dataDir: await tempDataDir(),
    now: () => current,
  });
  runtime.setConfig({ refresh_token: 'tok' });
  cloud.state.prices = priceSeries([0.4, -0.05, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3]);
  await runtime.refresh(system);
  current = new Date('2026-03-10T10:20:00Z');
  await runtime.refresh(system);
  const keys = gladys.fake.sceneEvents.map((e) => e.key);
  assert.ok(keys.includes('negative_price_started'), keys.join());
  const event = gladys.fake.sceneEvents.find((e) => e.key === 'negative_price_started');
  assert.equal(event.data.device, dynamicPulse.deviceExternalId(gladys, SYSTEM_ID));
  assert.equal(event.data.price, -0.05);
});

test('pollDevice honours the refresh interval of the config', async () => {
  const { gladys, cloud } = await setup();
  let current = NOW;
  const polled = createRuntime({
    gladys,
    fetchImpl: cloud.fetchImpl,
    dataDir: await tempDataDir(),
    now: () => current,
  });
  polled.setConfig({ refresh_token: 'tok', poll_frequency: 300 });
  const device = { external_id: dynamicPulse.deviceExternalId(gladys, SYSTEM_ID) };
  assert.equal(await polled.pollDevice(device), true);
  current = new Date(NOW.getTime() + 60_000);
  assert.equal(await polled.pollDevice(device), false, 'not due yet');
  current = new Date(NOW.getTime() + 290_000);
  assert.equal(await polled.pollDevice(device), true, 'due within the tolerance');
  assert.equal(await polled.pollDevice({ external_id: 'unknown' }), false);
});

test('system_id limits the discovery to one system', async () => {
  const { runtime } = await setup();
  runtime.setConfig({ refresh_token: 'tok', system_id: 'another' });
  assert.deepEqual(await runtime.discoveredDevices(), []);
  runtime.setConfig({ refresh_token: 'tok', system_id: SYSTEM_ID });
  assert.equal((await runtime.discoveredDevices()).length, 1);
  runtime.setConfig({});
  assert.deepEqual(await runtime.discoveredDevices(), []);
});

test('the test_connection action reports the number of systems in 4 languages', async () => {
  const { gladys, runtime } = await setup();
  const message = await dynamicPulse.actions.test_connection(gladys, { runtime });
  for (const lang of ['en', 'fr', 'de', 'es']) assert.match(message[lang], /1/);
});
