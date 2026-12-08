// features/pharmacy/components/UrgentPharmacyTab.jsx - STAT ward requests and emergency prescriptions, one-click dispense.
import { CheckCircle2 } from 'lucide-react';
import { getUrgentQueue } from '../../../domain/pharmacyQueue';
import { PrescriptionCard, RequestCard } from './PharmacyOrderCards';
import { SearchBar } from './SearchBar';

export function UrgentPharmacyTab({ patients, rx, search, onSearch }) {
  const queue = getUrgentQueue(patients, search, rx.getTreatingDoctor);
  return (
    <div className="space-y-4">
      <SearchBar value={search} onChange={onSearch} placeholder="Search by UHID, patient name, ward or bed..." />
      {queue.length === 0 ? (
        <div className="bg-white p-12 rounded-xl border border-dashed border-gray-300 text-center text-gray-500 flex flex-col items-center">
          <CheckCircle2 size={48} className="text-green-300 mb-4" />
          <h3 className="text-lg font-medium text-gray-800">No urgent requests</h3>
          <p className="text-sm mt-1">{search.trim() ? 'No matching urgent requests.' : 'STAT and emergency medication requests will appear here.'}</p>
        </div>
      ) : (
        <div className="space-y-4">
          {queue.map((e) =>
            e.kind === 'requests' ? (
              <RequestCard key={`r-${e.patient.id}`} p={e.patient} requests={e.requests} rx={rx} urgent />
            ) : (
              <PrescriptionCard key={`p-${e.patient.id}`} p={e.patient} rx={rx} urgent />
            )
          )}
        </div>
      )}
    </div>
  );
}
