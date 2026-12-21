import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/otp.js';
import { issueSession, sessionSecret, verifySession } from '../lib/auth.js';

function response() {
  return { setHeader() {}, status(code) { this.code=code; return this; }, json(body) { this.body=body; return this; }, end() { return this; } };
}

test('only a verified OTP produces a session and the key stays private', async () => {
  const oldFetch=globalThis.fetch, oldKey=process.env.OTPY_API_KEY;
  process.env.OTPY_API_KEY='private-key';
  let verified=false;
  globalThis.fetch=async () => ({ok:true,json:async()=>({verified})});
  try {
    const request={method:'POST',headers:{origin:'https://mrtahakhansari-maker.github.io'},body:{action:'verify',phone:'09123456789',code:'123456'}};
    const failed=response(); await handler(request,failed); assert.equal(failed.code,401); assert.equal(failed.body.token,undefined);
    verified=true; const success=response(); await handler(request,success); assert.equal(success.code,200);
    assert.equal(verifySession(success.body.token,sessionSecret()),true);
    assert.equal(JSON.stringify(success.body).includes('private-key'),false);
    assert.equal(verifySession(success.body.token+'x',process.env.SESSION_SECRET),false);
  } finally {
    globalThis.fetch=oldFetch;
    if(oldKey===undefined)delete process.env.OTPY_API_KEY;else process.env.OTPY_API_KEY=oldKey;
  }
});

test('session verification rejects tampering and the wrong secret',()=>{
  const token=issueSession('09123456789','secret');
  assert.equal(verifySession(token,'other'),false);
  assert.equal(verifySession(token.replace(/.$/,'!'),'secret'),false);
  assert.equal(verifySession('', 'secret'),false);
});
