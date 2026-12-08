// features/doctor/steps/ReferralQueue.jsx
// Split out of DoctorPage.jsx (refactor: smaller files). Same JSX, same hooks; renders nothing unless its condition holds.
import { useConsultation } from '../state/ConsultationProvider';
import { ClipboardCheck } from 'lucide-react';
import { VoiceField } from '../../../shared/ui';

export function ReferralQueue() {
  const {
    acceptReferralTransfer,
    doctorDeptFilter,
    getReferralQueue,
    referralAdviceInputs,
    sendReferralAdvice,
    setDoctorVisitTypeFilter,
    setReferralAdviceInputs,
    setSelectedPatientId,
  } = useConsultation();

  return (
    <>
      {getReferralQueue().length === 0 ? (
        <div className="bg-white p-10 rounded-xl border border-dashed border-gray-300 text-center text-gray-500">
          <ClipboardCheck className="w-12 h-12 mx-auto text-gray-300 mb-3" />
          <p className="font-medium">No referrals pending{doctorDeptFilter !== 'All' ? ` for ${doctorDeptFilter}` : ''}.</p>
          {doctorDeptFilter === 'All' && <p className="text-xs mt-1">Referrals are visible only to the doctor / department they were sent to - choose your department above.</p>}
        </div>
      ) : (
        getReferralQueue().map(({ patient: p, referral: ref }) => (
          <div key={ref.id} className="bg-white rounded-xl border shadow-sm overflow-hidden">
            <div className="p-4 bg-purple-50 border-b flex justify-between items-start">
              <div>
                <h4 className="font-bold text-gray-900">
                  {p.name}{' '}
                  <span className="text-sm text-gray-500">
                    ({p.age}, {p.gender})
                  </span>
                </h4>
                <p className="text-xs text-gray-500">
                  {p.uhid} • From: <span className="font-semibold">{p.department}</span> → To:{' '}
                  <span className="font-semibold text-purple-700">{ref.toDept}</span>
                </p>
                <p className="text-[10px] text-gray-400 mt-0.5">Referred: {ref.requestedAt}</p>
              </div>
              <span
                className={`text-[10px] font-bold px-2 py-1 rounded-full ${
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

            <div className="p-4 space-y-3">
              <div className="bg-gray-50 rounded-lg p-3 border">
                <h5 className="text-xs font-bold text-gray-500 uppercase mb-1">Referral Question</h5>
                <p className="text-sm text-gray-800">{ref.reason}</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-gray-50 rounded-lg p-3 border">
                  <h5 className="text-xs font-bold text-gray-500 uppercase mb-1">Chief Complaint</h5>
                  <p className="text-sm text-gray-800">{p.complaint || 'Not recorded'}</p>
                </div>
                <div className="bg-gray-50 rounded-lg p-3 border">
                  <h5 className="text-xs font-bold text-gray-500 uppercase mb-1">Vitals</h5>
                  {p.vitals ? (
                    <p className="text-sm text-gray-800">
                      BP {p.vitals.bp} • Pulse {p.vitals.pulse} • Temp {p.vitals.temp} • SpO2 {p.vitals.spo2}
                    </p>
                  ) : (
                    <p className="text-sm text-gray-400 italic">Not recorded</p>
                  )}
                </div>
              </div>

              <div className="bg-gray-50 rounded-lg p-3 border">
                <h5 className="text-xs font-bold text-gray-500 uppercase mb-1">Symptoms</h5>
                <p className="text-sm text-gray-800">{(p.savedSymptoms || []).map((s) => s.name).join(', ') || 'Not recorded'}</p>
              </div>

              <div className="bg-gray-50 rounded-lg p-3 border">
                <h5 className="text-xs font-bold text-gray-500 uppercase mb-1">Manual History</h5>
                <p className="text-sm text-gray-800">{p.savedManualHistory || 'Not documented'}</p>
              </div>

              {p.diagnoses && p.diagnoses.length > 0 && (
                <div className="bg-indigo-50 rounded-lg p-3 border border-indigo-100">
                  <h5 className="text-xs font-bold text-indigo-600 uppercase mb-1">Current Diagnosis</h5>
                  <p className="text-sm text-indigo-900 font-medium">{p.diagnoses.join(', ')}</p>
                </div>
              )}

              {p.labResults && (
                <div className="bg-yellow-50 rounded-lg p-3 border border-yellow-200">
                  <h5 className="text-xs font-bold text-yellow-700 uppercase mb-1">Lab Results</h5>
                  <p className="text-sm text-gray-800 whitespace-pre-wrap">{p.labResults}</p>
                </div>
              )}

              {ref.advice && (
                <div className="bg-green-50 rounded-lg p-3 border border-green-200">
                  <h5 className="text-xs font-bold text-green-700 uppercase mb-1">Advice Already Given</h5>
                  <p className="text-sm text-gray-800">{ref.advice}</p>
                </div>
              )}

              {ref.status === 'Pending' && (
                <div className="space-y-2 pt-2 border-t">
                  <label className="text-xs font-bold text-gray-500 uppercase">Your Response</label>
                  <VoiceField
                    as="textarea"
                    value={referralAdviceInputs[ref.id] || ''}
                    onChange={(e) => setReferralAdviceInputs((prev) => ({ ...prev, [ref.id]: e.target.value }))}
                    placeholder={`Reply as ${ref.toDept} specialist — suggestion, advice, or opinion...`}
                    rows={3}
                    className="w-full border rounded-lg px-3 py-2 text-sm"
                  />
                  <div className="flex gap-2">
                    <button
                      onClick={() => sendReferralAdvice(p, ref.id)}
                      className="flex-1 bg-green-600 text-white py-2 rounded-lg text-sm font-semibold hover:bg-green-700"
                    >
                      Send Advice / Suggestion
                    </button>
                    <button
                      onClick={() => acceptReferralTransfer(p, ref.id)}
                      className="flex-1 bg-red-600 text-white py-2 rounded-lg text-sm font-semibold hover:bg-red-700"
                    >
                      Take Transfer to {ref.toDoctor || ref.toDept}
                    </button>
                  </div>
                </div>
              )}

              {ref.status === 'Transfer Recommended' && (
                <div className="flex gap-2 pt-2 border-t">
                  <button
                    onClick={() => acceptReferralTransfer(p, ref.id)}
                    className="flex-1 bg-red-600 text-white py-2 rounded-lg text-sm font-semibold hover:bg-red-700"
                  >
                    Take Transfer to {ref.toDoctor || ref.toDept}
                  </button>
                </div>
              )}

              {ref.status === 'Answered' && (
                <button
                  onClick={() => {
                    setSelectedPatientId(p.id);
                    setDoctorVisitTypeFilter('All');
                  }}
                  className="w-full bg-indigo-600 text-white py-2 rounded-lg text-sm font-semibold hover:bg-indigo-700"
                >
                  Open Patient in Full Consultation
                </button>
              )}
            </div>
          </div>
        ))
      )}
    </>
  );
}
