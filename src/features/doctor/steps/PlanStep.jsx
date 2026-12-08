// features/doctor/steps/PlanStep.jsx
// Split out of DoctorPage.jsx (refactor: smaller files). Same JSX, same hooks; renders nothing unless its condition holds.
import { useConsultation } from '../state/ConsultationProvider';
import { useAuth } from '../../../providers';
import { useDocuments } from '../../../shared/documents/useDocuments';
import { Activity, Sparkles, AlertTriangle, Trash2, Plus, CheckCircle2 } from 'lucide-react';
import GmsclStockBadge from '../../../components/GmsclStockBadge';
import { VoiceField } from '../../../shared/ui';

export function PlanStep() {
  const {
    acceptedDiagnosis,
    addManualAdvice,
    addManualMedicine,
    addManualProcedure,
    aiRouteOfCare,
    aiRxError,
    aiRxLoading,
    consultStep,
    finishConsultation,
    followUpAdvice,
    generateAIPrescription,
    getLivePlanPatient,
    manualAdviceInput,
    manualProcedureInput,
    medDosage,
    medDuration,
    medName,
    nonPharmManagement,
    planSubTab,
    prescriptions,
    removeMedicine,
    removeNonPharmItem,
    requiresIVAdmission,
    routeOverride,
    setConsultStep,
    setFollowUpAdvice,
    setManualAdviceInput,
    setManualProcedureInput,
    setMedDosage,
    setMedDuration,
    setMedName,
    setPlanSubTab,
    setRouteOverride,
    sharePrescription,
  } = useConsultation();
  const { currentRole } = useAuth();
  const { printPrescription } = useDocuments();

  return (
    <>
      {consultStep === 'plan' && (
        <div className="flex-1 flex flex-col overflow-hidden bg-slate-50">
          <div className="p-4 border-b bg-white flex justify-between items-center shadow-sm z-10">
            <div>
              <h3 className="font-bold text-gray-900 text-lg flex items-center gap-2">Treatment Plan</h3>
              <div className="text-xs text-gray-500 mt-1 flex flex-wrap gap-1 items-center">
                Diagnosis:
                {acceptedDiagnosis.map((d, i) => (
                  <span key={i} className="bg-indigo-100 text-indigo-800 px-2 py-0.5 rounded font-medium">
                    {d}
                  </span>
                ))}
              </div>
            </div>
            <button
              onClick={generateAIPrescription}
              disabled={aiRxLoading || acceptedDiagnosis.length === 0}
              className="bg-purple-600 text-white px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-2 hover:bg-purple-700 transition-all shadow-sm disabled:opacity-50"
            >
              {aiRxLoading ? <Activity size={16} className="animate-spin" /> : <Sparkles size={16} />}
              Auto-Generate Rx
            </button>
          </div>

          {/* Sub-tabs for Rx / Procedures / Non-Pharma / Follow-up */}
          <div className="flex border-b bg-gray-50 px-4 gap-1 overflow-x-auto">
            {[
              { id: 'rx', label: 'Prescription (Rx)', count: prescriptions.length },
              { id: 'procedures', label: 'Procedures', count: nonPharmManagement.filter((i) => i.type === 'Procedure').length },
              { id: 'nonpharm', label: 'Non-Pharma Advice', count: nonPharmManagement.filter((i) => i.type === 'Advice').length },
              { id: 'followup', label: 'Follow-up', count: followUpAdvice.trim() ? 1 : 0 },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setPlanSubTab(tab.id)}
                className={`px-4 py-2.5 text-sm font-medium border-b-2 whitespace-nowrap flex items-center gap-1.5 ${
                  planSubTab === tab.id ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-gray-500 hover:text-gray-700'
                }`}
              >
                {tab.label}
                {tab.count > 0 && (
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                      planSubTab === tab.id ? 'bg-indigo-100 text-indigo-700' : 'bg-gray-200 text-gray-600'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-6">
            {aiRxError && (
              <div className="bg-red-50 text-red-600 p-3 rounded-lg text-sm flex gap-2 items-center">
                <AlertTriangle size={16} /> {aiRxError}
              </div>
            )}

            {planSubTab === 'rx' && (
              <>
                <div className="bg-white rounded-xl border shadow-sm overflow-hidden">
                  {prescriptions.length === 0 ? (
                    <div className="p-8 text-center text-gray-400 text-sm">
                      No medications added yet. <br />
                      Use AI generation or add manually below.
                    </div>
                  ) : (
                    <ul className="divide-y">
                      {prescriptions.map((med, idx) => (
                        <li key={med.id} className="p-4 flex justify-between items-start hover:bg-gray-50">
                          <div className="flex items-start gap-3">
                            <div className="mt-1 bg-blue-100 text-blue-700 w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold">
                              {idx + 1}
                            </div>
                            <div>
                              <h5 className="font-bold text-gray-900">
                                {med.name}
                                <GmsclStockBadge facilityId={currentRole?.hospitalId} medicineName={med.name} />
                              </h5>
                              <div className="flex gap-4 mt-1 text-sm text-gray-600">
                                <span className="font-medium bg-gray-100 px-2 rounded">{med.dosage}</span>
                                <span>
                                  for <span className="font-medium text-gray-800">{med.duration}</span>
                                </span>
                              </div>
                              {med.note && <p className="text-xs text-gray-500 mt-1.5 italic">{med.note}</p>}
                            </div>
                          </div>
                          <button onClick={() => removeMedicine(med.id)} className="text-red-400 hover:text-red-600 p-1">
                            <Trash2 size={16} />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="bg-white rounded-xl border border-dashed border-gray-300 p-4 shadow-sm">
                  <h4 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-3">Add Medication Manually</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-5">
                      <VoiceField
                        as="input"
                        type="text"
                        placeholder="Medicine Name (e.g., Tab. Azithromycin 500mg)"
                        value={medName}
                        onChange={(e) => setMedName(e.target.value)}
                        className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <input
                        type="text"
                        placeholder="Dosage (e.g., 1-0-1)"
                        value={medDosage}
                        onChange={(e) => setMedDosage(e.target.value)}
                        className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <input
                        type="text"
                        placeholder="Days"
                        value={medDuration}
                        onChange={(e) => setMedDuration(e.target.value)}
                        className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <button
                        onClick={addManualMedicine}
                        className="w-full bg-gray-800 text-white px-3 py-2 rounded-lg text-sm font-medium hover:bg-gray-900 transition-colors h-full flex justify-center items-center"
                      >
                        <Plus size={16} /> Add
                      </button>
                    </div>
                  </div>
                </div>
              </>
            )}

            {planSubTab === 'procedures' && (
              <div className="bg-white rounded-xl border shadow-sm p-4">
                <h4 className="text-xs font-bold text-purple-700 uppercase tracking-wider mb-2">Procedural Management</h4>
                {nonPharmManagement.filter((item) => item.type === 'Procedure').length === 0 ? (
                  <p className="text-sm text-gray-400 italic mb-2">None added.</p>
                ) : (
                  <ul className="divide-y border rounded-lg mb-2">
                    {nonPharmManagement.map(
                      (item, idx) =>
                        item.type === 'Procedure' && (
                          <li key={idx} className="p-3 flex items-start justify-between gap-2">
                            <span className="text-sm text-gray-800">{item.text}</span>
                            <button onClick={() => removeNonPharmItem(idx)} className="text-red-400 hover:text-red-600 p-1 shrink-0">
                              <Trash2 size={14} />
                            </button>
                          </li>
                        )
                    )}
                  </ul>
                )}
                <div className="flex gap-2">
                  <VoiceField
                    as="input"
                    type="text"
                    placeholder="e.g., Incision & drainage, suturing, splinting, referral"
                    value={manualProcedureInput}
                    onChange={(e) => setManualProcedureInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addManualProcedure();
                      }
                    }}
                    className="flex-1 border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-purple-400 outline-none"
                  />
                  <button
                    onClick={addManualProcedure}
                    className="bg-purple-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-purple-700 flex items-center gap-1"
                  >
                    <Plus size={16} /> Add
                  </button>
                </div>
              </div>
            )}

            {planSubTab === 'nonpharm' && (
              <div className="bg-white rounded-xl border shadow-sm p-4">
                <h4 className="text-xs font-bold text-amber-700 uppercase tracking-wider mb-2">Non-Pharmacological Advice</h4>
                {nonPharmManagement.filter((item) => item.type === 'Advice').length === 0 ? (
                  <p className="text-sm text-gray-400 italic mb-2">None added.</p>
                ) : (
                  <ul className="divide-y border rounded-lg mb-2">
                    {nonPharmManagement.map(
                      (item, idx) =>
                        item.type === 'Advice' && (
                          <li key={idx} className="p-3 flex items-start justify-between gap-2">
                            <span className="text-sm text-gray-800">{item.text}</span>
                            <button onClick={() => removeNonPharmItem(idx)} className="text-red-400 hover:text-red-600 p-1 shrink-0">
                              <Trash2 size={14} />
                            </button>
                          </li>
                        )
                    )}
                  </ul>
                )}
                <div className="flex gap-2">
                  <VoiceField
                    as="input"
                    type="text"
                    placeholder="e.g., Diet advice, rest, plenty of fluids, wound care"
                    value={manualAdviceInput}
                    onChange={(e) => setManualAdviceInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addManualAdvice();
                      }
                    }}
                    className="flex-1 border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-amber-400 outline-none"
                  />
                  <button
                    onClick={addManualAdvice}
                    className="bg-amber-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-amber-700 flex items-center gap-1"
                  >
                    <Plus size={16} /> Add
                  </button>
                </div>
              </div>
            )}

            {planSubTab === 'followup' && (
              <div className="bg-white rounded-xl border shadow-sm p-4">
                <label className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2 block">
                  Advice & Follow-up Instructions
                </label>
                <VoiceField
                  as="textarea"
                  value={followUpAdvice}
                  onChange={(e) => setFollowUpAdvice(e.target.value)}
                  rows={4}
                  placeholder="e.g., Review after 5 days, drink plenty of fluids, return if fever persists >3 days"
                  className="w-full border border-gray-300 rounded-lg p-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                />
              </div>
            )}
          </div>

          {(aiRouteOfCare === 'IPD' ||
            requiresIVAdmission(
              prescriptions,
              nonPharmManagement.filter((i) => i.type === 'Procedure')
            )) && (
            <div className="mx-4 mt-3 bg-red-50 border border-red-200 rounded-lg p-1 flex items-start gap-3">
              <AlertTriangle className="text-red-500 shrink-0 mt-0.5" size={18} />
              <div className="flex-1">
                <p className="text-sm font-semibold text-red-800">IV therapy / inpatient care recommended</p>
                <p className="text-xs text-red-600 mt-0.5">
                  {aiRouteOfCare === 'IPD' ? 'AI assessment suggests IPD admission. ' : 'IV medication detected in the prescription. '}
                  This patient will be routed to IPD instead of Pharmacy unless overridden below.
                </p>
                <div className="flex gap-2 mt-2">
                  <button
                    onClick={() => setRouteOverride('IPD')}
                    className={`text-xs px-3 py-1 rounded-full border font-medium ${routeOverride !== 'OPD' ? 'bg-red-600 text-white border-red-600' : 'bg-white text-red-700 border-red-300'}`}
                  >
                    Keep as IPD
                  </button>
                  <button
                    onClick={() => setRouteOverride('OPD')}
                    className={`text-xs px-3 py-1 rounded-full border font-medium ${routeOverride === 'OPD' ? 'bg-gray-800 text-white border-gray-800' : 'bg-white text-gray-600 border-gray-300'}`}
                  >
                    Override → Send to Pharmacy (OPD)
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="p-4 bg-white border-t flex justify-between gap-3 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)]">
            <button
              onClick={() => setConsultStep('diagnosis')}
              className="bg-white border text-gray-600 px-6 py-2.5 rounded-lg text-sm font-semibold hover:bg-gray-50"
            >
              ← Back
            </button>
            <div className="flex items-center gap-4">
              <button
                onClick={() => printPrescription(getLivePlanPatient())}
                className="bg-blue-600 text-white px-6 py-2.5 rounded-lg text-sm font-bold flex items-center gap-2 hover:bg-blue-700 transition-colors shadow-sm"
              >
                Print Case Paper
              </button>
              <button
                onClick={() => sharePrescription({ ...getLivePlanPatient(), prescriptions, diagnoses: acceptedDiagnosis, followUpAdvice })}
                className="bg-green-500 text-white px-4 py-2.5 rounded-lg text-sm font-bold hover:bg-green-600"
              >
                📱 WhatsApp/Email
              </button>
              <button
                onClick={finishConsultation}
                className="bg-green-600 text-white px-8 py-2.5 rounded-lg text-sm font-bold flex items-center gap-2 hover:bg-green-700 transition-colors shadow-sm"
              >
                <CheckCircle2 size={18} /> Send to Pharmacy / Admission Desk
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
