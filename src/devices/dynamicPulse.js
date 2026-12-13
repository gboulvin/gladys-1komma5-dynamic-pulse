// -----------------------------------------------------------------------------
// Device type: DYNAMIC PULSE SYSTEM
// One device per 1KOMMA5° system (site) of the account: the dynamic tariff
// (current price, cheap-slot flags) and the Heartbeat live data (PV, grid,
// house, battery). Everything is read-only, refreshed by polling.
//
// The platform id is the system UUID given by the cloud: stable and unique, so
// the external ids survive a rename of the system.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
  DEVICE_POLL_FREQUENCIES,
} from '@gladysassistant/integration-sdk';

export const DEVICE_TYPE = 'dynamic-pulse';

// Feature keys, kept in one place so discovery and polling always agree.
// They are forever (Gladys keys the history on them).
export const FEATURE = {
  PRICE: 'price',
  SPOT_PRICE: 'spot-price',
  BELOW_AVERAGE: 'below-average',
  CHEAPEST_NOW: 'cheapest-now',
  PV_POWER: 'pv-power',
  GRID_POWER: 'grid-power',
  HOUSE_POWER: 'house-power',
  BATTERY_LEVEL: 'battery-level',
  ONLINE: 'online',
};

// Scene trigger keys, as declared in the manifest `scene_triggers`.
export const TRIGGERS = {
  NEGATIVE_PRICE: 'negative_price_started',
  BELOW_AVERAGE: 'price_below_average',
  CHEAPEST_WINDOW: 'cheapest_window_started',
};

const POWER_MAX = 1_000_000;

const sensor = (ids, key, name, category, type, extra) => ({
  name,
  external_id: ids.feature(key),
  category,
  type,
  read_only: true,
  has_feedback: false,
  keep_history: true,
  ...extra,
});

const binary = (ids, key, name) =>
  sensor(ids, key, name, DEVICE_FEATURE_CATEGORIES.SWITCH, DEVICE_FEATURE_TYPES.SWITCH.BINARY, {
    min: 0,
    max: 1,
  });

const price = (ids, key, name) =>
  sensor(
    ids,
    key,
    name,
    DEVICE_FEATURE_CATEGORIES.CURRENCY,
    DEVICE_FEATURE_TYPES.CURRENCY.DECIMAL,
    { unit: DEVICE_FEATURE_UNITS.EURO, min: -10, max: 10 },
  );

const power = (ids, key, name, category, min) =>
  sensor(ids, key, name, category, DEVICE_FEATURE_TYPES.ENERGY_SENSOR.POWER, {
    unit: DEVICE_FEATURE_UNITS.WATT,
    min,
    max: POWER_MAX,
  });

