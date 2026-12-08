'use strict';
const { pool, withTransaction, istToday } = require('../../lib/db.cjs');
const { enqueue } = require('../../lib/queue.cjs');
const { BridgeError } = require('../../lib/http.cjs');

const DEFAULT_LOW_STOCK = Number(process.env.DEFAULT_LOW_STOCK || 30);
const TARGET_DAYS = Number(process.env.GMSCL_INDENT_TARGET_DAYS || 45);
const DEDUPE_DAYS = Number(process.env.GMSCL_INDENT_DEDUPE_DAYS || 7);
const NEAR_EXPIRY_DAYS = 90;

const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 864e5);

/** GREEN / AMBER / RED for one (aggregated) stock position */
function computeStockStatus({ stock, avg_daily_consumption, reorder_threshold_days, expiry_date }) {
  const today = istToday();
  const s = Number(stock) || 0;
  const avg = Number(avg_daily_consumption) || 0;
  const thr = Number(reorder_threshold_days) || 15;
  const daysCover = avg > 0 ? Math.round((s / avg) * 10) / 10 : null;
  const daysToExpiry = expiry_date ? daysBetween(today, expiry_date) : null;
  const reasons = [];
  let status = 'GREEN';

  if (s <= 0) { status = 'RED'; reasons.push('OUT_OF_STOCK'); }
  else if (daysToExpiry !== null && daysToExpiry < 0) { status = 'RED'; reasons.push('EXPIRED'); }
  else if (daysCover !== null && daysCover <= thr) { status = 'RED'; reasons.push('BELOW_REORDER_LEVEL'); }
  else {
    if (daysCover !== null && daysCover <= thr * 2) { status = 'AMBER'; reasons.push('COVER_LOW'); }
    if (daysCover === null && s <= DEFAULT_LOW_STOCK) { status = 'AMBER'; reasons.push('LOW_STOCK'); }
    if (daysToExpiry !== null && daysToExpiry <= NEAR_EXPIRY_DAYS) { status = 'AMBER'; reasons.push('NEAR_EXPIRY'); }
  }
  return { status, reasons, daysCover, daysToExpiry };
}

