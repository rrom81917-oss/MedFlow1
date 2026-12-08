// features/doctor/components/QueueRow.jsx
// One waiting patient: "Kiran Patel (32/F)" on the left, [ Rx ] on the right. The whole row is clickable too.
import { ageSexLabel } from '../../../domain/doctorQueue';

export function QueueRow({ patient: p, onOpen, sub = null, highlight = false }) {
  return (
    <div
      onClick={onOpen}
      className={`bg-white rounded-xl border shadow-sm px-4 py-3 flex items-center justify-between gap-3 cursor-pointer hover:border-indigo-300 ${highlight ? 'border-red-300' : ''}`}
    >
      <div className="min-w-0">
        <p className="text-sm text-gray-900 flex items-center gap-2 flex-wrap">
          <span className="font-semibold">{p.name}</span>
          <span className="text-gray-500">({ageSexLabel(p)})</span>
          {p.triage === 'RED' && <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" title="Triage RED" />}
          {p.visitType === 'Emergency' && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-100 text-red-700">EMERGENCY</span>}
          {p.labStatus === 'Completed' && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-green-100 text-green-700">Lab report ready</span>}
        </p>
        <p className="text-[11px] text-gray-500 mt-0.5">
          UHID: {p.uhid}
          {p.department ? ` • ${p.department}` : ''}
        </p>
        {sub && <div className="mt-1">{sub}</div>}
      </div>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onOpen();
        }}
        className="shrink-0 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold px-5 py-2 rounded-lg"
      >
        [ Rx ]
      </button>
    </div>
  );
}
