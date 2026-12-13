import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { buildDiscoveredDevices } from '../src/devices/index.js';
import { dynamicPulse } from '../src/devices/dynamicPulse.js';
import { createRuntime } from '../src/runtime.js';
import { ENERGY_OVERVIEW_WIDGET, WIDGETS, WIDGET_ACTIONS } from '../src/widgets.js';
import { NOW, SYSTEM_ID, createFakeCloud, tempDataDir } from './support/fakeCloud.js';

const widget = WIDGETS[ENERGY_OVERVIEW_WIDGET];
const system = { id: SYSTEM_ID, name: 'Home' };

async function setup(token = 'tok') {
  const gladys = createFakeGladys();
  const cloud = createFakeCloud();
  const runtime = createRuntime({
    gladys,
    fetchImpl: cloud.fetchImpl,
    dataDir: await tempDataDir(),
    now: () => NOW,
  });
  runtime.setConfig({ refresh_token: token });
  return { gladys, cloud, runtime };
}

const getContent = (gladys, runtime, language = 'en') =>
  widget.get(gladys, { settings: {}, language, units: 'metric', runtime });

test('the content is rendered exactly as sent, in every language', async () => {
  const { gladys, runtime } = await setup();
  await runtime.listSystems();
  await runtime.refresh(system);
  for (const language of ['en', 'fr', 'de', 'es']) {
    assert.deepEqual(validateWidgetContent(await getContent(gladys, runtime, language)), []);
  }
});

test('the empty state is valid and explains what to do', async () => {
  const { gladys, runtime } = await setup('');
  const content = await getContent(gladys, runtime);
  assert.deepEqual(validateWidgetContent(content), []);
  assert.equal(content.components[0].type, 'text');
});

test('before the first poll the widget shows the empty state', async () => {
  const { gladys, runtime } = await setup();
  const content = await getContent(gladys, runtime);
  assert.equal(content.components[0].type, 'text');
});

test('the live tiles reference features the integration publishes', async () => {
  const { gladys, runtime } = await setup();
  await runtime.listSystems();
  await runtime.refresh(system);
  const featureIds = new Set(
    buildDiscoveredDevices(gladys, [system]).flatMap((d) => d.features.map((f) => f.external_id)),
  );
  const tiles = (await getContent(gladys, runtime)).components.filter((c) => c.device_feature);
  assert.ok(tiles.length >= 3);
  for (const tile of tiles) assert.ok(featureIds.has(tile.device_feature), tile.device_feature);
});

test('the refresh button re-reads the cloud and toasts', async () => {
  const { gladys, cloud, runtime } = await setup();
  await runtime.listSystems();
  const before = cloud.calls.length;
  const toast = await widget.action(gladys, {
    actionKey: WIDGET_ACTIONS.REFRESH,
    params: { device: dynamicPulse.deviceExternalId(gladys, SYSTEM_ID) },
    runtime,
  });
  assert.ok(cloud.calls.length > before);
  assert.ok(toast.en && toast.fr && toast.de && toast.es);
});

test('the auto mode button enables the Heartbeat automatic mode', async () => {
  const { gladys, cloud, runtime } = await setup();
  await runtime.listSystems();
  await widget.action(gladys, {
    actionKey: WIDGET_ACTIONS.AUTO_MODE,
    params: { device: dynamicPulse.deviceExternalId(gladys, SYSTEM_ID) },
    runtime,
  });
  assert.deepEqual(cloud.calls.at(-1).body, { manualSettings: {}, overrideAutoSettings: false });
});

test('an unknown action or system is refused', async () => {
  const { gladys, runtime } = await setup();
  await runtime.listSystems();
  const device = dynamicPulse.deviceExternalId(gladys, SYSTEM_ID);
  await assert.rejects(
    widget.action(gladys, { actionKey: 'nope', params: { device }, runtime }),
    /Unknown widget action/,
  );
  await assert.rejects(
    widget.action(gladys, { actionKey: WIDGET_ACTIONS.REFRESH, params: { device: 'x' }, runtime }),
    /Unknown system/,
  );
});
