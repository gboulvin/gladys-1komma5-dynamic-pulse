// -----------------------------------------------------------------------------
// Client of the 1KOMMA5° Heartbeat cloud API.
//
// The API is NOT documented by the vendor: the endpoints below are the ones the
// official mobile app uses, as reverse-engineered by the community
// (https://github.com/mrebbert/1komma5-api). They may change without notice,
// which is why every response is read defensively.
//
// Authentication: the vendor login page now shows a captcha, so the user
// provides a long-lived OAuth *refresh token* (see docs). The client exchanges
// it for short-lived access tokens, and keeps a rotated refresh token in /data
// (the only writable location of the container).
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const logger = createLogger({ name: 'api' });

const AUTH_URL = 'https://auth.1komma5grad.com/oauth/token';
// Public identifier of the mobile app in the vendor's Auth0 tenant (not a secret).
const CLIENT_ID = 'zJTm6GFGM5zHcmpl07xTsi6MP0TwRAw6';
const API_BASE = 'https://heartbeat.1komma5grad.com';
const REQUEST_TIMEOUT_MS = 15_000;
// Renew the access token a little before it expires.
const EXPIRY_MARGIN_MS = 60_000;

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/**
 * @param {object} options
 * @param {() => string} options.getRefreshToken refresh token of the CURRENT config
 * @param {typeof fetch} [options.fetchImpl] injected by the tests (no network)
 * @param {string} [options.dataDir] writable folder for the rotated token
 */
export function createApi({
  getRefreshToken,
  fetchImpl = fetch,
  dataDir = process.env.GLADYS_DATA_DIR ?? '/data',
}) {
  const tokenFile = path.join(dataDir, 'token.json');
  let access = null; // { token, expiresAt, source }

  // A rotated refresh token replaces the configured one only while the user
  // did not paste a new one: `source` remembers which config value it came from.
  async function currentRefreshToken() {
    const source = getRefreshToken();
    try {
      const stored = JSON.parse(await readFile(tokenFile, 'utf8'));
      if (stored.source === source && stored.refresh_token) return stored.refresh_token;
    } catch {
      // No stored token yet, or unreadable: use the configured one.
    }
    return source;
  }

  async function persist(source, refreshToken) {
    try {
      await mkdir(dataDir, { recursive: true });
      await writeFile(tokenFile, JSON.stringify({ source, refresh_token: refreshToken }), {
        mode: 0o600,
      });
    } catch (err) {
      // Not fatal: the configured token keeps working until it is rotated out.
      logger.warn(`Could not store the rotated token: ${err.message}`);
    }
  }

  async function request(url, options = {}) {
    const response = await fetchImpl(url, {
      ...options,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    return response;
  }

  async function getAccessToken(force = false) {
    const source = getRefreshToken();
    if (!source) throw new ApiError('No refresh token configured', 0);
    if (!force && access && access.source === source && access.expiresAt > Date.now()) {
      return access.token;
    }
    const response = await request(AUTH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_id: CLIENT_ID,
        grant_type: 'refresh_token',
        refresh_token: await currentRefreshToken(),
      }),
    });
    if (!response.ok) {
      access = null;
      // The body may echo credentials: report the status only.
      throw new ApiError(`Token refresh refused (HTTP ${response.status})`, response.status);
    }
    const body = await response.json();
    access = {
      token: body.access_token,
      expiresAt: Date.now() + (Number(body.expires_in) || 3600) * 1000 - EXPIRY_MARGIN_MS,
      source,
    };
    if (body.refresh_token && body.refresh_token !== source) {
      await persist(source, body.refresh_token);
    }
    return access.token;
  }

  async function call(method, pathname, { query, body } = {}) {
    const url = new URL(pathname, API_BASE);
    for (const [key, value] of Object.entries(query ?? {})) url.searchParams.set(key, value);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const response = await request(url, {
        method,
        headers: {
          Authorization: `Bearer ${await getAccessToken(attempt > 0)}`,
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      // An expired token that looked valid: renew once and retry.
      if (response.status === 401 && attempt === 0) continue;
      if (!response.ok) {
        throw new ApiError(
          `${method} ${pathname} failed (HTTP ${response.status})`,
          response.status,
        );
      }
      const text = await response.text();
      return text ? JSON.parse(text) : null;
    }
    throw new ApiError(`${method} ${pathname} unauthorized`, 401);
  }

  return {
    /** Systems (sites) of the account. */
    async getSystems() {
      const body = await call('GET', '/api/v2/systems');
      return (body?.data ?? []).map((system) => ({
        id: system.id,
        name: system.systemName || system.id,
        dynamicPulseCompatible: system.dynamicPulseCompatible !== false,
      }));
    },
    getLiveOverview(systemId) {
      return call('GET', `/api/v3/systems/${systemId}/live-overview`);
    },
    /** Spot prices (EUR/kWh) between two instants, in 15-minute buckets. */
    getMarketPrices(systemId, from, to) {
      return call('GET', `/api/v5/systems/${systemId}/charts/market-prices`, {
        query: { from: from.toISOString(), to: to.toISOString(), resolution: '15m' },
      });
    },
    /** Heartbeat AI automatic mode (true) or manual override (false). */
    setAutoMode(systemId, auto) {
      return call('POST', `/api/v1/systems/${systemId}/ems/actions/set-manual-override`, {
        body: { manualSettings: {}, overrideAutoSettings: !auto },
      });
    },
    getEmsSettings(systemId) {
      return call('GET', `/api/v1/systems/${systemId}/ems/actions/get-settings`);
    },
  };
}
