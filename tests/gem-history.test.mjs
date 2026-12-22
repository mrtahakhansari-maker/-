import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

test('gem history persists per phone, limits entries and clears only the selected account', () => {
  const values = new Map();
  const localStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const load = () => vm.runInNewContext(fs.readFileSync('docs/gem-history.js', 'utf8') + '\nGemHistory', { localStorage });
  const history = load();
  for (let index = 0; index < 12; index++) history.add('09123456789', `result ${index}`);
  history.add('09912345678', 'other result');
  assert.equal(load().list('09123456789').length, 10);
  assert.equal(load().list('09123456789')[0].answer, 'result 11');
  assert.equal(load().list('09912345678')[0].answer, 'other result');
  assert.throws(() => history.add('invalid', 'answer'));
  history.clear('09123456789');
  assert.equal(load().list('09123456789').length, 0);
  assert.equal(load().list('09912345678').length, 1);
});
