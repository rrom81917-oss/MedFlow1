import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

beforeEach(() => { vi.resetModules(); vi.stubEnv('VITE_GROK_API_KEY', 'test-key'); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('groqChat', () => {
  it('POSTs JSON to Groq with bearer key and returns the raw Response', async () => {
    const resp = { ok: true };
    const fetchMock = vi.fn().mockResolvedValue(resp);
    vi.stubGlobal('fetch', fetchMock);
    const { groqChat, GROQ_CHAT_URL } = await import('../groqClient');
    const body = { model: 'm', messages: [{ role: 'user', content: 'hi' }] };
    const out = await groqChat(body);
    expect(out).toBe(resp);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(GROQ_CHAT_URL);
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer test-key');
    expect(init.headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(init.body)).toEqual(body);
  });
});

describe('gemini model helpers', () => {
  it('isImageCapableGeminiModel rejects tts/embedding/imagen/veo/aqa', async () => {
    const { isImageCapableGeminiModel } = await import('../geminiClient');
    expect(isImageCapableGeminiModel('gemini-2.5-flash')).toBe(true);
    for (const n of ['x-tts', 'text-embedding', 'imagen-3', 'veo-2', 'aqa', '']) expect(isImageCapableGeminiModel(n)).toBe(false);
  });
  it('orderGeminiVisionModels puts preferred models first, keeps others', async () => {
    const { orderGeminiVisionModels } = await import('../geminiClient');
    expect(orderGeminiVisionModels(['zzz', 'gemini-2.5-flash', 'gemini-3.8-flash', 'imagen-x']))
      .toEqual(['gemini-3.8-flash', 'gemini-2.5-flash', 'zzz']);
  });
  it('getAvailableGeminiModels lists, orders, caps at 4 and caches', async () => {
    const models = ['a-flash', 'gemini-2.5-flash', 'gemini-3-flash-preview', 'gemini-pro', 'gemini-x', 'embedding-gemini']
      .map(name => ({ name: `models/${name}`, supportedGenerationMethods: ['generateContent'] }));
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ models }) });
    vi.stubGlobal('fetch', fetchMock);
    const { getAvailableGeminiModels } = await import('../geminiClient');
    const first = await getAvailableGeminiModels('k');
    expect(first.slice(0, 2)).toEqual(['gemini-3-flash-preview', 'gemini-2.5-flash']);
    expect(first.length).toBeLessThanOrEqual(4);
    await getAvailableGeminiModels('k');
    expect(fetchMock).toHaveBeenCalledTimes(1); // cached
  });
  it('getAvailableGeminiModels falls back when listing fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('net')));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { getAvailableGeminiModels } = await import('../geminiClient');
    expect(await getAvailableGeminiModels('k')).toEqual(['gemini-3.8-flash']);
  });
  it('getBlobFromSource decodes data URLs and passes blobs through', async () => {
    const { getBlobFromSource } = await import('../geminiClient');
    const blob = await getBlobFromSource('data:image/png;base64,aGVsbG8=');
    expect(blob.type).toBe('image/png');
    expect(blob.size).toBe(5);
    const b = new Blob(['x']);
    expect(await getBlobFromSource(b)).toBe(b);
  });
});

describe('speech / image services guard clauses', () => {
  it('transcribeToMedicalEnglish rejects empty audio', async () => {
    const { transcribeToMedicalEnglish } = await import('../speechService');
    await expect(transcribeToMedicalEnglish(new Blob([]))).rejects.toThrow('Empty audio recording');
  });
  it('extractImageFindings returns empty string for no images', async () => {
    const { extractImageFindings } = await import('../imageAnalysisService');
    expect(await extractImageFindings([])).toBe('');
    expect(await extractImageFindings(null)).toBe('');
  });
});
