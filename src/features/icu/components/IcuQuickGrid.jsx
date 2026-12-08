// features/icu/components/IcuQuickGrid.jsx
// Nurse/doctor quick entry: vitals, GCS, ventilator, intake/output, infusion notes + live NEWS2 / qSOFA and 24h balance.
import { useState, useEffect, useCallback } from 'react';
import { calculateICUScores, toNum } from '../../../domain/icu';
import { fetchManualVitalsTrend, fetchIoRowsSince, insertIcuVitals } from '../../../services/supabase/icuRepo';

const VENT_MODES = ['Off', 'SIMV', 'VCV', 'PCV', 'CPAP', 'BiPAP'];

const Field = ({ label, unit, value, onChange, step }) => (
  <label className="block">
    <span className="text-[11px] font-bold text-gray-500 uppercase">
      {label}
      {unit ? ` (${unit})` : ''}
    </span>
    <input
      type="number"
      inputMode="decimal"
      step={step || 'any'}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-full border-2 rounded-lg px-3 py-3 text-xl font-bold mt-0.5 focus:border-blue-500 outline-none"
    />
  </label>
);

export function IcuQuickGrid({ bed, hospitalId, userName, last, onClose, onSaved }) {
  const [f, setF] = useState({
    hr: '', sbp: '', dbp: '', spo2: '', rr: '', temp: '', e: '4', v: '5', m: '6',
    vent: last?.vent_mode || 'Off', fio2: last?.fio2 ?? '', peep: last?.peep ?? '',
    intake: '', output: '', notes: '',
  });
  const [trend, setTrend] = useState([]);
  const [bal, setBal] = useState({ i: 0, o: 0 });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const set = (k) => (val) => setF((p) => ({ ...p, [k]: val }));

  const loadHist = useCallback(async () => {
    const since = new Date(Date.now() - 24 * 3600e3).toISOString();
    const [t, io] = await Promise.all([fetchManualVitalsTrend(bed.id, bed.patient_id), fetchIoRowsSince(bed.id, bed.patient_id, since)]);
    setTrend(t.data || []);
    const rows = io.data || [];
    setBal({
      i: rows.reduce((s, r) => s + (Number(r.intake_ml) || 0), 0),
      o: rows.reduce((s, r) => s + (Number(r.output_ml) || 0), 0),
    });
  }, [bed.id, bed.patient_id]);
  useEffect(() => {
    loadHist();
  }, [loadHist]);

  const gcsTotal = Number(f.e) + Number(f.v) + Number(f.m);
  const sc = calculateICUScores({ hr: f.hr, sbp: f.sbp, spo2: f.spo2, rr: f.rr, temp: f.temp, gcsTotal });
  const net = bal.i + (Number(f.intake) || 0) - (bal.o + (Number(f.output) || 0));

  const save = async () => {
    const hasAny = ['hr', 'sbp', 'dbp', 'spo2', 'rr', 'temp', 'intake', 'output'].some((k) => toNum(f[k]) !== null) || f.notes.trim();
    if (!hasAny) {
      setErr('Ochha ma ochhu ek vital athva I/O bharo.');
      return;
    }
    setSaving(true);
    setErr('');
    const { error } = await insertIcuVitals({
      hospital_id: hospitalId, bed_id: bed.id, patient_id: bed.patient_id, source: 'manual',
      hr: toNum(f.hr), sbp: toNum(f.sbp), dbp: toNum(f.dbp), spo2: toNum(f.spo2), rr: toNum(f.rr), temp: toNum(f.temp),
      gcs_e: Number(f.e), gcs_v: Number(f.v), gcs_m: Number(f.m),
      vent_mode: f.vent, fio2: toNum(f.fio2), peep: toNum(f.peep),
      intake_ml: toNum(f.intake), output_ml: toNum(f.output), infusion_notes: f.notes.trim() || null,
      news2: sc.news2, qsofa: sc.qsofa, recorded_by: userName || '',
    });
    setSaving(false);
    if (error) {
      setErr(error.message);
      return;
    }
    setF((p) => ({ ...p, hr: '', sbp: '', dbp: '', spo2: '', rr: '', temp: '', intake: '', output: '', notes: '' }));
    await loadHist();
    onSaved();
  };

  const sel = 'w-full border-2 rounded-lg px-2 py-3 text-lg font-bold mt-0.5 bg-white';
  const lbl = 'text-[11px] font-bold text-gray-500 uppercase';
  return (
    <div className="fixed inset-0 bg-black/70 z-[70] flex items-start justify-center p-2 overflow-y-auto">
      <div className="bg-white rounded-2xl w-full max-w-3xl my-4">
        <div className="p-4 border-b flex justify-between items-start sticky top-0 bg-white rounded-t-2xl z-10">
          <div>
            <h3 className="text-lg font-bold">{bed.bed_code} — Quick Vitals / I-O Grid</h3>
            <p className="text-xs text-gray-500">
              {bed.patients?.name} • {bed.patients?.age} • {bed.patients?.gender}
            </p>
          </div>
          <button onClick={onClose} className="text-gray-400 text-3xl leading-none">
            &times;
          </button>
        </div>

        <div className="p-4 space-y-4">
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            <Field label="HR" value={f.hr} onChange={set('hr')} />
            <Field label="SBP" value={f.sbp} onChange={set('sbp')} />
            <Field label="DBP" value={f.dbp} onChange={set('dbp')} />
            <Field label="SpO2" unit="%" value={f.spo2} onChange={set('spo2')} />
            <Field label="RR" value={f.rr} onChange={set('rr')} />
            <Field label="Temp" unit="°C" step="0.1" value={f.temp} onChange={set('temp')} />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <label>
              <span className={lbl}>GCS Eye</span>
              <select className={sel} value={f.e} onChange={(e) => set('e')(e.target.value)}>
                {[4, 3, 2, 1].map((x) => (<option key={x}>{x}</option>))}
              </select>
            </label>
            <label>
              <span className={lbl}>GCS Verbal</span>
              <select className={sel} value={f.v} onChange={(e) => set('v')(e.target.value)}>
                {[5, 4, 3, 2, 1].map((x) => (<option key={x}>{x}</option>))}
              </select>
            </label>
            <label>
              <span className={lbl}>GCS Motor</span>
              <select className={sel} value={f.m} onChange={(e) => set('m')(e.target.value)}>
                {[6, 5, 4, 3, 2, 1].map((x) => (<option key={x}>{x}</option>))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <label>
              <span className={lbl}>Vent Mode</span>
              <select className={sel} value={f.vent} onChange={(e) => set('vent')(e.target.value)}>
                {VENT_MODES.map((x) => (<option key={x}>{x}</option>))}
              </select>
            </label>
            <Field label="FiO2" unit="%" value={f.fio2} onChange={set('fio2')} />
            <Field label="PEEP" unit="cmH2O" value={f.peep} onChange={set('peep')} />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Field label="Intake" unit="mL" value={f.intake} onChange={set('intake')} />
            <Field label="Output" unit="mL" value={f.output} onChange={set('output')} />
          </div>
          <label className="block">
            <span className={lbl}>Infusion Notes</span>
            <input
              type="text"
              value={f.notes}
              onChange={(e) => set('notes')(e.target.value)}
              placeholder="e.g., Noradrenaline 6 mL/hr, Insulin 2 U/hr"
              className="w-full border-2 rounded-lg px-3 py-3 text-base mt-0.5"
            />
          </label>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
            <div className="bg-slate-900 text-amber-300 rounded-lg p-2">
              <p className="text-[10px] uppercase text-slate-400">NEWS2</p>
              <p className="text-2xl font-bold">{sc.news2}</p>
            </div>
            <div className="bg-slate-900 text-amber-300 rounded-lg p-2">
              <p className="text-[10px] uppercase text-slate-400">qSOFA</p>
              <p className="text-2xl font-bold">{sc.qsofa}/3</p>
            </div>
            <div className="bg-slate-900 text-purple-300 rounded-lg p-2">
              <p className="text-[10px] uppercase text-slate-400">GCS</p>
              <p className="text-2xl font-bold">{gcsTotal}</p>
            </div>
            <div className={`rounded-lg p-2 text-white ${net > 0 ? 'bg-blue-700' : 'bg-orange-600'}`}>
              <p className="text-[10px] uppercase opacity-80">24h Net Balance</p>
              <p className="text-2xl font-bold">
                {net > 0 ? '+' : ''}
                {net} mL
              </p>
              <p className="text-[10px] opacity-80">
                In {bal.i + (Number(f.intake) || 0)} − Out {bal.o + (Number(f.output) || 0)}
              </p>
            </div>
          </div>

          {err && <p className="text-sm text-red-600 font-semibold">{err}</p>}
          <button onClick={save} disabled={saving} className="w-full bg-blue-600 text-white py-4 rounded-xl text-lg font-bold disabled:opacity-50">
            {saving ? 'Saving...' : 'Save Reading'}
          </button>

          <div>
            <h4 className="text-xs font-bold text-gray-500 uppercase mb-1">Hourly Flowsheet (last 24h, manual)</h4>
            <div className="overflow-x-auto border rounded-lg">
              <table className="w-full text-xs min-w-[640px]">
                <thead className="bg-gray-100 text-left">
                  <tr>
                    {['Time', 'HR', 'BP', 'SpO2', 'RR', 'Temp', 'GCS', 'Vent', 'In', 'Out', 'Notes'].map((h) => (
                      <th key={h} className="p-1.5">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {trend.length === 0 ? (
                    <tr><td colSpan={11} className="p-3 text-center text-gray-400">Koi entry nathi.</td></tr>
                  ) : (
                    trend.map((r) => (
                      <tr key={r.id}>
                        <td className="p-1.5 whitespace-nowrap">{new Date(r.recorded_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</td>
                        <td className="p-1.5">{r.hr ?? '-'}</td>
                        <td className="p-1.5">{r.sbp ?? '-'}/{r.dbp ?? '-'}</td>
                        <td className="p-1.5">{r.spo2 ?? '-'}</td>
                        <td className="p-1.5">{r.rr ?? '-'}</td>
                        <td className="p-1.5">{r.temp ?? '-'}</td>
                        <td className="p-1.5">{r.gcs_e && r.gcs_v && r.gcs_m ? r.gcs_e + r.gcs_v + r.gcs_m : '-'}</td>
                        <td className="p-1.5">{r.vent_mode || '-'}</td>
                        <td className="p-1.5">{r.intake_ml ?? '-'}</td>
                        <td className="p-1.5">{r.output_ml ?? '-'}</td>
                        <td className="p-1.5">{r.infusion_notes || ''}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
