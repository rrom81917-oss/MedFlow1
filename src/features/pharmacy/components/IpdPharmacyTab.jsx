// features/pharmacy/components/IpdPharmacyTab.jsx - ward / bed wise inpatient drug requests + discharge take-home medicines.
import { CheckCircle2 } from 'lucide-react';
import { getIpdQueue } from '../../../domain/pharmacyQueue';
import { PrescriptionCard, RequestCard } from './PharmacyOrderCards';
import { SearchBar } from './SearchBar';

export function IpdPharmacyTab({ patients, rx, search, onSearch, urgentCount, onOpenUrgent }) {
  const queue = getIpdQueue(patients, search, rx.getTreatingDoctor);
  let lastWard = null;
  return (
    <div className="space-y-4">
      <SearchBar value={search} onChange={onSearch} placeholder="Search by UHID, patient name, ward or bed no..." />
      {urgentCount > 0 && (
        <button onClick={onOpenUrgent} className="w-full text-left text-sm font-semibold bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-2 hover:bg-red-100">
          🔴 {urgentCount} urgent request(s) are waiting in the Urgent tab
        </button>
      )}
      {queue.length === 0 ? (
        <div className="bg-white p-12 rounded-xl border border-dashed border-gray-300 text-center text-gray-500 flex flex-col items-center">
          <CheckCircle2 size={48} className="text-green-300 mb-4" />
          <h3 className="text-lg font-medium text-gray-800">Queue Clear</h3>
          <p className="text-sm mt-1">{search.trim() ? 'No matching IPD requests.' : 'No pending IPD medication orders.'}</p>
        </div>
      ) : (
        <div className="space-y-4">
          {queue.map((e) => {
            const ward = e.patient.ward || '';
            const showWard = ward !== lastWard;
            lastWard = ward;
            return (
              <div key={`${e.kind}-${e.patient.id}`} className="space-y-2">
                {showWard && <p className="text-xs font-bold text-red-700 uppercase tracking-wider pt-1">🛏 {ward || 'Ward not set'}</p>}
                {e.kind === 'requests' ? (
                  <RequestCard p={e.patient} requests={e.requests} rx={rx} />
                ) : (
                  <>
                    <p className="text-[11px] font-bold text-indigo-600 uppercase">Discharge / take-home medicines</p>
                    <PrescriptionCard p={e.patient} rx={rx} />
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
