// features/doctor/steps/AdmissionRequestModal.jsx
// Split out of DoctorPage.jsx (refactor: smaller files). Same JSX, same hooks; renders nothing unless its condition holds.
import { useConsultation } from '../state/ConsultationProvider';
import { useWorkspace, useHospitalSettings } from '../../../providers';
import { DepartmentPickerButton, VoiceField } from '../../../shared/ui';

export function AdmissionRequestModal() {
  const {
    activePatient,
    admissionExpectedDays,
    admissionProcedureText,
    completeConsultation,
    setAdmissionExpectedDays,
    setAdmissionProcedureText,
    setShowAdmissionRequestModal,
    showAdmissionRequestModal,
  } = useConsultation();
  const { admissionSelectedDept, admissionSelectedDoctor, setAdmissionSelectedDept, setAdmissionSelectedDoctor } = useWorkspace();
  const { activeDepartmentNames, getDeptInfo, hospitalInfo } = useHospitalSettings();

  return (
    <>
      {showAdmissionRequestModal && activePatient && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-start sm:items-center justify-center z-50 p-2 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div>
              <h3 className="text-lg font-bold text-gray-900">Send to Admission Desk</h3>
              <p className="text-xs text-gray-500">
                {activePatient.name} — {activePatient.uhid}
              </p>
              <p className="text-xs text-gray-400 mt-1">Reception will complete billing/package formalities and assign a ward.</p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1.5 uppercase tracking-wide">Indoor Department</label>
              <DepartmentPickerButton
                selected={admissionSelectedDept}
                options={activeDepartmentNames}
                onSelect={(d) => {
                  setAdmissionSelectedDept(d);
                  setAdmissionSelectedDoctor(getDeptInfo(d).doctorName || '');
                }}
                placeholder="Choose department"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1.5 uppercase tracking-wide">
                Doctor / Unit In-charge for Indoor
              </label>
              {(() => {
                const deptObj = (hospitalInfo.departments || []).find((d) => d.name === admissionSelectedDept);
                const doctorList = deptObj
                  ? deptObj.doctors && deptObj.doctors.length > 0
                    ? deptObj.doctors
                    : deptObj.doctorName
                      ? [{ name: deptObj.doctorName }]
                      : []
                  : [];
                if (doctorList.length === 0)
                  return <p className="text-xs text-gray-400 italic">No doctors/units configured — set them in Settings.</p>;
                return (
                  <div className="flex flex-wrap gap-2">
                    {doctorList
                      .filter((d) => d.name)
                      .map((doc, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => setAdmissionSelectedDoctor(doc.name)}
                          className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${admissionSelectedDoctor === doc.name ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-gray-600 border-gray-300'}`}
                        >
                          {doc.name}
                        </button>
                      ))}
                  </div>
                );
              })()}
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1.5 uppercase tracking-wide">
                Procedure / Reason for Admission
              </label>
              <VoiceField
                as="textarea"
                value={admissionProcedureText}
                onChange={(e) => setAdmissionProcedureText(e.target.value)}
                rows={3}
                placeholder="e.g., ORIF for open fracture, IV antibiotics for sepsis..."
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-red-400 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1.5 uppercase tracking-wide">Expected Indoor Days</label>
              <input
                type="number"
                min="0"
                value={admissionExpectedDays}
                onChange={(e) => setAdmissionExpectedDays(e.target.value)}
                placeholder="e.g., 3"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-red-400 outline-none"
              />
            </div>
            <div className="flex gap-2 pt-2">
              <button
                onClick={() => setShowAdmissionRequestModal(false)}
                className="flex-1 bg-white border text-gray-600 px-4 py-2.5 rounded-lg text-sm font-semibold hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                disabled={!admissionSelectedDept}
                onClick={() => completeConsultation('Admission', '')}
                className="flex-1 bg-red-600 text-white px-4 py-2.5 rounded-lg text-sm font-bold hover:bg-red-700 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Send to Admission Desk
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
