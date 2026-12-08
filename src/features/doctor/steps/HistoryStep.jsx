// features/doctor/steps/HistoryStep.jsx
// Split out of DoctorPage.jsx (refactor: smaller files). Same JSX, same hooks; renders nothing unless its condition holds.
import { useConsultation } from '../state/ConsultationProvider';
import { CATEGORIES, SYMPTOMS_DB } from '../../../shared/constants/symptoms';
import { Plus, Camera, Mic, ArrowRight } from 'lucide-react';
import { VoiceField } from '../../../shared/ui';

export function HistoryStep() {
  const {
    DURATION_UNITS,
    activePatient,
    analyzeClinicalImage,
    clinicalImages,
    consultStep,
    familyHistory,
    handleImageUpload,
    isListening,
    manualHistory,
    openDurationFor,
    previousHistory,
    removeClinicalImage,
    selectedSymptoms,
    setConsultStep,
    setDuration,
    setFamilyHistory,
    setManualHistory,
    setOpenDurationFor,
    setPreviousHistory,
    setSymptomFilter,
    setSymptomSearch,
    startVoiceInput,
    symptomDurations,
    symptomFilter,
    symptomSearch,
    toggleSymptom,
    updateClinicalImageFindings,
  } = useConsultation();

  return (
    <>
      {consultStep === 'history' && (
        <>
          <div className="flex border-b overflow-x-auto p-2 bg-gray-50 gap-2 hide-scrollbar">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                onClick={() => setSymptomFilter(cat)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${
                  symptomFilter === cat ? 'bg-gray-800 text-white' : 'bg-white border text-gray-600 hover:bg-gray-100'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-5">
            {activePatient?.visitHistory?.length > 0 && (
              <div className="mb-6 bg-amber-50 border border-amber-200 rounded-xl p-4">
                <h4 className="text-xs font-bold text-amber-700 uppercase tracking-wider mb-3">
                  Previous Visit History ({activePatient.visitHistory.length})
                </h4>
                <div className="space-y-3 max-h-64 overflow-y-auto">
                  {activePatient.visitHistory
                    .slice()
                    .reverse()
                    .map((visit, idx) => (
                      <div key={idx} className="bg-white border border-amber-100 rounded-lg p-3">
                        <p className="text-xs text-gray-400 mb-1">{new Date(visit.date).toLocaleDateString('en-GB')}</p>
                        {visit.complaint && (
                          <p className="text-sm text-gray-700">
                            <b>Complaint:</b> {visit.complaint}
                          </p>
                        )}
                        {visit.diagnoses?.length > 0 && (
                          <p className="text-sm text-gray-700 mt-1">
                            <b>Diagnosis:</b> {visit.diagnoses.join(', ')}
                          </p>
                        )}
                        {visit.prescriptions?.length > 0 && (
                          <p className="text-sm text-gray-700 mt-1">
                            <b>Medications:</b> {visit.prescriptions.map((m) => `${m.name} (${m.dosage}, ${m.duration})`).join('; ')}
                          </p>
                        )}
                        {visit.dischargeSummary && (
                          <details className="mt-1">
                            <summary className="text-xs text-amber-700 cursor-pointer font-semibold">View Discharge Summary</summary>
                            <p className="text-xs text-gray-600 whitespace-pre-wrap mt-1">{visit.dischargeSummary}</p>
                          </details>
                        )}
                        {visit.labResults && (
                          <details className="mt-1">
                            <summary className="text-xs text-blue-700 cursor-pointer font-semibold">View Lab Results (this visit)</summary>
                            <p className="text-xs text-gray-600 whitespace-pre-wrap mt-1">{visit.labResults}</p>
                          </details>
                        )}
                        {visit.pendingReports && visit.pendingReports.length > 0 && (
                          <div className="mt-2 bg-red-50 border border-red-200 rounded-lg p-2">
                            <p className="text-[10px] font-bold text-red-700 uppercase mb-1">⚠ Pending Reports (not received last visit)</p>
                            <p className="text-xs text-red-700">{visit.pendingReports.join(', ')}</p>
                          </div>
                        )}
                      </div>
                    ))}
                </div>
              </div>
            )}

            <div className="mb-6">
              <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-3">Clinical Images (for AI reference)</h4>

              <div className="flex flex-wrap gap-3">
                {clinicalImages.length > 0 && (
                  <div className="w-full space-y-2">
                    {clinicalImages.map((img, i) => (
                      <div key={img.id} className="border rounded-lg p-2 bg-indigo-50/40">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[11px] font-bold text-indigo-700 truncate">
                            Image {i + 1}: {img.name}
                          </span>
                          <span className="text-[10px] font-semibold text-gray-600">
                            {img.analyzing
                              ? '⏳ AI image vanchi rahyu che...'
                              : img.findingsError
                                ? '❌ AI read na kari shakyu'
                                : img.findings
                                  ? '✓ AI findings ready'
                                  : '⚠ Findings nathi'}
                          </span>
                        </div>
                        <textarea
                          value={img.findings || ''}
                          onChange={(e) => updateClinicalImageFindings(img.id, e.target.value)}
                          rows={2}
                          placeholder="AI findings (tame edit kari shako — aa j AI ne jase)"
                          className="w-full border rounded-lg p-1.5 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => analyzeClinicalImage(img.id)}
                          disabled={img.analyzing}
                          className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 disabled:opacity-40"
                        >
                          🔄 Re-analyze
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {clinicalImages.map((img) => (
                  <div key={img.id} className="relative w-20 h-20 rounded-lg overflow-hidden border">
                    <img src={img.dataUrl} alt={img.name} className="w-full h-full object-cover" />
                    <button
                      onClick={() => removeClinicalImage(img.id)}
                      className="absolute top-0.5 right-0.5 bg-black/60 text-white rounded-full w-5 h-5 text-xs flex items-center justify-center"
                    >
                      ×
                    </button>
                  </div>
                ))}
                <label className="w-20 h-20 rounded-lg border-2 border-dashed border-gray-300 flex flex-col items-center justify-center text-gray-400 cursor-pointer hover:border-indigo-400 hover:text-indigo-500">
                  <Plus size={18} />
                  <span className="text-[10px] mt-1">Gallery</span>
                  <input type="file" accept="image/*" multiple onChange={handleImageUpload} className="hidden" />
                </label>
                <label className="w-20 h-20 rounded-lg border-2 border-dashed border-gray-300 flex flex-col items-center justify-center text-gray-400 cursor-pointer hover:border-indigo-400 hover:text-indigo-500">
                  <Camera size={18} />
                  <span className="text-[10px] mt-1">Camera</span>
                  <input type="file" accept="image/*" capture="environment" onChange={handleImageUpload} className="hidden" />
                </label>
              </div>

              <div className="p-4 border-b bg-gray-50">
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider">
                    Manual History & Symptoms/Complaint
                  </label>
                  <button
                    type="button"
                    onClick={startVoiceInput}
                    className={`flex items-center gap-1 text-xs px-2.5 py-1 rounded-full border ${isListening ? 'bg-red-100 text-red-700 border-red-300 animate-pulse' : 'bg-white text-gray-600 border-gray-300 hover:border-indigo-300'}`}
                  >
                    <Mic size={12} /> {isListening ? 'Listening...' : 'Voice Input'}
                  </button>
                </div>

                <VoiceField
                  as="textarea"
                  value={manualHistory}
                  onChange={(e) => setManualHistory(e.target.value)}
                  placeholder='e.g. "Fever x 3 days, low grade, no chills. Worsening cough since yesterday."'
                  rows={3}
                  className="w-full border border-gray-300 rounded-lg p-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400 mb-3"
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-1">
                      Previous History (Past Illness/Surgery/Medications)
                    </label>
                    <VoiceField
                      as="textarea"
                      value={previousHistory}
                      onChange={(e) => setPreviousHistory(e.target.value)}
                      placeholder='e.g. "K/C/O Diabetes x 5 yrs on Metformin, prior appendectomy 2019"'
                      rows={2}
                      className="w-full border border-gray-300 rounded-lg p-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-1">Family History</label>
                    <VoiceField
                      as="textarea"
                      value={familyHistory}
                      onChange={(e) => setFamilyHistory(e.target.value)}
                      placeholder='e.g. "Father - HTN, Mother - Diabetes"'
                      rows={2}
                      className="w-full border border-gray-300 rounded-lg p-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                    />
                  </div>
                </div>
              </div>
            </div>

            <input
              type="text"
              value={symptomSearch}
              onChange={(e) => setSymptomSearch(e.target.value)}
              placeholder="Search symptoms across all categories..."
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-3 focus:outline-none focus:ring-2 focus:ring-indigo-400"
            />

            <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-3">Available Symptoms</h4>
            <div className="flex flex-wrap gap-2">
              {SYMPTOMS_DB.filter((s) => {
                const matchesCategory = symptomFilter === 'All' || s.category === symptomFilter;
                const matchesSearch = symptomSearch.trim() === '' || s.name.toLowerCase().includes(symptomSearch.toLowerCase());
                return matchesCategory && matchesSearch;
              }).map((sym) => {
                const isSelected = selectedSymptoms.find((s) => s.id === sym.id);
                const duration = symptomDurations[sym.id];
                const isOpen = openDurationFor === sym.id;
                return (
                  <span key={sym.id} className="relative inline-flex items-center">
                    <button
                      onClick={() => toggleSymptom(sym)}
                      className={`px-3 py-1.5 rounded-full text-sm font-medium border transition-all ${
                        isSelected
                          ? 'bg-indigo-50 border-indigo-300 text-indigo-800 shadow-sm ring-1 ring-indigo-200'
                          : 'bg-white border-gray-200 text-gray-600 hover:border-indigo-300 hover:bg-gray-50'
                      }`}
                    >
                      {sym.name}
                      {duration?.num ? ` · ${duration.num}${duration.unit[0]}` : ''}
                    </button>
                    {isSelected && (
                      <button
                        onClick={() => setOpenDurationFor(isOpen ? null : sym.id)}
                        className="ml-0.5 text-[10px] text-indigo-400 hover:text-indigo-700"
                        title="Set duration"
                      >
                        ⏱
                      </button>
                    )}
                    {isOpen && (
                      <span className="absolute z-20 top-full left-0 mt-1 flex items-center gap-1 bg-white border border-indigo-200 rounded-lg px-2 py-1 shadow-lg">
                        <input
                          type="number"
                          min="0"
                          defaultValue={duration?.num ?? ''}
                          className="w-12 text-sm border border-gray-300 rounded px-1"
                          onChange={(e) => setDuration(sym.id, e.target.value, duration?.unit || 'Days')}
                          autoFocus
                        />
                        <select
                          value={duration?.unit || 'Days'}
                          className="text-sm border border-gray-300 rounded px-1"
                          onChange={(e) => setDuration(sym.id, duration?.num || '', e.target.value)}
                        >
                          {DURATION_UNITS.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                        <button onClick={() => setOpenDurationFor(null)} className="text-xs text-gray-400 hover:text-gray-700 px-1">
                          &#10003;
                        </button>
                      </span>
                    )}
                  </span>
                );
              })}
            </div>
          </div>

          <div className="p-4 bg-white border-t flex justify-end">
            <button
              onClick={() => setConsultStep('exams')}
              className="bg-indigo-600 text-white px-6 py-2.5 rounded-lg text-sm font-bold flex items-center gap-2 hover:bg-indigo-700 transition-all shadow-sm"
            >
              Next: Exams & Investigations <ArrowRight size={16} />
            </button>
          </div>
        </>
      )}
    </>
  );
}
