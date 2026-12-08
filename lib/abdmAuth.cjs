'use strict';
const { request, BridgeError } = require('./http.cjs');

let cached = { token: null, exp: 0 };

/** ABDM gateway client-credentials session token (cached) */
async function getAbdmToken() {
  if (cached.token && Date.now() < cached.exp - 30000) return cached.token;
  const base = process.env.ABDM_GATEWAY_URL;
  if (!base || !process.env.ABDM_CLIENT_ID || !process.env.ABDM_CLIENT_SECRET) {
    throw new BridgeError(500, 'ABDM_NOT_CONFIGURED', 'ABDM_GATEWAY_URL / ABDM_CLIENT_ID / ABDM_CLIENT_SECRET missing');
  }
  const data = await request(`${base}/v0.5/sessions`, {
    method: 'POST',
    body: { clientId: process.env.ABDM_CLIENT_ID, clientSecret: process.env.ABDM_CLIENT_SECRET },
  });
  cached = { token: data.accessToken, exp: Date.now() + (Number(data.expiresIn) || 600) * 1000 };
  return cached.token;
}

let jwks = null;
/** Express middleware: verifies the gateway's bearer JWT on ABDM callbacks */
async function verifyAbdmGatewayJwt(req, res, next) {
  try {
    if (process.env.ABDM_WEBHOOK_INSECURE === 'true') return next(); // local/sandbox only
    const url = process.env.ABDM_JWKS_URL;
    const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!url || !token) return res.status(401).json({ error: { code: 1401, message: 'Unauthorized callback' } });
    const { createRemoteJWKSet, jwtVerify } = await import('jose');
    jwks = jwks || createRemoteJWKSet(new URL(url));
    await jwtVerify(token, jwks);
    return next();
  } catch (e) {
    return res.status(401).json({ error: { code: 1401, message: 'Invalid gateway token' } });
  }
}

module.exports = { getAbdmToken, verifyAbdmGatewayJwt };