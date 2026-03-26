import test from 'node:test';
import assert from 'node:assert/strict';

import { generateToken, hashPassword, verifyPassword } from '../worker/src/utils/crypto.js';

async function hashLegacyPassword(password) {
  const buffer = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(password));
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

test('hashPassword returns a salted pbkdf2 hash', async () => {
  const first = await hashPassword('test123456');
  const second = await hashPassword('test123456');

  assert.notEqual(first, second);
  assert.match(first, /^pbkdf2_sha256\$\d+\$[a-f0-9]+\$[a-f0-9]+$/);
  assert.match(second, /^pbkdf2_sha256\$\d+\$[a-f0-9]+\$[a-f0-9]+$/);
});

test('verifyPassword matches the original password only', async () => {
  const hash = await hashPassword('correct-password');

  assert.equal(await verifyPassword('correct-password', hash), true);
  assert.equal(await verifyPassword('wrong-password', hash), false);
});

test('verifyPassword still supports legacy sha256 password hashes', async () => {
  const legacyHash = await hashLegacyPassword('correct-password');

  assert.equal(await verifyPassword('correct-password', legacyHash), true);
  assert.equal(await verifyPassword('wrong-password', legacyHash), false);
});

test('generateToken returns unique 64-char hex strings', () => {
  const first = generateToken();
  const second = generateToken();

  assert.match(first, /^[a-f0-9]{64}$/);
  assert.match(second, /^[a-f0-9]{64}$/);
  assert.notEqual(first, second);
});
