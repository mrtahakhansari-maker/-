import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { issueSession } from '../lib/auth.js';

function storage() {
  const data = new Map();
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) };
}

test('SMS login survives a new tab, migrates existing sessions, and respects logout and expiry', () => {
  const localStorage = storage(), sessionStorage = storage();
  const source = fs.readFileSync('docs/sms-session.js', 'utf8');
  const load = tab => vm.runInNewContext(source + '\nSmsSession', { localStorage, sessionStorage: tab, atob });
  const token = issueSession('09123456789', 'test-secret');
  const payload = JSON.parse(Buffer.from(token.split('.')[0], 'base64url'));
  assert.ok(payload.exp - Math.floor(Date.now() / 1000) >= 89 * 86400);
  sessionStorage.setItem('prestige-sms-session-v1', JSON.stringify({ phone: '09123456789', token }));
  assert.equal(load(sessionStorage).read().phone, '09123456789');
  const nextTab = storage();
  assert.equal(load(nextTab).read().phone, '09123456789');
  load(nextTab).clear();
  assert.equal(load(storage()).read(), null);
  const expired = Buffer.from(JSON.stringify({ phone: '09123456789', exp: 1 })).toString('base64url') + '.signature';
  assert.throws(() => load(storage()).save({ phone: '09123456789', token: expired }));
});
