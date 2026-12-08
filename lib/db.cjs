'use strict';
const { Pool, types } = require('pg');

// DATE columns come back as 'YYYY-MM-DD' strings (no timezone shifting)
types.setTypeParser(1082, (v) => v);
// NUMERIC columns come back as numbers
types.setTypeParser(1700, (v) => (v === null ? null : parseFloat(v)));

// TLS: DATABASE_CA_CERT ma Supabase no CA certificate (PEM) muko to full verification thase.
const ca = process.env.DATABASE_CA_CERT ? process.env.DATABASE_CA_CERT.replace(/\\n/g, '\n') : undefined;
let ssl;
if (process.env.DATABASE_SSL === 'false') ssl = false;
else if (ca) ssl = { ca, rejectUnauthorized: true };
else {
  console.warn('[security] DATABASE_CA_CERT not set: DB TLS certificate is NOT verified');
  ssl = { rejectUnauthorized: false };
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl,
  max: process.env.VERCEL ? 3 : 10, // serverless: dar instance ma ochha connections
  idleTimeoutMillis: 30000,
});
pool.on('error', (e) => console.error('[pg] idle client error', e.message));

async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const out = await fn(client);
    await client.query('COMMIT');
    return out;
  } catch (e) {
    try { await client.query('ROLLBACK'); } catch (_) { /* ignore */ }
    throw e;
  } finally {
    client.release();
  }
}

const istToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

module.exports = { pool, withTransaction, istToday };
