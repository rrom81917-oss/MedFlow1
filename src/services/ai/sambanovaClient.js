// services/ai/sambanovaClient.js
// SambaNova Cloud (OpenAI-compatible chat completions). Used for clinical IMAGE analysis.
// Key: VITE_SAMBANOVA_API_KEY (same browser-key pattern as the Groq / Gemini keys today).
export const SAMBANOVA_CHAT_URL = 'https://api.sambanova.ai/v1/chat/completions';

// Primary vision model first, backup after it. Override from env if SambaNova renames a model:
//   VITE_SAMBANOVA_VISION_MODEL=gemma-4-31B-it
//   VITE_SAMBANOVA_VISION_FALLBACK_MODEL=MiniMax-M3.1-Flash
export const SAMBANOVA_VISION_MODELS = [
  import.meta.env.VITE_SAMBANOVA_VISION_MODEL || 'gemma-4-31B-it',
  import.meta.env.VITE_SAMBANOVA_VISION_FALLBACK_MODEL || 'MiniMax-M3.1-Flash',
].filter((m, i, a) => m && a.indexOf(m) === i);

export const hasSambaNovaKey = () => !!import.meta.env.VITE_SAMBANOVA_API_KEY;

// Returns the raw Response (like groqChat) so callers keep their own status handling.
export const sambaChat = (body, { signal } = {}) =>
  fetch(SAMBANOVA_CHAT_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${import.meta.env.VITE_SAMBANOVA_API_KEY}`,
    },
    body: JSON.stringify(body),
    signal,
  });
