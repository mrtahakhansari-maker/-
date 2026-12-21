import { issueSession, sessionSecret } from '../lib/auth.js';

const allowedOrigins = new Set(['https://mrtahakhansari-maker.github.io', 'https://prestige-gemologist.vercel.app']);

export default async function handler(request, response) {
  const origin = request.headers.origin;
  if (allowedOrigins.has(origin)) {
    response.setHeader('Access-Control-Allow-Origin', origin);
    response.setHeader('Vary', 'Origin');
    response.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    response.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  }
  response.setHeader('Cache-Control', 'no-store');
  if (request.method === 'OPTIONS') return response.status(allowedOrigins.has(origin) ? 204 : 403).end();
  if (request.method !== 'POST' || !allowedOrigins.has(origin)) return response.status(403).json({ error: 'درخواست مجاز نیست.' });
  const secret = sessionSecret();
  if (!secret) return response.status(503).json({ error: 'ورود پیامکی هنوز آماده نیست.' });
  const { action, phone, code } = request.body || {};
  if (!['send', 'verify'].includes(action) || typeof phone !== 'string' || !/^09\d{9}$/.test(phone) || (action === 'verify' && (typeof code !== 'string' || !/^\d{6}$/.test(code)))) {
    return response.status(400).json({ error: 'شماره یا کد واردشده معتبر نیست.' });
  }
  try {
    const upstream = await fetch(`https://api.otpy.ir/v1/otp/${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.OTPY_API_KEY}` },
      body: JSON.stringify(action === 'send' ? { phone } : { phone, code }),
      signal: AbortSignal.timeout(15000)
    });
    const result = await upstream.json();
    if (!upstream.ok) {
      const message = upstream.status === 429 ? 'درخواست‌های زیادی ارسال شده است. کمی بعد دوباره تلاش کنید.' : upstream.status === 402 ? 'سهمیه پیامکی در حال حاضر تمام شده است.' : 'ارسال یا تأیید کد ممکن نشد. دوباره تلاش کنید.';
      return response.status(upstream.status === 429 ? 429 : 502).json({ error: message });
    }
    if (action === 'send') return response.status(200).json({ sent: true });
    if (result.verified !== true) return response.status(401).json({ error: 'کد درست نیست یا منقضی شده است.' });
    return response.status(200).json({ token: issueSession(phone, secret), phone });
  } catch {
    return response.status(502).json({ error: 'ارتباط با سرویس پیامک برقرار نشد.' });
  }
}
