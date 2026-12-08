// features/ipd/components/WardAlertStrip.jsx
// Compact live strip: bed occupancy, due medications, samples waiting for collection, pharmacy / lab updates.
import { useState } from 'react';

const chip = 'flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap';

export function WardAlertStrip({ occupancy, due, samples, unseen, onOpen, onMarkSeen }) {
  const [open, setOpen] = useState(false);
  const full = occupancy.capacity > 0 && occupancy.occupied >= occupancy.capacity;
  return (
    <div className="bg-white border rounded-xl shadow-sm px-3 py-2 flex flex-wrap items-center gap-2 relative">
      <span className={`${chip} ${full ? 'bg-red-50 border-red-200 text-red-700' : 'bg-slate-50 border-slate-200 text-slate-700'}`}>
        🛏 Occupied: {occupancy.occupied} / {occupancy.capacity || '—'} Beds
      </span>

      <button
        type="button"
        disabled={due.patients.length === 0}
        onClick={() => onOpen(due.patients[0], 'mar')}
        className={`${chip} ${due.overdue > 0 ? 'bg-red-50 border-red-200 text-red-700' : due.due > 0 ? 'bg-amber-50 border-amber-200 text-amber-700' : 'bg-slate-50 border-slate-200 text-slate-500'}`}
        title="Patients with overdue or upcoming scheduled doses"
      >
        💊 Due meds: {due.patients.length} pt{due.patients.length === 1 ? '' : 's'}
        {due.overdue > 0 && <span className="px-1.5 rounded-full bg-red-600 text-white text-[10px]">{due.overdue} overdue</span>}
        {due.due > 0 && <span className="px-1.5 rounded-full bg-amber-500 text-white text-[10px]">{due.due} due soon</span>}
      </button>

      <button
        type="button"
        disabled={samples.patients.length === 0}
        onClick={() => onOpen(samples.patients[0], 'lab')}
        className={`${chip} ${samples.tests > 0 ? 'bg-indigo-50 border-indigo-200 text-indigo-700' : 'bg-slate-50 border-slate-200 text-slate-500'}`}
        title="Doctor-ordered tests waiting for sample collection"
      >
        🧪 Samples to collect: {samples.tests}
      </button>

      <div className="relative ml-auto">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className={`${chip} ${unseen.length > 0 ? 'bg-green-50 border-green-300 text-green-700' : 'bg-slate-50 border-slate-200 text-slate-500'}`}
        >
          🔔 Pharmacy / Lab updates
          {unseen.length > 0 && <span className="px-1.5 rounded-full bg-green-600 text-white text-[10px]">{unseen.length} new</span>}
        </button>
        {open && (
          <div className="absolute right-0 mt-2 w-80 max-h-72 overflow-y-auto bg-white border rounded-xl shadow-lg p-2 z-30 space-y-1">
            {unseen.length === 0 && <p className="text-xs text-gray-500 p-2">No new updates.</p>}
            {unseen.map((u) => (
              <button
                key={u.key}
                onClick={() => {
                  onOpen(u.patient, u.type === 'drug' ? 'lab' : 'lab');
                  onMarkSeen([u.key]);
                  setOpen(false);
                }}
                className="w-full text-left text-xs border rounded-lg px-2.5 py-2 hover:bg-gray-50"
              >
                <b>{u.patient.name}</b> <span className="text-gray-400">• {u.patient.bedNo || 'no bed'}</span>
                <span className="block text-gray-600">{u.type === 'drug' ? '💊 ' : '🧪 '}{u.text}</span>
              </button>
            ))}
            {unseen.length > 0 && (
              <button
                onClick={() => {
                  onMarkSeen();
                  setOpen(false);
                }}
                className="w-full text-xs font-semibold text-indigo-600 py-1.5"
              >
                Mark all as seen
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
