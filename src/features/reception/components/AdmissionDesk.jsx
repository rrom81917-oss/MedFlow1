// features/reception/components/AdmissionDesk.jsx
// Split out of ReceptionPage.jsx (refactor: smaller files). Same JSX, same hooks; renders nothing unless its condition holds.
import { useReception } from '../state/ReceptionProvider';
import { Search, BedDouble } from 'lucide-react';
import { matchesSearch } from '../../../domain/patientAccess';
import { VoiceField } from '../../../shared/ui';
import { PmjayClaimsList, usePmjay } from '../../pmjay';

export function AdmissionDesk() {
  const {
    admissionSearch,
    getTreatingDoctor,
    openWardModalForAdmission,
    patients,
    receptionSubTab,
    renderAdmissionCharge,
    setAdmissionSearch,
    setPatients,
    updatePatientInDb,
  } = useReception();
  const { openPmjay } = usePmjay();

  return (
    <>
      {receptionSubTab === 'admission' && (
        <div className="space-y-4">
          <div className="bg-white p-2 rounded-xl border shadow-sm">
            <h3 className="text-lg font-bold text-gray-800">Admission Desk</h3>
            <p className="text-xs text-gray-500">
              Complete billing / package formalities for patients sent here by the doctor, then assign a ward to move them to IPD.
            </p>
          </div>

          <div className="bg-white p-1 rounded-xl border shadow-sm flex items-center gap-2">
            <Search size={16} className="text-gray-400 shrink-0" />
            <input
              type="text"
              value={admissionSearch}
              onChange={(e) => setAdmissionSearch(e.target.value)}
              placeholder="Search by UHID or patient name..."
              className="w-full outline-none text-sm"
            />
          </div>

          <PmjayClaimsList patients={patients} onOpen={openPmjay} />

          {patients.filter((p) => p.status === 'Admission' && matchesSearch(p, admissionSearch)).length === 0 ? (
            <div className="bg-white p-10 rounded-xl border border-dashed border-gray-300 text-center text-gray-500">
              <BedDouble className="w-12 h-12 mx-auto text-gray-300 mb-3" />
              <p className="font-medium">No patients pending admission formalities.</p>
            </div>
          ) : (
            patients
              .filter((p) => p.status === 'Admission' && matchesSearch(p, admissionSearch))
              .map((p) => (
                <div key={p.id} className="bg-white p-4 rounded-xl border shadow-sm space-y-3">
                  <div className="flex justify-between items-start">
                    <div>
                      <h4 className="font-bold text-gray-900">
                        {p.name}{' '}
                        <span className="text-sm text-gray-500">
                          ({p.age}, {p.gender})
                        </span>
                      </h4>
                      <p className="text-xs text-gray-500">
                        {p.uhid} • {p.department} • 👨‍⚕️ {getTreatingDoctor(p)}
                      </p>
                      {p.diagnoses?.length > 0 && <p className="text-sm text-indigo-700 font-medium mt-1">{p.diagnoses.join(', ')}</p>}
                    </div>
                    <span className="text-[10px] font-bold px-2 py-1 rounded-full bg-amber-100 text-amber-700 border border-amber-200">
                      AWAITING ADMISSION
                    </span>
                  </div>

                  <div className="bg-gray-50 rounded-lg p-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <p className="text-xs font-bold text-gray-400 uppercase mb-1">Procedure / Reason</p>
                      <p className="text-sm text-gray-800">{p.admissionProcedure || 'Not specified'}</p>
                    </div>
                    <div>
                      <p className="text-xs font-bold text-gray-400 uppercase mb-1">Expected Indoor Days</p>
                      <p className="text-sm text-gray-800">
                        {p.admissionExpectedDays ? `${p.admissionExpectedDays} day(s)` : 'Not specified'}
                      </p>
                    </div>
                    <div className="sm:col-span-2">
                      <p className="text-xs font-bold text-gray-400 uppercase mb-1">Doctor / Unit (MO એ select કરેલો)</p>
                      <p className="text-sm text-gray-800 font-semibold">{p.ipdDoctorName || 'Not specified'}</p>
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-gray-400 uppercase mb-1 block">Billing / Package Note</label>
                    {renderAdmissionCharge(p)}
                    <VoiceField
                      as="textarea"
                      rows={2}
                      defaultValue={p.admissionBillingNote || ''}
                      onBlur={(e) => {
                        const note = e.target.value;
                        setPatients((prev) => prev.map((pt) => (pt.id === p.id ? { ...pt, admissionBillingNote: note } : pt)));
                        updatePatientInDb(p.dbId, { admission_billing_note: note });
                      }}
                      placeholder="Package selected, advance received, insurance approval status..."
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-red-400 outline-none"
                    />
                  </div>

                  <div className="flex justify-end">
                    <button
                      onClick={() => openWardModalForAdmission(p)}
                      className="bg-red-600 text-white px-5 py-2.5 rounded-lg text-sm font-bold flex items-center gap-2 hover:bg-red-700"
                    >
                      <BedDouble size={16} /> Complete Admission → Assign Ward
                    </button>
                  </div>
                </div>
              ))
          )}
        </div>
      )}
    </>
  );
}
