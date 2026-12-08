import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, HeartPulse, Baby, Activity, Loader2, CloudUpload, ChevronDown, ChevronUp, WifiOff, CheckCircle2 } from 'lucide-react';
import { bridgeFetch } from '../lib/bridgeApi';

const SEV = {
  HIGH: 'bg-red-50 border-red-300 text-red-800',
  MEDIUM: 'bg-amber-50 border-amber-300 text-amber-800',
  INFO: 'bg-sky-50 border-sky-200 text-sky-800',
};

function HbSparkline({ trend = [] }) {
  if (trend.length < 2) return null;
  const w = 120; const h = 34; const pad = 4;
  const vals = trend.map((t) => t.value);
  const min = Math.min(...vals, 7) - 0.5; const max = Math.max(...vals, 12) + 0.5;
  const x = (i) => pad + (i * (w - pad * 2)) / (trend.length - 1);
  const y = (v) => h - pad - ((v - min) / (max - min)) * (h - pad * 2);
  const pts = trend.map((t, i) => `${x(i)},${y(t.value)}`).join(' ');
  const last = trend[trend.length - 1];
  return (
    <svg width={w} height={h} className="shrink-0" role="img" aria-label="Hb trend">
      <line x1={pad} x2={w - pad} y1={y(11)} y2={y(11)} stroke="#86efac" strokeDasharray="3 3" strokeWidth="1" />
      <polyline points={pts} fill="none" stroke={last.value < 7 ? '#dc2626' : last.value < 10 ? '#d97706' : '#16a34a'} strokeWidth="2" />
      {trend.map((t, i) => <circle key={i} cx={x(i)} cy={y(t.value)} r="2.2" fill="#374151" />)}
    </svg>
  );
}

const parseDeliveryDate = (s) => {
  const m = String(s || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})[,\s]+(\d{1,2}):(\d{2})/);
  if (!m) return new Date().toISOString();
  return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]), Number(m[4]), Number(m[5])).toISOString();
};

/** Builds the TeCHO events from what the doctor has documented in this consultation */
function buildEvents({ alerts, diagnoses = [], prescriptions = [], deliveryDetails }) {
  const events = [];
  const isHrp = (alerts?.alerts || []).some((a) => a.code === 'HRP');
  if (diagnoses.length) {
    events.push({ key: 'dx', label: `Diagnosis: ${diagnoses.join(', ')}`, event: { type: 'DIAGNOSIS', diagnoses, hrpFlag: isHrp, hrpReasons: alerts?.maternal?.hrp?.reasons || [] } });
  }
  prescriptions.filter((m) => /iron\s*sucrose/i.test(m.name || '')).forEach((m, i) => {
    const dose = parseInt((String(m.name).match(/(\d+)\s*mg/i) || [])[1], 10) || 100;
    events.push({ key: `iron${i}`, label: `IV Iron Sucrose ${dose} mg`, event: { type: 'IV_IRON_SUCROSE', doseMg: dose, hbBefore: alerts?.maternal?.hb?.latest ?? null } });
  });
  if (deliveryDetails?.modeOfDelivery) {
    const d = deliveryDetails;
    const outcome = d.babySex === 'Stillbirth' ? 'STILLBIRTH' : /abortion|mtp/i.test(d.modeOfDelivery) ? 'ABORTION_MTP' : 'LIVE_BIRTH';
    events.push({
      key: 'delivery', label: `Delivery: ${d.modeOfDelivery}`,
      event: {
        type: 'DELIVERY_OUTCOME', outcome, mode: d.modeOfDelivery, occurredAt: parseDeliveryDate(d.dateTime),
        babySex: d.babySex || null, birthWeightKg: d.birthWeight ? Number(d.birthWeight) : null,
        apgar1: d.apgar1min ? Number(d.apgar1min) : null, apgar5: d.apgar5min ? Number(d.apgar5min) : null,
        motherCondition: d.motherCondition || null, babyCondition: d.babyCondition || null, complications: d.notes || null,
      },
    });
  }
  return events;
}

/**
 * Props: facilityId, patient (needs abhaNumber / contact / dbId), diagnoses (string[]), prescriptions, deliveryDetails
 */
