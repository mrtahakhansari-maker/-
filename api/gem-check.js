import { sessionSecret, verifySession } from '../lib/auth.js';

const allowedOrigins = new Set(['https://mrtahakhansari-maker.github.io', 'https://prestige-gemologist.vercel.app']);

export default async function handler(request, response) {
  const origin = request.headers.origin;
  if (origin && allowedOrigins.has(origin)) {
    response.setHeader('Access-Control-Allow-Origin', origin);
    response.setHeader('Vary', 'Origin');
    response.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    response.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  }
  response.setHeader('Cache-Control', 'no-store');
  if (request.method === 'OPTIONS') return response.status(origin && allowedOrigins.has(origin) ? 204 : 403).end();
  if (request.method !== 'POST' || !origin || !allowedOrigins.has(origin)) return response.status(403).json({ error: 'درخواست مجاز نیست.' });
  const token = request.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
  if (!verifySession(token, sessionSecret())) return response.status(401).json({ error: 'برای بررسی گوهر ابتدا وارد شوید.' });
  if (!process.env.AVALAI_API_KEY) return response.status(503).json({ error: 'سرویس بررسی گوهر هنوز آماده نیست.' });

  const { photos, photoSources, appearance, transparency, inclusions, mode, measurements, language } = request.body || {};
  const cameraCount = Array.isArray(photoSources) ? photoSources.filter(source => source === 'camera').length : 0;
  const fileCount = Array.isArray(photoSources) ? photoSources.filter(source => source === 'file').length : 0;
  if (!Array.isArray(photos) || photos.length < 1 || photos.length > 10 || !Array.isArray(photoSources) || photoSources.length !== photos.length || cameraCount + fileCount !== photos.length || (cameraCount > 0 && (cameraCount < 3 || cameraCount > 6)) || fileCount > 4 || photos.some(photo => typeof photo !== 'string' || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(photo) || photo.length > 350000)) {
    return response.status(400).json({ error: 'از فایل‌ها ۱ تا ۴ عکس یا با دوربین ۳ تا ۶ عکس معتبر انتخاب کنید.' });
  }
  const clean = (value, max) => typeof value === 'string' ? value.slice(0, max) : '';
  const details = {
    appearance: clean(appearance, 200), transparency: clean(transparency, 30), inclusions: clean(inclusions, 1000),
    mode: mode === 'professional' ? 'professional' : 'ordinary',
    measurements: mode === 'professional' ? {
      sg: clean(measurements?.sg, 20), ri: clean(measurements?.ri, 20), polariscope: clean(measurements?.polariscope, 150)
    } : undefined,
    language: clean(language, 20) || 'fa'
  };
  const instruction = `You help users inspect gemstones. Respond in the language identified by the language code in the observations, in plain text without Markdown. Be concise: approximately 4–6 short lines per stone. Begin with a section labeled "Conclusion" translated into the requested language, briefly naming the leading possible gemstone when the available evidence supports a preference, and one brief reason. Name up to two alternatives and describe relative likelihood in words only when the evidence supports a comparison. If the evidence does not distinguish candidates, say that the leading stone cannot be determined. Numerical percentages or probabilities cannot be reliably calculated from these observations: do not invent or display them; if asked for a percentage, briefly explain that a reliable percentage is unavailable. If no stone is visible or photos are insufficient, state that identification is not possible instead of suggesting a stone or likelihood. If multiple distinct stones are shown or the user asks about multiple stones, address each separately. End with one specific useful photo or non-destructive test to improve the assessment. In ordinary mode use simple language and suggest only observations or photos without gemological instruments. In professional mode use appropriate gemological terms and measurements. Never claim definitive identification, natural origin, treatment, or value. Do not recommend destructive scratch tests. Observations: ${JSON.stringify(details)}`;
  try {
    const upstream = await fetch('https://api.avalai.ir/v1/responses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.AVALAI_API_KEY}` },
      body: JSON.stringify({ model: 'muse-ember-1.1', input: [{ role: 'user', content: [{ type: 'input_text', text: instruction }, ...photos.map(image_url => ({ type: 'input_image', image_url }))] }] }),
      signal: AbortSignal.timeout(60000)
    });
    if (!upstream.ok) return response.status(502).json({ error: 'سرویس بررسی پاسخ نداد. کمی بعد دوباره تلاش کنید.' });
    const result = await upstream.json();
    const answer = (result.output || []).flatMap(item => item.content || []).filter(item => item.type === 'output_text').map(item => item.text).join('\n').trim();
    if (!answer) return response.status(502).json({ error: 'پاسخ قابل نمایش دریافت نشد. دوباره تلاش کنید.' });
    return response.status(200).json({ answer });
  } catch {
    return response.status(502).json({ error: 'ارتباط با سرویس بررسی برقرار نشد. دوباره تلاش کنید.' });
  }
}
