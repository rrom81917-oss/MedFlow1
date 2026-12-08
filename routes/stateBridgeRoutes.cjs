'use strict';
const express = require('express');
const rateLimit = require('express-rate-limit');
const { pool } = require('../lib/db.cjs');
const { BridgeError } = require('../lib/http.cjs');
const { bridgeAuth } = require('../middleware/bridgeAuth.cjs');
const { verifyAbdmGatewayJwt } = require('../lib/abdmAuth.cjs');
const abha = require('../services/stateBridge/abhaService.cjs');
const techo = require('../services/stateBridge/techoSyncService.cjs');
const gmscl = require('../services/stateBridge/gmsclStockService.cjs');
const carelink = require('../services/stateBridge/carelinkService.cjs');
const worker = require('../workers/sdcSyncWorker.cjs');

const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const limiter = (limit) => rateLimit({
  windowMs: 60_000, limit, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { error: 'Too many requests', code: 'RATE_LIMITED' },
});
const bad = (msg) => new BridgeError(400, 'BAD_INPUT', msg);
const str = (v, max, name) => {
  if (typeof v !== 'string' && typeof v !== 'number') throw bad(`${name} required`);
  const s = String(v).trim();
  if (!s || s.length > max) throw bad(`${name} invalid`);
  return s;
};

/* ABDM gateway callback, mounted at root. Register this URL as your bridge callback in ABDM. */
const abdmCallbackRouter = express.Router();
abdmCallbackRouter.post('/v1.0/patients/profile/share', verifyAbdmGatewayJwt, abha.handleScanAndShareWebhook);

/* App-facing API, mounted at /api/state-bridge */
const router = express.Router();
router.use(bridgeAuth);

// ---- ABHA
router.get('/abha/facility-qr', h(async (req, res) => res.json(await abha.getFacilityQr(req.facilityId))));
router.post('/abha/verify', limiter(20), h(async (req, res) => {
  const abhaNumber = str(req.body?.abhaNumber, 32, 'abhaNumber');
  res.json(await abha.verifyAbha(req.facilityId, abhaNumber));
}));
router.get('/abha/inbox', h(async (req, res) => res.json({ items: await abha.listInbox(req.facilityId) })));
router.post('/abha/inbox/:id/consume', h(async (req, res) => {
  const id = str(req.params.id, 64, 'id');
  if (!/^[A-Za-z0-9-]+$/.test(id)) throw bad('id invalid');
  res.json(await abha.consumeInbox(req.facilityId, id));
}));
router.post('/abha/fhir-bundle', h(async (req, res) => {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) throw bad('JSON object body required');
  const d = { ...req.body, facilityId: req.facilityId };
  if (!d.organization?.hipId) {
    const reg = (await pool.query('SELECT hip_id, name FROM facility_registry WHERE facility_id = $1', [req.facilityId])).rows[0];
    d.organization = { ...(d.organization || {}), hipId: reg?.hip_id, name: d.organization?.name || reg?.name };
  }
  const out = await abha.buildFhirBundle(d, { queue: req.query.queue !== 'false' });
  res.status(201).json(out);
}));

// ---- TeCHO+
router.get('/techo/alerts', h(async (req, res) => {
  const q = str(req.query.q, 64, 'q (ABHA number or mobile)');
  res.json(await techo.fetchTechoMemberAlerts(q, { facilityId: req.facilityId }));
}));
router.post('/techo/outcome', h(async (req, res) => {
  const patientId = str(req.body?.patientId, 64, 'patientId');
  res.status(202).json(await techo.queueClinicalOutcomeForTecho(patientId, req.body?.clinicalEvent, { facilityId: req.facilityId }));
}));

// ---- CareLink online bookings (CareLink has its own Supabase project)
router.get('/carelink/inbox', h(async (req, res) => res.json(await carelink.listInbox(req.facilityId))));
router.post('/carelink/consume', h(async (req, res) => {
  const id = str(req.body?.appointmentId, 64, 'appointmentId');
  res.json(await carelink.consume(req.facilityId, id));
}));

// ---- GMSCL stock
router.post('/gmscl/stock-lookup', h(async (req, res) => {
  const names = req.body?.names;
  if (!Array.isArray(names) || names.length > 100 || names.some((n) => typeof n !== 'string' || n.length > 200)) {
    throw bad('names[] (max 100 strings) required');
  }
  res.json(await gmscl.lookupStock(req.facilityId, names));
}));
router.post('/gmscl/dispense', h(async (req, res) => {
  const { medicineId, batchNo, qty, patientId } = req.body || {};
  const med = str(medicineId, 64, 'medicineId');
  const batch = batchNo === undefined || batchNo === null || batchNo === '' ? batchNo : str(batchNo, 64, 'batchNo');
  let q = qty;
  if (qty !== undefined) {
    q = Number(qty);
    if (!Number.isFinite(q) || q <= 0 || q > 100000) throw bad('qty invalid');
  }
  const pid = patientId === undefined || patientId === null || patientId === '' ? patientId : str(patientId, 64, 'patientId');
  res.json(await gmscl.deductStockAndCheckAlerts(med, batch, q, { facilityId: req.facilityId, performedBy: req.actor, patientId: pid }));
}));
router.get('/gmscl/near-expiry', h(async (req, res) => {
  const days = Math.min(Math.max(Number(req.query.days) || 90, 1), 730);
  res.json({ items: await gmscl.getNearExpiryMedicines(days, req.facilityId) });
}));
router.get('/gmscl/alerts', h(async (req, res) => res.json(await gmscl.getStockAlerts(req.facilityId))));

// ---- Sync queue
router.get('/sync/status', h(async (req, res) =>
  res.json({ worker: worker.getWorkerState(), counts: await worker.getQueueStats(req.facilityId), serverTime: new Date().toISOString() })));
router.post('/sync/now', limiter(10), h(async (req, res) => {
  await pool.query(`UPDATE sdc_sync_queue SET next_attempt_at = now(), locked_until = NULL WHERE facility_id = $1 AND status = 'PENDING'`, [req.facilityId]);
  const result = await worker.runSyncCycle();
  res.json({ result, worker: worker.getWorkerState(), counts: await worker.getQueueStats(req.facilityId) });
}));
router.post('/sync/retry-failed', limiter(10), h(async (req, res) => {
  const r = await pool.query(
    `UPDATE sdc_sync_queue SET status = 'PENDING', retry_count = 0, next_attempt_at = now(), locked_until = NULL
      WHERE facility_id = $1 AND status = 'FAILED'`, [req.facilityId]);
  res.json({ requeued: r.rowCount });
}));

router.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  const status = err.status || 500;
  if (status >= 500) {
    console.error('[state-bridge]', err);
    return res.status(status).json({ error: 'Internal server error', code: 'INTERNAL' });
  }
  if (err instanceof BridgeError) return res.status(status).json({ error: err.message, code: err.code || 'BAD_REQUEST' });
  return res.status(status).json({ error: 'Bad request', code: 'BAD_REQUEST' });
});

module.exports = { router, abdmCallbackRouter };
