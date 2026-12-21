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

  const { photos, appearance, transparency, inclusions, mode, measurements, language } = request.body || {};
  if (!Array.isArray(photos) || photos.length < 1 || photos.length > 3 || photos.some(photo => typeof photo !== 'string' || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(photo) || photo.length > 1000000)) {
    return response.status(400).json({ error: 'یک تا سه عکس معتبر انتخاب کنید.' });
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
  const instruction = `You help users inspect gemstones. Respond in the language identified by the language code in the observations. Use plain text without Markdown. In ordinary mode, use simple language and suggest only observations and photos requiring no gemological instruments; do not request measurements such as refractive index or specific gravity. In professional mode use appropriate gemological terms and measurements. Give a few plausible possibilities, explain visible observations separately from assumptions, and suggest non-destructive next observations appropriate to transparency. When observable features and supplied measurements meaningfully support one possibility over the others, explicitly name it as the leading possibility, explain which evidence supports it, and list the alternatives afterward. If the evidence does not distinguish the possibilities, clearly say no option can be favored and explain what observation or test could help distinguish them; do not invent a ranking. Never claim identification, natural origin, treatment, value, or numerical probabilities from a photo alone. Do not recommend destructive scratch tests. If the photo is insufficient, say so. Observations: ${JSON.stringify(details)}`;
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
