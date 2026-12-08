// features/doctor/steps/FindingsStep.jsx
// Split out of DoctorPage.jsx (refactor: smaller files). Same JSX, same hooks; renders nothing unless its condition holds.
import { useConsultation } from '../state/ConsultationProvider';
import { FileText, ArrowRight } from 'lucide-react';
import { splitLabResults } from '../../../domain/labTests';

export function FindingsStep() {
  const {
    MANUAL_EXAM_KEY,
    activePatient,
    clinicalImages,
    consultStep,
    examSuggestions,
    examValues,
    familyHistory,
    manualHistory,
    previousHistory,
    selectedInvestigations,
    selectedNegativeHistory,
    setConsultStep,
  } = useConsultation();

  return (
    <>
      {consultStep === 'findings' && (
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="p-4 border-b bg-gray-50">
            <h3 className="font-bold text-gray-900 text-lg flex items-center gap-2">
              <FileText className="text-indigo-600" size={18} /> Findings & Summary
            </h3>
            <p className="text-xs text-gray-500">Review everything documented before running diagnosis.</p>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {clinicalImages.length > 0 && (
              <div className="bg-indigo-50 rounded-lg p-4 border border-indigo-200">
                <h4 className="text-xs font-bold text-indigo-700 uppercase tracking-wider mb-2">Clinical Images & AI Findings</h4>
                <div className="space-y-2">
                  {clinicalImages.map((img) => (
                    <div key={img.id} className="flex gap-3 items-start">
                      <a href={img.dataUrl} target="_blank" rel="noreferrer">
                        <img src={img.dataUrl} alt={img.name} className="w-16 h-16 rounded-lg object-cover border" />
                      </a>
                      <p className="text-sm text-gray-800 whitespace-pre-wrap flex-1">
                        {img.analyzing ? 'Analyzing...' : img.findings || 'No findings extracted'}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {(activePatient?.referrals || []).some((r) => r.status === 'Answered' || r.status === 'Transferred') && (
              <div className="bg-green-50 rounded-lg p-4 border border-green-200 space-y-2" data-testid="referral-summary">
                <h4 className="text-xs font-bold text-green-700 uppercase tracking-wider">Referral / Consult Advice</h4>
                {activePatient.referrals
                  .filter((r) => r.status === 'Answered' || r.status === 'Transferred')
                  .map((r) => (
                    <div key={r.id} className="bg-white border border-green-100 rounded-lg p-3 text-sm text-gray-800">
                      <p className="font-semibold">
                        {r.toDept}
                        {r.toDoctor ? ` — Dr. ${r.toDoctor}` : ''}
                        {r.status === 'Transferred' && <span className="ml-2 text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-700">TRANSFERRED</span>}
                      </p>
                      {r.reason && (
                        <p className="text-xs text-gray-500 mt-0.5">
                          Question{r.fromDept ? ` (from ${r.fromDept}${r.fromDoctor ? ` — Dr. ${r.fromDoctor}` : ''})` : ''}: {r.reason}
                        </p>
                      )}
                      {r.advice && (
                        <p className="mt-1">
                          <b>Advice:</b> {r.advice}
                        </p>
                      )}
                      {r.status === 'Transferred' && <p className="text-xs text-blue-700 mt-1">Patient transferred to {r.toDept}{r.transferredAt ? ` on ${r.transferredAt}` : ''}.</p>}
                    </div>
                  ))}
              </div>
            )}

            <div className="bg-gray-50 rounded-lg p-4 border">
              <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-1">Manual History/Compalint</h4>
              <p className="text-sm text-gray-800">{manualHistory || 'Not documented'}</p>
            </div>

            <div className="bg-gray-50 rounded-lg p-4 border">
              <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-1">Previous History</h4>
              <p className="text-sm text-gray-800">{previousHistory || 'Not documented'}</p>
            </div>

            <div className="bg-gray-50 rounded-lg p-4 border">
              <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-1">Family History</h4>
              <p className="text-sm text-gray-800">{familyHistory || 'Not documented'}</p>
            </div>

            <div className="bg-gray-50 rounded-lg p-4 border">
              <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Negative History</h4>
              {selectedNegativeHistory.length > 0 ? (
                <p className="text-sm text-gray-800">{selectedNegativeHistory.join(', ')}</p>
              ) : (
                <p className="text-sm text-gray-400 italic">None confirmed</p>
              )}
            </div>

            <div className="bg-gray-50 rounded-lg p-4 border">
              <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Investigations Ordered</h4>
              {selectedInvestigations.length > 0 ? (
                <p className="text-sm text-gray-800">{selectedInvestigations.join(', ')}</p>
              ) : (
                <p className="text-sm text-gray-400 italic">None selected</p>
              )}
            </div>

            {activePatient?.labResults &&
              (() => {
                const { previous, current } = splitLabResults(activePatient.labResults);
                return (
                  <>
                    {previous.length > 0 && (
                      <div className="bg-gray-50 rounded-lg p-4 border">
                        <h4 className="text-xs font-bold text-gray-500 uppercase mb-1">Previous Lab Report</h4>
                        {previous.map((p, i) => (
                          <p key={i} className="text-sm text-gray-700 whitespace-pre-wrap">
                            {p}
                          </p>
                        ))}
                      </div>
                    )}
                    {current && (
                      <div className="bg-yellow-50 rounded-lg p-4 border border-yellow-200">
                        <h4 className="text-xs font-bold text-yellow-700 uppercase tracking-wider mb-1">Current Lab Report</h4>
                        <p className="text-sm text-gray-800 whitespace-pre-wrap">{current}</p>
                      </div>
                    )}
                    {activePatient.labImages && activePatient.labImages.length > 0 && (
                      <div className="mt-3">
                        <h5 className="text-xs font-bold text-yellow-700 uppercase mb-2">Radiology Images</h5>
                        <div className="flex flex-wrap gap-2">
                          {activePatient.labImages.map((img) => (
                            <a key={img.id} href={img.dataUrl} target="_blank" rel="noreferrer">
                              <img
                                src={img.dataUrl}
                                alt={img.name}
                                className="w-24 h-24 rounded-lg object-cover border hover:opacity-80 transition-opacity"
                              />
                            </a>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}

            <div className="bg-gray-50 rounded-lg p-4 border">
              <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Examination Findings</h4>
              {examValues[MANUAL_EXAM_KEY] && (
                <p className="text-sm text-gray-800 whitespace-pre-wrap mb-2">{examValues[MANUAL_EXAM_KEY]}</p>
              )}

              {examSuggestions ? (
                <div className="grid grid-cols-2 gap-2">
                  {examSuggestions.generalExamination?.map((param, i) => {
                    const displayValue = examValues[param.name] || `Normal: ${param.normalRange || 'Normal'}`;
                    return (
                      <p key={`gen-${i}`} className="text-sm text-gray-800">
                        <span className="text-gray-500">{param.name}:</span> {displayValue}
                      </p>
                    );
                  })}

                  {examSuggestions.systemicExamination?.map((param, i) => {
                    const displayValue = examValues[param.name] || `Normal: ${param.normalRange || 'Normal'}`;
                    return (
                      <p key={`sys-${i}`} className="text-sm text-gray-800">
                        <span className="text-gray-500">{param.name}:</span> {displayValue}
                      </p>
                    );
                  })}
                </div>
              ) : (
                <p className="text-sm text-gray-400 italic">Not documented</p>
              )}
            </div>
            <div className="bg-gray-50 rounded-lg p-4 border">
              <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-1">Occupation</h4>
              <p className="text-sm text-gray-800">{typeof activePatient?.occupation === 'string' ? activePatient.occupation : ''} </p>
            </div>
          </div>

          <div className="p-4 bg-white border-t flex justify-between">
            <button
              onClick={() => setConsultStep('exams')}
              className="bg-white border text-gray-600 px-6 py-2.5 rounded-lg text-sm font-semibold hover:bg-gray-50"
            >
              ← Back
            </button>
            <button
              onClick={() => setConsultStep('diagnosis')}
              className="bg-indigo-600 text-white px-6 py-2.5 rounded-lg text-sm font-bold flex items-center gap-2 hover:bg-indigo-700 transition-all shadow-sm"
            >
              Next: Provisional Diagnosis <ArrowRight size={16} />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
