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
  assert.equal(requests[0].video.width.ideal, 1920);
  assert.equal(requests[0].video.height.ideal, 1080);
  assert.equal(requests[0].video.frameRate.ideal, 30);
  assert.equal(element('gem-switch-camera').hidden, true);
  assert.equal(element('gem-torch').hidden, true);
  assert.equal(element('gem-macro').hidden, false);
  await element('gem-macro').handlers.click();
  assert.equal(element('gem-macro-hint').hidden, false);
  assert.equal(requests.length, 1);
  devices = [...devices, { kind: 'videoinput', deviceId: 'back', label: 'Rear macro' }];
  element('gem-open-camera').handlers.click();
  assert.equal(element('gem-macro-hint').hidden, true);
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

test('flash and continuous light cannot be enabled simultaneously', async () => {
  const source = fs.readFileSync('docs/gem-check.js', 'utf8');
  const prefix = source.slice(0, source.indexOf("  document.getElementById('gem-capture')")) + '\n})();';
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, { hidden: true, handlers: {}, attributes: {}, classList: { contains: () => true }, addEventListener(name, callback) { this.handlers[name] = callback; }, setAttribute(name, value) { this.attributes[name] = value; }, getAttribute(name) { return this.attributes[name]; }, play: async () => {} });
    return elements.get(id);
  };
  const applied = [];
  const track = { stop() {}, getCapabilities: () => ({ torch: true }), async applyConstraints(value) { applied.push(value.advanced[0].torch); } };
  const navigator = { mediaDevices: { async getUserMedia() { return { getTracks: () => [track], getVideoTracks: () => [track] }; } } };
  class ImageCapture { async getPhotoCapabilities() { return { fillLightMode: ['flash'] }; } }
  vm.runInNewContext(prefix, { document: { getElementById: element }, navigator, ImageCapture });
  await element('gem-open-camera').handlers.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(element('gem-flash').hidden, false);
  await element('gem-torch').handlers.click();
  await element('gem-flash').handlers.click();
  assert.deepEqual(applied, [true, false]);
  assert.equal(element('gem-torch').attributes['aria-pressed'], 'false');
  assert.equal(element('gem-flash').attributes['aria-pressed'], 'true');
  await element('gem-torch').handlers.click();
  assert.equal(element('gem-torch').attributes['aria-pressed'], 'true');
  assert.equal(element('gem-flash').attributes['aria-pressed'], 'false');
});

test('expanded camera moves photos into the frame and restores them on close', () => {
  const source = fs.readFileSync('docs/gem-check.js', 'utf8');
  const prefix = source.slice(0, source.indexOf("  document.getElementById('gem-capture')")) + '\n})();';
  const elements = new Map();
  const classes = new Set();
  const element = id => {
    if (!elements.has(id)) elements.set(id, { hidden: true, style: {}, handlers: {}, attributes: {}, classList: { contains: () => true, add(name) { classes.add(name); }, remove(name) { classes.delete(name); }, toggle(name, enabled) { if (enabled) classes.add(name); else classes.delete(name); } }, addEventListener(name, callback) { this.handlers[name] = callback; }, setAttribute(name, value) { this.attributes[name] = value; }, append(child) { child.parentNode = this; }, insertBefore(child) { child.parentNode = this; }, play: async () => {} });
    return elements.get(id);
  };
  const originalParent = element('original-parent');
  const photos = element('gem-photos');
  originalParent.append(photos);
  const body = element('body');
  const frame = element('gem-camera-frame');
  originalParent.append(frame);
  let restoredY;
  const window = { scrollY: 250, scrollTo(x, y) { restoredY = y; } };
  vm.runInNewContext(prefix, { document: { getElementById: element, body, documentElement: element('html') }, navigator: {}, window });
  element('gem-expand-camera').handlers.click();
  assert.equal(classes.has('is-expanded'), true);
  assert.equal(photos.parentNode, element('gem-fullscreen-photos'));
  assert.equal(body.style.position, 'fixed');
  assert.equal(frame.parentNode, body);
  element('gem-fullscreen-close').handlers.click();
  assert.equal(classes.has('is-expanded'), false);
  assert.equal(photos.parentNode, originalParent);
  assert.equal(frame.parentNode, originalParent);
  assert.equal(body.style.position, undefined);
  assert.equal(restoredY, 250);
});

test('camera photos use portrait ratio on touch devices and landscape on laptops', async () => {
  const source = fs.readFileSync('docs/gem-check.js', 'utf8');
  const cropFunction = source.slice(source.indexOf('  function cropPhoto('), source.indexOf('  function loadCapturedPhoto('));
  for (const [portrait, expected] of [[true, 9 / 16], [false, 16 / 9]]) {
    let canvas;
    const document = { createElement() { canvas = { getContext: () => ({ drawImage() {} }), toBlob(callback) { callback({ type: 'image/jpeg' }); } }; return canvas; } };
    const context = { document, window: { matchMedia: () => ({ matches: portrait }) } };
    vm.runInNewContext(cropFunction + '\nthis.cropPhoto = cropPhoto;', context);
    await context.cropPhoto({}, 1920, 1080);
    assert.ok(Math.abs(canvas.width / canvas.height - expected) < 0.002);
  }
});

