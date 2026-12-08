// features/ipd/components/VitalsIoTab.jsx
// Timestamped BP / Pulse / Temp / SpO2 / RBS with automatic abnormal highlighting, plus Intake / Output totals.
import { useState } from 'react';
import { IO_KINDS, flagVital, ioTotals } from '../../../domain/ipdNursing';
import { showToast } from '../../../shared/ui';

const FLAG_CLS = { red: 'bg-red-100 text-red-700 font-bold rounded px-1.5', amber: 'bg-amber-100 text-amber-700 font-semibold rounded px-1.5', '': '' };
const input = 'border rounded-lg px-2 py-1.5 text-sm w-full focus:ring-2 focus:ring-red-400 outline-none';
const EMPTY = { time: '', bp: '', pulse: '', temp: '', spo2: '', rbs: '' };

const Cell = ({ kind, value }) => (
  <td className="py-1.5 px-2">
    {value ? <span className={FLAG_CLS[flagVital(kind, value)]}>{value}</span> : <span className="text-gray-300">—</span>}
  </td>
);

export function VitalsIoTab({ patient, day, actions }) {
  const [v, setV] = useState(EMPTY);
  const [io, setIo] = useState({ type: 'intake', kind: 'IV Fluid', ml: '' });
  const [saving, setSaving] = useState(false);

  if (!day) return <p className="text-sm text-gray-400 italic p-4">No day-wise orders yet from the IPD Doctor, so vitals cannot be filed against a day.</p>;

  const totals = ioTotals(day);
  const readings = [...(day.vitalsLog || [])].reverse();
  const set = (k) => (e) => setV((prev) => ({ ...prev, [k]: e.target.value }));

  const addReading = async () => {
    if (!v.bp.trim() && !v.pulse.trim() && !v.temp.trim() && !v.spo2.trim() && !v.rbs.trim()) {
      showToast('Enter at least one value (BP, Pulse, Temp, SpO2 or RBS).');
      return;
    }
    setSaving(true);
    const ok = await actions.addVitals(patient, day.id, v);
    setSaving(false);
    if (ok) setV(EMPTY);
  };

  const addIo = async () => {
    const ml = Number(io.ml);
    if (!ml || ml <= 0) {
      showToast('Enter the amount in ml.');
      return;
    }
    if (await actions.addIo(patient, day.id, io)) setIo((p) => ({ ...p, ml: '' }));
  };

  return (
    <div className="grid lg:grid-cols-2 gap-4 h-full min-h-0">
      {/* ---- vitals ---- */}
      <section className="flex flex-col min-h-0 space-y-2">
        <h5 className="text-xs font-bold text-gray-500 uppercase tracking-wider">Record Vitals — {day.label}</h5>
        <div className="grid grid-cols-3 gap-2">
          <input className={input} placeholder="Time (blank = now)" value={v.time} onChange={set('time')} />
          <input className={input} placeholder="BP (120/80)" value={v.bp} onChange={set('bp')} />
          <input className={input} placeholder="Pulse (78)" inputMode="numeric" value={v.pulse} onChange={set('pulse')} />
          <input className={input} placeholder="Temp °F (98.6)" inputMode="decimal" value={v.temp} onChange={set('temp')} />
          <input className={input} placeholder="SpO2 % (98)" inputMode="numeric" value={v.spo2} onChange={set('spo2')} />
          <input className={input} placeholder="RBS mg/dL" inputMode="numeric" value={v.rbs} onChange={set('rbs')} />
        </div>
        <button onClick={addReading} disabled={saving} className="bg-red-600 text-white px-3 py-2 rounded-lg text-sm font-medium hover:bg-red-700 disabled:opacity-60">
          + Add Reading
        </button>

        <div className="flex-1 min-h-0 overflow-auto border rounded-lg">
          {readings.length === 0 ? (
            <p className="text-sm text-gray-400 italic p-3">No readings recorded yet.</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-gray-100 text-[10px] uppercase text-gray-500">
                <tr className="text-left">
                  <th className="py-1.5 px-2">Time</th>
                  <th className="px-2">BP</th>
                  <th className="px-2">Pulse</th>
                  <th className="px-2">Temp</th>
                  <th className="px-2">SpO2</th>
                  <th className="px-2">RBS</th>
                </tr>
              </thead>
              <tbody>
                {readings.map((r) => (
                  <tr key={r.id} className="border-t">
                    <td className="py-1.5 px-2 font-bold text-red-600 whitespace-nowrap" title={r.by ? `by ${r.by}` : ''}>{r.time}</td>
                    <Cell kind="bp" value={r.bp} />
                    <Cell kind="pulse" value={r.pulse} />
                    <Cell kind="temp" value={r.temp} />
                    <Cell kind="spo2" value={r.spo2} />
                    <Cell kind="rbs" value={r.rbs} />
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <p className="text-[10px] text-gray-400">
          <span className="bg-amber-100 text-amber-700 rounded px-1">amber</span> watch · <span className="bg-red-100 text-red-700 rounded px-1">red</span> abnormal (SpO2 &lt; 94 / Temp &gt; 100°F / BP out of range)
        </p>
      </section>

      {/* ---- intake / output ---- */}
      <section className="flex flex-col min-h-0 space-y-2">
        <h5 className="text-xs font-bold text-gray-500 uppercase tracking-wider">Intake / Output — {day.label}</h5>
        <div className="grid grid-cols-5 gap-2 text-center">
          {[
            ['IV Fluids', totals.ivFluid, 'bg-blue-50 text-blue-700'],
            ['Urine', totals.urine, 'bg-yellow-50 text-yellow-700'],
            ['Total In', totals.intake, 'bg-sky-50 text-sky-700'],
            ['Total Out', totals.output, 'bg-orange-50 text-orange-700'],
            ['Balance', totals.balance, totals.balance < 0 ? 'bg-amber-100 text-amber-800' : 'bg-green-50 text-green-700'],
          ].map(([label, val, cls]) => (
            <div key={label} className={`rounded-lg p-2 ${cls}`}>
              <p className="text-[9px] font-bold uppercase">{label}</p>
              <p className="text-sm font-extrabold">
                {label === 'Balance' && val > 0 ? '+' : ''}
                {val}
                <span className="text-[9px] font-medium"> ml</span>
              </p>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-4 gap-2">
          <select className={input} value={io.type} onChange={(e) => setIo({ type: e.target.value, kind: IO_KINDS[e.target.value][0], ml: io.ml })}>
            <option value="intake">Intake</option>
            <option value="output">Output</option>
          </select>
          <select className={input} value={io.kind} onChange={(e) => setIo({ ...io, kind: e.target.value })}>
            {IO_KINDS[io.type].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
          <input className={input} placeholder="ml" inputMode="numeric" value={io.ml} onChange={(e) => setIo({ ...io, ml: e.target.value.replace(/\D/g, '') })} />
          <button onClick={addIo} className="bg-slate-800 text-white rounded-lg text-sm font-medium hover:bg-slate-900">
            + Add
          </button>
        </div>
        <ul className="flex-1 min-h-0 overflow-auto border rounded-lg divide-y text-sm">
          {(day.ioLog || []).length === 0 && <li className="p-3 text-gray-400 italic">No intake / output recorded yet.</li>}
          {[...(day.ioLog || [])].reverse().map((e) => (
            <li key={e.id} className="flex items-center justify-between px-3 py-1.5">
              <span>
                <span className="text-xs text-gray-400 mr-2">{e.time}</span>
                <span className={e.type === 'intake' ? 'text-sky-700 font-semibold' : 'text-orange-700 font-semibold'}>{e.type === 'intake' ? '⬇ In' : '⬆ Out'}</span> {e.kind}
              </span>
              <span className="flex items-center gap-2">
                <b>{e.ml} ml</b>
                <button onClick={() => actions.removeIo(patient, day.id, e.id)} className="text-gray-300 hover:text-red-500" aria-label="Remove entry">
                  ×
                </button>
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
