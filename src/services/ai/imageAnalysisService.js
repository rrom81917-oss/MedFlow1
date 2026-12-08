// services/ai/imageAnalysisService.js
// Extracted verbatim from App.jsx (refactor Phase 2). I/O lives here, not in components.

import { getBlobFromSource, blobToBase64, getAvailableGeminiModels, orderGeminiVisionModels, waitMs } from './geminiClient';
import { sambaChat, hasSambaNovaKey, SAMBANOVA_VISION_MODELS } from './sambanovaClient';

export const IMAGE_FINDINGS_PROMPT = "You are a radiologist/clinical image analyst. Describe every visible clinical finding in this image (X-ray, USG, wound, rash, swelling etc.) in detail — abnormalities, measurements if visible, location, and any text/labels printed on the image. Be factual and specific, no diagnosis, just findings. Keep it concise (max ~120 words).";

// Phone photos are 3-8 MB; shrink to <=1280px JPEG so the request is fast and under API size limits.
const blobToJpegDataUrl = async (blob, maxSide = 1280, quality = 0.85) => {
  try {
    const bmp = await createImageBitmap(blob);
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bmp.width * scale));
    canvas.height = Math.max(1, Math.round(bmp.height * scale));
    canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', quality);
  } catch {
    const b64 = await blobToBase64(blob);
    return `data:${(blob.type || 'image/jpeg').split(';')[0]};base64,${b64}`;
  }
};

const cleanModelText = (t) =>
  String(t || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim();

// SambaNova Cloud: gemma-4-31B-it (primary) -> MiniMax-M3.1-Flash (backup)
const describeWithSambaNova = async (dataUrl) => {
  let lastErr = null;
  for (const model of SAMBANOVA_VISION_MODELS) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const res = await sambaChat({
          model,
          temperature: 0.2,
          max_tokens: 700,
          messages: [{
            role: 'user',
            content: [
              { type: 'text', text: IMAGE_FINDINGS_PROMPT },
              { type: 'image_url', image_url: { url: dataUrl } },
            ],
          }],
        });
        if (res.ok) {
          const json = await res.json();
          const text = cleanModelText(json.choices?.[0]?.message?.content);
          if (text) return text;
          lastErr = new Error(`SambaNova (${model}): empty response`);
          break;
        }
        const errText = await res.text();
        lastErr = new Error(`SambaNova ${res.status} (${model}): ${errText.slice(0, 200)}`);
        console.warn(`SambaNova error (${model}, attempt ${attempt}):`, res.status, errText.slice(0, 300));
        if (res.status === 429 || res.status === 503) { await waitMs(attempt * 1500); continue; }
        break; // 400/401/404 (e.g. model does not accept images) -> next model
      } catch (e) {
        lastErr = e;
        console.warn(`SambaNova request failed (${model}, attempt ${attempt}):`, e);
        await waitMs(attempt * 1000);
      }
    }
  }
  throw lastErr || new Error('SambaNova image analysis fail thayu.');
};

// Last-resort backup (only if a Gemini key is still configured)
const describeWithGemini = async (blob, apiKey) => {
  const data = await blobToBase64(blob);
  const mime = (blob.type || 'image/jpeg').split(';')[0];
  const models = orderGeminiVisionModels(await getAvailableGeminiModels(apiKey));
  let lastErr = null;
  for (const model of models) {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-goog-api-key': apiKey },
      body: JSON.stringify({ contents: [{ parts: [{ text: IMAGE_FINDINGS_PROMPT }, { inline_data: { mime_type: mime, data } }] }] }),
    });
    if (res.ok) {
      const json = await res.json();
      return (json.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('').trim();
    }
    lastErr = new Error(`Gemini ${res.status} (${model}): ${(await res.text()).slice(0, 200)}`);
  }
  throw lastErr || new Error('Gemini image analysis fail thayu.');
};

export const describeImage = async (source) => {
  const blob = await getBlobFromSource(source);
  const geminiKey = import.meta.env.VITE_GEMINI_API_KEY;
  if (!hasSambaNovaKey() && !geminiKey) {
    throw new Error('VITE_SAMBANOVA_API_KEY missing che — image analysis mate SambaNova API key jaruri che.');
  }

  let sambaErr = null;
  if (hasSambaNovaKey()) {
    try {
      return await describeWithSambaNova(await blobToJpegDataUrl(blob));
    } catch (e) {
      sambaErr = e;
      console.error('SambaNova image analysis failed:', e);
    }
  }
  if (geminiKey) return describeWithGemini(blob, geminiKey);
  throw sambaErr;
};

// Cached findings (img.findings) vapre che, na hoy to j fari vanche che
export const extractImageFindings = async (images) => {
  if (!images || images.length === 0) return '';
  const parts = [];
  for (let i = 0; i < images.length; i++) {
    const img = images[i];
    let f = (img.findings || '').trim();
    if (!f) {
      try { f = await describeImage(img.dataUrl); }
      catch (e) { console.error('Image analysis error:', e); }
    }
    if (f) parts.push(`Image ${i + 1}${img.name ? ` (${img.name})` : ''}: ${f}`);
  }
  return parts.join('\n');
};
