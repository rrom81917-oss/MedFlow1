// features/ipd/components/IpdPatientDetails.jsx
// Split out of IpdPage.jsx (refactor: smaller files). Same JSX, same hooks; renders nothing unless its condition holds.
import { useConsultation } from '../../doctor';
import { useWorkspace, useHospitalSettings } from '../../../providers';
import { Plus } from 'lucide-react';
import { VoiceField, DepartmentPickerButton, PriorityToggle } from '../../../shared/ui';
import { getNoteType } from '../../../domain/patientAccess';
import { getTestCategory } from '../../../domain/labTests';
import { IpdDayOrders } from './IpdDayOrders';
import { IpdDeliveryNote } from './IpdDeliveryNote';
import { IpdReferrals } from './IpdReferrals';

export function IpdPatientDetails({ p }) {
  const {
    addIpdDay,
    addIpdInvestigation,
    addReferral,
    ipdEditingDateFor,
    ipdExpandedIds,
    ipdInvestigationInputs,
    ipdLabPriority,
    setIpdLabPriority,
    ipdReferralPatientId,
    referralDeptSearch,
    referralReason,
    referralTargetDept,
    removeIpdDay,
    removeIpdInvestigation,
    saveDeliveryDetails,
    setDeliveryField,
    setIpdEditingDateFor,
    setIpdInvestigationInputs,
    setIpdReferralPatientId,
    setReferralDeptSearch,
    setReferralReason,
    setReferralTargetDept,
    setShowReferralForm,
    showReferralForm,
    updateIpdDayDate,
  } = useConsultation();
  const { ipdActiveDayMap, setIpdActiveDayMap } = useWorkspace();
  const { activeDepartmentNames } = useHospitalSettings();

  return (
    <>
      {ipdExpandedIds[p.id] && (
        <>
          <div className="mt-3">
            <h4 className="text-xs font-bold text-gray-400 uppercase mb-2">Day-wise Orders</h4>

            {/* Day tabs */}
            <div className="flex flex-wrap gap-2 mb-3">
              {(p.dailyOrders || []).map((day) => {
                const isActive = (ipdActiveDayMap[p.id] || (p.dailyOrders || [])[(p.dailyOrders || []).length - 1]?.id) === day.id;
                const isEditingDate = ipdEditingDateFor === day.id;
                return (
                  <div
                    key={day.id}
                    className={`flex items-center rounded-full border overflow-hidden ${isActive ? 'bg-red-600 border-red-600' : 'bg-white border-gray-300'}`}
                  >
                    <button
                      onClick={() => setIpdActiveDayMap((prev) => ({ ...prev, [p.id]: day.id }))}
                      className={`px-3 py-1.5 text-xs font-semibold ${isActive ? 'text-white' : 'text-gray-600 hover:text-red-600'}`}
                    >
                      {day.label}
                    </button>
                    {isEditingDate ? (
                      <input
                        type="text"
                        defaultValue={day.date || ''}
                        autoFocus
                        onBlur={(e) => {
                          updateIpdDayDate(p, day.id, e.target.value);
                          setIpdEditingDateFor(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            updateIpdDayDate(p, day.id, e.target.value);
                            setIpdEditingDateFor(null);
                          }
                        }}
                        className="text-xs px-1 py-1 w-24 border-l outline-none text-gray-800"
                      />
                    ) : (
                      <button
                        onClick={() => setIpdEditingDateFor(day.id)}
                        title="Edit date"
                        className={`px-1.5 py-1.5 text-[11px] ${isActive ? 'text-red-100 hover:text-white' : 'text-gray-500 hover:text-red-600'}`}
                      >
                        {day.date || 'set date'}
                      </button>
                    )}
                    <button
                      onClick={() => removeIpdDay(p, day.id)}
                      title="Delete this day"
                      className={`px-2 py-1.5 text-xs font-bold ${isActive ? 'text-red-100 hover:text-white' : 'text-gray-400 hover:text-red-600'}`}
                    >
                      ×
                    </button>
                  </div>
                );
              })}
              <button
                onClick={() => addIpdDay(p)}
                className="px-3 py-1.5 rounded-full text-xs font-semibold border border-dashed border-gray-400 text-gray-600 hover:border-red-400 hover:text-red-600 flex items-center gap-1"
              >
                <Plus size={12} /> New Day
              </button>
            </div>

            <IpdDayOrders p={p} />
          </div>

          <IpdDeliveryNote p={p} />

          {(p.department === 'OBG & Gynec' || p.department === 'General Surgery') && getNoteType(p) === 'delivery' && (
            <div className="mt-4 border-t pt-4 space-y-3">
              <h5 className="text-xs font-bold text-pink-600 uppercase tracking-wider">
                Delivery / Birth Details {p.deliveryDetails?.modeOfDelivery ? '✓ Recorded' : '(not recorded yet)'}
              </h5>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-pink-50 border border-pink-200 rounded-lg p-3">
                <div>
                  <label className="text-[10px] font-bold text-gray-500 uppercase">Mode of Delivery</label>
                  <select
                    defaultValue={p.deliveryDetails?.modeOfDelivery || ''}
                    onChange={(e) => setDeliveryField(p.id, 'modeOfDelivery', e.target.value)}
                    className="w-full border rounded-lg px-2 py-1.5 text-sm bg-white"
                  >
                    <option value="">Select...</option>
                    <option value="Normal Vaginal Delivery (NVD)">Normal Vaginal Delivery (NVD)</option>
                    <option value="Assisted Vaginal Delivery (Forceps/Vacuum)">Assisted Vaginal Delivery (Forceps/Vacuum)</option>
                    <option value="LSCS (Emergency)">LSCS (Emergency)</option>
                    <option value="LSCS (Elective)">LSCS (Elective)</option>
                    <option value="Abortion / MTP">Abortion / MTP</option>
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-bold text-gray-500 uppercase">Date & Time of Delivery</label>
                  <input
                    type="text"
                    placeholder="DD/MM/YYYY, HH:MM"
                    defaultValue={p.deliveryDetails?.dateTime || ''}
                    onChange={(e) => setDeliveryField(p.id, 'dateTime', e.target.value)}
                    className="w-full border rounded-lg px-2 py-1.5 text-sm bg-white"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-gray-500 uppercase">Baby Sex</label>
                  <select
                    defaultValue={p.deliveryDetails?.babySex || ''}
                    onChange={(e) => setDeliveryField(p.id, 'babySex', e.target.value)}
                    className="w-full border rounded-lg px-2 py-1.5 text-sm bg-white"
                  >
                    <option value="">Select...</option>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Ambiguous">Ambiguous</option>
                    <option value="Stillbirth">Stillbirth</option>
                    <option value="Twins">Twins</option>
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-bold text-gray-500 uppercase">Birth Weight (kg)</label>
                  <input
                    type="text"
                    placeholder="e.g., 2.8"
                    defaultValue={p.deliveryDetails?.birthWeight || ''}
                    onChange={(e) => setDeliveryField(p.id, 'birthWeight', e.target.value)}
                    className="w-full border rounded-lg px-2 py-1.5 text-sm bg-white"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-gray-500 uppercase">Apgar Score (1 min)</label>
                  <input
                    type="text"
                    placeholder="e.g., 8"
                    defaultValue={p.deliveryDetails?.apgar1min || ''}
                    onChange={(e) => setDeliveryField(p.id, 'apgar1min', e.target.value)}
                    className="w-full border rounded-lg px-2 py-1.5 text-sm bg-white"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-gray-500 uppercase">Apgar Score (5 min)</label>
                  <input
                    type="text"
                    placeholder="e.g., 9"
                    defaultValue={p.deliveryDetails?.apgar5min || ''}
                    onChange={(e) => setDeliveryField(p.id, 'apgar5min', e.target.value)}
                    className="w-full border rounded-lg px-2 py-1.5 text-sm bg-white"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-gray-500 uppercase">Condition of Mother</label>
                  <input
                    type="text"
                    placeholder="e.g., Stable, vitals normal"
                    defaultValue={p.deliveryDetails?.motherCondition || ''}
                    onChange={(e) => setDeliveryField(p.id, 'motherCondition', e.target.value)}
                    className="w-full border rounded-lg px-2 py-1.5 text-sm bg-white"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-gray-500 uppercase">Condition of Baby</label>
                  <input
                    type="text"
                    placeholder="e.g., Active, crying well"
                    defaultValue={p.deliveryDetails?.babyCondition || ''}
                    onChange={(e) => setDeliveryField(p.id, 'babyCondition', e.target.value)}
                    className="w-full border rounded-lg px-2 py-1.5 text-sm bg-white"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-[10px] font-bold text-gray-500 uppercase">Additional Notes</label>
                  <VoiceField
                    as="textarea"
                    rows={2}
                    placeholder="Complications, episiotomy, PPH, etc."
                    defaultValue={p.deliveryDetails?.notes || ''}
                    onChange={(e) => setDeliveryField(p.id, 'notes', e.target.value)}
                    className="w-full border rounded-lg px-2 py-1.5 text-sm bg-white"
                  />
                </div>
              </div>
              <button
                onClick={() => saveDeliveryDetails(p)}
                className="bg-pink-600 text-white px-4 py-2 rounded-lg text-sm font-semibold hover:bg-pink-700"
              >
                Save Delivery / Birth Details
              </button>
            </div>
          )}

          <div className="mt-4 border-t pt-4 space-y-3">
            <div className="flex items-center justify-between">
              <h5 className="text-xs font-bold text-gray-500 uppercase tracking-wider">Referrals / Consults</h5>
              <button
                onClick={() => {
                  setIpdReferralPatientId(p.id);
                  setShowReferralForm((prev) => (ipdReferralPatientId === p.id ? !prev : true));
                }}
                className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
              >
                {showReferralForm && ipdReferralPatientId === p.id ? 'Cancel' : '+ Refer to Dept'}
              </button>
            </div>

            {showReferralForm && ipdReferralPatientId === p.id && (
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
                  onSelect={setReferralTargetDept}
                  placeholder="Choose department"
                />
                <VoiceField
                  as="textarea"
                  value={referralReason}
                  onChange={(e) => setReferralReason(e.target.value)}
                  placeholder="Reason for referral / question for the specialist..."
                  rows={2}
                  className="w-full border rounded-lg px-2 py-1.5 text-sm"
                />
                <button
                  onClick={() => {
                    addReferral(p);
                    setIpdReferralPatientId(null);
                  }}
                  disabled={!referralTargetDept || !referralReason.trim()}
                  className="w-full bg-indigo-600 text-white py-1.5 rounded-lg text-xs font-bold disabled:opacity-40"
                >
                  Send Referral to {referralTargetDept || '...'}
                </button>
              </div>
            )}

            <IpdReferrals p={p} />
          </div>

          <div className="mt-4 border-t pt-4">
            <h5 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">
              Investigations / Lab Orders{' '}
              <span className="ml-3">
                <PriorityToggle value={ipdLabPriority[p.id]} onChange={(v) => setIpdLabPriority((prev) => ({ ...prev, [p.id]: v }))} />
              </span>
            </h5>
            {(p.investigationsOrdered || []).length === 0 ? (
              <p className="text-sm text-gray-400 italic mb-2">No investigations ordered yet.</p>
            ) : (
              <div className="flex flex-wrap gap-2 mb-2">
                {(p.investigationsOrdered || []).map((inv, i) => {
                  const cat = getTestCategory(inv);
                  const isDone = (p.completedTests || []).includes(inv);
                  return (
                    <span
                      key={i}
                      className={`inline-flex items-center gap-1 border px-3 py-1.5 rounded-full text-sm ${
                        isDone ? 'bg-green-100 text-green-800 border-green-300' : 'bg-yellow-100 text-yellow-800 border-yellow-300'
                      }`}
                    >
                      {inv}
                      <span className="text-[9px] font-bold">{isDone ? '✓ Done' : '⏳ Pending'}</span>
                      <button onClick={() => removeIpdInvestigation(p, inv)} className="ml-1 opacity-60 hover:opacity-100">
                        &times;
                      </button>
                    </span>
                  );
                })}
              </div>
            )}

            {/* NEW: Lab Results display for IPD */}
            {p.labResults && (
              <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3 mb-2">
                <h6 className="text-xs font-bold text-yellow-700 uppercase mb-1">Lab Results</h6>
                <p className="text-sm text-gray-800 whitespace-pre-wrap">{p.labResults}</p>
                {p.labImages && p.labImages.length > 0 && (
                  <div className="flex flex-wrap gap-2 mt-2">
                    {p.labImages.map((img) => (
                      <a key={img.id} href={img.dataUrl} target="_blank" rel="noreferrer">
                        <img src={img.dataUrl} alt={img.name} className="w-20 h-20 rounded-lg object-cover border" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="flex gap-2">
              <VoiceField
                as="input"
                type="text"
                placeholder="e.g., CBC, RFT, X-Ray Chest..."
                value={ipdInvestigationInputs[p.id] || ''}
                onChange={(e) => setIpdInvestigationInputs((prev) => ({ ...prev, [p.id]: e.target.value }))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addIpdInvestigation(p);
                  }
                }}
                className="flex-1 border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-400 outline-none"
              />
              <button
                onClick={() => addIpdInvestigation(p)}
                disabled={!(ipdInvestigationInputs[p.id] || '').trim()}
                className={`px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-1 text-white transition-colors ${
                  p.labStatus === 'Pending' && !(ipdInvestigationInputs[p.id] || '').trim()
                    ? 'bg-gray-900 hover:bg-black'
                    : 'bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed'
                }`}
              >
                <Plus size={16} /> {p.labStatus === 'Pending' ? 'Sent to Lab (Pending)' : 'Send to Lab'}
              </button>
            </div>
          </div>

          <div className="mt-4 border-t pt-4">
            <h5 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Pharmacy Drug Requests</h5>
            {(p.ipdDrugRequests || []).length === 0 ? (
              <p className="text-sm text-gray-400 italic mb-2">No drug requests sent to pharmacy yet.</p>
            ) : (
              <ul className="divide-y border rounded-lg bg-white mb-2">
                {p.ipdDrugRequests.map((r) => (
                  <li key={r.id} className="flex items-center justify-between px-3 py-2">
                    <span className="text-sm text-gray-800">
                      {r.name} <span className="text-xs text-gray-400">({r.requestedAt})</span>
                    </span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${r.status === 'Sent' ? 'bg-green-100 text-green-700' : r.status === 'Rejected' ? 'bg-red-100 text-red-700' : 'bg-yellow-100 text-yellow-700'}`}
                    >
                      {r.status === 'Sent' ? '✓ Dispensed by Pharmacy' : r.status === 'Rejected' ? `✕ Rejected by Pharmacy${r.rejectReason ? `: ${r.rejectReason}` : ''}` : '⏳ Pending at Pharmacy'}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </>
  );
}
