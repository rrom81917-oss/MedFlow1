// features/doctor/steps/DiagnosisStep.jsx
// Split out of DoctorPage.jsx (refactor: smaller files). Same JSX, same hooks; renders nothing unless its condition holds.
import { useConsultation } from '../state/ConsultationProvider';
import { Stethoscope, Activity, Sparkles, AlertTriangle, ArrowRight } from 'lucide-react';
import { VoiceField, PriorityToggle } from '../../../shared/ui';

export function DiagnosisStep() {
  const {
    acceptDiagnosis,
    aiError,
    aiLoading,
    aiResult,
    consultStep,
    labPriority,
    setLabPriority,
    manualDiagnosis,
    renderManualDiagnosisBox,
    runAIEngine,
    selectedAiLabs,
    selectedDdx,
    sendDiagnosisLabsToLab,
    setConsultStep,
    setManualDiagnosis,
    toggleAiLab,
    toggleDdxSelection,
  } = useConsultation();

  return (
    <>
      {consultStep === 'diagnosis' && (
        <div className="flex-1 flex flex-col p-6 overflow-y-auto bg-slate-50">
          <div className="mb-6 flex justify-between items-start">
            <div>
              <h3 className="font-bold text-gray-900 text-lg flex items-center gap-2">
                <Stethoscope className="text-purple-600" /> Provisional Diagnosis
              </h3>
              <p className="text-sm text-gray-600 mt-1">Review AI suggestions based on clinical findings.</p>
            </div>

            <button
              onClick={runAIEngine}
              disabled={aiLoading}
              className="bg-gradient-to-r from-indigo-600 to-purple-600 text-white px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-2 hover:shadow-md transition-all disabled:opacity-70 flex-shrink-0"
            >
              {aiLoading ? (
                <>
                  <Activity size={16} className="animate-spin" /> Analyzing...
                </>
              ) : (
                <>
                  <Sparkles size={16} /> Run AI Assistant
                </>
              )}
            </button>
          </div>

          {aiLoading ? (
            <div className="flex-1 flex flex-col items-center justify-center text-indigo-600 space-y-4">
              <Activity size={40} className="animate-spin" />
              <p className="font-medium animate-pulse">Consulting medical literature & analyzing...</p>
            </div>
          ) : aiError ? (
            <div className="bg-red-50 border border-red-200 text-red-700 p-4 rounded-lg flex items-start gap-3">
              <AlertTriangle className="shrink-0 mt-0.5" size={18} />
              <div>
                <p className="text-sm">{aiError}</p>
                <div className="mt-3">{renderManualDiagnosisBox()}</div>
              </div>
            </div>
          ) : aiResult ? (
            <div className="space-y-6">
              <div className="bg-white p-4 rounded-xl border shadow-sm">
                <label className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2 block">Add / Type Diagnosis Manually</label>
                <VoiceField
                  as="input"
                  type="text"
                  value={manualDiagnosis}
                  onChange={(e) => setManualDiagnosis(e.target.value)}
                  placeholder="Type a custom diagnosis not in the AI list..."
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                />
              </div>

              <div className="bg-white p-5 rounded-xl border border-indigo-100 shadow-sm">
                <h4 className="text-sm font-bold text-indigo-900 uppercase tracking-wider mb-4 border-b border-indigo-50 pb-2">
                  Possible Conditions (Select to accept)
                </h4>
                <div className="space-y-2">
                  {aiResult.ddx.map((diag, idx) => (
                    <label
                      key={idx}
                      className={`flex items-start gap-3 p-3 rounded-lg cursor-pointer transition-colors border ${selectedDdx.includes(diag) ? 'bg-indigo-50 border-indigo-200' : 'bg-white border-gray-200 hover:bg-gray-50'}`}
                    >
                      <div className="mt-0.5">
                        <input
                          type="checkbox"
                          checked={selectedDdx.includes(diag)}
                          onChange={() => toggleDdxSelection(diag)}
                          className="w-4 h-4 text-indigo-600 rounded focus:ring-indigo-500"
                        />
                      </div>
                      <span className={`text-sm font-medium ${selectedDdx.includes(diag) ? 'text-indigo-900' : 'text-gray-700'}`}>
                        {diag}
                      </span>
                    </label>
                  ))}
                </div>
                {aiResult.reasoning && (
                  <div className="mt-4 pt-3 border-t border-indigo-50 bg-indigo-50/50 rounded-lg p-3">
                    <h5 className="text-[11px] font-bold text-indigo-700 uppercase tracking-wider mb-1">
                      AI Reasoning (for reference only — not printed)
                    </h5>
                    <p className="text-xs text-gray-600 leading-relaxed">{aiResult.reasoning}</p>
                  </div>
                )}
              </div>

              <div className="bg-white p-5 rounded-xl border border-blue-100 shadow-sm">
                <h4 className="text-sm font-bold text-blue-900 uppercase tracking-wider mb-3 border-b border-blue-50 pb-2">
                  Suggested Investigations{' '}
                  <span className="ml-3">
                    <PriorityToggle value={labPriority} onChange={setLabPriority} />
                  </span>
                </h4>

                <div className="flex flex-wrap gap-2">
                  {aiResult.labs.map((lab, idx) => {
                    const isChecked = selectedAiLabs.includes(lab);
                    return (
                      <button
                        key={idx}
                        onClick={() => toggleAiLab(lab)}
                        className={`px-3 py-1.5 rounded-full text-sm border ${
                          isChecked
                            ? 'bg-blue-100 text-blue-800 border-blue-300'
                            : 'bg-white text-gray-600 border-gray-300 hover:border-blue-300'
                        }`}
                      >
                        {isChecked ? '✓ ' : ''}
                        {lab}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-4">
                <button
                  onClick={sendDiagnosisLabsToLab}
                  disabled={selectedAiLabs.length === 0}
                  className="bg-blue-100 text-blue-700 px-6 py-2.5 rounded-lg text-sm font-semibold flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  🧪 Send to Lab {selectedAiLabs.length > 0 ? `(${selectedAiLabs.length})` : ''}
                </button>
                <button
                  onClick={acceptDiagnosis}
                  disabled={selectedDdx.length === 0 && !manualDiagnosis.trim()}
                  className="bg-indigo-600 text-white px-6 py-2.5 rounded-lg text-sm font-bold flex items-center gap-2 hover:bg-indigo-700 transition-all disabled:opacity-50 shadow-sm"
                >
                  Accept & Continue to Plan <ArrowRight size={16} />
                </button>
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-gray-400 space-y-3">
              <Sparkles size={32} className="opacity-50" />
              <p className="text-sm">Click "Run AI Assistant" above to generate a differential diagnosis.</p>
              {renderManualDiagnosisBox()}
            </div>
          )}

          <div className="pt-6 flex justify-start">
            <button
              onClick={() => setConsultStep('findings')}
              className="bg-white border text-gray-600 px-6 py-2.5 rounded-lg text-sm font-semibold hover:bg-gray-50"
            >
              ← Back
            </button>
          </div>
        </div>
      )}
    </>
  );
}
