import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/gem-check.js';
import { issueSession, sessionSecret } from '../lib/auth.js';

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
  const previousSession = process.env.OTPY_API_KEY;
  const previousFetch = globalThis.fetch;
  process.env.AVALAI_API_KEY = 'test-secret';
  process.env.OTPY_API_KEY = 'test-session-secret';
  let forwarded;
  globalThis.fetch = async (url, options) => {
    forwarded = { url, options, payload: JSON.parse(options.body) };
    return { ok: true, json: async () => ({ output: [{ content: [{ type: 'output_text', text: 'احتمال کوارتز' }] }] }) };
  };
  try {
    const res = response();
    await handler({ method: 'POST', headers: { origin: 'https://mrtahakhansari-maker.github.io', authorization: `Bearer ${issueSession('09123456789', sessionSecret())}` }, body: { photos: ['data:image/jpeg;base64,YWJj'], photoSources: ['file'], mode: 'ordinary', language: 'fa' } }, res);
    assert.equal(res.code, 200);
    assert.deepEqual(res.body, { answer: 'احتمال کوارتز' });
    assert.equal(forwarded.payload.model, 'muse-ember-1.1');
    assert.equal(forwarded.payload.input[0].content[1].image_url, 'data:image/jpeg;base64,YWJj');
    const instruction = forwarded.payload.input[0].content[0].text;
    assert.match(instruction, /section labeled "Conclusion".*leading possible gemstone/);
    assert.match(instruction, /Numerical percentages or probabilities cannot be reliably calculated/);
    assert.match(instruction, /If no stone is visible or photos are insufficient/);
    assert.equal(JSON.stringify(res.body).includes('test-secret'), false);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.AVALAI_API_KEY;
    else process.env.AVALAI_API_KEY = previousKey;
    if (previousSession === undefined) delete process.env.OTPY_API_KEY;
    else process.env.OTPY_API_KEY = previousSession;
  }
});

test('gem analysis enforces separate camera and file limits', async () => {
  const previousKey = process.env.AVALAI_API_KEY;
  const previousSession = process.env.OTPY_API_KEY;
  const previousFetch = globalThis.fetch;
  process.env.AVALAI_API_KEY = 'test-secret';
  process.env.OTPY_API_KEY = 'test-session-secret';
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ output: [{ content: [{ type: 'output_text', text: 'پاسخ' }] }] }) });
  try {
    const headers = { origin: 'https://mrtahakhansari-maker.github.io', authorization: `Bearer ${issueSession('09123456789', sessionSecret())}` };
    for (const [sources, expected] of [[['file'], 200], [Array(4).fill('file'), 200], [Array(5).fill('file'), 400], [Array(2).fill('camera'), 400], [Array(3).fill('camera'), 200], [Array(6).fill('camera'), 200], [Array(7).fill('camera'), 400], [['camera', 'camera', 'camera', 'file'], 200]]) {
      const res = response();
      await handler({ method: 'POST', headers, body: { photos: sources.map(() => 'data:image/jpeg;base64,YWJj'), photoSources: sources } }, res);
      assert.equal(res.code, expected, sources.join(','));
    }
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.AVALAI_API_KEY; else process.env.AVALAI_API_KEY = previousKey;
    if (previousSession === undefined) delete process.env.OTPY_API_KEY; else process.env.OTPY_API_KEY = previousSession;
  }
});

test('gem analysis rejects unknown origins and invalid images', async () => {
  const previousKey = process.env.AVALAI_API_KEY;
  const previousSession = process.env.OTPY_API_KEY;
  process.env.AVALAI_API_KEY = 'test-secret';
  process.env.OTPY_API_KEY = 'test-session-secret';
  try {
    const blocked = response();
    await handler({ method: 'POST', headers: { origin: 'https://example.com' }, body: {} }, blocked);
    assert.equal(blocked.code, 403);
    const unauthenticated = response();
    await handler({ method: 'POST', headers: { origin: 'https://mrtahakhansari-maker.github.io' }, body: {} }, unauthenticated);
    assert.equal(unauthenticated.code, 401);
    const invalid = response();
    await handler({ method: 'POST', headers: { origin: 'https://mrtahakhansari-maker.github.io', authorization: `Bearer ${issueSession('09123456789', sessionSecret())}` }, body: { photos: ['https://example.com/a.jpg'] } }, invalid);
    assert.equal(invalid.code, 400);
  } finally {
    if (previousKey === undefined) delete process.env.AVALAI_API_KEY;
    else process.env.AVALAI_API_KEY = previousKey;
    if (previousSession === undefined) delete process.env.OTPY_API_KEY;
    else process.env.OTPY_API_KEY = previousSession;
  }
});