export default function TechoAlertBanner({ facilityId, patient, diagnoses = [], prescriptions = [], deliveryDetails, onSynced }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState(null);

  const identifier = patient?.abhaNumber || patient?.contact;
  const patientId = patient?.dbId || patient?.id;

  const load = useCallback(async () => {
    if (!identifier || !facilityId) { setData(null); return; }
    setLoading(true); setError('');
    try {
      setData(await bridgeFetch(`/techo/alerts?q=${encodeURIComponent(identifier)}`, { facilityId }));
    } catch (e) {
      setData(null);
      setError(e.offline ? 'Offline — TeCHO+ alerts unavailable' : e.message);
    } finally { setLoading(false); }
  }, [identifier, facilityId]);

  useEffect(() => { setSyncMsg(null); load(); }, [load, patientId]);

  const events = useMemo(() => buildEvents({ alerts: data, diagnoses, prescriptions, deliveryDetails }), [data, diagnoses, prescriptions, deliveryDetails]);

  const syncOutcome = async () => {
    setSyncing(true); setSyncMsg(null);
    let ok = 0; const failed = [];
    for (const ev of events) {
      try {
        await bridgeFetch('/techo/outcome', { method: 'POST', facilityId, body: { patientId, clinicalEvent: { ...ev.event, occurredAt: ev.event.occurredAt || new Date().toISOString() } } });
        ok += 1;
      } catch (e) { failed.push(`${ev.label}: ${e.message}`); }
    }
    setSyncing(false);
    setSyncMsg({ ok, failed });
    if (ok) onSynced?.(ok);
  };

  if (!identifier) return null;
  if (loading && !data) {
    return <div className="rounded-xl border bg-white p-3 text-xs text-gray-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Checking TeCHO+ alerts…</div>;
  }
  if (error) {
    return (
      <div className="rounded-xl border border-gray-200 bg-gray-50 p-2.5 text-xs text-gray-500 flex items-center justify-between">
        <span className="flex items-center gap-1.5"><WifiOff size={13} /> {error}</span>
        <button onClick={load} className="font-semibold text-indigo-600">Retry</button>
      </div>
    );
  }
  if (!data) return null;

  const m = data.maternal; const c = data.child; const n = data.ncd;
  const highest = (data.alerts || []).some((a) => a.severity === 'HIGH') ? 'HIGH' : (data.alerts || []).some((a) => a.severity === 'MEDIUM') ? 'MEDIUM' : 'INFO';

  return (
    <div className={`rounded-xl border-2 ${highest === 'HIGH' ? 'border-red-300' : highest === 'MEDIUM' ? 'border-amber-300' : 'border-sky-200'} bg-white shadow-sm`}>
      <button type="button" onClick={() => setOpen((o) => !o)} className="w-full flex items-center justify-between px-4 py-2.5">
        <span className="flex items-center gap-2 text-sm font-bold text-gray-800">
          <AlertTriangle size={16} className={highest === 'HIGH' ? 'text-red-600' : highest === 'MEDIUM' ? 'text-amber-600' : 'text-sky-600'} />
          TeCHO+ Alerts
          <span className="text-[11px] font-normal text-gray-500">
            {data.member?.ashaName ? `ASHA: ${data.member.ashaName}` : ''}{data.source === 'MOCK' ? ' • DEMO DATA' : ''}{data.stale ? ' • CACHED (offline)' : ''}
          </span>
        </span>
        {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      </button>

      {open && (
        <div className="px-4 pb-4 space-y-3">
          <div className="flex flex-wrap gap-2">
            {(data.alerts || []).length === 0
              ? <span className="text-xs text-green-700 flex items-center gap-1"><CheckCircle2 size={13} /> No active alerts</span>
              : data.alerts.map((a, i) => (
                <span key={i} className={`text-xs font-semibold border rounded-full px-2.5 py-1 ${SEV[a.severity] || SEV.INFO}`}>{a.message}</span>
              ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {m?.isPregnant && (
              <div className="rounded-lg border bg-gray-50 p-3 space-y-1.5">
                <p className="text-[11px] font-bold text-pink-700 uppercase flex items-center gap-1"><HeartPulse size={12} /> Maternal</p>
                <p className="text-xs text-gray-700">POG {m.gestationWeeks ?? '?'} wks • EDD {m.edd || '-'} • G{m.gravida ?? '?'}P{m.parity ?? '?'}</p>
                <p className="text-xs text-gray-700">ANC visits: <b>{m.anc?.visitsCompleted ?? '-'}</b> • next due {m.anc?.nextDueDate || '-'}</p>
                {m.hrp?.flag && <p className="text-xs font-semibold text-red-700">HRP: {(m.hrp.reasons || []).join(', ')}</p>}
                <div className="flex items-center gap-2">
                  <HbSparkline trend={m.hb?.trend} />
                  <div className="text-xs">
                    <p>Hb <b className={m.hb?.category === 'SEVERE' ? 'text-red-600' : m.hb?.category === 'MODERATE' ? 'text-amber-600' : 'text-green-700'}>{m.hb?.latest ?? '-'}</b> g/dL</p>
                    <p className="text-gray-500">{m.hb?.category || ''}{m.hb?.direction === 'FALLING' ? ' ↓ falling' : ''}</p>
                  </div>
                </div>
              </div>
            )}
            {c && (
              <div className="rounded-lg border bg-gray-50 p-3 space-y-1.5">
                <p className="text-[11px] font-bold text-sky-700 uppercase flex items-center gap-1"><Baby size={12} /> Child immunisation</p>
                <p className="text-xs text-gray-700">Age {c.ageMonths ?? '?'} months</p>
                {c.immunization?.overdue?.length > 0 && <p className="text-xs font-semibold text-red-700">Overdue: {c.immunization.overdue.join(', ')}</p>}
                {c.immunization?.due?.length > 0 && <p className="text-xs text-amber-700">Due: {c.immunization.due.join(', ')}</p>}
                <p className="text-[11px] text-gray-500">Completed: {c.immunization?.completed?.length ?? 0}</p>
              </div>
            )}
            {n && (
              <div className="rounded-lg border bg-gray-50 p-3 space-y-1.5">
                <p className="text-[11px] font-bold text-violet-700 uppercase flex items-center gap-1"><Activity size={12} /> NCD status</p>
                {n.hypertension && <p className="text-xs text-gray-700">HTN: <b className={n.hypertension.status === 'UNCONTROLLED' ? 'text-red-600' : 'text-green-700'}>{n.hypertension.status}</b> {n.hypertension.lastBp ? `(${n.hypertension.lastBp})` : ''}</p>}
                {n.diabetes && <p className="text-xs text-gray-700">DM: <b className={n.diabetes.status === 'UNCONTROLLED' ? 'text-red-600' : 'text-green-700'}>{n.diabetes.status}</b> {n.diabetes.lastRbs ? `(RBS ${n.diabetes.lastRbs})` : ''}</p>}
                {n.oralCancerScreening?.status === 'DUE' && <p className="text-xs text-amber-700">Oral cancer screening due</p>}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t">
            <div className="text-xs text-gray-500 min-w-0">
              {events.length ? <>Will send: {events.map((e) => e.label).join(' • ')}</> : 'Nothing to sync yet — add a diagnosis, IV iron or delivery details.'}
              {syncMsg && (
                <p className={`mt-1 font-semibold ${syncMsg.failed.length ? 'text-red-600' : 'text-green-700'}`}>
                  {syncMsg.ok ? `✓ ${syncMsg.ok} queued for ASHA/TeCHO+. ` : ''}{syncMsg.failed.join(' | ')}
                </p>
              )}
            </div>
            <button type="button" onClick={syncOutcome} disabled={!events.length || syncing}
                    className="bg-indigo-600 text-white text-sm font-bold px-4 py-2 rounded-lg disabled:opacity-40 flex items-center gap-2 hover:bg-indigo-700">
              {syncing ? <Loader2 size={15} className="animate-spin" /> : <CloudUpload size={15} />}
              Sync Outcome back to ASHA/TeCHO+
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
