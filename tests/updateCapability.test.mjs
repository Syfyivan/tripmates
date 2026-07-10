import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const buildPath = process.env.TRIPMATES_TEST_BUILD;

if (!buildPath) {
  throw new Error('TRIPMATES_TEST_BUILD is required');
}

const require = createRequire(import.meta.url);
const { appCapabilityVersion } = require(`${buildPath}/constants.js`);

test('shows the embedded bundle label when there is no update timestamp', () => {
  assert.equal(appCapabilityVersion(null, false), '版本 1.0.0 · 内置包');
});

test('shows the embedded bundle label for an embedded launch', () => {
  const createdAt = new Date(2026, 6, 10, 9, 8);

  assert.equal(appCapabilityVersion(createdAt, true), '版本 1.0.0 · 内置包');
});

test('shows the local creation time for an OTA update', () => {
  const createdAt = new Date(2026, 6, 10, 9, 8);

  assert.equal(appCapabilityVersion(createdAt, false), '版本 1.0.0 · 更新 2026-07-10 09:08');
});
