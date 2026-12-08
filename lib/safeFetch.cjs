'use strict';
// SSRF-safe GET for user supplied URLs (pharmacy QR codes): public http(s) hosts only, DNS result is pinned (no rebinding),
// every redirect is re-validated, size and time are capped. TLS verification stays ON; for a government site with a broken
// certificate add ONLY that host to CDSCO_INSECURE_TLS_HOSTS (comma list) - never switch verification off globally.
const dns = require('node:dns').promises;
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');

const insecureHosts = () => (process.env.CDSCO_INSECURE_TLS_HOSTS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
const allowedHosts = () => (process.env.QR_ALLOWED_HOSTS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19));
  }
  if (net.isIPv6(ip)) {
    const v = ip.toLowerCase();
    if (v === '::' || v === '::1') return true;
    if (v.startsWith('::ffff:')) return isPrivateIp(v.slice(7));
    return v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe8') || v.startsWith('fe9') || v.startsWith('fea') || v.startsWith('feb') || v.startsWith('ff');
  }
  return true;
}

async function resolvePublic(hostname) {
  const list = await dns.lookup(hostname, { all: true });
  if (!list.length || list.some((a) => isPrivateIp(a.address))) throw Object.assign(new Error('Blocked address'), { code: 'BLOCKED' });
  return list[0];
}

function once(urlStr, { timeoutMs, maxBytes, headers }) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    if (!/^https?:$/.test(u.protocol)) return reject(Object.assign(new Error('Only http/https'), { code: 'BLOCKED' }));
    if (u.username || u.password) return reject(Object.assign(new Error('Credentials in URL'), { code: 'BLOCKED' }));
    const host = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    const allow = allowedHosts();
    if (allow.length && !allow.some((h) => host === h || host.endsWith('.' + h))) return reject(Object.assign(new Error('Host not allowed'), { code: 'BLOCKED' }));
    const go = (addr) => {
      const lib = u.protocol === 'https:' ? https : http;
      const req = lib.request({
        protocol: u.protocol, hostname: host, port: u.port || undefined, path: u.pathname + u.search, method: 'GET', headers: { ...headers, Host: u.host },
        servername: host, rejectUnauthorized: !insecureHosts().includes(host), timeout: timeoutMs,
        lookup: (_h, _o, cb) => cb(null, addr.address, addr.family),
      }, (res) => {
        const chunks = []; let size = 0;
        res.on('data', (c) => { size += c.length; if (size > maxBytes) { req.destroy(Object.assign(new Error('Too large'), { code: 'TOO_LARGE' })); } else chunks.push(c); });
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
      });
      req.on('timeout', () => req.destroy(Object.assign(new Error('Timeout'), { code: 'TIMEOUT' })));
      req.on('error', reject);
      req.end();
    };
    if (net.isIP(host)) { if (isPrivateIp(host)) return reject(Object.assign(new Error('Blocked address'), { code: 'BLOCKED' })); return go({ address: host, family: net.isIPv6(host) ? 6 : 4 }); }
    resolvePublic(host).then(go, reject);
  });
}

async function safeFetchText(rawUrl, { timeoutMs = 9000, maxBytes = 1_000_000, maxRedirects = 3, headers = {} } = {}) {
  let url = rawUrl;
  for (let i = 0; i <= maxRedirects; i++) {
    const r = await once(url, { timeoutMs, maxBytes, headers });
    if ([301, 302, 303, 307, 308].includes(r.status) && r.headers.location) { url = new URL(r.headers.location, url).href; continue; }
    return { ok: r.status >= 200 && r.status < 300, status: r.status, text: r.body };
  }
  throw Object.assign(new Error('Too many redirects'), { code: 'BLOCKED' });
}

module.exports = { safeFetchText, isPrivateIp };
