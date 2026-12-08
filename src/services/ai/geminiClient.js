// services/ai/geminiClient.js
// Extracted verbatim from App.jsx (refactor Phase 2). I/O lives here, not in components.

// --- Gemini: voice -> medical English ---

export const GEMINI_MODELS = [
  'gemini-3-flash-preview',
  'gemini-2.5-flash',
  'gemini-3.8-flash',
];

export const waitMs = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const geminiHeaders = () => ({
  'Content-Type': 'application/json',
  'X-goog-api-key': import.meta.env.VITE_GEMINI_API_KEY,
});

let cachedGeminiModels = null;

export const getAvailableGeminiModels = async (apiKey) => {
  if (cachedGeminiModels && cachedGeminiModels.length > 0) {
    return cachedGeminiModels;
  }

  const preferred = ['gemini-3-flash-preview', 'gemini-2.5-flash', 'gemini-3.8-flash'];

  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`);
    if (res.ok) {
      const data = await res.json();
      const supported = (data.models || [])
        .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
        .map((m) => String(m.name || '').replace(/^models\//, ''))
        .filter((name) => name.includes('gemini') && !name.includes('embedding') && !name.includes('imagen') && !name.includes('veo'));

      const ordered = [
        ...preferred.filter((p) => supported.includes(p)),
        ...supported.filter((s) => !preferred.includes(s) && s.includes('flash')),
        ...supported.filter((s) => !preferred.includes(s) && !s.includes('flash')),
      ];

      if (ordered.length > 0) {
        cachedGeminiModels = ordered.slice(0, 4);
        return cachedGeminiModels;
      }
    }
  } catch (err) {
    console.warn('Could not list Gemini models:', err);
  }

  cachedGeminiModels = ['gemini-3.8-flash'];
  return cachedGeminiModels;
};

// Cached findings (img.findings)

export const isImageCapableGeminiModel = (modelName = '') => {
  const name = modelName.toLowerCase();
  if (!name) return false;
  if (
    name.includes('tts') ||
    name.includes('embedding') ||
    name.includes('imagen') ||
    name.includes('veo') ||
    name.includes('aqa')
  ) {
    return false;
  }
  return true;
};

export const orderGeminiVisionModels = (rawModels = []) => {
  const filtered = rawModels.filter(isImageCapableGeminiModel);
  const preferred = ['gemini-3.8-flash', 'gemini-3-flash-preview', 'gemini-2.5-flash'];

  const ordered = [];
  for (const p of preferred) {
    if (filtered.includes(p) && !ordered.includes(p)) {
      ordered.push(p);
    }
  }
  for (const m of filtered) {
    if (!ordered.includes(m)) {
      ordered.push(m);
    }
  }
  return ordered;
};

export const blobToBase64 = (blob) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onloadend = () => resolve(String(r.result).split(',')[1]);
  r.onerror = reject;
  r.readAsDataURL(blob);
});

export const getBlobFromSource = async (source) => {
  if (typeof source === 'string') {
    if (source.startsWith('data:')) {
      const [meta, b64] = source.split(',');
      const mime = (meta.match(/data:(.*?);/)?.[1] || 'image/jpeg').split(';')[0];
      const bin = atob(b64);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      return new Blob([arr], { type: mime });
    }
    const resp = await fetch(source);
    if (!resp.ok) {
      throw new Error(`Image fetch failed (${resp.status})`);
    }
    return await resp.blob();
  }
  return source;
};
