// features/icu/components/IcuTelemetry.jsx
// Shared by the bed card and the public tele-ICU view: monitor-style readout of the latest vitals + small helpers.
import { evaluateIcu, toNum } from '../../../domain/icu';

export const LEVEL_CLS = {
  Critical: 'bg-red-600 text-white animate-pulse',
  Watch: 'bg-amber-500 text-black',
  Stable: 'bg-emerald-600 text-white',
  Empty: 'bg-slate-600 text-slate-100',
};

export const ago = (t) => {
  if (!t) return '';
  const s = Math.max(0, Math.round((Date.now() - new Date(t).getTime()) / 1000));
  if (s < 90) return `${s}s ago`;
  const m = Math.round(s / 60);
  return m < 90 ? `${m}m ago` : `${Math.round(m / 60)}h ago`;
};

export const copyText = async (t) => {
  try {
    await navigator.clipboard.writeText(t);
    return true;
  } catch {
    window.prompt('Copy karo:', t);
    return false;
  }
};

export function Telemetry({ v, big }) {
  const ev = evaluateIcu(v);
  const sz = big ? 'text-5xl' : 'text-3xl';
  const dash = (x) => (toNum(x) === null ? '--' : x);
  const map = v && toNum(v.sbp) !== null && toNum(v.dbp) !== null ? Math.round((Number(v.sbp) + 2 * Number(v.dbp)) / 3) : null;
  const cell = (label, color, val, sub) => (
    <div className="bg-black/40 rounded-lg p-2">
      <p className="text-[10px] font-bold text-slate-400 uppercase">{label}</p>
      <p className={`${sz} font-bold leading-tight ${color}`}>{val}</p>
      {sub && <p className="text-[10px] text-slate-400">{sub}</p>}
    </div>
  );
  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        {cell('HR', 'text-green-400', dash(v?.hr), 'bpm')}
        {cell('SpO2', 'text-cyan-300', toNum(v?.spo2) === null ? '--' : `${v.spo2}%`)}
        {cell('BP', 'text-white', toNum(v?.sbp) === null ? '--' : `${v.sbp}/${dash(v.dbp)}`, map !== null ? `MAP ${map}` : 'mmHg')}
        {cell('RR', 'text-yellow-300', dash(v?.rr), '/min')}
        {cell('Temp', 'text-rose-300', toNum(v?.temp) === null ? '--' : v.temp, '°C')}
        {cell('GCS', 'text-purple-300', ev.gcsTotal ?? '--', ev.gcsTotal ? `E${v.gcs_e} V${v.gcs_v} M${v.gcs_m}` : 'E+V+M')}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-slate-700 text-slate-100">
          Vent: {v?.vent_mode || '--'}
          {toNum(v?.fio2) !== null ? ` • FiO2 ${v.fio2}%` : ''}
          {toNum(v?.peep) !== null ? ` • PEEP ${v.peep}` : ''}
        </span>
        {v &&
          (v.source === 'pi_bridge' ? (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-900 text-emerald-300 border border-emerald-500">● LIVE PI-BRIDGE</span>
          ) : (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-700 text-slate-300 border border-slate-500">MANUAL GRID</span>
          ))}
        {v && <span className="text-[10px] text-slate-400">{ago(v.recorded_at)}</span>}
        {ev.news2 !== null && (
          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-700 text-amber-300">
            NEWS2 {ev.news2} • qSOFA {ev.qsofa}/3
          </span>
        )}
      </div>
    </>
  );
}
