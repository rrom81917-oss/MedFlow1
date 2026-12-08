'use strict';

class BridgeError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

class HttpError extends Error {
  constructor(message, { kind, status = null, body = null }) {
    super(message);
    this.kind = kind;     // 'network' | 'http'
    this.status = status;
    this.body = body;
  }
}

async function request(url, { method = 'GET', headers = {}, body, timeoutMs = 15000 } = {}) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: ctl.signal,
    });
  } catch (e) {
    clearTimeout(timer);
    throw new HttpError(`Network error (${e.cause?.code || e.name}): ${e.message}`, { kind: 'network' });
  }
  clearTimeout(timer);
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    throw new HttpError(`HTTP ${res.status}: ${String(text).slice(0, 300)}`, { kind: 'http', status: res.status, body: data });
  }
  return data;
}

module.exports = { BridgeError, HttpError, request };