/* â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ name matching (mirrors the frontend's normDrug) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
const normDrug = (s) => String(s || '').toLowerCase()
  .replace(/\b(tab|tablet|cap|capsule|inj|injection|syp|syrup|neb|inhaler|iv)\b\.?/g, ' ')
  .replace(/[^a-z0-9.% ]/g, ' ').replace(/\s+/g, ' ').trim();

function scoreMatch(query, row) {
  const n = normDrug(query);
  const base = normDrug(row.name);
  const full = normDrug(`${row.name} ${row.dose || ''}`);
  if (!n) return 0;
  if (n === full || n === base) return 100;
  if (base.length >= 4 && n.includes(base)) return 60 + base.length;
  if (n.length >= 4 && base.includes(n)) return 50 + n.length;
  return 0;
}

function aggregate(rows) {
  const today = istToday();
  const usable = rows
    .filter((r) => Number(r.stock) > 0 && !(r.expiry_date && r.expiry_date < today))
    .sort((a, b) => String(a.expiry_date || '9999-12-31').localeCompare(String(b.expiry_date || '9999-12-31'))); // FEFO
  const totalStock = usable.reduce((s, r) => s + Number(r.stock), 0);
  const avg = rows.reduce((s, r) => s + (Number(r.avg_daily_consumption) || 0), 0);
  const st = computeStockStatus({
    stock: totalStock, avg_daily_consumption: avg,
    reorder_threshold_days: rows[0].reorder_threshold_days, expiry_date: usable[0]?.expiry_date || null,
  });
  if (!usable.length && rows.some((r) => Number(r.stock) > 0)) st.reasons.push('ONLY_EXPIRED_BATCHES_LEFT');
  return {
    inventoryName: rows[0].name, gmsclDrugCode: rows[0].gmscl_drug_code || null,
    totalStock, avgDailyConsumption: avg, nearestExpiry: usable[0]?.expiry_date || null,
    batches: usable.map((r) => ({ id: String(r.id), batchNo: r.batch_no, stock: Number(r.stock), expiryDate: r.expiry_date })),
    ...st,
  };
}

async function lookupStock(facilityId, names) {
  const { rows } = await pool.query(
    `SELECT id, name, dose, batch_no, stock, expiry_date, gmscl_drug_code, reorder_threshold_days, avg_daily_consumption
       FROM inventory WHERE hospital_id::text = $1`, [facilityId]);
  const items = (names || []).slice(0, 100).map((query) => {
    const scored = rows.map((r) => ({ r, s: scoreMatch(query, r) })).filter((x) => x.s > 0);
    if (!scored.length) return { query, matched: false, status: 'UNKNOWN', reasons: ['NOT_IN_INVENTORY'] };
    const max = Math.max(...scored.map((x) => x.s));
    return { query, matched: true, ...aggregate(scored.filter((x) => x.s === max).map((x) => x.r)) };
  });
  return { items };
}

/* â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ dispense + alert (single transaction) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
async function deductStockAndCheckAlerts(medicineId, batchNo, qtyDispensed, { facilityId = null, performedBy = null, patientId = null } = {}) {
  const qty = Number(qtyDispensed);
  if (!(qty > 0)) throw new BridgeError(400, 'BAD_QTY', 'qtyDispensed must be > 0');

  return withTransaction(async (c) => {
    const sel = await c.query(
      `SELECT id, hospital_id, name, dose, batch_no, stock, expiry_date, gmscl_drug_code,
              reorder_threshold_days, avg_daily_consumption
         FROM inventory
        WHERE id::text = $1 AND ($2::text IS NULL OR hospital_id::text = $2)
          AND COALESCE(batch_no, '') = COALESCE($3::text, '')
        FOR UPDATE`,
      [String(medicineId), facilityId, batchNo ?? '']
    );
    const item = sel.rows[0];
    if (!item) throw new BridgeError(404, 'BATCH_NOT_FOUND', 'No such medicine/batch for this facility');
    if (item.expiry_date && item.expiry_date < istToday()) throw new BridgeError(409, 'EXPIRED_BATCH', `Batch ${item.batch_no || ''} is expired`);
    if (Number(item.stock) < qty) throw new BridgeError(409, 'INSUFFICIENT_STOCK', `Only ${item.stock} in stock`);

    const fid = String(item.hospital_id);
    const upd = await c.query('UPDATE inventory SET stock = stock - $2 WHERE id = $1 RETURNING stock', [item.id, qty]);
    const remaining = Number(upd.rows[0].stock);

    await c.query(
      `INSERT INTO inventory_movements (facility_id, inventory_id, batch_no, qty, movement_type, patient_id, performed_by)
       VALUES ($1, $2, $3, $4, 'DISPENSE', $5, $6)`,
      [fid, String(item.id), item.batch_no, qty, patientId, performedBy]
    );

    // rolling 30-day average consumption
    const used = await c.query(
      `SELECT COALESCE(SUM(qty), 0) AS total FROM inventory_movements
        WHERE inventory_id = $1 AND movement_type = 'DISPENSE' AND created_at > now() - interval '30 days'`,
      [String(item.id)]
    );
    const avg = Math.round((Number(used.rows[0].total) / 30) * 1000) / 1000;
    await c.query('UPDATE inventory SET avg_daily_consumption = $2 WHERE id = $1', [item.id, avg]);

    const thr = Number(item.reorder_threshold_days) || 15;
    const daysCover = avg > 0 ? remaining / avg : null;
    const needsIndent = avg > 0 ? remaining <= avg * thr : remaining <= DEFAULT_LOW_STOCK;
    const status = computeStockStatus({ stock: remaining, avg_daily_consumption: avg, reorder_threshold_days: thr, expiry_date: item.expiry_date });

    let indent = null;
    if (needsIndent) {
      const recent = await c.query(
        `SELECT id FROM sdc_sync_queue
          WHERE target_system = 'GMSCL' AND event_type = 'AUTO_INDENT' AND facility_id = $1
            AND payload->'drug'->>'inventoryId' = $2 AND status IN ('PENDING', 'SYNCED')
            AND created_at > now() - ($3::int * interval '1 day') LIMIT 1`,
        [fid, String(item.id), DEDUPE_DAYS]
      );
      if (!recent.rows[0]) {
        const reg = (await c.query('SELECT gmscl_facility_code FROM facility_registry WHERE facility_id = $1', [fid])).rows[0];
        const requestedQty = Math.max(Math.ceil((avg > 0 ? avg * TARGET_DAYS : DEFAULT_LOW_STOCK * 2) - remaining), 1);
        const warnings = [];
        if (!item.gmscl_drug_code) warnings.push('MISSING_GMSCL_DRUG_CODE');
        if (!reg?.gmscl_facility_code) warnings.push('MISSING_GMSCL_FACILITY_CODE');
        const q = await enqueue(c, {
          facilityId: fid, targetSystem: 'GMSCL', eventType: 'AUTO_INDENT',
          payload: {
            indentType: 'AUTO', generatedAt: new Date().toISOString(),
            gmsclFacilityCode: reg?.gmscl_facility_code || null,
            drug: { inventoryId: String(item.id), gmsclDrugCode: item.gmscl_drug_code || null, name: item.name, dose: item.dose || null },
            currentStock: remaining, avgDailyConsumption: avg,
            daysOfCover: daysCover === null ? null : Math.round(daysCover * 10) / 10,
            reorderThresholdDays: thr, targetCoverDays: TARGET_DAYS, requestedQty,
            trigger: { batchNo: item.batch_no, lastDispensedQty: qty }, warnings,
          },
        });
        indent = { queueId: q.id, requestedQty, warnings };
      }
    }
    return { medicineId: String(item.id), name: item.name, batchNo: item.batch_no, remainingStock: remaining, avgDailyConsumption: avg, ...status, alertQueued: !!indent, indent };
  });
}

/* â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ expiry / alerts â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
async function getNearExpiryMedicines(days = 90, facilityId = null) {
  const today = istToday();
  const { rows } = await pool.query(
    `SELECT id, hospital_id, name, dose, batch_no, stock, expiry_date, gmscl_drug_code, (expiry_date - $1::date) AS days_to_expiry
       FROM inventory
      WHERE expiry_date IS NOT NULL AND stock > 0
        AND expiry_date <= ($1::date + $2::int)
        AND ($3::text IS NULL OR hospital_id::text = $3)
      ORDER BY expiry_date ASC`,
    [today, Number(days) || 90, facilityId]
  );
  return rows.map((r) => ({
    id: String(r.id), facilityId: String(r.hospital_id), name: r.name, dose: r.dose, batchNo: r.batch_no,
    stock: Number(r.stock), expiryDate: r.expiry_date, daysToExpiry: Number(r.days_to_expiry), gmsclDrugCode: r.gmscl_drug_code,
    expired: Number(r.days_to_expiry) < 0,
    suggestedAction: Number(r.days_to_expiry) < 0 ? 'QUARANTINE_AND_DISCARD' : Number(r.days_to_expiry) <= 30 ? 'USE_FIRST_OR_RETURN_TO_GMSCL' : 'USE_FIRST_FEFO',
  }));
}

async function getStockAlerts(facilityId) {
  const nearExpiry = await getNearExpiryMedicines(NEAR_EXPIRY_DAYS, facilityId);
  const inv = await pool.query(
    `SELECT id, name, dose, batch_no, stock, expiry_date, reorder_threshold_days, avg_daily_consumption
       FROM inventory WHERE hospital_id::text = $1 AND stock > 0`, [facilityId]);
  const lowStock = inv.rows.map((r) => ({ r, st: computeStockStatus(r) }))
    .filter((x) => x.st.reasons.some((k) => ['BELOW_REORDER_LEVEL', 'LOW_STOCK', 'COVER_LOW'].includes(k)))
    .map((x) => ({ id: String(x.r.id), name: x.r.name, dose: x.r.dose, batchNo: x.r.batch_no, stock: Number(x.r.stock), daysCover: x.st.daysCover, status: x.st.status }));
  const ind = await pool.query(
    `SELECT id, status, retry_count, last_error, created_at, payload FROM sdc_sync_queue
      WHERE facility_id = $1 AND target_system = 'GMSCL' AND event_type = 'AUTO_INDENT'
        AND created_at > now() - interval '30 days' ORDER BY created_at DESC LIMIT 30`, [facilityId]);
  const indents = ind.rows.map((q) => ({
    queueId: q.id, status: q.status, retryCount: q.retry_count, lastError: q.last_error, createdAt: q.created_at,
    drugName: q.payload.drug?.name, requestedQty: q.payload.requestedQty, currentStock: q.payload.currentStock, warnings: q.payload.warnings || [],
  }));
  return { nearExpiry, lowStock, indents };
}

module.exports = { deductStockAndCheckAlerts, getNearExpiryMedicines, lookupStock, getStockAlerts, computeStockStatus };