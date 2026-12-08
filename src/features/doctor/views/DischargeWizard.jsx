// features/doctor/views/DischargeWizard.jsx
// Extracted from App.jsx (refactor Phase 5: "x" tab). State/handlers used only by this tab now live here.
import { Activity, AlertTriangle, Sparkles, CheckCircle2 } from 'lucide-react';
import { VoiceField, HospitalReferralPicker } from '../../../shared/ui';
import { useDocuments } from '../../../shared/documents/useDocuments';
import { useConsultation } from '../state/ConsultationProvider';

export function DischargeWizard() {
  const { printDischargeSummary, shareDischargeSummaryAsPDF } = useDocuments();
  const {
    addDischargeExtraMed,
    confirmDischargeAndSendToPharmacy,
    consentGiverName,
    consentMobile,
    consentReason,
    consentRelation,
    dischargeExtraMed,
    dischargeMedsDraft,
    dischargeOutcome,
    dischargePatient,
    dischargeStep,
    dischargeSummary,
    dischargeSummaryError,
    dischargeSummaryLoading,
    generateDischargeSummary,
    getPickedDischargeMeds,
    referredHospital,
    setReferredHospital,
    startManualDischargeSummary,
    setConsentGiverName,
    setConsentMobile,
    setConsentReason,
    setConsentRelation,
    setDischargeExtraMed,
    setDischargeMedsDraft,
    setDischargeOutcome,
    setDischargeStep,
    setDischargeSummary,
    setShowDischargeModal,
    showDischargeModal,
    updateDischargeMed,
  } = useConsultation();

  return (
    <>
      {showDischargeModal && dischargePatient && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-start sm:items-center justify-center z-50 p-2 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl flex flex-col max-h-[90vh]">
            <div className="p-5 border-b flex justify-between items-center">
              <div>
                <h3 className="text-lg font-bold text-gray-900">Discharge — {dischargePatient.name}</h3>
                <p className="text-xs text-gray-500">
                  {dischargePatient.uhid} • Step {dischargeStep} of 3
                </p>
              </div>
              <button onClick={() => setShowDischargeModal(false)} className="text-gray-400 hover:text-gray-600 text-xl">
                &times;
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {dischargeStep === 1 && (
                <>
                  <h4 className="text-sm font-bold text-gray-700 mb-2">Discharge Outcome</h4>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {['Cured / Recovered', 'Relieved / Improved', 'LAMA', 'DAMA', 'Referred', 'Absconded', 'Death / Expired'].map((opt) => (
                      <button
                        key={opt}
                        onClick={() => setDischargeOutcome(opt)}
                        className={`px-3 py-2.5 rounded-lg text-sm font-medium border text-left ${
                          dischargeOutcome === opt
                            ? 'bg-purple-600 text-white border-purple-600'
                            : 'bg-white text-gray-700 border-gray-300 hover:border-purple-300'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>

                  {['LAMA', 'DAMA', 'Referred', 'Death / Expired'].includes(dischargeOutcome) && (
                    <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 mt-4 space-y-3">
                      <h5 className="text-xs font-bold text-amber-700 uppercase tracking-wider">Consent / Notification Details</h5>
                      {dischargeOutcome === 'Referred' && <HospitalReferralPicker value={referredHospital} onChange={setReferredHospital} />}
                      <div className="grid grid-cols-2 gap-3">
                        <input
                          type="text"
                          placeholder="Consent Giver Name"
                          value={consentGiverName}
                          onChange={(e) => setConsentGiverName(e.target.value)}
                          className="border rounded-lg px-3 py-2 text-sm"
                        />
                        <input
                          type="text"
                          placeholder="Relation with Patient"
                          value={consentRelation}
                          onChange={(e) => setConsentRelation(e.target.value)}
                          className="border rounded-lg px-3 py-2 text-sm"
                        />
                        <input
                          type="text"
                          placeholder="Mobile Number"
                          value={consentMobile}
                          onChange={(e) => setConsentMobile(e.target.value)}
                          className="border rounded-lg px-3 py-2 text-sm"
                        />
                        <input
                          type="text"
                          placeholder="Reason / Remarks"
                          value={consentReason}
                          onChange={(e) => setConsentReason(e.target.value)}
                          className="border rounded-lg px-3 py-2 text-sm"
                        />
                      </div>
                    </div>
                  )}
                </>
              )}

              {dischargeStep === 2 && (
                <>
                  {dischargeSummaryLoading ? (
                    <div className="flex flex-col items-center justify-center text-purple-600 py-10 space-y-3">
                      <Activity size={32} className="animate-spin" />
                      <p className="text-sm font-medium">Generating discharge summary...</p>
                      <button
                        type="button"
                        onClick={() => startManualDischargeSummary()}
                        className="text-xs font-bold text-purple-700 underline"
                      >
                        AI slow che? Write manually instead
                      </button>
                    </div>
                  ) : dischargeSummaryError ? (
                    <div className="bg-red-50 border border-red-200 text-red-700 p-4 rounded-lg flex items-start gap-3">
                      <AlertTriangle className="shrink-0 mt-0.5" size={18} />
                      <div>
                        <p className="text-sm">{dischargeSummaryError}</p>
                        <div className="flex flex-wrap gap-2 mt-2">
                          <button
                            type="button"
                            onClick={() => startManualDischargeSummary()}
                            className="bg-purple-600 text-white px-3 py-1.5 rounded-lg text-xs font-bold"
                          >
                            ✍️ Write Summary Manually
                          </button>
                          <button
                            type="button"
                            onClick={generateDischargeSummary}
                            className="bg-white border border-purple-300 text-purple-700 px-3 py-1.5 rounded-lg text-xs font-bold"
                          >
                            🔄 Try AI Again
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex justify-between items-center mb-2">
                        <div className="flex items-center gap-2">
                          <h4 className="text-sm font-bold text-gray-700">Discharge Summary (AI or manual, editable)</h4>
                          <button
                            type="button"
                            onClick={() => {
                              if (window.confirm('Replace current text with a blank manual template?')) startManualDischargeSummary(true);
                            }}
                            className="text-[11px] font-bold px-2 py-1 rounded border border-gray-300 text-gray-600 hover:bg-gray-100"
                          >
                            ✍️ Blank Template
                          </button>
                        </div>
                        <button
                          onClick={generateDischargeSummary}
                          className="text-xs text-purple-600 font-semibold flex items-center gap-1 hover:text-purple-800"
                        >
                          <Sparkles size={12} /> Regenerate
                        </button>
                      </div>
                      <VoiceField
                        as="textarea"
                        value={dischargeSummary}
                        onChange={(e) => setDischargeSummary(e.target.value)}
                        rows={16}
                        className="w-full border border-gray-300 rounded-lg p-3 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-purple-400"
                      />
                    </>
                  )}
                </>
              )}

              {dischargeStep === 3 && (
                <div className="space-y-4">
                  <div className="bg-gray-50 border rounded-lg p-4">
                    <p className="text-sm">
                      <b>Outcome:</b> {dischargeOutcome}
                    </p>
                    {['LAMA', 'DAMA', 'Referred', 'Death / Expired'].includes(dischargeOutcome) && (
                      <p className="text-sm mt-1">
                        <b>Consent:</b> {consentGiverName} ({consentRelation}), {consentMobile}
                      </p>
                    )}
                    {dischargeOutcome === 'Referred' && referredHospital && (
                      <p className="text-sm mt-1">
                        <b>Referred To:</b> {referredHospital}
                      </p>
                    )}
                    <p className="text-sm mt-1">
                      <b>Summary:</b> Ready ({dischargeSummary.length} chars)
                    </p>
                    <div className="mt-3 pt-3 border-t">
                      <div className="flex items-center justify-between mb-2">
                        <p className="text-xs font-bold text-gray-500 uppercase">Take-home medicines (tick = discharge ma aapvani)</p>
                        <button
                          type="button"
                          onClick={() =>
                            setDischargeMedsDraft((prev) => prev.map((x) => (parseInt(x.daysLeft) > 0 ? { ...x, selected: true } : x)))
                          }
                          className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800"
                        >
                          Tick all with days left
                        </button>
                      </div>
                      {dischargeMedsDraft.length === 0 ? (
                        <p className="text-xs text-gray-400 italic mb-2">IPD ma koi medicine nathi.</p>
                      ) : (
                        <table className="w-full text-sm mb-2">
                          <thead>
                            <tr className="text-left text-[11px] text-gray-500">
                              <th className="p-1 w-8"></th>
                              <th className="p-1">Medicine</th>
                              <th className="p-1">Dosage</th>
                              <th className="p-1">Course</th>
                              <th className="p-1 w-24">Days to give</th>
                            </tr>
                          </thead>
                          <tbody>
                            {dischargeMedsDraft.map((m, i) => (
                              <tr key={m.key} className={m.selected ? 'bg-green-50' : ''}>
                                <td className="p-1">
                                  <input
                                    type="checkbox"
                                    checked={m.selected}
                                    onChange={(e) => updateDischargeMed(i, 'selected', e.target.checked)}
                                    className="w-4 h-4"
                                  />
                                </td>
                                <td className="p-1 font-medium">{m.name}</td>
                                <td className="p-1">
                                  <input
                                    type="text"
                                    value={m.dosage || ''}
                                    onChange={(e) => updateDischargeMed(i, 'dosage', e.target.value)}
                                    className="w-24 border rounded px-1 py-0.5 text-xs"
                                  />
                                </td>
                                <td className="p-1 text-[11px] text-gray-500">{m.note}</td>
                                <td className="p-1">
                                  <input
                                    type="number"
                                    min="1"
                                    value={m.daysLeft}
                                    onChange={(e) => updateDischargeMed(i, 'daysLeft', e.target.value)}
                                    className="w-20 border rounded px-1 py-0.5 text-xs"
                                  />
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                      <div className="grid grid-cols-12 gap-1.5">
                        <input
                          type="text"
                          placeholder="Navi medicine"
                          value={dischargeExtraMed.name}
                          onChange={(e) => setDischargeExtraMed((p) => ({ ...p, name: e.target.value }))}
                          className="col-span-5 border rounded px-2 py-1 text-xs"
                        />
                        <input
                          type="text"
                          placeholder="1-0-1"
                          value={dischargeExtraMed.dosage}
                          onChange={(e) => setDischargeExtraMed((p) => ({ ...p, dosage: e.target.value }))}
                          className="col-span-3 border rounded px-2 py-1 text-xs"
                        />
                        <input
                          type="number"
                          placeholder="Days"
                          value={dischargeExtraMed.days}
                          onChange={(e) => setDischargeExtraMed((p) => ({ ...p, days: e.target.value }))}
                          className="col-span-2 border rounded px-2 py-1 text-xs"
                        />
                        <button
                          type="button"
                          onClick={addDischargeExtraMed}
                          className="col-span-2 bg-gray-800 text-white rounded text-xs font-semibold"
                        >
                          + Add
                        </button>
                      </div>
                    </div>
                  </div>
                  <p className="text-xs text-gray-500">Confirming will move this patient to Pharmacy for final medicine dispensing.</p>
                </div>
              )}
            </div>

            <div className="p-4 border-t flex justify-between items-center bg-gray-50 rounded-b-2xl">
              <button
                onClick={() => (dischargeStep === 1 ? setShowDischargeModal(false) : setDischargeStep(dischargeStep - 1))}
                className="bg-white border text-gray-600 px-5 py-2.5 rounded-lg text-sm font-semibold hover:bg-gray-100"
              >
                {dischargeStep === 1 ? 'Cancel' : '← Back'}
              </button>

              {dischargeStep === 1 && (
                <button
                  disabled={
                    !dischargeOutcome ||
                    (['LAMA', 'DAMA', 'Referred', 'Death / Expired'].includes(dischargeOutcome) &&
                      (!consentGiverName.trim() || !consentMobile.trim())) ||
                    (dischargeOutcome === 'Referred' && !referredHospital.trim())
                  }
                  onClick={() => {
                    setDischargeStep(2);
                    generateDischargeSummary();
                  }}
                  className="bg-purple-600 text-white px-6 py-2.5 rounded-lg text-sm font-bold disabled:opacity-40 disabled:cursor-not-allowed hover:bg-purple-700"
                >
                  Next: Generate Summary →
                </button>
              )}

              {dischargeStep === 2 && (
                <button
                  disabled={!dischargeSummary.trim() || dischargeSummaryLoading}
                  onClick={() => setDischargeStep(3)}
                  className="bg-purple-600 text-white px-6 py-2.5 rounded-lg text-sm font-bold disabled:opacity-40 disabled:cursor-not-allowed hover:bg-purple-700"
                >
                  Next: Confirm →
                </button>
              )}
              {dischargeStep === 3 && (
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() =>
                      printDischargeSummary({
                        ...dischargePatient,
                        dischargeOutcome,
                        referredToHospital: dischargeOutcome === 'Referred' ? referredHospital : '',
                        referralReason: dischargeOutcome === 'Referred' ? consentReason : '',
                        dischargeSummary,
                        dischargeMeds: getPickedDischargeMeds(),
                        dischargedAt: dischargePatient.dischargedAt || new Date().toISOString(),
                      })
                    }
                    className="bg-blue-600 text-white px-5 py-2.5 rounded-lg text-sm font-bold hover:bg-blue-700"
                  >
                    🖨️ Print Discharge Paper
                  </button>

                  <button
                    onClick={confirmDischargeAndSendToPharmacy}
                    className="bg-green-700 text-white px-6 py-2.5 rounded-lg text-sm font-bold hover:bg-green-800 flex items-center gap-2"
                  >
                    <CheckCircle2 size={16} /> Confirm Discharge & Send to Pharmacy
                  </button>

                  <button
                    onClick={() =>
                      shareDischargeSummaryAsPDF({
                        ...dischargePatient,
                        dischargeOutcome,
                        referredToHospital: dischargeOutcome === 'Referred' ? referredHospital : '',
                        referralReason: dischargeOutcome === 'Referred' ? consentReason : '',
                        dischargeSummary,
                        dischargeMeds: getPickedDischargeMeds(),
                        dischargedAt: dischargePatient.dischargedAt || new Date().toISOString(),
                      })
                    }
                    className="bg-emerald-600 text-white px-4 py-2.5 rounded-lg text-sm font-bold hover:bg-emerald-700"
                  >
                    📄 Send PDF via WhatsApp/email
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
