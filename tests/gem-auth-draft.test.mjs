import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync('docs/gem-check.js', 'utf8');
const storage = () => {
  const values = new Map();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)), removeItem: key => values.delete(key) };
};

function createPage(sessionStorage, hash = '#gem-check') {
  const elements = new Map(), events = {};
  const element = id => {
    if (!elements.has(id)) elements.set(id, {
      id, hidden: true, disabled: false, value: '', children: [], handlers: {}, dataset: {},
      classList: { contains: () => location.hash === '#gem-check' },
      addEventListener(name, callback) { this.handlers[name] = callback; },
      setAttribute() {}, append(...items) { this.children.push(...items); },
      replaceChildren() { this.children = []; }, remove() {}, reset() { for (const field of Object.values(fields)) field.value = ''; }
    });
    return elements.get(id);
  };
  const fields = { appearance: { value: '' }, transparency: { value: '' }, inclusions: { value: '' }, sg: { value: '' }, ri: { value: '' }, polariscope: { value: '' } };
  const form = element('gem-form');
  form.elements = { namedItem: name => fields[name] };
  const location = { hash };
  const document = {
    getElementById: element,
    querySelector: () => element('submit'),
    createElement(tag) {
      if (tag === 'canvas') return { getContext: () => ({ drawImage() {} }), toDataURL: () => 'data:image/jpeg;base64,YWJj' };
      return { ...element(Symbol()), dataset: {}, append(...items) { this.children.push(...items); } };
    }
  };
  let urlCount = 0;
  const URL = { createObjectURL: () => `blob:test-${++urlCount}`, revokeObjectURL() {} };
  class Image { constructor() { this.width = 50; this.height = 50; } set src(value) { this.onload(); } }
  class FormData { constructor() { this.values = Object.entries(fields).map(([name, field]) => [name, field.value]); } [Symbol.iterator]() { return this.values[Symbol.iterator](); } }
  const context = { document, location, sessionStorage, localStorage: storage(), URL, Image, FormData, Blob, Uint8Array, atob, navigator: {}, AbortController, SmsSession: { read: () => null }, window: { addEventListener: (name, callback) => { events[name] = callback; } }, toast() {} };
  vm.runInNewContext(source, context);
  return { element, fields, form, location, events };
}

test('photos and observations survive registration reload and clear on normal exit', async () => {
  const session = storage();
  const page = createPage(session);
  page.fields.appearance.value = 'سبز';
  page.element('gem-professional').handlers.click();
  const files = page.element('gem-files');
  files.files = [new Blob(['image'], { type: 'image/jpeg' })];
  files.handlers.change();
  assert.equal(page.element('gem-photos').children.length, 1);
  await page.form.handlers.submit({ preventDefault() {}, currentTarget: page.form });
  assert.equal(page.location.hash, '#login');
  assert.ok(session.getItem('prestige-gem-auth-draft-v1'));
  page.events.hashchange();
  page.events.pagehide();

  const reloaded = createPage(session, '#login');
  assert.equal(reloaded.element('gem-photos').children.length, 1);
  assert.equal(reloaded.fields.appearance.value, 'سبز');
  assert.equal(reloaded.element('gem-professional-fields').hidden, false);
  session.removeItem('prestige-return-after-auth');
  reloaded.location.hash = '#gem-check';
  reloaded.events.hashchange();
  assert.equal(session.getItem('prestige-gem-auth-draft-v1'), null);
  assert.equal(reloaded.element('gem-photos').children.length, 1);
  reloaded.location.hash = '#home';
  reloaded.events.hashchange();
  assert.equal(reloaded.element('gem-photos').children.length, 0);
  assert.equal(reloaded.fields.appearance.value, '');
});

test('leaving registration for another page discards the draft', async () => {
  const session = storage(), page = createPage(session);
  const files = page.element('gem-files');
  files.files = [new Blob(['image'], { type: 'image/jpeg' })];
  files.handlers.change();
  await page.form.handlers.submit({ preventDefault() {}, currentTarget: page.form });
  page.location.hash = '#home';
  page.events.hashchange();
  assert.equal(session.getItem('prestige-gem-auth-draft-v1'), null);
  assert.equal(session.getItem('prestige-return-after-auth'), null);
  assert.equal(page.element('gem-photos').children.length, 0);
});
