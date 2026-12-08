'use strict';
const { pool } = require('../lib/db.cjs');
const { request } = require('../lib/http.cjs');
const { getAbdmToken } = require('../lib/abdmAuth.cjs');

const INTERVAL_MS = Number(process.env.SYNC_INTERVAL_MS || 30000);
const MAX_RETRIES = Number(process.env.SYNC_MAX_RETRIES || 5);
const BATCH = 20;
const CONCURRENCY = 5;
const MOCK = () => process.env.USE_MOCK_SDC === 'true';

let timer = null;
let running = false;
const state = { online: null, lastRunAt: null, lastError: null, lastSynced: 0, lastFailed: 0 };

const backoffSeconds = (retry) => {
  const base = Math.min(30 * 2 ** retry, 3600);          // 30s, 60s, 120s, 240s, 480s â€¦ cap 1h
  return Math.round(base * (1 + Math.random() * 0.1));   // +0-10% jitter
};

async function probe() {
  if (MOCK() || !process.env.SDC_HEALTH_URL) return true;
  try { await request(process.env.SDC_HEALTH_URL, { timeoutMs: 4000 }); return true; }
  catch (e) { return e.kind !== 'network'; }             // a reachable server returning an error still counts as online
}

async function resolveRequest(row) {
  const sdcHeaders = {
    Authorization: `Bearer ${process.env.SDC_API_TOKEN || ''}`,
    'X-Facility-Id': row.facility_id,
    'Idempotency-Key': row.id,
  };
  const envelope = { queueId: row.id, facilityId: row.facility_id, eventType: row.event_type, createdAt: row.created_at, payload: row.payload };

  if (row.target_system === 'ABHA' && row.event_type === 'PROFILE_ON_SHARE') {
    const token = await getAbdmToken();
    return { url: `${process.env.ABDM_GATEWAY_URL}/v1.0/patients/profile/on-share`, headers: { Authorization: `Bearer ${token}`, 'X-CM-ID': process.env.ABDM_CM_ID || 'sbx' }, body: row.payload };
  }
  const url = { ABHA: process.env.SDC_ABHA_URL, TECHO: process.env.SDC_TECHO_URL, GMSCL: process.env.SDC_GMSCL_URL, IDSP_SURVEILLANCE: process.env.SDC_IDSP_URL }[row.target_system];
  if (!url) { const e = new Error(`No endpoint configured for ${row.target_system}`); e.kind = 'config'; throw e; }
  return { url, headers: sdcHeaders, body: envelope };
}

async function deliver(row) {
  if (MOCK()) { await new Promise((r) => setTimeout(r, 40)); console.log(`[sdc-mock] ${row.target_system}/${row.event_type} ${row.id}`); return; }
  const rq = await resolveRequest(row);
  await request(rq.url, { method: 'POST', headers: rq.headers, body: rq.body, timeoutMs: 15000 });
}

async function claim() {
  const { rows } = await pool.query(
    `UPDATE sdc_sync_queue SET locked_until = now() + interval '2 minutes'
      WHERE id IN (SELECT id FROM sdc_sync_queue
                    WHERE status = 'PENDING' AND next_attempt_at <= now()
                      AND (locked_until IS NULL OR locked_until < now())
                    ORDER BY created_at LIMIT $1 FOR UPDATE SKIP LOCKED)
      RETURNING *`, [BATCH]);
  return rows;
}

async function markSynced(id) {
  await pool.query(`UPDATE sdc_sync_queue SET status = 'SYNCED', synced_at = now(), last_error = NULL, locked_until = NULL WHERE id = $1`, [id]);
}

