'use strict';

/** db = pool or a transaction client */
async function enqueue(db, { facilityId, targetSystem, eventType, payload, idempotencyKey = null }) {
  const ins = await db.query(
    `INSERT INTO sdc_sync_queue (facility_id, target_system, event_type, payload, idempotency_key)
     VALUES ($1, $2, $3, $4::jsonb, $5)
     ON CONFLICT (idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING
     RETURNING *`,
    [String(facilityId), targetSystem, eventType, JSON.stringify(payload), idempotencyKey]
  );
  if (ins.rows[0]) return { ...ins.rows[0], duplicate: false };
  const ex = await db.query('SELECT * FROM sdc_sync_queue WHERE idempotency_key = $1', [idempotencyKey]);
  return { ...ex.rows[0], duplicate: true };
}

module.exports = { enqueue };