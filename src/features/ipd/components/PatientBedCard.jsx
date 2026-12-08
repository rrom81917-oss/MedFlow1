// features/ipd/components/PatientBedCard.jsx
// One row of the bed-first queue: big bed badge, patient line, doctor, diagnosis, ADMITTED, Print Case Paper.
import { bedLabel } from '../../../domain/ipdNursing';
import { formatAgeSex } from '../../../domain/labQueue';

export function PatientBedCard({ p, doctor, selected, flags, printed, onSelect, onPrint }) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onSelect()}
      className={`w-full text-left bg-white border rounded-xl p-2.5 flex gap-3 cursor-pointer transition-colors ${selected ? 'border-red-400 ring-2 ring-red-200 bg-red-50/40' : 'hover:border-red-200'}`}
    >
      <div className={`shrink-0 w-16 rounded-lg flex flex-col items-center justify-center font-extrabold text-sm leading-tight ${selected ? 'bg-red-600 text-white' : 'bg-slate-800 text-white'}`}>
        <span className="text-[9px] font-semibold opacity-70">BED</span>
        <span>{bedLabel(p.bedNo).replace(/^Bed-?/i, '') || '—'}</span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="sr-only">{bedLabel(p.bedNo)}</span>
          <h4 className="font-bold text-gray-900 truncate">{p.name}</h4>
          <span className="text-xs text-gray-500">{formatAgeSex(p)}</span>
          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-red-100 text-red-700 border border-red-200">ADMITTED</span>
        </div>
        <p className="text-[11px] font-mono text-gray-500">{p.uhid}</p>
        <p className="text-[11px] text-gray-600 truncate">👨‍⚕️ {doctor}</p>
        <p className="text-[11px] text-indigo-700 font-medium truncate">{(p.diagnoses || []).join(', ') || 'Diagnosis not recorded'}</p>
        <div className="flex items-center justify-between gap-2 mt-1">
          <div className="flex gap-1 flex-wrap">
            {flags.overdue > 0 && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-600 text-white">💊 {flags.overdue} overdue</span>}
            {flags.overdue === 0 && flags.due > 0 && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500 text-white">💊 {flags.due} due</span>}
            {flags.samples > 0 && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-600 text-white">🧪 {flags.samples}</span>}
            {flags.updates > 0 && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-green-600 text-white">🔔 {flags.updates}</span>}
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onPrint();
            }}
            className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg text-white ${printed ? 'bg-green-600 hover:bg-green-700' : 'bg-blue-600 hover:bg-blue-700'}`}
          >
            🖨️ {printed ? 'Re-print Case Paper' : 'Print Case Paper'}
          </button>
        </div>
      </div>
    </div>
  );
}
