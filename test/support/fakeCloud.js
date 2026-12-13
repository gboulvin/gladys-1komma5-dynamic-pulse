// A fake 1KOMMA5° cloud for the tests: no network, a recorded list of calls.
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

export const SYSTEM_ID = '3f2b9c1e-0000-4000-8000-000000000001';
export const NOW = new Date('2026-03-10T10:40:00Z');

// 8 quarter-hours from 10:00Z (all-in prices, EUR/kWh).
export function priceSeries(prices = [0.3, 0.3, 0.1, 0.1, 0.2, 0.2, 0.4, 0.4]) {
  return Object.fromEntries(
    prices.map((price, i) => {
      const at = new Date(Date.UTC(2026, 2, 10, 10, i * 15));
      return [
        at.toISOString().slice(0, 16) + 'Z',
        { marketPrice: String(price - 0.1), marketPriceWithGridCostAndVat: String(price) },
      ];
    }),
  );
}

export const LIVE = {
  status: 'ONLINE',
  liveHeroView: { totalStateOfCharge: 0.455, grid: { value: -120 } },
  summaryCards: {
    photovoltaic: { production: { value: 3200 } },
    grid: { power: { value: -120 } },
    household: { power: { value: 900 } },
    battery: { stateOfCharge: 0.455 },
  },
};

export async function tempDataDir() {
  return mkdtemp(path.join(tmpdir(), 'k5-'));
}

export function createFakeCloud({ prices = priceSeries(), live = LIVE, failPrices = false } = {}) {
  const calls = [];
  const state = { prices, live, failPrices, rejectToken: false, rotate: false };
  const json = (body, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  async function fetchImpl(url, options = {}) {
    const href = String(url);
    const body = options.body ? JSON.parse(options.body) : undefined;
    calls.push({ url: href, method: options.method ?? 'GET', headers: options.headers, body });
    if (href.endsWith('/oauth/token')) {
      if (state.rejectToken) return json({ error: 'invalid_grant' }, 403);
      return json({
        access_token: 'access-1',
        expires_in: 3600,
        ...(state.rotate ? { refresh_token: 'rotated-token' } : {}),
      });
    }
    if (href.includes('/api/v2/systems')) {
      return json({ data: [{ id: SYSTEM_ID, systemName: 'Home', dynamicPulseCompatible: true }] });
    }
    if (href.includes('/market-prices')) {
      return state.failPrices ? json({}, 500) : json({ timeseries: state.prices });
    }
    if (href.includes('/live-overview')) return json(state.live);
    if (href.includes('/set-manual-override')) return json({}, 201);
    return json({}, 404);
  }
  return { fetchImpl, calls, state };
}
