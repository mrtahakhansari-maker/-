import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

test('camera button opens once and closes the active stream', async () => {
  const source = fs.readFileSync('docs/gem-check.js', 'utf8');
  const prefix = source.slice(0, source.indexOf("  document.getElementById('gem-capture')")) + '\n})();';
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, { hidden: true, disabled: false, textContent: '', handlers: {}, attributes: {}, classList: { contains: () => true }, addEventListener(name, callback) { this.handlers[name] = callback; }, setAttribute(name, value) { this.attributes[name] = value; }, play: async () => {} });
    return elements.get(id);
  };
  let calls = 0, stopped = 0;
  const navigator = { mediaDevices: { async getUserMedia() { calls++; return { getTracks: () => [{ stop() { stopped++; } }] }; } } };
  vm.runInNewContext(prefix, { document: { getElementById: element }, navigator });
  const button = element('gem-open-camera'), view = element('gem-camera-view');
  await button.handlers.click();
  assert.equal(button.textContent, 'بستن دوربین');
  assert.equal(button.attributes['aria-pressed'], 'true');
  assert.equal(view.hidden, false);
  await button.handlers.click();
  assert.equal(button.textContent, 'باز کردن دوربین');
  assert.equal(button.attributes['aria-pressed'], 'false');
  assert.equal(view.hidden, true);
  assert.equal(stopped, 1);
  assert.equal(calls, 1);
});
