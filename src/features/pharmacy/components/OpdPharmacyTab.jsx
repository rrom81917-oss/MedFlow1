// features/pharmacy/components/OpdPharmacyTab.jsx - outpatient prescription queue.
import { CheckCircle2 } from 'lucide-react';
import { getOpdQueue } from '../../../domain/pharmacyQueue';
import { PrescriptionCard } from './PharmacyOrderCards';
import { SearchBar } from './SearchBar';

export function OpdPharmacyTab({ patients, rx, search, onSearch }) {
  const queue = getOpdQueue(patients, search, rx.getTreatingDoctor);
  return (
    <div className="space-y-4">
      <SearchBar value={search} onChange={onSearch} placeholder="Search by UHID, patient name or doctor..." />
      {queue.length === 0 ? (
        <div className="bg-white p-12 rounded-xl border border-dashed border-gray-300 text-center text-gray-500 flex flex-col items-center">
          <CheckCircle2 size={48} className="text-green-300 mb-4" />
          <h3 className="text-lg font-medium text-gray-800">Queue Clear</h3>
          <p className="text-sm mt-1">{search.trim() ? 'No matching prescriptions.' : 'No pending OPD prescriptions to dispense.'}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {queue.map(({ patient }) => (
            <PrescriptionCard key={patient.id} p={patient} rx={rx} />
          ))}
        </div>
      )}
    </div>
  );
}
