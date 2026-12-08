// features/nursing/views/IpdNursingPage.jsx
// Extracted from App.jsx (refactor Phase 5: "ipd_nurse" tab). State/handlers used only by this tab now live here.
import { useState } from 'react';
import { Search, Plus, Trash2 } from 'lucide-react';
import { matchesSearch } from '../../../domain/patientAccess';
import { VoiceField, showToast, PriorityToggle } from '../../../shared/ui';
import { useAuth, useHospitalSettings, useWorkspace, usePatients, usePatientActions } from '../../../providers';
import { useBloodRequests } from '../../blood-bank';
import { useDocuments } from '../../../shared/documents/useDocuments';
import { useIpdOrders } from '../../ipd';
import { useWardStats } from '../../../shared/hooks/useWardStats';

export function IpdNursingPage({ activeTab }) {
  const { currentRole } = useAuth();
  const { hospitalInfo, getDeptInfo } = useHospitalSettings();
  const { saveBloodRequests, removeBloodRequest } = useBloodRequests();
  const { getWatermarkHtml } = useDocuments();
  const { ipdNurseWardFilter, setIpdNurseWardFilter } = useWorkspace();
  const { getActiveIpdDay, saveIpdDayVitals, toggleIpdMedGiven, setIpdVitalRef } = useIpdOrders();
  const { getWardStats } = useWardStats();
  const patients = usePatients();
  const { setPatients, updatePatientInDb } = usePatientActions();

  const [ipdPrinted, setIpdPrinted] = useState({});

  const printIpdCasePaper = (patient) => {
    const daysHtml = (patient.dailyOrders || [])
      .map((day) => {
        const vitalsLogStr =
          (day.vitalsLog || []).length > 0
            ? (day.vitalsLog || []).map((v) => `${v.time}: BP ${v.bp}, Pulse ${v.pulse}, Temp ${v.temp}, SpO2 ${v.spo2}`).join('<br/>')
            : 'Not recorded';
        return `
    <div style="margin-bottom:16px;">
      <h4 style="background:#f3f4f6; padding:6px 10px; margin:0 0 6px 0;">${day.label}${day.date ? ` (${day.date})` : ''}</h4>
      <p style="font-size:13px;"><b>Vitals:</b><br/>${vitalsLogStr}</p>
      <p style="font-size:13px;"><b>Medications:</b> ${(day.meds || []).map((m) => `${m.name} (${m.dosage}, ${m.duration})`).join('; ') || 'None'}</p>
      <p style="font-size:13px;"><b>Advice:</b> ${(day.advice || []).map((a) => a.text).join('; ') || 'None'}</p>
        <p style="font-size:13px;"><b>Procedures:</b> ${(day.procedures || []).map((pr) => `${pr.text}${pr.outcome ? ` (${pr.outcome})` : ''}`).join('; ') || 'None'}</p>
    </div>
  `;
      })
      .join('');

    const printWindow = window.open('', '_blank');
    printWindow.document.write(`
        <html><head><title>IPD Case Paper - ${patient.name}</title></head>
      <body style="font-family: Arial, sans-serif; padding: 30px; position: relative;">
      ${getWatermarkHtml()}
      <div style="display:flex; align-items:center; justify-content:center; gap:20px; border-bottom:2px solid #333; padding-bottom:10px; margin-bottom:20px;">
        ${hospitalInfo.logoLeft ? `<img src="${hospitalInfo.logoLeft}" style="height:55px; object-fit:contain;" />` : ''}
        <div style="text-align:center;">
          <h2 style="margin:0;">${hospitalInfo.name}</h2>
          <p style="margin:2px 0; font-size:13px;">${hospitalInfo.address}</p>
        </div>
        ${hospitalInfo.logoRight ? `<img src="${hospitalInfo.logoRight}" style="height:55px; object-fit:contain;" />` : ''}
      </div>
      <p><b>Patient:</b> ${patient.name} | <b>UHID:</b> ${patient.uhid} | <b>Age/Sex:</b> ${patient.age}/${patient.gender}</p>
      <p><b>Diagnosis:</b> ${(patient.diagnoses || []).join(', ')}</p>
       <p><b>Lab Results:</b> ${patient.labResults || 'Pending / None'}</p>
      <hr/><h3>IPD Day-wise Orders</h3>
      ${daysHtml || '<p>No day-wise orders recorded.</p>'}
      <br/><p style="text-align:right;">Doctor's Signature: ___________________</p>
    </body></html>
  `);
    printWindow.document.close();
    printWindow.print();
  };

  // { [patientId]: string }
  const [ipdDrugRequestInputs, setIpdDrugRequestInputs] = useState({});

  const [ipdDrugPriority, setIpdDrugPriority] = useState({}); // { [patientId]: 'Routine' | 'Urgent' }

  // { [patientId]: draft }
  const [ipdNurseSearch, setIpdNurseSearch] = useState('');

  const [ipdNurseExpandedIds, setIpdNurseExpandedIds] = useState({});

  const toggleIpdNurseExpanded = (patientId) => {
    setIpdNurseExpandedIds((prev) => ({ ...prev, [patientId]: !prev[patientId] }));
  };

  // ===== BLOOD BANK =====
  const BLOOD_COMPONENTS = [
    'Whole Blood',
    'PRBC (Packed Red Cells)',
    'FFP (Fresh Frozen Plasma)',
    'Platelets (RDP)',
    'Platelets (SDP)',
    'Cryoprecipitate',
  ];

  const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown'];

  const [bloodInputs, setBloodInputs] = useState({});

  const setBloodInput = (pid, field, val) => setBloodInputs((prev) => ({ ...prev, [pid]: { ...(prev[pid] || {}), [field]: val } }));

  const requestBloodFromBank = (patient) => {
    const inp = bloodInputs[patient.id] || {};
    if (!inp.component) {
      showToast('Please select a blood component.');
      return;
    }
    const req = {
      id: Date.now() + Math.random(),
      component: inp.component,
      units: inp.units || '1',
      bloodGroup: inp.bloodGroup || '',
      urgency: inp.urgency || 'Routine',
      note: inp.note || '',
      status: 'Pending',
      requestedAt: new Date().toLocaleString('en-IN'),
      requestedBy: currentRole?.userName || '',
    };
    saveBloodRequests(patient, [...(patient.bloodRequests || []), req]);
    setBloodInputs((prev) => ({ ...prev, [patient.id]: {} }));
  };

  // IPD Nurse ma dekhato form
  const renderNurseBloodRequest = (p) => {
    const inp = bloodInputs[p.id] || {};
    return (
      <>
        <h5 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">🩸 Request Blood from Blood Bank</h5>
        {(p.bloodRequests || []).length > 0 && (
          <ul className="divide-y border rounded-lg bg-white mb-2">
            {p.bloodRequests.map((r) => (
              <li key={r.id} className="flex items-center justify-between px-3 py-2">
                <span className="text-sm text-gray-800">
                  {r.component} × {r.units} {r.bloodGroup ? `(${r.bloodGroup})` : ''}
                  {r.urgency === 'Urgent' && <span className="ml-1 text-[10px] font-bold text-red-600">URGENT</span>}
                  <span className="text-xs text-gray-400 ml-1">({r.requestedAt})</span>
                </span>
                <span className="flex items-center gap-2">
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${r.status === 'Issued' ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'}`}
                  >
                    {r.status === 'Issued' ? '✓ Issued by Blood Bank' : '⏳ Pending'}
                  </span>
                  {r.status === 'Pending' && (
                    <button onClick={() => removeBloodRequest(p, r.id)} className="text-red-400 hover:text-red-600">
                      <Trash2 size={13} />
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
          <select
            value={inp.component || ''}
            onChange={(e) => setBloodInput(p.id, 'component', e.target.value)}
            className="sm:col-span-2 border rounded-lg px-2 py-2 text-sm bg-white"
          >
            <option value="">Component...</option>
            {BLOOD_COMPONENTS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={inp.bloodGroup || ''}
            onChange={(e) => setBloodInput(p.id, 'bloodGroup', e.target.value)}
            className="border rounded-lg px-2 py-2 text-sm bg-white"
          >
            <option value="">Group</option>
            {BLOOD_GROUPS.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
          <input
            type="number"
            min="1"
            placeholder="Units"
            value={inp.units || ''}
            onChange={(e) => setBloodInput(p.id, 'units', e.target.value)}
            className="border rounded-lg px-2 py-2 text-sm"
          />
          <select
            value={inp.urgency || 'Routine'}
            onChange={(e) => setBloodInput(p.id, 'urgency', e.target.value)}
            className="border rounded-lg px-2 py-2 text-sm bg-white"
          >
            <option value="Routine">Routine</option>
            <option value="Urgent">Urgent</option>
          </select>
          <button
            onClick={() => requestBloodFromBank(p)}
            className="bg-red-600 text-white px-3 py-2 rounded-lg text-sm font-medium hover:bg-red-700"
          >
            Send
          </button>
        </div>
      </>
    );
  };

  const requestIpdDrugFromPharmacy = (patient) => {
    const text = (ipdDrugRequestInputs[patient.id] || '').trim();
    if (!text) return;
    const alreadyActive = (patient.ipdDrugRequests || []).some(
      (r) => r.name.trim().toLowerCase() === text.toLowerCase() && r.status !== 'Sent'
    );
    if (alreadyActive) {
      showToast(
        `"${text}" is already requested and pending at Pharmacy. Avoid sending a duplicate request — this is what causes double stock deduction.`
      );
      return;
    }
    if (!ipdDrugPriority[patient.id]) {
      showToast('Please select Routine or Urgent priority first.');
      return;
    }
    const newRequest = {
      id: Date.now() + Math.random(),
      name: text,
      status: 'Pending',
      priority: ipdDrugPriority[patient.id],
      requestedAt: new Date().toLocaleString('en-IN'),
    };
    const updated = [...(patient.ipdDrugRequests || []), newRequest];
    setPatients((prev) => prev.map((p) => (p.id === patient.id ? { ...p, ipdDrugRequests: updated } : p)));
    updatePatientInDb(patient.dbId, { ipd_drug_requests: updated });
    setIpdDrugRequestInputs((prev) => ({ ...prev, [patient.id]: '' }));
    setIpdDrugPriority((prev) => ({ ...prev, [patient.id]: null }));
  };

  return (
    <div className="max-w-4xl mx-auto space-y-4">
      <h2 className="text-xl font-bold text-gray-700">IPD Nursing — Vitals & Medication Status</h2>
      <div className="bg-white p-3 rounded-xl border shadow-sm flex items-center gap-2">
        <Search size={16} className="text-gray-400 shrink-0" />
        <input
          type="text"
          value={ipdNurseSearch}
          onChange={(e) => setIpdNurseSearch(e.target.value)}
          placeholder="Search by UHID or patient name..."
          className="w-full outline-none text-sm"
        />
      </div>

      <div className={`bg-white p-3 rounded-xl border shadow-sm flex flex-wrap gap-2 items-center ${currentRole?.ward ? 'hidden' : ''}`}>
        <span className="text-xs font-semibold text-gray-500 uppercase px-2">Ward:</span>
        <button
          onClick={() => setIpdNurseWardFilter('All')}
          className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${ipdNurseWardFilter === 'All' ? 'bg-red-600 text-white border-red-600' : 'bg-white text-gray-600 border-gray-300 hover:border-red-300'}`}
        >
          All Wards
        </button>
        {getWardStats().map((w) => (
          <button
            key={w.name}
            onClick={() => setIpdNurseWardFilter(w.name)}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold border flex items-center gap-1.5 ${ipdNurseWardFilter === w.name ? 'bg-red-600 text-white border-red-600' : 'bg-white text-gray-600 border-gray-300 hover:border-red-300'}`}
          >
            {w.name}
            <span className={`text-[10px] ${ipdNurseWardFilter === w.name ? 'text-red-100' : 'text-gray-400'}`}>
              ({w.occupied}/{w.capacity})
            </span>
          </button>
        ))}
      </div>

      {patients.filter(
        (p) => p.status === 'IPD' && matchesSearch(p, ipdNurseSearch) && (ipdNurseWardFilter === 'All' || p.ward === ipdNurseWardFilter)
      ).length === 0 ? (
        <div className="bg-white p-8 rounded-xl border text-center text-gray-400">No matching admitted patients.</div>
      ) : (
        patients
          .filter(
            (p) => p.status === 'IPD' && matchesSearch(p, ipdNurseSearch) && (ipdNurseWardFilter === 'All' || p.ward === ipdNurseWardFilter)
          )
          .map((p) => {
            const activeDay = getActiveIpdDay(p);
            return (
              <div key={p.id} className="bg-white p-4 rounded-xl border shadow-sm space-y-4">
                <div className="flex justify-between items-start">
                  <div>
                    <h3 className="font-bold">
                      {p.name}{' '}
                      <span className="text-sm text-gray-500">
                        ({p.age}, {p.gender})
                      </span>
                    </h3>
                    <p className="text-xs text-gray-500">
                      {p.uhid} • {p.department}
                      {p.ward ? ` • ${p.ward}` : ''}
                    </p>
                    <p className="text-xs font-semibold text-gray-600 mt-0.5">
                      👨‍⚕️ {p.ipdDoctorName || getDeptInfo(p.department).doctorName || 'Not assigned'}
                    </p>
                    <p className="text-sm text-indigo-700 font-medium mt-1">{(p.diagnoses || []).join(', ')}</p>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-1 rounded-full bg-red-100 text-red-700 border border-red-200">
                    ADMITTED
                  </span>
                </div>

                <button
                  onClick={() => toggleIpdNurseExpanded(p.id)}
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 flex items-center gap-1"
                >
                  {ipdNurseExpandedIds[p.id] ? '▲ Hide Details' : '▼ View Details (Vitals, Medications, Advice)'}
                </button>

                {ipdNurseExpandedIds[p.id] && (
                  <>
                    {/* Chief complaint / history reference */}
                    <div className="bg-gray-50 rounded-lg p-3 text-xs text-gray-700 space-y-1">
                      <p>
                        <b>Chief Complaint:</b> {p.complaint || 'Not recorded'}
                      </p>
                      <p>
                        <b>Symptoms:</b> {(p.savedSymptoms || []).map((s) => s.name).join(', ') || 'Not recorded'}
                      </p>
                    </div>

                    {!activeDay ? (
                      <p className="text-sm text-gray-400 italic">No day-wise orders yet from IPD Doctor.</p>
                    ) : (
                      <>
                        {/* Vitals — full editing rights for nurse */}
                        <div>
                          <h5 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">
                            Record Vitals — {activeDay.label}
                          </h5>
                          {(activeDay.vitalsLog || []).length === 0 ? (
                            <p className="text-sm text-gray-400 italic mb-2">No readings recorded yet.</p>
                          ) : (
                            <div className="space-y-1.5 mb-2">
                              {activeDay.vitalsLog.map((v) => (
                                <div key={v.id} className="grid grid-cols-5 gap-2 bg-gray-50 border rounded-lg p-2 items-center">
                                  <div>
                                    <p className="text-[10px] text-gray-400">Time</p>
                                    <p className="text-sm font-bold text-red-600">{v.time}</p>
                                  </div>
                                  <div>
                                    <p className="text-[10px] text-gray-400">BP</p>
                                    <p className="text-sm font-semibold">{v.bp}</p>
                                  </div>
                                  <div>
                                    <p className="text-[10px] text-gray-400">Pulse</p>
                                    <p className="text-sm font-semibold">{v.pulse}</p>
                                  </div>
                                  <div>
                                    <p className="text-[10px] text-gray-400">Temp</p>
                                    <p className="text-sm font-semibold">{v.temp}</p>
                                  </div>
                                  <div>
                                    <p className="text-[10px] text-gray-400">SpO2</p>
                                    <p className="text-sm font-semibold">{v.spo2}</p>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                            <input
                              type="text"
                              placeholder="Time (08:00 AM)"
                              defaultValue=""
                              ref={(el) => setIpdVitalRef(p.id, 'time', el)}
                              className="border rounded-lg px-2 py-2 text-sm focus:ring-2 focus:ring-red-400 outline-none"
                            />
                            <input
                              type="text"
                              placeholder="BP (120/80)"
                              defaultValue=""
                              ref={(el) => setIpdVitalRef(p.id, 'bp', el)}
                              className="border rounded-lg px-2 py-2 text-sm focus:ring-2 focus:ring-red-400 outline-none"
                            />
                            <input
                              type="text"
                              placeholder="Pulse (78)"
                              defaultValue=""
                              ref={(el) => setIpdVitalRef(p.id, 'pulse', el)}
                              className="border rounded-lg px-2 py-2 text-sm focus:ring-2 focus:ring-red-400 outline-none"
                            />
                            <input
                              type="text"
                              placeholder="Temp (98.6)"
                              defaultValue=""
                              ref={(el) => setIpdVitalRef(p.id, 'temp', el)}
                              className="border rounded-lg px-2 py-2 text-sm focus:ring-2 focus:ring-red-400 outline-none"
                            />
                            <input
                              type="text"
                              placeholder="SpO2 (98)"
                              defaultValue=""
                              ref={(el) => setIpdVitalRef(p.id, 'spo2', el)}
                              className="border rounded-lg px-2 py-2 text-sm focus:ring-2 focus:ring-red-400 outline-none"
                            />
                            <button
                              onClick={() => saveIpdDayVitals(p)}
                              className="bg-red-600 text-white px-3 py-2 rounded-lg text-sm font-medium hover:bg-red-700"
                            >
                              + Add Reading
                            </button>
                          </div>
                        </div>

                        {/* Medication given/pending — nurse marks status, cannot add/remove */}
                        <div>
                          <h5 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">
                            Medications — {activeDay.label}{' '}
                            <span className="font-normal text-gray-400">(mark as given after administration)</span>
                          </h5>
                          {activeDay.meds.length === 0 ? (
                            <p className="text-sm text-gray-400 italic mb-2">No medications ordered by doctor yet.</p>
                          ) : (
                            <ul className="divide-y border rounded-lg bg-white mb-2">
                              {activeDay.meds.map((m) => (
                                <li key={m.id} className={`flex items-center justify-between px-3 py-2 ${m.given ? 'bg-green-50' : ''}`}>
                                  <label className="flex items-center gap-2 flex-1 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={!!m.given}
                                      onChange={() => toggleIpdMedGiven(p, activeDay.id, m.id)}
                                      className="w-4 h-4 text-green-600 rounded focus:ring-green-500 shrink-0"
                                    />
                                    <span className={`text-sm ${m.given ? 'text-gray-400 line-through' : 'text-gray-800'}`}>
                                      <span className="font-medium">{m.name}</span> — {m.dosage}, {m.duration}
                                    </span>
                                    {m.given ? (
                                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-green-100 text-green-700 shrink-0">
                                        Given
                                      </span>
                                    ) : (
                                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-yellow-100 text-yellow-700 shrink-0">
                                        Pending
                                      </span>
                                    )}
                                  </label>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>

                        {/* Advice — read only reference */}
                        <div>
                          <h5 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">
                            Doctor's Advice — {activeDay.label}
                          </h5>
                          {(activeDay.advice || []).length === 0 ? (
                            <p className="text-sm text-gray-400 italic">None.</p>
                          ) : (
                            <ul className="text-sm text-gray-700 list-disc pl-5 space-y-1">
                              {activeDay.advice.map((a) => (
                                <li key={a.id}>{a.text}</li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </>
                    )}

                    {/* Drug request to Pharmacy */}
                    <div className="border-t pt-3">{renderNurseBloodRequest(p)}</div>
                    <div className="border-t pt-3">
                      <h5 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">
                        Request Drug from Pharmacy{' '}
                        <span className="ml-3">
                          <PriorityToggle value={ipdDrugPriority[p.id]} onChange={(v) => setIpdDrugPriority((prev) => ({ ...prev, [p.id]: v }))} />
                        </span>
                      </h5>
                      {(p.ipdDrugRequests || []).length > 0 && (
                        <ul className="divide-y border rounded-lg bg-white mb-2">
                          {p.ipdDrugRequests.map((r) => (
                            <li key={r.id} className="flex items-center justify-between px-3 py-2">
                              <span className="text-sm text-gray-800">
                                {r.name} <span className="text-xs text-gray-400">({r.requestedAt})</span>
                              </span>
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${r.status === 'Sent' ? 'bg-green-100 text-green-700' : r.status === 'Rejected' ? 'bg-red-100 text-red-700' : 'bg-yellow-100 text-yellow-700'}`}
                              >
                                {r.status === 'Sent' ? '✓ Sent by Pharmacy' : r.status === 'Rejected' ? `✕ Rejected by Pharmacy${r.rejectReason ? `: ${r.rejectReason}` : ''}` : '⏳ Pending'}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                      <div className="flex gap-2">
                        <VoiceField
                          as="input"
                          type="text"
                          placeholder="e.g., Inj. Ceftriaxone 1g, IV Fluid NS 500ml"
                          value={ipdDrugRequestInputs[p.id] || ''}
                          onChange={(e) => setIpdDrugRequestInputs((prev) => ({ ...prev, [p.id]: e.target.value }))}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              requestIpdDrugFromPharmacy(p);
                            }
                          }}
                          className="flex-1 border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-red-400 outline-none"
                        />
                        <button
                          onClick={() => requestIpdDrugFromPharmacy(p)}
                          className="bg-red-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-red-700 flex items-center gap-1"
                        >
                          <Plus size={16} /> Send to Pharmacy
                        </button>
                      </div>
                    </div>
                  </>
                )}
                <div className="mt-3 flex justify-end">
                  <button
                    onClick={() => {
                      printIpdCasePaper(p);
                      setIpdPrinted((prev) => ({ ...prev, [p.id]: true }));
                    }}
                    className={`px-4 py-2 rounded-lg text-sm font-semibold text-white flex items-center gap-2 ${ipdPrinted[p.id] ? 'bg-green-600 hover:bg-green-700' : 'bg-blue-600 hover:bg-blue-700'}`}
                  >
                    🖨️ {ipdPrinted[p.id] ? 'Re-print Case Paper' : 'Print Case Paper'}
                  </button>
                </div>
              </div>
            );
          })
      )}
    </div>
  );
}
