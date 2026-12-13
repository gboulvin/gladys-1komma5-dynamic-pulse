// -----------------------------------------------------------------------------
// Scene actions: operations a scene author places in a scene. Each one is
// declared in the manifest `scene_actions` (same `key`) and registered by
// index.js with `gladys.onSceneAction`. Fields arrive resolved; the handler
// returns the declared scalar `outputs`. Throwing fails THIS action only.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { cheapestWindow } from './prices.js';
import { round } from './devices/dynamicPulse.js';

const logger = createLogger({ name: 'scenes' });

// A forecast read less than this long ago is reused by `find_cheapest_window`.
const FRESH_MS = 10 * 60 * 1000;

async function requireSystem(runtime, externalId) {
  const system = await runtime.systemFor(externalId);
  if (!system) throw new Error('No 1KOMMA5° system found: check the configuration.');
  return system;
}

export const SCENE_ACTIONS = {
  async refresh_prices(gladys, { fields, runtime }) {
    logger.info('Scene action refresh_prices');
    const system = await requireSystem(runtime, fields.device);
    const { analysis } = await runtime.refresh(system);
    if (!analysis) throw new Error('No price known for the current time.');
    return {
      price: round(analysis.price, 5),
      spot_price: round(analysis.spot, 5),
      below_average: analysis.belowAverage,
      cheapest_now: analysis.cheapestNow,
    };
  },

  async find_cheapest_window(gladys, { fields, runtime }) {
    logger.info('Scene action find_cheapest_window');
    const system = await requireSystem(runtime, fields.device);
    let snapshot = runtime.snapshotFor(system.id);
    const now = runtime.now();
    if (!snapshot || now - snapshot.at > FRESH_MS) snapshot = await runtime.refresh(system);
    const window = cheapestWindow(
      snapshot.slots,
      now,
      Number(fields.duration_minutes),
      Number(fields.within_hours ?? 24),
    );
    // Not a failure: the scene author gates the next actions on `found`.
    if (!window) return { found: false };
    return {
      found: true,
      start: window.start.toISOString(),
      end: window.end.toISOString(),
      average_price: round(window.average, 5),
      starts_in_minutes: Math.max(0, Math.round((window.start - now) / 60000)),
    };
  },

  async set_auto_mode(gladys, { fields, runtime }) {
    logger.info(`Scene action set_auto_mode <- ${fields.enabled}`);
    const system = await requireSystem(runtime, fields.device);
    await runtime.api.setAutoMode(system.id, fields.enabled === true);
    return { auto_mode: fields.enabled === true };
  },
};
