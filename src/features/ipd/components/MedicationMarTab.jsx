// features/ipd/components/MedicationMarTab.jsx
// Medication Administration Record: each prescription becomes explicit slots (Morning 8 AM / Afternoon 2 PM / Night 8 PM).
// Mark Given stores the exact time and the nurse / ward on the medicine, saved to Supabase.
import { useState } from 'react';
import { MAR_SLOTS, STAT_SLOT, medSlots, slotInfo, slotState } from '../../../domain/ipdNursing';

const STATE_BTN = {
  overdue: 'bg-red-600 hover:bg-red-700 text-white',
  due: 'bg-amber-500 hover:bg-amber-600 text-white',
  later: 'bg-white hover:bg-gray-50 text-gray-600 border',
};

export function MedicationMarTab({ patient, day, now, actions }) {
  const [busy, setBusy] = useState({});
  if (!day) return <p className="text-sm text-gray-400 italic p-4">No day-wise orders yet from the IPD Doctor.</p>;
  const meds = day.meds || [];
  if (meds.length === 0) return <p className="text-sm text-gray-400 italic p-4">No medications ordered by the doctor for {day.label}.</p>;

  const hasStat = meds.some((m) => medSlots(m).some((s) => s.slot === 'stat'));
  const columns = hasStat ? [...MAR_SLOTS, STAT_SLOT] : MAR_SLOTS;
  const all = meds.flatMap((m) => medSlots(m));
  const givenCount = all.filter((s) => s.given).length;

  const run = async (key, fn) => {
    setBusy((b) => ({ ...b, [key]: true }));
    try {
      await fn();
    } finally {
      setBusy((b) => {
        const n = { ...b };
        delete n[key];
        return n;
      });
    }
  };

  return (
    <div className="h-full min-h-0 flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <h5 className="text-xs font-bold text-gray-500 uppercase tracking-wider">Medication Administration — {day.label}</h5>
        <span className="text-xs font-semibold text-gray-600">
          Given {givenCount} / {all.length} doses
        </span>
      </div>
      <div className="flex-1 min-h-0 overflow-auto border rounded-lg">
        <table className="w-full text-sm min-w-[640px]">
          <thead className="sticky top-0 bg-gray-100 text-[10px] uppercase text-gray-500">
            <tr className="text-left">
              <th className="py-2 px-3">Medicine</th>
              {columns.map((c) => (
                <th key={c.id} className="px-2 text-center">
                  {c.label} <span className="font-normal">{c.time}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {meds.map((m) => {
              const slots = medSlots(m);
              return (
                <tr key={m.id} className="border-t align-middle">
                  <td className="py-2 px-3">
                    <p className="font-semibold text-gray-800">{m.name}</p>
                    <p className="text-[11px] text-gray-500">
                      {m.dosage}, {m.duration}
                    </p>
                  </td>
                  {columns.map((c) => {
                    const s = slots.find((x) => x.slot === c.id);
                    if (!s) return <td key={c.id} className="px-2 text-center text-gray-300">—</td>;
                    const key = `${m.id}-${c.id}`;
                    if (s.given) {
                      return (
                        <td key={c.id} className="px-2 text-center">
                          <div className="inline-flex flex-col items-center bg-green-50 border border-green-200 rounded-lg px-2 py-1">
                            <span className="text-[11px] font-bold text-green-700">✓ Given {s.admin?.time || (s.legacy ? '(earlier)' : '')}</span>
                            {s.admin?.by && <span className="text-[9px] text-green-600">{s.admin.by}{s.admin.ward ? ` • ${s.admin.ward}` : ''}</span>}
                            <button disabled={busy[key]} onClick={() => run(key, () => actions.undoGiven(patient, day.id, m.id, c.id))} className="text-[9px] text-gray-400 hover:text-red-500 underline">
                              undo
                            </button>
                          </div>
                        </td>
                      );
                    }
                    const st = slotState(c.id, false, now);
                    return (
                      <td key={c.id} className="px-2 text-center">
                        <button
                          disabled={busy[key]}
                          onClick={() => run(key, () => actions.markGiven(patient, day.id, m.id, c.id))}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-60 ${STATE_BTN[st]}`}
                          title={`${slotInfo(c.id).label} ${slotInfo(c.id).time}`}
                        >
                          Mark Given
                        </button>
                        {st === 'overdue' && <span className="block text-[9px] font-bold text-red-600">overdue</span>}
                        {st === 'due' && <span className="block text-[9px] font-bold text-amber-600">due now</span>}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {(day.advice || []).length > 0 && (
        <p className="text-[11px] text-gray-500 truncate" title={day.advice.map((a) => a.text).join('; ')}>
          <b>Doctor's advice:</b> {day.advice.map((a) => a.text).join('; ')}
        </p>
      )}
    </div>
  );
}
