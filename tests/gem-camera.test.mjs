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

test('camera controls follow available cameras and hardware capabilities', async () => {
  const source = fs.readFileSync('docs/gem-check.js', 'utf8');
  const prefix = source.slice(0, source.indexOf("  document.getElementById('gem-capture')")) + '\n})();';
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, { hidden: true, disabled: false, handlers: {}, attributes: {}, classList: { contains: () => true }, addEventListener(name, callback) { this.handlers[name] = callback; }, setAttribute(name, value) { this.attributes[name] = value; }, getAttribute(name) { return this.attributes[name]; }, play: async () => {} });
    return elements.get(id);
  };
  let devices = [{ kind: 'videoinput', deviceId: 'front', label: 'Front' }];
  const requests = [];
  const applied = [];
  const navigator = { mediaDevices: {
    async enumerateDevices() { return devices; },
    async getUserMedia(constraints) {
      requests.push(constraints);
      const deviceId = constraints.video.deviceId?.exact || 'front';
      const track = { stop() {}, getSettings: () => ({ deviceId }), getCapabilities: () => ({ torch: deviceId === 'back' }), async applyConstraints(value) { applied.push(value); } };
      return { getTracks: () => [track], getVideoTracks: () => [track] };
    }
  } };
  vm.runInNewContext(prefix, { document: { getElementById: element }, navigator });
  await element('gem-open-camera').handlers.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(element('gem-switch-camera').hidden, true);
  assert.equal(element('gem-torch').hidden, true);
  devices = [...devices, { kind: 'videoinput', deviceId: 'back', label: 'Rear macro' }];
  element('gem-open-camera').handlers.click();
  await element('gem-open-camera').handlers.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(element('gem-switch-camera').hidden, false);
  assert.equal(element('gem-macro').hidden, false);
  await element('gem-switch-camera').handlers.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(requests.at(-1).video.deviceId.exact, 'back');
  assert.equal(element('gem-torch').hidden, false);
  await element('gem-torch').handlers.click();
  assert.equal(applied[0].advanced[0].torch, true);
  assert.equal(element('gem-torch').attributes['aria-pressed'], 'true');
  assert.equal(element('gem-flash').hidden, true);
});
