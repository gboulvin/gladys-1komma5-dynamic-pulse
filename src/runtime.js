// -----------------------------------------------------------------------------
// Runtime state shared by index.js, the scene actions and the widget: the
// current config, the cloud client, the systems of the account and the last
// snapshot read for each. Network and clock are injectable, so the tests run
// without either.
// -----------------------------------------------------------------------------

import { DEVICE_POLL_FREQUENCIES, createLogger } from '@gladysassistant/integration-sdk';
import { createApi } from './api.js';
import { normalizeConfig } from './config.js';
import { analyze, parseSlots } from './prices.js';
import { dynamicPulse } from './devices/dynamicPulse.js';
import { buildDiscoveredDevices } from './devices/index.js';

const logger = createLogger({ name: 'runtime' });

// Gladys' poll ticks drift by a few milliseconds: a read due within the next
// half-minute runs now, so a 300 s interval does not slip to 360 s.
const POLL_TOLERANCE_MS = DEVICE_POLL_FREQUENCIES.EVERY_MINUTES / 2;
const DAY_MS = 24 * 3600 * 1000;

/** Live power flows, in W (grid: negative = feeding in) and battery in %. */
export function parseLive(overview) {
  if (!overview) return null;
  const hero = overview.liveHeroView ?? {};
  const cards = overview.summaryCards ?? {};
  const soc = hero.totalStateOfCharge ?? cards.battery?.stateOfCharge;
  return {
    online: overview.status === 'ONLINE',
    pv: cards.photovoltaic?.production?.value ?? hero.production?.value ?? null,
    grid: cards.grid?.power?.value ?? hero.grid?.value ?? null,
    house: cards.household?.power?.value ?? hero.consumption?.value ?? null,
    // The API gives a ratio in [0, 1].
    batteryPercent: typeof soc === 'number' ? Math.round(soc * 1000) / 10 : null,
  };
}

export function createRuntime({ gladys, fetchImpl, dataDir, now = () => new Date() }) {
  let config = normalizeConfig();
  const api = createApi({ getRefreshToken: () => config.refresh_token, fetchImpl, dataDir });
  let systems = [];
  const snapshots = new Map(); // systemId -> { at, slots, analysis, live }
  const lastReads = new Map(); // device external_id -> ms

  const runtime = {
    api,
    get config() {
      return config;
    },
    setConfig(raw) {
      config = normalizeConfig(raw);
      // The cached data belongs to the previous credentials.
      systems = [];
      snapshots.clear();
      lastReads.clear();
    },

    /** Systems of the account, limited to `system_id` when the user set one. */
    async listSystems() {
      const all = await api.getSystems();
      systems = config.system_id ? all.filter((system) => system.id === config.system_id) : all;
      return systems;
    },

    async discoveredDevices() {
      if (!config.refresh_token) return [];
      return buildDiscoveredDevices(gladys, await runtime.listSystems());
    },

    /** System behind a device external_id (or the first one when omitted). */
    async systemFor(externalId) {
      if (systems.length === 0 && config.refresh_token) await runtime.listSystems();
      if (!externalId) return systems[0] ?? null;
      return (
        systems.find((system) => dynamicPulse.deviceExternalId(gladys, system.id) === externalId) ??
        null
      );
    },

    now,

    snapshotFor(systemId) {
      return snapshots.get(systemId) ?? null;
    },

    /**
     * Read prices and live data of a system, publish the states and fire the
     * scene events of the transitions. One failing half does not hide the other.
     */
    async refresh(system) {
      const at = now();
      const [prices, live] = await Promise.allSettled([
        api.getMarketPrices(
          system.id,
          startOfUtcDay(at),
          new Date(startOfUtcDay(at).getTime() + 2 * DAY_MS - 1),
        ),
        api.getLiveOverview(system.id),
      ]);
      if (prices.status === 'rejected' && live.status === 'rejected') throw live.reason;
      for (const result of [prices, live]) {
        if (result.status === 'rejected') logger.warn(`Partial refresh: ${result.reason.message}`);
      }

      const previous = snapshots.get(system.id);
      const slots = prices.status === 'fulfilled' ? parseSlots(prices.value?.timeseries) : [];
      // Keep the last good forecast when only the live half answered.
      const analysis =
        prices.status === 'fulfilled'
          ? analyze(slots, at, config.cheapest_window_minutes)
          : (previous?.analysis ?? null);
      const snapshot = {
        at,
        slots: prices.status === 'fulfilled' ? slots : (previous?.slots ?? []),
        analysis,
        live: live.status === 'fulfilled' ? parseLive(live.value) : (previous?.live ?? null),
      };
      snapshots.set(system.id, snapshot);

      const states = dynamicPulse.statesFor(gladys, system.id, snapshot);
      if (states.length > 0) await gladys.publishStates(states);
      for (const [key, data] of dynamicPulse.eventsFor(
        gladys,
        system.id,
        previous?.analysis,
        analysis,
      )) {
        await gladys.publishSceneEvent(key, data);
      }
      return snapshot;
    },

    /**
     * `onPoll` dispatcher, at the refresh interval the user chose. Resolves
     * `false` when the poll was skipped (not due, unknown device).
     */
    async pollDevice(device) {
      const system = await runtime.systemFor(device.external_id);
      if (!system || !config.refresh_token) return false;
      const lastRead = lastReads.get(device.external_id);
      const nowMs = now().getTime();
      if (
        lastRead !== undefined &&
        nowMs - lastRead < config.poll_frequency * 1000 - POLL_TOLERANCE_MS
      ) {
        return false;
      }
      await runtime.refresh(system);
      lastReads.set(device.external_id, nowMs);
      return true;
    },
  };
  return runtime;
}

function startOfUtcDay(date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}
