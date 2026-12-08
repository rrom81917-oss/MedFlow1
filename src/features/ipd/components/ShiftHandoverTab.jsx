// features/ipd/components/ShiftHandoverTab.jsx
// Shift notes (Morning / Evening / Night), IV cannula & catheter status, and the Discharge Readiness Checklist.
import { useState } from 'react';
import { SHIFTS, currentShift, dischargeChecklist } from '../../../domain/ipdNursing';
import { showToast } from '../../../shared/ui';

const LINES = [
  { key: 'ivCannula', label: 'IV Cannula' },
  { key: 'catheter', label: 'Urinary Catheter' },
  { key: 'otherTube', label: 'Ryle\'s tube / Drain' },
];
const LINE_STATUS = ['Not present', 'In situ', 'Removed'];
const field = 'border rounded-lg px-2 py-1.5 text-sm bg-white';
const SHIFT_CLS = { Morning: 'bg-amber-100 text-amber-700', Evening: 'bg-orange-100 text-orange-700', Night: 'bg-indigo-100 text-indigo-700' };

function LineRow({ line, saved, onSave }) {
  const [d, setD] = useState({ status: saved?.status || 'Not present', site: saved?.site || '', date: saved?.date || '' });
  const dirty = d.status !== (saved?.status || 'Not present') || d.site !== (saved?.site || '') || d.date !== (saved?.date || '');
  return (
    <div className="border rounded-lg p-2 space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-gray-700">{line.label}</span>
        <select className={field} value={d.status} onChange={(e) => setD({ ...d, status: e.target.value })}>
          {LINE_STATUS.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      {d.status !== 'Not present' && (
        <div className="grid grid-cols-2 gap-2">
          <input className={field} placeholder="Site / size" value={d.site} onChange={(e) => setD({ ...d, site: e.target.value })} />
          <input className={field} type="date" aria-label={`${line.label} date`} value={d.date} onChange={(e) => setD({ ...d, date: e.target.value })} />
        </div>
      )}
      <div className="flex items-center justify-between">
        <span className="text-[10px] text-gray-400">{saved?.updatedAt ? `Updated ${new Date(saved.updatedAt).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}${saved.by ? ` • ${saved.by}` : ''}` : 'Not recorded'}</span>
        {dirty && (
          <button onClick={() => onSave(d)} className="text-[11px] font-bold px-2.5 py-1 rounded bg-blue-600 text-white">
            Save
          </button>
        )}
      </div>
    </div>
  );
}

export function ShiftHandoverTab({ patient, day, now, actions, onPrintFinal }) {
  const [shift, setShift] = useState(() => currentShift(now));
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const notes = [...(patient.wardNotes?.shiftNotes || [])].reverse();
  const lines = patient.wardNotes?.lines || {};
  const list = dischargeChecklist(patient, now);

  const addNote = async () => {
    if (!text.trim()) return showToast('Write the observation first.');
    setSaving(true);
    const ok = await actions.addShiftNote(patient, { shift, text, dayLabel: day?.label });
    setSaving(false);
    if (ok) setText('');
    return undefined;
  };

  const printFinal = () => {
    const pending = list.total - list.done;
    if (pending > 0 && !window.confirm(`Discharge checklist is incomplete (${pending} pending). Print the case paper anyway?`)) return;
    onPrintFinal();
  };

  return (
    <div className="grid lg:grid-cols-3 gap-3 h-full min-h-0">
      <section className="flex flex-col min-h-0 border rounded-xl p-3 bg-white">
        <h5 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">📝 Shift Notes</h5>
        <div className="flex gap-1.5 mb-2">
          {SHIFTS.map((s) => (
            <button key={s} onClick={() => setShift(s)} className={`flex-1 py-1 rounded-lg text-xs font-semibold border ${shift === s ? 'bg-gray-800 text-white border-gray-800' : 'bg-white text-gray-600'}`}>
              {s}
            </button>
          ))}
        </div>
        <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="Nursing observations, handover points..." className={`${field} w-full resize-none`} />
        <button disabled={saving} onClick={addNote} className="mt-2 bg-red-600 text-white py-1.5 rounded-lg text-sm font-medium hover:bg-red-700 disabled:opacity-60">
          + Add {shift} Note
        </button>
        <ul className="flex-1 min-h-0 overflow-auto mt-2 space-y-1.5">
          {notes.length === 0 && <li className="text-sm text-gray-400 italic">No shift notes yet.</li>}
          {notes.map((n) => (
            <li key={n.id} className="border rounded-lg p-2 bg-gray-50">
              <div className="flex items-center justify-between">
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${SHIFT_CLS[n.shift] || ''}`}>{n.shift}</span>
                <span className="text-[10px] text-gray-400">{new Date(n.at).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} • {n.by}</span>
              </div>
              <p className="text-sm text-gray-700 mt-1 whitespace-pre-wrap">{n.text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col min-h-0 border rounded-xl p-3 bg-white">
        <h5 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">🩹 IV Cannula / Catheter Status</h5>
        <div className="space-y-2 overflow-auto min-h-0">
          {LINES.map((l) => (
            <LineRow key={`${l.key}-${lines[l.key]?.updatedAt || ''}`} line={l} saved={lines[l.key]} onSave={(d) => actions.saveLine(patient, l.key, d)} />
          ))}
        </div>
      </section>

      <section className="flex flex-col min-h-0 border rounded-xl p-3 bg-white">
        <div className="flex items-center justify-between mb-2">
          <h5 className="text-xs font-bold text-gray-500 uppercase tracking-wider">✅ Discharge Readiness</h5>
          <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${list.done === list.total ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>
            {list.done} / {list.total}
          </span>
        </div>
        <ul className="flex-1 min-h-0 overflow-auto space-y-1">
          {list.items.map((i) => (
            <li key={i.key}>
              <label className={`flex items-start gap-2 text-sm px-2 py-1.5 rounded-lg ${i.done ? 'bg-green-50' : 'bg-gray-50'} ${i.auto ? '' : 'cursor-pointer'}`}>
                <input
                  type="checkbox"
                  className="mt-0.5 w-4 h-4"
                  checked={i.done}
                  disabled={!!i.auto}
                  onChange={(e) => actions.setDischargeItem(patient, i.key, e.target.checked)}
                />
                <span className={i.done ? 'text-gray-500' : 'text-gray-800'}>
                  {i.label}
                  {i.auto && <span className="ml-1 text-[9px] font-bold text-indigo-500">AUTO</span>}
                </span>
              </label>
            </li>
          ))}
        </ul>
        <button onClick={printFinal} className={`mt-2 py-2 rounded-lg text-sm font-semibold text-white ${list.done === list.total ? 'bg-green-600 hover:bg-green-700' : 'bg-blue-600 hover:bg-blue-700'}`}>
          🖨️ Print Final Case Paper
        </button>
      </section>
    </div>
  );
}
