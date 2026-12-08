// services/ai/speechService.js
// Extracted verbatim from App.jsx (refactor Phase 2). I/O lives here, not in components.

import { blobToBase64, getAvailableGeminiModels, geminiHeaders, waitMs } from './geminiClient';

export const transcribeToMedicalEnglish = async (audioBlob) => {
  if (!audioBlob || audioBlob.size === 0) {
    throw new Error('Empty audio recording');
  }

  const apiKey = import.meta.env.VITE_GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('VITE_GEMINI_API_KEY is missing');
  }

  const data = await blobToBase64(audioBlob);
  const mime = (audioBlob.type || 'audio/webm').split(';')[0];

  const parts = [
    {
      text: "You are a medical scribe. The audio may be Gujarati, Hindi, English or mixed. Convert it into concise, professional medical English for a clinical record (standard terminology, numbers with units). Output ONLY the final text, no quotes, no explanation. If there is no speech, output nothing.",
    },
    {
      inline_data: { mime_type: mime, data },
    },
  ];

  const models =
    typeof getAvailableGeminiModels === 'function'
      ? await getAvailableGeminiModels(apiKey)
      : ['gemini-3.8-flash', 'gemini-3-flash-preview'];

  let lastError = null;

  for (const model of models) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

    for (let attempt = 1; attempt <= 2; attempt++) {
      const res = await fetch(url, {
        method: 'POST',
        headers: typeof geminiHeaders === 'function'
          ? geminiHeaders()
          : { 'Content-Type': 'application/json', 'X-goog-api-key': apiKey },
        body: JSON.stringify({
          contents: [{ parts }],
        }),
      });

      if (res.ok) {
        const json = await res.json();
        return (json.candidates?.[0]?.content?.parts || [])
          .map((p) => p.text || '')
          .join('')
          .trim();
      }

      const errText = await res.text();
      console.error('Gemini voice error:', model, res.status, errText);
      lastError = new Error(`Gemini ${res.status} (${model}): ${errText.slice(0, 200)}`);

      if (res.status === 429 || res.status === 503) {
        await (typeof waitMs === 'function' ? waitMs(attempt * 1200) : new Promise((r) => setTimeout(r, attempt * 1200)));
        continue;
      }

      break;
    }
  }

  throw lastError || new Error('Voice transcription failed');
};