test('high resolution still capture retries with compatible settings', async () => {
  const source = fs.readFileSync('docs/gem-check.js', 'utf8');
  const helper = source.slice(source.indexOf('  async function takeCameraPhoto('), source.indexOf('  function loadCapturedPhoto('));
  const context = {};
  vm.runInNewContext(helper + '\nthis.takeCameraPhoto = takeCameraPhoto;', context);
  const requests = [];
  const capture = { async takePhoto(settings) {
    requests.push(settings);
    if (requests.length === 1) throw new Error('Unsupported dimensions');
    return 'photo';
  } };
  assert.equal(await context.takeCameraPhoto(capture, true, { imageWidth: 8000, imageHeight: 6000 }), 'photo');
  assert.equal(requests[0].imageWidth, 8000);
  assert.equal(requests[0].fillLightMode, 'flash');
  assert.equal(requests[1].fillLightMode, 'flash');
  assert.equal(requests[1].imageWidth, undefined);
});

test('touch focus maps a cropped preview to the camera and preserves light settings', async () => {
  const source = fs.readFileSync('docs/gem-check.js', 'utf8');
  const prefix = source.slice(0, source.indexOf("  document.getElementById('gem-capture')")) + '\n})();';
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, { hidden: true, style: {}, handlers: {}, attributes: {}, classList: { contains: () => true, add() {}, remove() {}, toggle() {} }, addEventListener(name, callback) { this.handlers[name] = callback; }, setAttribute(name, value) { this.attributes[name] = value; }, play: async () => {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }) });
    return elements.get(id);
  };
  const video = element('gem-video');
  video.videoWidth = 200;
  video.videoHeight = 100;
  let applied;
  let supportsPointFocus = true;
  let reportsPointSettings = true;
  let supportsExposure = true;
  const track = {
    stop() {},
    getCapabilities: () => ({ focusMode: ['single-shot'], exposureMode: ['continuous'], ...(supportsExposure ? { exposureCompensation: { min: -2, max: 2, step: 0.5 } } : {}) }),
    getSettings: () => ({ ...(reportsPointSettings ? { pointsOfInterest: applied?.advanced.find(item => item.pointsOfInterest)?.pointsOfInterest || [] } : {}), exposureCompensation: applied?.advanced.find(item => item.exposureCompensation !== undefined)?.exposureCompensation }),
    getConstraints: () => applied || { advanced: [{ torch: true }] },
    async applyConstraints(value) { applied = value; }
  };
  const navigator = { mediaDevices: {
    getSupportedConstraints: () => ({ pointsOfInterest: supportsPointFocus }),
    async getUserMedia() { return { getTracks: () => [track], getVideoTracks: () => [track] }; }
  } };
  vm.runInNewContext(prefix, { document: { getElementById: element }, navigator, getComputedStyle: () => ({ objectFit: 'cover' }), setTimeout: () => 1, clearTimeout() {} });
  await element('gem-open-camera').handlers.click();
  await video.handlers.click({ clientX: 0, clientY: 50 });
  assert.equal(applied.advanced[0].torch, true);
  assert.equal(applied.advanced[1].pointsOfInterest[0].x, 0.25);
  assert.equal(applied.advanced[1].pointsOfInterest[0].y, 0.5);
  assert.equal(applied.advanced[1].exposureMode, 'continuous');
  assert.equal(element('gem-focus-indicator').hidden, false);
  assert.equal(element('gem-exposure-control').hidden, false);
  element('gem-exposure').value = '1.5';
  element('gem-exposure').handlers.input();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(applied.advanced.at(-1).exposureCompensation, 1.5);
  assert.equal(applied.advanced[1].pointsOfInterest[0].x, 0.25);
  reportsPointSettings = false;
  await video.handlers.click({ clientX: 50, clientY: 50 });
  assert.equal(applied.advanced.at(-1).pointsOfInterest[0].x, 0.5);
  assert.equal(applied.advanced.at(-1).exposureCompensation, 0);
  assert.equal(element('gem-exposure').value, '0');
  assert.equal(element('gem-focus-message').hidden, false);
  supportsPointFocus = false;
  supportsExposure = false;
  await video.handlers.click({ clientX: 50, clientY: 50 });
  assert.equal(applied.advanced.at(-1).focusMode, 'single-shot');
  assert.equal(applied.advanced.at(-1).exposureMode, 'continuous');
  assert.equal(applied.advanced.at(-1).pointsOfInterest, undefined);
  assert.equal(element('gem-focus-indicator').hidden, false);
  assert.equal(element('gem-focus-message').hidden, false);
  assert.equal(element('gem-exposure-control').hidden, true);
});
