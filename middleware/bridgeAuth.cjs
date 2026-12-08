'use strict';
// Sets req.facilityId (+ req.actor). The facility ALWAYS comes from a verified token, never from a request header.
//   (a) MedFlow login JWT (issued by verify_user_login, signed with SUPABASE_JWT_SECRET, claim hospital_id)  <- the browser
//   (b) Supabase Auth user JWT -> profiles.hospital_id (real Supabase Auth users)
//   (c) x-bridge-key + x-facility-id: SERVER-TO-SERVER ONLY (cron / gateway). Never put BRIDGE_API_KEY in a VITE_ variable.
const crypto = require('crypto');
const { createClient } = require('@supabase/supabase-js');
const { pool } = require('../lib/db.cjs');

const supa = process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
  ? createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  : null;

let josePromise = null;
const jose = () => (josePromise ||= import('jose'));

function safeEqual(a, b) {
  const A = Buffer.from(String(a)); const B = Buffer.from(String(b));
  return A.length === B.length && crypto.timingSafeEqual(A, B);
}

async function verifyMedflowJwt(token) {
  const secret = process.env.SUPABASE_JWT_SECRET;
  if (!secret || !token) return null;
  try {
    const { jwtVerify } = await jose();
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), { algorithms: ['HS256'], audience: 'authenticated' });
    return payload;
  } catch {
    return null;
  }
}

async function bridgeAuth(req, res, next) {
  try {
    const key = req.headers['x-bridge-key'];
    if (key && process.env.BRIDGE_API_KEY && safeEqual(key, process.env.BRIDGE_API_KEY)) {
      const fid = String(req.headers['x-facility-id'] || '').trim();
      if (!fid || fid.length > 64) return res.status(400).json({ error: 'x-facility-id header required' });
      req.facilityId = fid;
      req.actor = 'api-key';
      return next();
    }
    const bearer = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (bearer) {
      const claims = await verifyMedflowJwt(bearer);
      if (claims && claims.hospital_id && claims.app_role) {
        req.facilityId = String(claims.hospital_id);
        req.actor = `${claims.app_role}:${claims.sub}`;
        req.appRole = String(claims.app_role);
        return next();
      }
      if (supa) {
        const { data, error } = await supa.auth.getUser(bearer);
        if (!error && data?.user) {
          const { rows } = await pool.query('SELECT hospital_id FROM profiles WHERE id = $1', [data.user.id]);
          if (rows[0]?.hospital_id) {
            req.facilityId = String(rows[0].hospital_id);
            req.actor = data.user.email || data.user.id;
            return next();
          }
        }
      }
    }
    return res.status(401).json({ error: 'Unauthorized' });
  } catch (e) {
    return next(e);
  }
}

module.exports = { bridgeAuth };
