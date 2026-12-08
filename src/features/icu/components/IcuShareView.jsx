// features/icu/components/IcuShareView.jsx
// Public, read-only tele-ICU page (?icu_share=token). No login: the token is checked server-side by the icu_share_snapshot RPC.
import { useState, useEffect, useCallback } from 'react';
import { evaluateIcu } from '../../../domain/icu';
import { fetchIcuShareSnapshot } from '../../../services/supabase/icuRepo';
import { Telemetry, LEVEL_CLS } from './IcuTelemetry';

const Shell = ({ children }) => (
  <div className="min-h-screen bg-slate-950 text-white p-4 font-sans">
    <div className="max-w-3xl mx-auto space-y-4">{children}</div>
  </div>
);

export function IcuShareView({ token }) {
  const [d, setD] = useState(null);
  const [state, setState] = useState('loading'); // loading | ok | invalid | expired
  const [updated, setUpdated] = useState(null);

  const load = useCallback(async () => {
    const { data, error } = await fetchIcuShareSnapshot(token);
    if (error) {
      setState('invalid');
      return;
    }
    if (!data?.valid) {
      setState(data?.reason === 'expired' ? 'expired' : 'invalid');
      return;
    }
    setD(data);
    setState('ok');
    setUpdated(new Date());
  }, [token]);

  useEffect(() => {
    load();
    const t = setInterval(() => {
      if (state !== 'expired' && state !== 'invalid') load();
    }, 10000);
    return () => clearInterval(t);
  }, [load, state]);

  if (state === 'loading') return <Shell><p className="text-slate-400">Loading...</p></Shell>;
  if (state === 'expired') return <Shell><p className="text-amber-300 font-semibold">Aa link ni 24 kalak ni miyad puri thai gai che. Hospital pase navi link mango.</p></Shell>;
  if (state === 'invalid') return <Shell><p className="text-red-300 font-semibold">Aa link khoti che.</p></Shell>;

  const v = d.latest;
  const ev = evaluateIcu(v);
  const net = Number(d.intake_24h) - Number(d.output_24h);
  return (
    <Shell>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs text-slate-400">{d.hospital} • Tele-ICU Live (read-only)</p>
          <h1 className="text-2xl font-bold">
            {d.bed_code} — {d.patient?.name}{' '}
            <span className="text-base text-slate-300">({d.patient?.age}, {d.patient?.gender})</span>
          </h1>
          {(d.patient?.diagnoses || []).length > 0 && <p className="text-sm text-indigo-300">{d.patient.diagnoses.join(', ')}</p>}
        </div>
        <span className={`text-sm font-bold px-3 py-1 rounded-full ${LEVEL_CLS[ev.level]}`}>{ev.level}</span>
      </div>
      {ev.reasons.length > 0 && <p className="bg-red-700 rounded-lg p-2 text-sm font-semibold">{ev.reasons.join(' • ')}</p>}
      {v ? <Telemetry v={v} big /> : <p className="text-slate-400">Haju koi reading nathi.</p>}
      <div className={`rounded-lg p-3 ${net > 0 ? 'bg-blue-800' : 'bg-orange-700'}`}>
        <p className="text-xs uppercase opacity-80">24h Fluid Balance</p>
        <p className="text-3xl font-bold">
          {net > 0 ? '+' : ''}
          {net} mL
        </p>
        <p className="text-xs opacity-80">Intake {d.intake_24h} − Output {d.output_24h}</p>
      </div>
      <div>
        <h2 className="text-xs font-bold text-slate-400 uppercase mb-1">Hourly Flowsheet</h2>
        <div className="overflow-x-auto border border-slate-700 rounded-lg">
          <table className="w-full text-xs min-w-[640px]">
            <thead className="bg-slate-800 text-left">
              <tr>
                {['Time', 'HR', 'BP', 'SpO2', 'RR', 'Temp', 'GCS', 'Vent', 'In', 'Out', 'Notes'].map((h) => (
                  <th key={h} className="p-1.5">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {(d.history || []).length === 0 ? (
                <tr><td colSpan={11} className="p-3 text-center text-slate-500">Koi manual entry nathi.</td></tr>
              ) : (
                d.history.map((r) => (
                  <tr key={r.id}>
                    <td className="p-1.5 whitespace-nowrap">{new Date(r.recorded_at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</td>
                    <td className="p-1.5">{r.hr ?? '-'}</td>
                    <td className="p-1.5">{r.sbp ?? '-'}/{r.dbp ?? '-'}</td>
                    <td className="p-1.5">{r.spo2 ?? '-'}</td>
                    <td className="p-1.5">{r.rr ?? '-'}</td>
                    <td className="p-1.5">{r.temp ?? '-'}</td>
                    <td className="p-1.5">{r.gcs_e && r.gcs_v && r.gcs_m ? r.gcs_e + r.gcs_v + r.gcs_m : '-'}</td>
                    <td className="p-1.5">{r.vent_mode || '-'}{r.fio2 ? ` ${r.fio2}%` : ''}{r.peep ? ` P${r.peep}` : ''}</td>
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
      <p className="text-[11px] text-slate-500">
        Auto-refresh darek 10 second • Updated {updated?.toLocaleTimeString('en-IN')} • Link expires {new Date(d.expires_at).toLocaleString('en-IN')}
      </p>
    </Shell>
  );
}
