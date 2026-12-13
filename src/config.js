// -----------------------------------------------------------------------------
// Integration configuration, filled in by the user from the manifest
// `config_schema`. The SDK fetches it (`gladys.getConfig()`) and notifies every
// change (`gladys.onConfigUpdated()`); this module only provides the defaults
// and normalizes the received object so the rest of the code never meets
// `undefined`.
// -----------------------------------------------------------------------------

// MUST stay consistent with the `default` values of the manifest `config_schema`.
export const DEFAULT_CONFIG = {
  // Seconds between two reads of the 1KOMMA5° cloud. Gladys polls at most once
  // a minute: slower intervals are applied by skipping polls (see src/runtime.js).
  poll_frequency: 300,
  // Length of the "cheapest charging window" looked for in the price forecast.
  cheapest_window_minutes: 60,
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function numberOr(value, fallback) {
  const number = Number(value);
  return value === undefined || value === null || value === '' || !Number.isFinite(number)
    ? fallback
    : number;
}

/**
 * Merge the user config with the defaults.
 * @param {Record<string, unknown>} raw config returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  return {
    ...DEFAULT_CONFIG,
    ...raw,
    // Secrets and ids arrive as strings, possibly padded by a copy-paste.
    refresh_token: typeof raw.refresh_token === 'string' ? raw.refresh_token.trim() : '',
    system_id: typeof raw.system_id === 'string' ? raw.system_id.trim() : '',
    // Numbers may arrive as strings from a form.
    poll_frequency: clamp(numberOr(raw.poll_frequency, DEFAULT_CONFIG.poll_frequency), 60, 3600),
    cheapest_window_minutes: clamp(
      numberOr(raw.cheapest_window_minutes, DEFAULT_CONFIG.cheapest_window_minutes),
      15,
      480,
    ),
  };
}