export const dynamicPulse = {
  key: DEVICE_TYPE,
  sceneTriggers: Object.values(TRIGGERS),

  /** External id of the device of a system. */
  deviceExternalId(gladys, systemId) {
    return gladys.externalIds(DEVICE_TYPE, systemId).device;
  },

  /** Discovery payload of a system `{ id, name }`. */
  buildDevice(gladys, system) {
    const ids = gladys.externalIds(DEVICE_TYPE, system.id);
    return {
      name: `1KOMMA5° ${system.name}`,
      external_id: ids.device,
      // The user's own interval is applied by the poll dispatcher (src/runtime.js).
      should_poll: true,
      poll_frequency: DEVICE_POLL_FREQUENCIES.EVERY_MINUTES,
      features: [
        price(ids, FEATURE.PRICE, 'Current price (all-in, per kWh)'),
        price(ids, FEATURE.SPOT_PRICE, 'Spot price (per kWh)'),
        binary(ids, FEATURE.BELOW_AVERAGE, 'Price below the 24 h average'),
        binary(ids, FEATURE.CHEAPEST_NOW, 'In the cheapest window'),
        power(
          ids,
          FEATURE.PV_POWER,
          'Solar production',
          DEVICE_FEATURE_CATEGORIES.ENERGY_PRODUCTION_SENSOR,
          0,
        ),
        // Negative = feeding the grid.
        power(
          ids,
          FEATURE.GRID_POWER,
          'Grid power',
          DEVICE_FEATURE_CATEGORIES.ENERGY_SENSOR,
          -POWER_MAX,
        ),
        power(
          ids,
          FEATURE.HOUSE_POWER,
          'House consumption',
          DEVICE_FEATURE_CATEGORIES.ENERGY_SENSOR,
          0,
        ),
        sensor(
          ids,
          FEATURE.BATTERY_LEVEL,
          'Battery level',
          DEVICE_FEATURE_CATEGORIES.BATTERY_STORAGE,
          DEVICE_FEATURE_TYPES.BATTERY_STORAGE.BATTERY_LEVEL,
          { unit: DEVICE_FEATURE_UNITS.PERCENT, min: 0, max: 100 },
        ),
        // The "heartbeat": is the Heartbeat energy manager reporting?
        binary(ids, FEATURE.ONLINE, 'Heartbeat online'),
      ],
    };
  },

  /**
   * States to publish from a snapshot `{ analysis, live }`; a part the cloud
   * did not give is simply left out.
   */
  statesFor(gladys, systemId, { analysis, live }) {
    const ids = gladys.externalIds(DEVICE_TYPE, systemId);
    const states = [];
    const push = (key, state) => {
      if (state !== null && state !== undefined && Number.isFinite(Number(state))) {
        states.push({ device_feature_external_id: ids.feature(key), state: Number(state) });
      }
    };
    if (analysis) {
      push(FEATURE.PRICE, round(analysis.price, 5));
      push(FEATURE.SPOT_PRICE, round(analysis.spot, 5));
      push(FEATURE.BELOW_AVERAGE, analysis.belowAverage ? 1 : 0);
      push(FEATURE.CHEAPEST_NOW, analysis.cheapestNow ? 1 : 0);
    }
    if (live) {
      push(FEATURE.PV_POWER, live.pv);
      push(FEATURE.GRID_POWER, live.grid);
      push(FEATURE.HOUSE_POWER, live.house);
      push(FEATURE.BATTERY_LEVEL, live.batteryPercent);
      push(FEATURE.ONLINE, live.online ? 1 : 0);
    }
    return states;
  },

  /**
   * Scene events for the TRANSITIONS between two analyses. `previous` is
   * undefined on the first read: that one only sets the baseline, so a restart
   * never fires an event for a state that was already true.
   */
  eventsFor(gladys, systemId, previous, current) {
    if (!previous || !current) return [];
    const device = dynamicPulse.deviceExternalId(gladys, systemId);
    const events = [];
    if (current.negative && !previous.negative) {
      events.push([TRIGGERS.NEGATIVE_PRICE, { device, price: round(current.price, 5) }]);
    }
    if (current.belowAverage && !previous.belowAverage) {
      events.push([
        TRIGGERS.BELOW_AVERAGE,
        { device, price: round(current.price, 5), average: round(current.average, 5) },
      ]);
    }
    if (current.cheapestNow && !previous.cheapestNow) {
      events.push([
        TRIGGERS.CHEAPEST_WINDOW,
        {
          device,
          price: round(current.price, 5),
          window_end: current.cheapest.end.toISOString(),
        },
      ]);
    }
    return events;
  },

  // Manifest actions owned by this device type (Configuration screen buttons).
  actions: {
    async test_connection(gladys, { runtime }) {
      const systems = await runtime.listSystems();
      return {
        en: `Connected to 1KOMMA5°: ${systems.length} system(s) found.`,
        fr: `Connecté à 1KOMMA5° : ${systems.length} système(s) trouvé(s).`,
        de: `Mit 1KOMMA5° verbunden: ${systems.length} System(e) gefunden.`,
        es: `Conectado a 1KOMMA5°: ${systems.length} sistema(s) encontrado(s).`,
      };
    },
  },
};

export function round(value, digits) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}
