// features/doctor/steps/ReferralList.jsx
// Split out of DoctorPage.jsx (refactor: smaller files). Same JSX, same hooks; renders nothing unless its condition holds.
import { useConsultation } from '../state/ConsultationProvider';
import { VoiceField } from '../../../shared/ui';

export function ReferralList() {
  const {
    acceptReferralTransfer,
    activePatient,
    dismissReferralTransfer,
    isReferralForMe,
    referralAdviceInputs,
    sendReferralAdvice,
    setReferralAdviceInputs,
  } = useConsultation();

  return (
    <>
      {(activePatient.referrals || []).length === 0 ? (
        <p className="text-xs text-gray-400 italic">No referrals sent.</p>
      ) : (
        <div className="space-y-2">
          {activePatient.referrals.map((ref) => (
            <div key={ref.id} className="border rounded-lg p-2.5 bg-gray-50">
              <div className="flex justify-between items-start mb-1">
                <span className="text-xs font-bold text-gray-800">
                  {ref.toDept}
                  {ref.toDoctor ? ` — Dr. ${ref.toDoctor}` : ''}
                </span>
                <span
                  className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full ${
                    ref.status === 'Pending'
                      ? 'bg-yellow-100 text-yellow-700'
                      : ref.status === 'Answered'
                        ? 'bg-green-100 text-green-700'
                        : ref.status === 'Transfer Recommended'
                          ? 'bg-red-100 text-red-700'
                          : 'bg-blue-100 text-blue-700'
                  }`}
                >
                  {ref.status}
                </span>
              </div>
              <p className="text-[11px] text-gray-600 mb-1">{ref.reason}</p>
              {ref.advice && (
                <p className="text-[11px] text-indigo-700 bg-white border border-indigo-100 rounded p-1.5 mb-1">
                  <b>Advice:</b> {ref.advice}
                </p>
              )}

              {ref.status === 'Pending' && !isReferralForMe(ref) && (
                <p className="text-[11px] text-gray-400 italic mt-1">Waiting for {ref.toDoctor ? `Dr. ${ref.toDoctor}` : ref.toDept} to respond…</p>
              )}

              {ref.status === 'Pending' && isReferralForMe(ref) && (
                <div className="space-y-1.5 mt-1.5">
                  <VoiceField
                    as="textarea"
                    value={referralAdviceInputs[ref.id] || ''}
                    onChange={(e) => setReferralAdviceInputs((prev) => ({ ...prev, [ref.id]: e.target.value }))}
                    placeholder={`Reply as ${ref.toDept} specialist...`}
                    rows={2}
                    className="w-full border rounded-lg px-2 py-1 text-xs"
                  />
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => sendReferralAdvice(activePatient, ref.id)}
                      className="flex-1 bg-green-600 text-white py-1 rounded text-[11px] font-semibold"
                    >
                      Send Advice
                    </button>
                    <button
                      onClick={() => acceptReferralTransfer(activePatient, ref.id)}
                      className="flex-1 bg-red-600 text-white py-1 rounded text-[11px] font-semibold"
                    >
                      Take Transfer
                    </button>
                  </div>
                </div>
              )}

              {ref.status === 'Transfer Recommended' && !isReferralForMe(ref) && (
                <div className="flex gap-1.5 mt-1.5">
                  <button
                    onClick={() => acceptReferralTransfer(activePatient, ref.id)}
                    className="flex-1 bg-red-600 text-white py-1 rounded text-[11px] font-semibold"
                  >
                    Accept & Transfer to {ref.toDept}
                  </button>
                  <button
                    onClick={() => dismissReferralTransfer(activePatient, ref.id)}
                    className="flex-1 bg-gray-200 text-gray-700 py-1 rounded text-[11px] font-semibold"
                  >
                    Keep Here
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
