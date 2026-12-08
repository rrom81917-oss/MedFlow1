// features/doctor/steps/ReferralForm.jsx
// Split out of DoctorPage.jsx (refactor: smaller files). Same JSX, same hooks; renders nothing unless its condition holds.
import { useConsultation } from '../state/ConsultationProvider';
import { useHospitalSettings } from '../../../providers';
import { DepartmentPickerButton, VoiceField } from '../../../shared/ui';

export function ReferralForm() {
  const {
    activePatient,
    addReferral,
    referralDeptSearch,
    referralReason,
    referralTargetDept,
    referralTargetDoctor,
    setReferralDeptSearch,
    setReferralReason,
    setReferralTargetDept,
    setReferralTargetDoctor,
    showReferralForm,
  } = useConsultation();
  const { activeDepartmentNames, getDoctorListForDept } = useHospitalSettings();

  return (
    <>
      {showReferralForm && (
        <div className="bg-indigo-50 border border-indigo-200 rounded-lg p-3 space-y-2">
          <input
            type="text"
            value={referralDeptSearch}
            onChange={(e) => setReferralDeptSearch(e.target.value)}
            placeholder="Search department..."
            className="w-full border rounded-lg px-2 py-1.5 text-sm"
          />
          <DepartmentPickerButton
            selected={referralTargetDept}
            options={activeDepartmentNames}
            onSelect={(d) => {
              setReferralTargetDept(d);
              setReferralTargetDoctor('');
            }}
            placeholder="Choose department"
          />

          {referralTargetDept && (
            <div>
              <label className="text-[10px] font-bold text-indigo-500 uppercase block mb-1">
                Select Doctor (optional — leave blank for whole department)
              </label>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setReferralTargetDoctor('')}
                  className={`px-2.5 py-1 rounded-full text-xs font-bold border ${!referralTargetDoctor ? 'bg-gray-800 text-white border-gray-800' : 'bg-white text-gray-600 border-gray-300'}`}
                >
                  Any / Whole Dept
                </button>
                {getDoctorListForDept(referralTargetDept)
                  .filter((d) => d.name)
                  .map((doc) => (
                    <button
                      type="button"
                      key={doc.name}
                      onClick={() => setReferralTargetDoctor(doc.name)}
                      className={`px-2.5 py-1 rounded-full text-xs font-bold border ${referralTargetDoctor === doc.name ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-gray-600 border-gray-300'}`}
                    >
                      {doc.name}
                    </button>
                  ))}
                {getDoctorListForDept(referralTargetDept).length === 0 && (
                  <p className="text-[11px] text-gray-400 italic">No doctors configured for this department.</p>
                )}
              </div>
            </div>
          )}

          <VoiceField
            as="textarea"
            value={referralReason}
            onChange={(e) => setReferralReason(e.target.value)}
            placeholder="Reason for referral / question for the specialist..."
            rows={2}
            className="w-full border rounded-lg px-2 py-1.5 text-sm"
          />
          <button
            onClick={() => addReferral(activePatient)}
            disabled={!referralTargetDept || !referralReason.trim()}
            className="w-full bg-indigo-600 text-white py-1.5 rounded-lg text-xs font-bold disabled:opacity-40"
          >
            Send Referral to {referralTargetDoctor || referralTargetDept || '...'}
          </button>
        </div>
      )}
    </>
  );
}
