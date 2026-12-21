import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/gem-check.js';

function response() {
  return {
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.code = code; return this; },
    json(value) { this.body = value; return this; },
    end() { return this; }
  };
}

test('gem analysis forwards photos and returns model output without leaking the key', async () => {
  const previousKey = process.env.AVALAI_API_KEY;
  const previousFetch = globalThis.fetch;
  process.env.AVALAI_API_KEY = 'test-secret';
  let forwarded;
  globalThis.fetch = async (url, options) => {
    forwarded = { url, options, payload: JSON.parse(options.body) };
    return { ok: true, json: async () => ({ output: [{ content: [{ type: 'output_text', text: 'احتمال کوارتز' }] }] }) };
  };
  try {
    const res = response();
    await handler({ method: 'POST', headers: { origin: 'https://mrtahakhansari-maker.github.io' }, body: { photos: ['data:image/jpeg;base64,YWJj'], mode: 'ordinary', language: 'fa' } }, res);
    assert.equal(res.code, 200);
    assert.deepEqual(res.body, { answer: 'احتمال کوارتز' });
    assert.equal(forwarded.payload.model, 'muse-ember-1.1');
    assert.equal(forwarded.payload.input[0].content[1].image_url, 'data:image/jpeg;base64,YWJj');
    assert.equal(JSON.stringify(res.body).includes('test-secret'), false);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.AVALAI_API_KEY;
    else process.env.AVALAI_API_KEY = previousKey;
  }
});

test('gem analysis rejects unknown origins and invalid images', async () => {
  const previousKey = process.env.AVALAI_API_KEY;
  process.env.AVALAI_API_KEY = 'test-secret';
  try {
    const blocked = response();
    await handler({ method: 'POST', headers: { origin: 'https://example.com' }, body: {} }, blocked);
    assert.equal(blocked.code, 403);
    const invalid = response();
    await handler({ method: 'POST', headers: { origin: 'https://mrtahakhansari-maker.github.io' }, body: { photos: ['https://example.com/a.jpg'] } }, invalid);
    assert.equal(invalid.code, 400);
  } finally {
    if (previousKey === undefined) delete process.env.AVALAI_API_KEY;
    else process.env.AVALAI_API_KEY = previousKey;
  }
});
