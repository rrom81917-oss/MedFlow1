// services/ai/groqClient.js
// Single place for every Groq chat-completions call.
//
// Phase 2: behaviour is identical to the old inline fetches (same URL, same key,
// returns the raw Response so call sites keep their own error handling).
//
// TODO (security, Phase 7): the key below ships in the browser bundle. Point GROQ_CHAT_URL
// at the existing Supabase edge function `groq-proxy` (supabase/functions/groq-proxy) and
// drop the Authorization header here - nothing else in the app needs to change.
export const GROQ_CHAT_URL = 'https://api.groq.com/openai/v1/chat/completions';

export const groqChat = (body) =>
  fetch(GROQ_CHAT_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${import.meta.env.VITE_GROK_API_KEY}`,
    },
    body: JSON.stringify(body),
  });
