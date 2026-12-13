import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeConfig, DEFAULT_CONFIG } from '../src/config.js';

test('normalizeConfig returns the defaults, with empty credentials, with no argument', () => {
  assert.deepEqual(normalizeConfig(), { ...DEFAULT_CONFIG, refresh_token: '', system_id: '' });
});

test('normalizeConfig trims the secret and the system id', () => {
  const config = normalizeConfig({ refresh_token: '  abc\n', system_id: ' id-1 ' });
  assert.equal(config.refresh_token, 'abc');
  assert.equal(config.system_id, 'id-1');
});

test('normalizeConfig coerces numeric strings and clamps to the manifest range', () => {
  const config = normalizeConfig({ poll_frequency: '600', cheapest_window_minutes: '5' });
  assert.equal(config.poll_frequency, 600);
  assert.equal(config.cheapest_window_minutes, 15);
  assert.equal(normalizeConfig({ poll_frequency: 10 }).poll_frequency, 60);
});

test('normalizeConfig falls back to the default for a missing or invalid number', () => {
  assert.equal(normalizeConfig({ poll_frequency: 'abc' }).poll_frequency, 300);
  assert.equal(normalizeConfig({ poll_frequency: '' }).poll_frequency, 300);
});