async function markFailure(row, err) {
  const msg = String(err.message).slice(0, 500);

  if (err.kind === 'network') {   // offline: reschedule without burning a retry
    await pool.query(`UPDATE sdc_sync_queue SET last_error = $2, locked_until = NULL, next_attempt_at = now() + interval '60 seconds' WHERE id = $1`, [row.id, msg]);
    return 'OFFLINE';
  }
  const permanent = err.kind === 'config' || (err.kind === 'http' && err.status >= 400 && err.status < 500 && ![408, 409, 425, 429].includes(err.status));
  const retries = row.retry_count + 1;
  if (permanent || retries >= MAX_RETRIES) {
    await pool.query(`UPDATE sdc_sync_queue SET status = 'FAILED', retry_count = $2, last_error = $3, locked_until = NULL WHERE id = $1`, [row.id, retries, msg]);
    return 'FAILED';
  }
  await pool.query(
    `UPDATE sdc_sync_queue SET retry_count = $2, last_error = $3, locked_until = NULL,
            next_attempt_at = now() + ($4::int * interval '1 second') WHERE id = $1`,
    [row.id, retries, msg, backoffSeconds(retries)]);
  return 'RETRY';
}

async function runSyncCycle() {
  if (running) return { skipped: true };
  running = true;
  let synced = 0; let failed = 0; let offline = false;
  try {
    if (!(await probe())) { state.online = false; state.lastError = 'SDC unreachable'; return { offline: true, synced, failed }; }
    const rows = await claim();
    for (let i = 0; i < rows.length && !offline; i += CONCURRENCY) {
      const chunk = rows.slice(i, i + CONCURRENCY);
      const results = await Promise.allSettled(chunk.map(async (row) => {
        try { await deliver(row); await markSynced(row.id); return 'OK'; }
        catch (err) { return markFailure(row, err); }
      }));
      for (const r of results) {
        const v = r.status === 'fulfilled' ? r.value : 'FAILED';
        if (v === 'OK') synced += 1; else if (v === 'FAILED') failed += 1; else if (v === 'OFFLINE') offline = true;
      }
    }
    state.online = !offline;
    state.lastError = offline ? 'SDC unreachable' : null;
    return { synced, failed, offline };
  } catch (e) {
    state.lastError = e.message;
    console.error('[sdc-worker] cycle error:', e.code, e.message, e);
    return { error: e.message };
  } finally {
    state.lastRunAt = new Date().toISOString(); state.lastSynced = synced; state.lastFailed = failed;
    running = false;
  }
}

async function getQueueStats(facilityId) {
  const { rows } = await pool.query(
    `SELECT COUNT(*) FILTER (WHERE status = 'PENDING') AS pending,
            COUNT(*) FILTER (WHERE status = 'FAILED') AS failed,
            COUNT(*) FILTER (WHERE status = 'SYNCED' AND synced_at > now() - interval '24 hours') AS synced24h,
            MIN(created_at) FILTER (WHERE status = 'PENDING') AS oldest_pending
       FROM sdc_sync_queue WHERE facility_id = $1`, [facilityId]);
  const by = await pool.query(
    `SELECT target_system, COUNT(*) AS n FROM sdc_sync_queue WHERE facility_id = $1 AND status = 'PENDING' GROUP BY target_system`, [facilityId]);
  const r = rows[0];
  return {
    pending: Number(r.pending), failed: Number(r.failed), synced24h: Number(r.synced24h), oldestPending: r.oldest_pending,
    byTarget: Object.fromEntries(by.rows.map((x) => [x.target_system, Number(x.n)])),
  };
}

const getWorkerState = () => ({ ...state, running, mock: MOCK(), intervalMs: INTERVAL_MS });

function startSdcSyncWorker() {
  if (timer) return;
  console.log(`[sdc-worker] started, every ${INTERVAL_MS / 1000}s (mock=${MOCK()})`);
  runSyncCycle();
  timer = setInterval(runSyncCycle, INTERVAL_MS);
  timer.unref?.();
}
function stopSdcSyncWorker() { if (timer) clearInterval(timer); timer = null; }

module.exports = { startSdcSyncWorker, stopSdcSyncWorker, runSyncCycle, getQueueStats, getWorkerState };

if (require.main === module) { require('dotenv').config(); startSdcSyncWorker(); }
