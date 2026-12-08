// features/billing/views/ReviewPage.jsx
// Extracted from App.jsx (refactor Phase 5: "review" tab). State/handlers used only by this tab now live here.
import { useState } from 'react';
import { Search, ClipboardCheck, Trash2, CheckCircle2 } from 'lucide-react';
import { DepartmentPickerButton, VoiceField, showToast } from '../../../shared/ui';
import { matchesSearch } from '../../../domain/patientAccess';
import { getBilling } from '../../../domain/billing';
import { useHospitalSettings, usePatients, usePatientActions, useWorkspace } from '../../../providers';
import { useDocuments } from '../../../shared/documents/useDocuments';

export function ReviewPage({ activeTab }) {
  const { reviewDoctorFilter, setReviewDoctorFilter, doctorFilterUnlocked, setDoctorFilterUnlocked, selectDoctorFilterWithPin } = useWorkspace();
  const { hospitalInfo, getDeptInfo, getTreatingDoctor, getDoctorListForDept, activeDepartmentNames, loggedDoctor, doctorCanSee } =
    useHospitalSettings();
  const { printPrescription, sharePrescriptionPDF, printDischargeSummary, shareDischargeSummaryAsPDF } = useDocuments();
  const patients = usePatients();
  const { setPatients, updatePatientInDb, deletePatient } = usePatientActions();

  const [reviewSearch, setReviewSearch] = useState('');

  const [reviewDeptFilter, setReviewDeptFilter] = useState('All');

  const markAsDischarged = (patient) => {
    const hasPendingLab = (patient.investigationsOrdered || []).some((inv) => !(patient.completedTests || []).includes(inv));
    setPatients((prev) =>
      prev.map((p) => (p.id === patient.id ? { ...p, status: 'Discharged', labStatus: hasPendingLab ? 'Pending' : p.labStatus } : p))
    );
    updatePatientInDb(patient.dbId, { status: 'Discharged', lab_status: hasPendingLab ? 'Pending' : patient.labStatus });
    if (hasPendingLab) {
      showToast(
        'Note: some lab investigations are still pending. This patient will stay visible in the Laboratory tab until the reports arrive.'
      );
    }
  };

  const [reviewEdit, setReviewEdit] = useState(null);

  // ---------- Review: edit discharge summary / prescription ----------
  const openReviewEdit = (p) =>
    setReviewEdit({
      id: p.id,
      dbId: p.dbId,
      name: p.name,
      isIpd: !!p.admittedAt,
      summary: p.dischargeSummary || '',
      diagnosesText: (p.diagnoses || []).join(', '),
      meds: JSON.parse(JSON.stringify(p.admittedAt ? p.dischargeMeds || [] : p.prescriptions || [])),
      followUpAdvice: p.followUpAdvice || '',
    });

  const updateReviewMed = (i, field, val) =>
    setReviewEdit((prev) => ({ ...prev, meds: prev.meds.map((m, j) => (j === i ? { ...m, [field]: val } : m)) }));

  const addReviewMed = () =>
    setReviewEdit((prev) => ({
      ...prev,
      meds: [...prev.meds, { id: Date.now() + Math.random(), name: '', dosage: '1-0-1', duration: '3 Days', note: '' }],
    }));

  const removeReviewMed = (i) => setReviewEdit((prev) => ({ ...prev, meds: prev.meds.filter((_, j) => j !== i) }));

  const saveReviewEdit = () => {
    const r = reviewEdit;
    const diagnoses = r.diagnosesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const meds = r.meds.filter((m) => (m.name || '').trim());
    const local = {
      diagnoses,
      followUpAdvice: r.followUpAdvice,
      ...(r.isIpd ? { dischargeSummary: r.summary, dischargeMeds: meds } : { prescriptions: meds }),
    };
    const db = {
      diagnoses,
      follow_up_advice: r.followUpAdvice,
      ...(r.isIpd ? { discharge_summary: r.summary, discharge_meds: meds } : { prescriptions: meds }),
    };
    setPatients((prev) => prev.map((p) => (p.id === r.id ? { ...p, ...local } : p)));
    updatePatientInDb(r.dbId, db);
    setReviewEdit(null);
    showToast('Changes saved.');
  };

  const reviewBillOk = (p) => !p.admittedAt || hospitalInfo.indoorBillRequired === false || getBilling(p).cleared;

  return (
    <>
      <div className="max-w-4xl mx-auto space-y-4">
        <div className="bg-white p-4 rounded-xl border shadow-sm">
          <h3 className="text-lg font-bold text-gray-800">MO Final Review — Print & Discharge</h3>
          <p className="text-xs text-gray-500">
            OPD patients print their final case paper here; IPD patients print their discharge summary here. This is the only print/exit
            point.
          </p>
        </div>

        <div className="bg-white p-3 rounded-xl border shadow-sm flex items-center gap-2">
          <Search size={16} className="text-gray-400 shrink-0" />
          <input
            type="text"
            value={reviewSearch}
            onChange={(e) => setReviewSearch(e.target.value)}
            placeholder="Search by UHID or patient name..."
            className="w-full outline-none text-sm"
          />
        </div>

        <div className="bg-white p-2 rounded-xl border shadow-sm flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-gray-500 uppercase">Department:</span>
          <DepartmentPickerButton
            selected={reviewDeptFilter === 'All' ? '' : reviewDeptFilter}
            options={activeDepartmentNames}
            onSelect={(d) => {
              setReviewDeptFilter(d);
              setReviewDoctorFilter('All');
            }}
          />
          {reviewDeptFilter !== 'All' && !loggedDoctor && (
            <>
              <div className="h-5 w-px bg-gray-200"></div>
              <span className="text-xs font-semibold text-gray-500 uppercase">Doctor:</span>
              <button
                onClick={() => setReviewDoctorFilter('All')}
                className={`px-2.5 py-1 rounded-full text-xs font-bold border ${reviewDoctorFilter === 'All' ? 'bg-gray-800 text-white border-gray-800' : 'bg-white text-gray-600 border-gray-300'}`}
              >
                All
              </button>
              {getDoctorListForDept(reviewDeptFilter)
                .filter((d) => d.name)
                .map((doc) => (
                  <button
                    key={doc.name}
                    onClick={() => selectDoctorFilterWithPin('reviewTab', reviewDeptFilter, doc.name, setReviewDoctorFilter)}
                    className={`px-2.5 py-1 rounded-full text-xs font-bold border ${reviewDoctorFilter === doc.name ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-gray-600 border-gray-300'}`}
                  >
                    {doc.pin ? '🔒 ' : ''}
                    {doc.name}
                  </button>
                ))}
            </>
          )}
        </div>

        {patients.filter(
          (p) =>
            p.status === 'Review' &&
            reviewBillOk(p) &&
            doctorCanSee(p) &&
            matchesSearch(p, reviewSearch) &&
            (reviewDeptFilter === 'All' || p.department === reviewDeptFilter) &&
            (loggedDoctor ||
              reviewDoctorFilter === 'All' ||
              p.assignedDoctor === reviewDoctorFilter ||
              getDeptInfo(p.department).doctorName === reviewDoctorFilter)
        ).length === 0 ? (
          <div className="bg-white p-10 rounded-xl border border-dashed border-gray-300 text-center text-gray-500">
            <ClipboardCheck className="w-12 h-12 mx-auto text-gray-300 mb-3" />
            <p className="font-medium">No patients pending final review.</p>
          </div>
        ) : (
          patients
            .filter(
              (p) =>
                p.status === 'Review' &&
                doctorCanSee(p) &&
                matchesSearch(p, reviewSearch) &&
                (reviewDeptFilter === 'All' || p.department === reviewDeptFilter) &&
                (loggedDoctor ||
                  reviewDoctorFilter === 'All' ||
                  p.assignedDoctor === reviewDoctorFilter ||
                  getDeptInfo(p.department).doctorName === reviewDoctorFilter)
            )
            .map((p) => (
              <div key={p.id} className="bg-white p-4 rounded-xl border shadow-sm flex justify-between items-center">
                <div>
                  <h4 className="font-bold text-gray-900">
                    {p.name}{' '}
                    <span className="text-sm text-gray-500">
                      ({p.age}, {p.gender})
                    </span>
                  </h4>
                  <p className="text-xs text-gray-500">
                    {p.uhid} • {p.department} • 👨‍⚕️ {getTreatingDoctor(p)}
                  </p>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full mt-1 inline-block ${p.admittedAt ? 'bg-red-100 text-red-700' : 'bg-blue-100 text-blue-700'}`}
                  >
                    {p.admittedAt ? 'IPD Discharge' : 'OPD Exit'}
                  </span>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => (p.admittedAt ? shareDischargeSummaryAsPDF(p) : sharePrescriptionPDF(p))}
                    className="bg-emerald-600 text-white px-4 py-2.5 rounded-lg text-sm font-semibold flex items-center gap-2 hover:bg-emerald-700"
                  >
                    📲 Send to Patient
                  </button>
                  {p.admittedAt ? (
                    <button
                      onClick={() => printDischargeSummary(p)}
                      className="bg-blue-600 text-white px-4 py-2.5 rounded-lg text-sm font-semibold flex items-center gap-2"
                    >
                      🖨️ Print Discharge Summary
                    </button>
                  ) : (
                    <button
                      onClick={() => printPrescription(p)}
                      className="bg-blue-600 text-white px-4 py-2.5 rounded-lg text-sm font-semibold flex items-center gap-2"
                    >
                      🖨️ Print Final OPD Paper
                    </button>
                  )}

                  <button
                    onClick={() => openReviewEdit(p)}
                    className="bg-amber-500 text-white px-4 py-2.5 rounded-lg text-sm font-semibold"
                  >
                    ✏️ Edit
                  </button>
                  <button
                    onClick={() => deletePatient(p)}
                    title="Delete patient"
                    className="bg-red-50 text-red-600 border border-red-200 px-3 py-2.5 rounded-lg"
                  >
                    <Trash2 size={16} />
                  </button>
                  <button
                    onClick={() => markAsDischarged(p)}
                    className="bg-green-600 text-white px-4 py-2.5 rounded-lg text-sm font-semibold flex items-center gap-2"
                  >
                    <CheckCircle2 size={16} /> Mark Discharged
                  </button>
                </div>
              </div>
            ))
        )}
      </div>
      {reviewEdit && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-5 max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="text-lg font-bold text-gray-900">
                Edit — {reviewEdit.name} ({reviewEdit.isIpd ? 'Discharge Summary' : 'Prescription'})
              </h3>
              <button onClick={() => setReviewEdit(null)} className="text-gray-400 hover:text-gray-600 text-xl">
                &times;
              </button>
            </div>
            <div>
              <label className="text-xs font-bold text-gray-500 uppercase block mb-1">Diagnosis (comma thi alag karo)</label>
              <VoiceField
                as="input"
                type="text"
                value={reviewEdit.diagnosesText}
                onChange={(e) => setReviewEdit((prev) => ({ ...prev, diagnosesText: e.target.value }))}
                className="w-full border rounded-lg px-3 py-2 text-sm"
              />
            </div>
            {reviewEdit.isIpd && (
              <div>
                <label className="text-xs font-bold text-gray-500 uppercase block mb-1">Discharge Summary</label>
                <VoiceField
                  as="textarea"
                  rows={14}
                  value={reviewEdit.summary}
                  onChange={(e) => setReviewEdit((prev) => ({ ...prev, summary: e.target.value }))}
                  className="w-full border rounded-lg px-3 py-2 text-sm font-mono"
                />
              </div>
            )}
            <div>
              <label className="text-xs font-bold text-gray-500 uppercase block mb-1">
                {reviewEdit.isIpd ? 'Take-home Medicines' : 'Prescription (Rx)'}
              </label>
              <div className="space-y-1.5">
                {reviewEdit.meds.map((m, i) => (
                  <div key={m.id || i} className="grid grid-cols-12 gap-1.5 items-center">
                    <input
                      type="text"
                      placeholder="Medicine"
                      value={m.name || ''}
                      onChange={(e) => updateReviewMed(i, 'name', e.target.value)}
                      className="col-span-5 border rounded-lg px-2 py-1.5 text-sm"
                    />
                    <input
                      type="text"
                      placeholder="1-0-1"
                      value={m.dosage || ''}
                      onChange={(e) => updateReviewMed(i, 'dosage', e.target.value)}
                      className="col-span-3 border rounded-lg px-2 py-1.5 text-sm"
                    />
                    <input
                      type="text"
                      placeholder="Days"
                      value={m.duration || ''}
                      onChange={(e) => updateReviewMed(i, 'duration', e.target.value)}
                      className="col-span-3 border rounded-lg px-2 py-1.5 text-sm"
                    />
                    <button onClick={() => removeReviewMed(i)} className="col-span-1 text-red-400 hover:text-red-600 flex justify-center">
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
              <button onClick={addReviewMed} className="mt-2 text-xs font-semibold text-indigo-600">
                + Add medicine
              </button>
            </div>
            <div>
              <label className="text-xs font-bold text-gray-500 uppercase block mb-1">Follow-up / Advice</label>
              <VoiceField
                as="textarea"
                rows={2}
                value={reviewEdit.followUpAdvice}
                onChange={(e) => setReviewEdit((prev) => ({ ...prev, followUpAdvice: e.target.value }))}
                className="w-full border rounded-lg px-3 py-2 text-sm"
              />
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setReviewEdit(null)}
                className="flex-1 bg-white border text-gray-600 py-2.5 rounded-lg text-sm font-semibold"
              >
                Cancel
              </button>
              <button onClick={saveReviewEdit} className="flex-1 bg-indigo-600 text-white py-2.5 rounded-lg text-sm font-bold">
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
