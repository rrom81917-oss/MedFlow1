// features/doctor/steps/ExamsStep.jsx
// Split out of DoctorPage.jsx (refactor: smaller files). Same JSX, same hooks; renders nothing unless its condition holds.
import { useConsultation } from '../state/ConsultationProvider';
import { Sparkles, FlaskConical, Plus, ArrowRight } from 'lucide-react';
import { VoiceField, PriorityToggle } from '../../../shared/ui';
import { getTestCategory } from '../../../domain/labTests';

export function ExamsStep() {
  const {
    MANUAL_EXAM_KEY,
    activePatient,
    addManualInvestigation,
    addManualNegHistory,
    aiExamError,
    aiExamLoading,
    consultStep,
    examSuggestions,
    examValues,
    labPriority,
    setLabPriority,
    manualInvestigation,
    manualNegInput,
    negativeHistoryAnswers,
    removeInvestigation,
    runExamSuggestionEngine,
    selectedInvestigations,
    selectedNegativeHistory,
    sendToLab,
    setConsultStep,
    setExamValue,
    setManualInvestigation,
    setManualNegInput,
    setNegativeHistoryAnswer,
    setSelectedNegativeHistory,
    toggleInvestigation,
  } = useConsultation();

  return (
    <>
      {consultStep === 'exams' && (
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="p-4 border-b bg-gray-50 flex justify-between items-center">
            <div>
              <h3 className="font-bold text-gray-900 text-lg">Exams & Investigations</h3>
              <p className="text-xs text-gray-500">Get AI suggestions, then confirm what applies.</p>
            </div>
            <button
              onClick={runExamSuggestionEngine}
              disabled={aiExamLoading}
              className="bg-white border border-indigo-300 text-indigo-700 px-4 py-2 rounded-lg text-sm font-medium hover:bg-indigo-50 disabled:opacity-50 flex items-center gap-2"
            >
              <Sparkles size={16} /> {aiExamLoading ? 'Suggesting...' : 'Suggest Examination & Investigations'}
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-6">
            {aiExamError && <p className="text-sm text-red-600">{aiExamError}</p>}

            {!examSuggestions && !aiExamLoading && (
              <div className="flex flex-col items-center justify-center text-gray-400 py-10 space-y-3">
                <FlaskConical size={32} className="opacity-50" />
                <p className="text-sm">Run the suggestion engine above to get started.</p>
              </div>
            )}

            {examSuggestions?.negativeHistory?.length > 0 && (
              <div>
                <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">
                  Negative History — tap "Present" if symptom exists it save in previous history, "Ruled Out" if patient denies it save in
                  negetive history
                </h4>
                <div className="flex flex-wrap gap-2">
                  {examSuggestions.negativeHistory.map((item, i) => {
                    const answer = negativeHistoryAnswers[item];
                    return (
                      <div key={i} className="flex items-center gap-1 bg-white border border-gray-200 rounded-full pl-3 pr-1 py-1">
                        <span className="text-sm text-gray-700 mr-1">{item}</span>

                        <button
                          onClick={() => setNegativeHistoryAnswer(item, 'yes')}
                          title="Present: auto add in Previous History"
                          className={`text-xs px-2 py-1 rounded-full font-semibold ${answer === 'yes' ? 'bg-red-500 text-white' : 'bg-gray-100 text-gray-500 hover:bg-red-50'}`}
                        >
                          Present
                        </button>
                        <button
                          onClick={() => setNegativeHistoryAnswer(item, 'no')}
                          title="Ruled Out: auto add inNegative History"
                          className={`text-xs px-2 py-1 rounded-full font-semibold ${answer === 'no' ? 'bg-green-600 text-white' : 'bg-gray-100 text-gray-500 hover:bg-green-50'}`}
                        >
                          Ruled Out
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {examSuggestions?.investigations?.length > 0 && (
              <div>
                <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Suggested Investigations</h4>
                <div className="flex flex-wrap gap-2">
                  {examSuggestions.investigations.map((item, i) => {
                    const isChecked = selectedInvestigations.includes(item);
                    return (
                      <button
                        key={i}
                        onClick={() => toggleInvestigation(item)}
                        className={`px-3 py-1.5 rounded-full text-sm border ${
                          isChecked
                            ? 'bg-indigo-100 text-indigo-800 border-indigo-300'
                            : 'bg-white text-gray-600 border-gray-300 hover:border-indigo-300'
                        }`}
                      >
                        {isChecked ? '✓ ' : ''}
                        {item}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <div className="bg-blue-50 border border-blue-100 rounded-lg p-4">
              <h4 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">
                Add Test Manually{' '}
                <span className="ml-3">
                  <PriorityToggle value={labPriority} onChange={setLabPriority} />
                </span>
              </h4>
              <div className="flex gap-2 mb-3">
                <VoiceField
                  as="input"
                  type="text"
                  value={manualInvestigation}
                  onChange={(e) => setManualInvestigation(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addManualInvestigation();
                    }
                  }}
                  placeholder="e.g., Widal Test, Stool Routine..."
                  className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                />
                <button
                  onClick={addManualInvestigation}
                  className="bg-gray-800 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-gray-900 flex items-center gap-1"
                >
                  <Plus size={16} /> Add
                </button>
              </div>

              {selectedInvestigations.length > 0 && (
                <>
                  <h4 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">
                    Tests to Send ({selectedInvestigations.length})
                  </h4>
                  <div className="flex flex-wrap gap-2 mb-3">
                    {selectedInvestigations.map((item, i) => (
                      <span
                        key={i}
                        className="inline-flex items-center gap-1 bg-indigo-100 text-indigo-800 border border-indigo-300 px-3 py-1.5 rounded-full text-sm"
                      >
                        {item}
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-white/70">{getTestCategory(item)}</span>
                        <button onClick={() => removeInvestigation(item)} className="text-indigo-500 hover:text-indigo-800 ml-1">
                          &times;
                        </button>
                      </span>
                    ))}
                  </div>
                </>
              )}
              <button
                onClick={() => {
                  // Jo nava tests add karya hoy athva hju send na karyu hoy, to sendToLab run thase
                  const hasNewTests = selectedInvestigations.some((test) => !activePatient?.investigationsOrdered?.includes(test));
                  if (
                    activePatient?.labStatus !== 'Pending' ||
                    hasNewTests ||
                    selectedInvestigations.length > (activePatient?.investigationsOrdered?.length || 0)
                  ) {
                    sendToLab();
                  }
                }}
                disabled={selectedInvestigations.length === 0}
                className={`w-full py-2.5 rounded-lg text-sm font-bold flex items-center justify-center gap-2 text-white transition-colors ${
                  // CONDITION: Jo pending hoy ANE koi nava test extra select na karya hoy, to j BLACK. Baki BLUE!
                  activePatient?.labStatus === 'Pending' &&
                  selectedInvestigations.length <= (activePatient?.investigationsOrdered?.length || 0)
                    ? 'bg-gray-900 hover:bg-black'
                    : 'bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed'
                }`}
              >
                <FlaskConical size={16} />
                {activePatient?.labStatus === 'Pending' &&
                selectedInvestigations.length <= (activePatient?.investigationsOrdered?.length || 0)
                  ? 'Sent to Lab (Pending Report)'
                  : 'Send to Lab'}
              </button>
            </div>

            <div className="bg-green-50 border border-green-200 rounded-lg p-4 space-y-3">
              <h4 className="text-xs font-bold text-green-700 uppercase tracking-wider">Manual Entry (Without AI) — Voice / Keyboard</h4>
              <div>
                <label className="block text-xs text-gray-500 mb-1">Negative History</label>
                <div className="flex gap-2">
                  <VoiceField
                    as="input"
                    type="text"
                    value={manualNegInput}
                    onChange={(e) => setManualNegInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addManualNegHistory();
                      }
                    }}
                    placeholder="e.g., Denies chest pain, no h/o trauma..."
                    className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-green-400"
                  />
                  <button onClick={addManualNegHistory} className="bg-gray-800 text-white px-4 py-2 rounded-lg text-sm font-medium">
                    Add
                  </button>
                </div>
                {selectedNegativeHistory.length > 0 && (
                  <div className="flex flex-wrap gap-2 mt-2">
                    {selectedNegativeHistory.map((n, i) => (
                      <span
                        key={i}
                        className="inline-flex items-center gap-1 bg-white border border-green-300 text-green-800 px-2.5 py-1 rounded-full text-xs"
                      >
                        {n}
                        <button
                          onClick={() => setSelectedNegativeHistory((prev) => prev.filter((x) => x !== n))}
                          className="text-green-600 hover:text-red-600"
                        >
                          &times;
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">Examination (General + Systemic — ek j box ma)</label>
                <VoiceField
                  as="textarea"
                  rows={5}
                  value={examValues[MANUAL_EXAM_KEY] || ''}
                  onChange={(e) => setExamValue(MANUAL_EXAM_KEY, e.target.value)}
                  placeholder="Pallor absent, no icterus, PR 80/min, BP 120/80. CVS: S1S2 normal. RS: NVBS clear. P/A: soft, non-tender..."
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-green-400"
                />
              </div>
            </div>

            {examSuggestions?.generalExamination?.length > 0 && (
              <div>
                <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">General Examination</h4>
                <div className="grid grid-cols-2 gap-3">
                  {examSuggestions.generalExamination.map((param, i) => (
                    <div key={i}>
                      <label className="block text-xs text-gray-500 mb-1">{param.name}</label>
                      <input
                        type="text"
                        value={examValues[param.name] || ''}
                        onChange={(e) => setExamValue(param.name, e.target.value)}
                        placeholder={`Normal: ${param.normalRange || 'Normal'}`}
                        className="w-full border border-gray-300 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {examSuggestions?.systemicExamination?.length > 0 && (
              <div>
                <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Systemic Examination</h4>
                <div className="grid grid-cols-2 gap-3">
                  {examSuggestions.systemicExamination.map((param, i) => (
                    <div key={i}>
                      <label className="block text-xs text-gray-500 mb-1">{param.name}</label>
                      <input
                        type="text"
                        value={examValues[param.name] || ''}
                        onChange={(e) => setExamValue(param.name, e.target.value)}
                        placeholder={`Normal: ${param.normalRange}`}
                        className="w-full border border-gray-300 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="p-4 bg-white border-t flex justify-between">
            <button
              onClick={() => setConsultStep('history')}
              className="bg-white border text-gray-600 px-6 py-2.5 rounded-lg text-sm font-semibold hover:bg-gray-50"
            >
              ← Back
            </button>
            <button
              onClick={() => setConsultStep('findings')}
              className="bg-indigo-600 text-white px-6 py-2.5 rounded-lg text-sm font-bold flex items-center gap-2 hover:bg-indigo-700 transition-all shadow-sm"
            >
              Next: Findings & Summary <ArrowRight size={16} />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
