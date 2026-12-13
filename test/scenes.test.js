import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { SCENE_ACTIONS } from '../src/scenes.js';
import { createRuntime } from '../src/runtime.js';
import { dynamicPulse } from '../src/devices/dynamicPulse.js';
import { NOW, SYSTEM_ID, createFakeCloud, tempDataDir } from './support/fakeCloud.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);
const declarationOf = (list, key) => manifest[list].find((entry) => entry.key === key);
const keysOf = (list) => (list ?? []).map((entry) => entry.key);

async function setup() {
  const gladys = createFakeGladys();
  const cloud = createFakeCloud();
  let current = NOW;
  const runtime = createRuntime({
    gladys,
    fetchImpl: cloud.fetchImpl,
    dataDir: await tempDataDir(),
    now: () => current,
  });
  runtime.setConfig({ refresh_token: 'tok' });
  const device = dynamicPulse.deviceExternalId(gladys, SYSTEM_ID);
  return { gladys, cloud, runtime, device, setNow: (date) => (current = date) };
}

function assertDeclaredOutputs(action, outputs) {
  const declared = keysOf(declarationOf('scene_actions', action).outputs);
  for (const key of Object.keys(outputs)) {
    assert.ok(declared.includes(key), `output "${key}" is not declared, the core would drop it`);
  }
}

test('refresh_prices returns the declared outputs', async () => {
  const { gladys, runtime, device } = await setup();
  const outputs = await SCENE_ACTIONS.refresh_prices(gladys, { fields: { device }, runtime });
  assert.deepEqual(outputs, {
    price: 0.1,
    spot_price: 0,
    below_average: true,
    cheapest_now: true,
  });
  assertDeclaredOutputs('refresh_prices', outputs);
});

test('refresh_prices works without a chosen device (first system)', async () => {
  const { gladys, runtime } = await setup();
  const outputs = await SCENE_ACTIONS.refresh_prices(gladys, { fields: {}, runtime });
  assert.equal(outputs.price, 0.1);
});

test('an unknown system fails the action', async () => {
  const { gladys, runtime } = await setup();
  await assert.rejects(
    SCENE_ACTIONS.refresh_prices(gladys, { fields: { device: 'nope' }, runtime }),
    /No 1KOMMA5° system/,
  );
});

test('find_cheapest_window returns the window and when it starts', async () => {
  const { gladys, runtime, device, setNow } = await setup();
  setNow(new Date('2026-03-10T10:00:00Z'));
  const outputs = await SCENE_ACTIONS.find_cheapest_window(gladys, {
    fields: { device, duration_minutes: 30, within_hours: 24 },
    runtime,
  });
  assert.equal(outputs.found, true);
  assert.equal(outputs.start, '2026-03-10T10:30:00.000Z');
  assert.equal(outputs.end, '2026-03-10T11:00:00.000Z');
  assert.equal(outputs.average_price, 0.1);
  assert.equal(outputs.starts_in_minutes, 30);
  assertDeclaredOutputs('find_cheapest_window', outputs);
});

test('find_cheapest_window reuses a fresh forecast instead of calling the cloud again', async () => {
  const { gladys, cloud, runtime, device } = await setup();
  const fields = { device, duration_minutes: 30 };
  await SCENE_ACTIONS.find_cheapest_window(gladys, { fields, runtime });
  const before = cloud.calls.length;
  await SCENE_ACTIONS.find_cheapest_window(gladys, { fields, runtime });
  assert.equal(cloud.calls.length, before);
});

test('find_cheapest_window reports found: false when nothing fits', async () => {
  const { gladys, runtime, device } = await setup();
  const outputs = await SCENE_ACTIONS.find_cheapest_window(gladys, {
    fields: { device, duration_minutes: 480, within_hours: 24 },
    runtime,
  });
  assert.deepEqual(outputs, { found: false });
  assertDeclaredOutputs('find_cheapest_window', outputs);
});

test('set_auto_mode calls the cloud and returns the mode', async () => {
  const { gladys, cloud, runtime, device } = await setup();
  const outputs = await SCENE_ACTIONS.set_auto_mode(gladys, {
    fields: { device, enabled: false },
    runtime,
  });
  assert.deepEqual(outputs, { auto_mode: false });
  assert.deepEqual(cloud.calls.at(-1).body, { manualSettings: {}, overrideAutoSettings: true });
  assertDeclaredOutputs('set_auto_mode', outputs);
});

test('every scene action has a declared label in the four languages', () => {
  for (const action of manifest.scene_actions) {
    for (const lang of ['en', 'fr', 'de', 'es']) {
      assert.ok(action.label[lang], `${action.key}.label.${lang}`);
      assert.ok(action.description[lang], `${action.key}.description.${lang}`);
    }
  }
});

test('the triggers really fire, with only declared keys, on the matching transition', async () => {
  const { gladys, runtime, device, setNow } = await setup();
  const system = { id: SYSTEM_ID, name: 'Home' };
  setNow(new Date('2026-03-10T10:20:00Z')); // 0.30: dear, before the cheap window
  await runtime.refresh(system);
  setNow(new Date('2026-03-10T10:40:00Z')); // 0.10: below average, in the cheapest window
  await runtime.refresh(system);

  const fired = gladys.fake.sceneEvents;
  assert.deepEqual(fired.map((e) => e.key).sort(), [
    'cheapest_window_started',
    'price_below_average',
  ]);
  for (const { key, data } of fired) {
    const trigger = declarationOf('scene_triggers', key);
    const declared = [...keysOf(trigger.fields), ...keysOf(trigger.variables)];
    for (const [name, value] of Object.entries(data)) {
      assert.ok(declared.includes(name), `${key}: data.${name} is not declared`);
      assert.ok(value === null || typeof value !== 'object');
    }
    assert.equal(data.device, device, 'a devices filter stores the external_id');
  }
});
