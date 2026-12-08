// features/ipd/components/IpdDeliveryNote.jsx
// Split out of IpdPatientDetails.jsx (refactor: smaller files). Same JSX, same hooks; renders nothing unless its condition holds.
import { useConsultation } from '../../doctor';
import { getNoteType } from '../../../domain/patientAccess';

export function IpdDeliveryNote({ p }) {
  const { setNoteType } = useConsultation();

  return (
    <>
      {(p.department === 'OBG & Gynec' || p.department === 'General Surgery') && (
        <div className="mt-4 border-t pt-4">
          <h5 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Special Note for Discharge Summary</h5>
          <div className="flex flex-wrap gap-2">
            {[
              ['none', 'No special note'],
              ['delivery', 'Delivery & Newborn Note'],
              ['procedure', 'Procedure / Surgery Note'],
            ].map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setNoteType(p, val)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${getNoteType(p) === val ? 'bg-pink-600 text-white border-pink-600' : 'bg-white text-gray-600 border-gray-300 hover:border-pink-300'}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
