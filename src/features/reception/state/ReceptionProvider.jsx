// features/reception/state/ReceptionProvider.jsx
// Page-scoped state + handlers for Reception (moved verbatim from ReceptionPage.jsx).
// Lives inside the page (not global): mounted once with the page, kept alive by TabPane.
import { createContext, useContext, useState } from 'react';
import { useAuth, useHospitalSettings, useWorkspace, usePatients, usePatientActions } from '../../../providers';
import { useBillingActions } from '../../billing';
import { useDocuments } from '../../../shared/documents/useDocuments';
import { useDutyDoctor } from '../../../shared/hooks/useDutyDoctor';
import { useWardStats } from '../../../shared/hooks/useWardStats';
import { searchPatientByUhidOrName, findLastUhidWithPrefix, insertPatient } from '../../../services/supabase/patientRepo';
import { mapDbPatientToUi } from '../../../services/supabase/mappers/patientMapper';
import { splitLabResults } from '../../../domain/labTests';
import { showToast } from '../../../shared/ui';
import { autoQueueDayMeds } from '../../../domain/medications';
import { getBilling, isIndoorPatient } from '../../../domain/billing';
import { esc } from '../../../shared/print/escapeHtml';
import { matchesSearch } from '../../../domain/patientAccess';
import { Search, Trash2 } from 'lucide-react';
import { buildWhatsappLink } from '../../../shared/utils/whatsapp';

const Ctx = createContext(null);

export function ReceptionProvider({ children }) {
  const { currentRole } = useAuth();

  const { hospitalInfo, getDeptInfo, getTreatingDoctor, getDoctorListForDept, activeDepartmentNames } = useHospitalSettings();

  const { saveBilling, addBillItems } = useBillingActions();

  const { generateAndSharePDF } = useDocuments();

  const {
    receptionSubTab,
    setReceptionSubTab,
    showWardModal,
    setShowWardModal,
    selectedWardForAdmission,
    setSelectedWardForAdmission,
    admissionSelectedDept,
    setAdmissionSelectedDept,
    admissionSelectedDoctor,
    setAdmissionSelectedDoctor,
    wardAdmissionPatient,
    setWardAdmissionPatient,
  } = useWorkspace();

  const { resolveDutyDoctor } = useDutyDoctor();

  const { getWardStats } = useWardStats();

  const patients = usePatients();

  const { setPatients, updatePatientInDb, latestP, deletePatient } = usePatientActions();

  // Reception Modal State
  const [showAddPatientModal, setShowAddPatientModal] = useState(false);

  const [isSubmittingPatient, setIsSubmittingPatient] = useState(false);

  const [newPatientName, setNewPatientName] = useState('');

  const [newPatientAge, setNewPatientAge] = useState('');

  const [newPatientGender, setNewPatientGender] = useState('male');

  const [newPatientTriage, setNewPatientTriage] = useState('GREEN');

  const [newPatientDepartment, setNewPatientDepartment] = useState('General Medicine');

  const [newPatientVisitType, setNewPatientVisitType] = useState('OPD');

  const [newPatientOccupation, setNewPatientOccupation] = useState('');

  const [newPatientSelectedDoctor, setNewPatientSelectedDoctor] = useState('');

  const [doctorSearchAtReception, setDoctorSearchAtReception] = useState('');

  const [followUpUhid, setFollowUpUhid] = useState('');

  const [followUpPreview, setFollowUpPreview] = useState(null);

  // { isDischarged, lastVisitDate, diagnoses, dischargeOutcome, dischargeSummary }
  const [newPatientAbhaNumber, setNewPatientAbhaNumber] = useState('');

  const [newPatientAbhaAddress, setNewPatientAbhaAddress] = useState('');

  const [newPatientAddress, setNewPatientAddress] = useState('');

  const [newPatientInsuranceId, setNewPatientInsuranceId] = useState('');

  const [newPatientContact, setNewPatientContact] = useState('');

  const [newPatientEmail, setNewPatientEmail] = useState('');

  const [newPatientWhatsapp, setNewPatientWhatsapp] = useState(true);

  const [newPatientPmjay, setNewPatientPmjay] = useState(false);

  const [newPatientPmjayCard, setNewPatientPmjayCard] = useState('');

  const [newPatientPmjayFamily, setNewPatientPmjayFamily] = useState('');

  const [admissionBedNo, setAdmissionBedNo] = useState('');

  const [receptionSearch, setReceptionSearch] = useState('');

  const [admissionSearch, setAdmissionSearch] = useState('');

  const [dashboardType, setDashboardType] = useState(null);

  const [dashboardDept, setDashboardDept] = useState(null);

  const [dashboardPatient, setDashboardPatient] = useState(null);

  const [dashboardStatusOverride, setDashboardStatusOverride] = useState('');

  // --- Reception Actions ---

  const searchFollowUpPatient = async (query) => {
    if (!query.trim()) {
      setFollowUpPreview(null);
      setNewPatientName('');
      setNewPatientAge('');
      setNewPatientGender('male');
      setNewPatientAddress('');
      setNewPatientOccupation('');
      setNewPatientInsuranceId('');
      setNewPatientContact('');
      return;
    }
    const q = query.trim().toLowerCase();

    // Pehla current active list (Nursing/Doctor/IPD/Pharmacy) ma shodho
    let found = patients.find((p) => p.uhid.toLowerCase() === q || p.name.toLowerCase().includes(q));

    // Active list ma na madyu to discharged patients samet DIRECT Supabase mathi shodho
    if (!found && currentRole?.hospitalId) {
      const { data } = await searchPatientByUhidOrName(currentRole.hospitalId, query.trim());
      if (data && data.length > 0) {
        found = mapDbPatientToUi(data[0]);
      }
    }

    if (found) {
      const isDischarged = found.status === 'Discharged';
      const lastVisit = found.visitHistory && found.visitHistory.length > 0 ? found.visitHistory[found.visitHistory.length - 1] : null;

      setFollowUpPreview({
        isDischarged,
        isPendingDoctorReview: !!found.pendingDoctorReview,
        lastVisitDate: found.dischargedAt
          ? new Date(found.dischargedAt).toLocaleDateString('en-GB')
          : lastVisit?.date
            ? new Date(lastVisit.date).toLocaleDateString('en-GB')
            : null,
        diagnoses:
          found.diagnoses && found.diagnoses.length > 0
            ? found.diagnoses.join(', ')
            : lastVisit?.diagnoses && lastVisit.diagnoses.length > 0
              ? lastVisit.diagnoses.join(', ')
              : '',
        dischargeOutcome: found.dischargeOutcome || '',
        dischargeSummary: found.dischargeSummary || lastVisit?.dischargeSummary || '',
      });

      setNewPatientName(found.name);
      setNewPatientAge(found.age.replace('y', ''));
      setNewPatientGender(found.gender);
      setNewPatientAddress(found.address || '');
      setNewPatientOccupation(found.occupation || '');
      setNewPatientInsuranceId(found.insuranceId || '');
      setNewPatientContact(found.contact || '');
    } else {
      setFollowUpPreview(null);
      setNewPatientName('');
      setNewPatientAge('');
      setNewPatientAddress('');
      setNewPatientOccupation('');
      setNewPatientInsuranceId('');
      setNewPatientContact('');
    }
  };

  const generateNextUhid = async () => {
    const year = new Date().getFullYear();
    const prefix = `CHCD/${year}/`;
    const { data } = await findLastUhidWithPrefix(currentRole.hospitalId, prefix);

    let nextNum = 3000; // starting point => 003000
    if (data && data.length > 0) {
      const lastNum = parseInt(data[0].uhid.split('/').pop(), 10);
      if (!isNaN(lastNum)) nextNum = lastNum + 1;
    }
    return `${prefix}${String(nextNum).padStart(6, '0')}`;
  };

  const handleAddPatient = async (e) => {
    e.preventDefault();

    if (isSubmittingPatient) return;
    setIsSubmittingPatient(true);

    try {
      // Follow-up: reactivate existing patient by UHID or name (discharged patients samet)
      if (followUpUhid.trim()) {
        const q = followUpUhid.trim().toLowerCase();
        let existing = patients.find((p) => p.uhid.toLowerCase() === q || p.name.toLowerCase().includes(q));

        // Active list ma na madyu to discharged patients samet DB mathi direct shodho
        if (!existing && currentRole?.hospitalId) {
          const { data } = await searchPatientByUhidOrName(currentRole.hospitalId, followUpUhid.trim());
          if (data && data.length > 0) {
            existing = mapDbPatientToUi(data[0]);
          }
        }

        // existing local `patients` state ma hoy k na hoy (discharged hoy to na hoy) e track karo
        const wasInLocalList = existing ? patients.some((p) => p.id === existing.id) : false;

        if (existing) {
          const newHistoryEntry = {
            date: new Date().toISOString(),
            complaint: existing.complaint || '',
            diagnoses: existing.diagnoses || [],
            prescriptions: (existing.prescriptions || []).map((m) => ({ name: m.name, dosage: m.dosage, duration: m.duration })),
            dischargeSummary: existing.dischargeSummary || '',
            labResults: existing.labResults || '',
            pendingReports: (existing.investigationsOrdered || []).filter((inv) => !(existing.completedTests || []).includes(inv)),
          };
          const updatedVisitHistory =
            existing.diagnoses && existing.diagnoses.length > 0
              ? [...(existing.visitHistory || []), newHistoryEntry]
              : existing.visitHistory || [];

          const isPendingReview = !!existing.pendingDoctorReview;

          const followDoc = newPatientSelectedDoctor || resolveDutyDoctor(newPatientDepartment, newPatientVisitType).doctorName || '';
          const resetPatch = {
            assignedDoctor: followDoc,
            ipdDoctorName: '',
            ipdDepartment: '',
            status: 'Nursing',
            complaint: newPatientOccupation || 'Follow-up visit',
            triage: newPatientTriage,
            department: newPatientDepartment,
            visitType: newPatientVisitType,
            vitals: null,
            savedSymptoms: [],
            savedNegativeHistory: [],
            savedInvestigations: [],
            savedExamValues: {},
            savedAiResult: null,
            savedSelectedDdx: [],
            investigationsOrdered: [],
            completedTests: [],
            labStatus: null,
            labResults: '',
            labImages: [],
            radiologyDone: false,
            diagLabDone: false,
            diagnoses: [],
            prescriptions: [],
            nonPharmManagement: [],
            followUpAdvice: '',
            dailyOrders: [],
            admittedAt: null,
            dischargedAt: null,
            dischargeOutcome: '',
            dischargeConsent: {},
            dischargeSummary: '',
            ward: '',
            admissionProcedure: '',
            admissionExpectedDays: '',
            admissionBillingNote: '',
            ipdDrugRequests: [],
            dischargeMeds: [],
            billing: {},
            labBills: (existing.labBills || []).map((b) => ({ ...b, closed: true })),
          };

          if (isPendingReview) {
            // Lab report follow-up ma dekhadvano — pan symptoms/findings fresh j rakhvana,
            // History & Symptoms step j khulvo joie, Findings step nahi.
            resetPatch.status = 'Doctor';
            // Fakt LAST visit nu j lab result batavvu — juna history na navu
            const { current: lastLabOnly } = splitLabResults(existing.labResults || '');
            const carriedLab = lastLabOnly || existing.labResults || '';
            resetPatch.labResults = carriedLab ? `${carriedLab}; FOLLOW-UP VISIT — no new investigation done yet this visit` : '';
            resetPatch.labStatus = 'Completed';
            resetPatch.pendingDoctorReview = false;
          }

          if (wasInLocalList) {
            setPatients(patients.map((p) => (p.id === existing.id ? { ...p, ...resetPatch } : p)));
          } else {
            // Discharged patient hato — active list ma pachho ummero
            setPatients([{ ...existing, ...resetPatch }, ...patients]);
          }

          updatePatientInDb(existing.dbId, {
            status: 'Nursing',
            complaint: resetPatch.complaint,
            department: newPatientDepartment,
            triage: newPatientTriage,
            visit_type: newPatientVisitType,
            vitals: null,
            saved_symptoms: [],
            saved_negative_history: [],
            saved_investigations: [],
            saved_exam_values: {},
            saved_ai_result: null,
            saved_selected_ddx: [],
            investigations_ordered: [],
            completed_tests: [],
            lab_status: null,
            lab_results: '',
            radiology_done: false,
            diag_lab_done: false,
            diagnoses: [],
            prescriptions: [],
            non_pharm_management: [],
            follow_up_advice: '',
            daily_orders: [],
            visit_history: updatedVisitHistory,
            admitted_at: null,
            discharged_at: null,
            discharge_outcome: '',
            discharge_consent: {},
            discharge_summary: '',
            ward: '',
            admission_procedure: '',
            admission_expected_days: '',
            admission_billing_note: '',
            ipd_drug_requests: [],
            discharge_meds: [],
            billing: {},
            assigned_doctor: followDoc,
            ipd_doctor_name: '',
            ipd_department: '',
            lab_bills: (existing.labBills || []).map((b) => ({ ...b, closed: true })),

            ...(isPendingReview
              ? {
                  status: 'Doctor',
                  lab_results: resetPatch.labResults,
                  lab_status: 'Completed',
                  pending_doctor_review: false,
                }
              : {}),
          });
          openRegSuccess({ ...existing, ...resetPatch }, followDoc, true);
          setFollowUpUhid('');
          setFollowUpPreview(null);
          setNewPatientName('');
          setNewPatientAge('');
          setNewPatientOccupation('');
          setNewPatientAddress('');
          setNewPatientInsuranceId('');
          setNewPatientContact('');
          setShowAddPatientModal(false);
          return;
        } else {
          showToast('No patient found with this UHID or name.');
          return;
        }
      }

      // New patient
      if (!newPatientName.trim()) return;

      const newUhid = await generateNextUhid();

      const { data: inserted, error } = await insertPatient({
        hospital_id: currentRole.hospitalId,
        display_id: `#${Math.floor(Math.random() * 9000 + 10)}`,
        name: newPatientName,
        age: `${newPatientAge}y`,
        gender: newPatientGender,
        uhid: newUhid,
        triage: newPatientTriage,
        status: 'Nursing',
        department: newPatientDepartment,
        visit_type: newPatientVisitType,
        occupation: newPatientOccupation || '',
        address: newPatientAddress || '',
        insurance_id: newPatientInsuranceId || '',
        contact: newPatientContact || '',
        abha_number: newPatientAbhaNumber || null,
        abha_address: newPatientAbhaAddress || null,
        email: newPatientEmail || '',
        whatsapp_opt_in: newPatientWhatsapp,
        is_pmjay: newPatientPmjay,
        pmjay_card_no: newPatientPmjay ? newPatientPmjayCard.trim() : null,
        pmjay_family_id: newPatientPmjay ? newPatientPmjayFamily.trim() : null,
        pmjay_claim_status: newPatientPmjay ? 'Documents Pending' : null,
        assigned_doctor: newPatientSelectedDoctor || resolveDutyDoctor(newPatientDepartment, newPatientVisitType).doctorName || '',
        vitals: null,
      });
      if (error) {
        console.error('Patient registration failed:', error);
        showToast(`Could not register patient: ${error.message}`);
        return; // stop here — keep the modal open and the form filled so nothing is lost
      }

      setPatients([mapDbPatientToUi(inserted), ...patients]);
      openRegSuccess(mapDbPatientToUi(inserted));
      setNewPatientName('');
      setNewPatientAge('');
      setNewPatientOccupation('');
      setNewPatientAddress('');
      setNewPatientInsuranceId('');
      setNewPatientContact('');
      setNewPatientAbhaNumber('');
      setNewPatientAbhaAddress('');
      setNewPatientEmail('');
      setNewPatientWhatsapp(true);
      setNewPatientPmjay(false);
      setNewPatientPmjayCard('');
      setNewPatientPmjayFamily('');
      setNewPatientVisitType('OPD');
      setNewPatientSelectedDoctor('');
      setDoctorSearchAtReception('');
      setShowAddPatientModal(false);
    } finally {
      setIsSubmittingPatient(false);
    }
  };

  // --- Admission Desk: ward assignment (used by Reception, not tied to doctor's activePatient) ---

  const openWardModalForAdmission = (patient) => {
    setWardAdmissionPatient(patient);
    setAdmissionBedNo('');
    setSelectedWardForAdmission('');
    const dept = patient.ipdDepartment || patient.department || '';
    setAdmissionSelectedDept(dept);
    setAdmissionSelectedDoctor(patient.ipdDoctorName || getDeptInfo(dept).doctorName || '');
    setShowWardModal(true);
  };

  const confirmWardAdmission = () => {
    if (!wardAdmissionPatient || !selectedWardForAdmission) return;
    const admittedAt = new Date().toISOString();
    const finalDept = admissionSelectedDept || wardAdmissionPatient.department;
    const q = autoQueueDayMeds(wardAdmissionPatient.dailyOrders || [], wardAdmissionPatient.ipdDrugRequests || []);
    setPatients((prev) =>
      prev.map((p) =>
        p.id === wardAdmissionPatient.id
          ? {
              ...p,
              status: 'IPD',
              admittedAt,
              bedNo: admissionBedNo,
              ward: selectedWardForAdmission,
              department: finalDept,
              ipdDoctorName: admissionSelectedDoctor,
              ipdDepartment: finalDept,
              dailyOrders: q.days,
              ipdDrugRequests: q.requests,
            }
          : p
      )
    );
    updatePatientInDb(wardAdmissionPatient.dbId, {
      status: 'IPD',
      admitted_at: admittedAt,
      bed_no: admissionBedNo,
      ward: selectedWardForAdmission,
      department: finalDept,
      ipd_doctor_name: admissionSelectedDoctor,
      ipd_department: finalDept,
      daily_orders: q.days,
      ipd_drug_requests: q.requests,
    });
    setShowWardModal(false);
    setWardAdmissionPatient(null);
    setSelectedWardForAdmission('');
    setAdmissionSelectedDept('');
    setAdmissionSelectedDoctor('');
    setAdmissionBedNo('');
  };

  const [billingSearch, setBillingSearch] = useState('');

  const [billingFilter, setBillingFilter] = useState('pending');

  const [billingInputs, setBillingInputs] = useState({});

  const [admissionChargeInputs, setAdmissionChargeInputs] = useState({});

  // ---------- Consultation fee ----------
  const getConsultFee = (deptName, doctorName, visitType, isFollowUp = false) => {
    const docs = getDoctorListForDept(deptName);
    const doc = docs.find((d) => d.name === doctorName) || docs[0];
    if (!doc) return null;
    const fee =
      visitType === 'Emergency'
        ? doc.emergencyFee
        : isFollowUp && doc.followUpFee !== undefined && doc.followUpFee !== ''
          ? doc.followUpFee
          : doc.opdFee;
    return { doctor: doc.name, fee };
  };

  const renderConsultFeeBox = () => {
    const docName = newPatientSelectedDoctor || resolveDutyDoctor(newPatientDepartment, newPatientVisitType).doctorName;
    const info = getConsultFee(newPatientDepartment, docName, newPatientVisitType, !!followUpPreview);
    if (!info || info.fee === undefined || info.fee === '') return null;
    return (
      <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 flex items-center justify-between">
        <div>
          <p className="text-[10px] font-bold text-emerald-700 uppercase">Consultation Charge ({newPatientVisitType})</p>
          <p className="text-xs text-gray-600">👨‍⚕️ {docName}</p>
        </div>
        <p className="text-xl font-bold text-emerald-700">₹ {info.fee}</p>
      </div>
    );
  };

  const renderFeeTag = (p) => {
    const f = getConsultFee(p.department, getTreatingDoctor(p), p.visitType);
    return f?.fee ? <span className="block text-[11px] font-semibold text-emerald-700">Consult Fee ₹ {f.fee}</span> : null;
  };

  // ---------- BILLING (central) ----------
  const getBillTotals = (p) => {
    const b = getBilling(p);
    const total = b.items.reduce((s, i) => s + (Number(i.amount) || 0), 0);
    const paid = b.payments.reduce((s, i) => s + (Number(i.amount) || 0), 0);
    const discount = Number(b.discount) || 0;
    return { total, paid, discount, due: Math.max(total - discount - paid, 0) };
  };

  const setBillInput = (pid, f, v) => setBillingInputs((prev) => ({ ...prev, [pid]: { ...(prev[pid] || {}), [f]: v } }));

  const addManualCharge = (p) => {
    const inp = billingInputs[p.id] || {};
    const amount = Number(inp.amount);
    if (!amount || amount <= 0) {
      showToast('Amount lakho.');
      return;
    }
    addBillItems(p, [{ dept: inp.dept || 'Other', desc: (inp.desc || '').trim() || inp.dept || 'Other', amount }]);
    setBillingInputs((prev) => ({ ...prev, [p.id]: { ...(prev[p.id] || {}), desc: '', amount: '' } }));
  };

  const addPayment = (p) => {
    const inp = billingInputs[p.id] || {};
    const amount = Number(inp.pay);
    if (!amount || amount <= 0) {
      showToast('Payment amount lakho.');
      return;
    }
    const lp = latestP(p);
    const b = getBilling(lp);
    saveBilling(lp, {
      ...b,
      payments: [
        ...b.payments,
        {
          id: Date.now() + Math.random(),
          amount,
          mode: inp.mode || 'Cash',
          date: new Date().toISOString(),
          by: currentRole?.userName || '',
        },
      ],
    });
    setBillingInputs((prev) => ({ ...prev, [p.id]: { ...(prev[p.id] || {}), pay: '' } }));
  };

  const removeBillItem = (p, id) => {
    const lp = latestP(p);
    const b = getBilling(lp);
    saveBilling(lp, { ...b, items: b.items.filter((i) => i.id !== id), cleared: false });
  };

  const removePayment = (p, id) => {
    const lp = latestP(p);
    const b = getBilling(lp);
    saveBilling(lp, { ...b, payments: b.payments.filter((i) => i.id !== id), cleared: false });
  };

  const setBillDiscount = (p, v) => {
    const lp = latestP(p);
    saveBilling(lp, { ...getBilling(lp), discount: Number(v) || 0, cleared: false });
  };

  const clearBill = (p) => {
    const lp = latestP(p);
    if (getBillTotals(lp).due > 0) {
      showToast('Haji baki rakam che. Pehla payment lo.');
      return;
    }
    saveBilling(lp, { ...getBilling(lp), cleared: true, clearedAt: new Date().toISOString(), clearedBy: currentRole?.userName || '' });
    showToast('Bill cleared. Patient have Final Review ma jase.');
  };

  const reopenBill = (p) => {
    const lp = latestP(p);
    saveBilling(lp, { ...getBilling(lp), cleared: false });
  };

  const printBill = (p) => {
    const lp = latestP(p);
    const b = getBilling(lp);
    const t = getBillTotals(lp);
    const rows = b.items
      .map(
        (i, idx) =>
          `<tr><td style="padding:6px;border-bottom:1px solid #ddd;">${idx + 1}</td><td style="padding:6px;border-bottom:1px solid #ddd;">${esc(i.dept)}</td><td style="padding:6px;border-bottom:1px solid #ddd;">${esc(i.desc)}</td><td style="padding:6px;border-bottom:1px solid #ddd;text-align:right;">₹ ${Number(i.amount) || 0}</td></tr>`
      )
      .join('');
    const pays = b.payments
      .map(
        (x) =>
          `<tr><td style="padding:4px;">${new Date(x.date).toLocaleString('en-IN')}</td><td style="padding:4px;">${esc(x.mode)}</td><td style="padding:4px;text-align:right;">₹ ${Number(x.amount) || 0}</td></tr>`
      )
      .join('');
    const html = `<html><head><title>Bill - ${esc(lp.name)}</title><style>@page{size:A4;margin:12mm}</style></head>
    <body style="font-family:Arial,sans-serif;font-size:13px;padding:10px;">
      <div style="text-align:center;border-bottom:2px solid #333;padding-bottom:8px;margin-bottom:12px;">
        <h2 style="margin:0;">${esc(hospitalInfo.name)}</h2><p style="margin:2px 0;font-size:12px;">${esc(hospitalInfo.address)}</p>
        <h4 style="margin:6px 0 0 0;">FINAL BILL</h4>
      </div>
      <p><b>Patient:</b> ${esc(lp.name)} | <b>UHID:</b> ${esc(lp.uhid)} | <b>Age/Sex:</b> ${esc(lp.age)}/${esc(lp.gender)}</p>
      <p><b>Dept:</b> ${esc(lp.ipdDepartment || lp.department)} | <b>Doctor:</b> ${esc(getTreatingDoctor(lp))}${lp.ward ? ' | <b>Ward:</b> ' + esc(lp.ward) : ''}</p>
      <table style="width:100%;border-collapse:collapse;margin-top:10px;">
        <thead><tr style="background:#eee;text-align:left;"><th style="padding:6px;">#</th><th style="padding:6px;">Dept</th><th style="padding:6px;">Description</th><th style="padding:6px;text-align:right;">Amount</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="4" style="padding:8px;">No charges</td></tr>'}</tbody>
      </table>
      <table style="margin-left:auto;margin-top:10px;font-size:14px;">
        <tr><td style="padding:3px 10px;">Total</td><td style="text-align:right;"><b>₹ ${t.total}</b></td></tr>
        <tr><td style="padding:3px 10px;">Discount</td><td style="text-align:right;">₹ ${t.discount}</td></tr>
        <tr><td style="padding:3px 10px;">Paid</td><td style="text-align:right;">₹ ${t.paid}</td></tr>
        <tr><td style="padding:3px 10px;"><b>Balance</b></td><td style="text-align:right;"><b>₹ ${t.due}</b></td></tr>
      </table>
      ${pays ? `<h4 style="margin:12px 0 4px 0;">Payments</h4><table style="width:100%;font-size:12px;">${pays}</table>` : ''}
      <br/><p style="text-align:right;">Billing Clerk Signature: ___________________</p>
    </body></html>`;
    const w = window.open('', '_blank');
    w.document.write(html);
    w.document.close();
    setTimeout(() => w.print(), 400);
  };

  const renderBilling = () => {
    const list = patients.filter(
      (p) => p.status !== 'Discharged' && (isIndoorPatient(p) || getBilling(p).items.length > 0) && matchesSearch(p, billingSearch)
    );
    const pending = list.filter((p) => !getBilling(p).cleared);
    const cleared = list.filter((p) => getBilling(p).cleared);
    const shown = billingFilter === 'pending' ? pending : cleared;
    return (
      <div className="space-y-4">
        <div className="bg-white p-4 rounded-xl border shadow-sm">
          <h3 className="text-lg font-bold text-gray-800">🧾 Billing Department</h3>
          <p className="text-xs text-gray-500">
            Admission, Lab ane Pharmacy na indoor patient na badha bills ahi aave che. Bill clear thaya pachi j patient Final Review ma
            jase.
          </p>
        </div>
        <div className="bg-white p-3 rounded-xl border shadow-sm flex items-center gap-2">
          <Search size={16} className="text-gray-400 shrink-0" />
          <input
            type="text"
            value={billingSearch}
            onChange={(e) => setBillingSearch(e.target.value)}
            placeholder="Search by UHID or patient name..."
            className="w-full outline-none text-sm"
          />
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setBillingFilter('pending')}
            className={`px-4 py-2 rounded-lg text-sm font-bold border ${billingFilter === 'pending' ? 'bg-red-600 text-white border-red-600' : 'bg-white text-gray-600 border-gray-300'}`}
          >
            Pending ({pending.length})
          </button>
          <button
            onClick={() => setBillingFilter('cleared')}
            className={`px-4 py-2 rounded-lg text-sm font-bold border ${billingFilter === 'cleared' ? 'bg-green-600 text-white border-green-600' : 'bg-white text-gray-600 border-gray-300'}`}
          >
            Cleared ({cleared.length})
          </button>
        </div>

        {shown.length === 0 ? (
          <div className="bg-white p-10 rounded-xl border border-dashed text-center text-gray-400">Koi patient nathi.</div>
        ) : (
          shown.map((p) => {
            const b = getBilling(p);
            const t = getBillTotals(p);
            const inp = billingInputs[p.id] || {};
            return (
              <div key={p.id} className="bg-white p-4 rounded-xl border shadow-sm space-y-3">
                <div className="flex justify-between items-start">
                  <div>
                    <h4 className="font-bold text-gray-900">
                      {p.name}{' '}
                      <span className="text-sm text-gray-500">
                        ({p.age}, {p.gender})
                      </span>
                    </h4>
                    <p className="text-xs text-gray-500">
                      {p.uhid} • {p.ipdDepartment || p.department}
                      {p.ward ? ` • ${p.ward}` : ''} • 👨‍⚕️ {getTreatingDoctor(p)}
                    </p>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-1 rounded-full bg-slate-100 text-slate-700">Now: {p.status}</span>
                </div>

                {b.items.length === 0 ? (
                  <p className="text-sm text-gray-400 italic">Haji koi charge nathi.</p>
                ) : (
                  <table className="w-full text-sm border rounded-lg overflow-hidden">
                    <thead>
                      <tr className="bg-gray-50 text-left text-[11px] text-gray-500 uppercase">
                        <th className="p-2">Dept</th>
                        <th className="p-2">Description</th>
                        <th className="p-2 text-right">Amount</th>
                        <th className="p-2 w-8"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {b.items.map((i) => (
                        <tr key={i.id}>
                          <td className="p-2">
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700">{i.dept}</span>
                          </td>
                          <td className="p-2">{i.desc}</td>
                          <td className="p-2 text-right font-semibold">₹ {Number(i.amount) || 0}</td>
                          <td className="p-2">
                            <button onClick={() => removeBillItem(p, i.id)} className="text-red-400 hover:text-red-600">
                              <Trash2 size={13} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                <div className="grid grid-cols-12 gap-1.5">
                  <select
                    value={inp.dept || 'Other'}
                    onChange={(e) => setBillInput(p.id, 'dept', e.target.value)}
                    className="col-span-3 border rounded-lg px-2 py-1.5 text-sm bg-white"
                  >
                    {['Admission', 'Room/Bed', 'Procedure', 'Consultation', 'Lab', 'Pharmacy', 'Other'].map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    placeholder="Description"
                    value={inp.desc || ''}
                    onChange={(e) => setBillInput(p.id, 'desc', e.target.value)}
                    className="col-span-5 border rounded-lg px-2 py-1.5 text-sm"
                  />
                  <input
                    type="number"
                    placeholder="₹"
                    value={inp.amount || ''}
                    onChange={(e) => setBillInput(p.id, 'amount', e.target.value)}
                    className="col-span-2 border rounded-lg px-2 py-1.5 text-sm"
                  />
                  <button onClick={() => addManualCharge(p)} className="col-span-2 bg-gray-800 text-white rounded-lg text-xs font-semibold">
                    + Charge
                  </button>
                </div>

                {b.payments.length > 0 && (
                  <ul className="text-xs text-gray-600 divide-y border rounded-lg">
                    {b.payments.map((x) => (
                      <li key={x.id} className="flex justify-between px-3 py-1.5">
                        <span>
                          {new Date(x.date).toLocaleString('en-IN')} • {x.mode}
                        </span>
                        <span className="font-semibold text-green-700">
                          ₹ {x.amount}{' '}
                          <button onClick={() => removePayment(p, x.id)} className="ml-2 text-red-400">
                            ×
                          </button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="grid grid-cols-12 gap-1.5">
                  <input
                    type="number"
                    placeholder="Payment ₹"
                    value={inp.pay || ''}
                    onChange={(e) => setBillInput(p.id, 'pay', e.target.value)}
                    className="col-span-4 border rounded-lg px-2 py-1.5 text-sm"
                  />
                  <select
                    value={inp.mode || 'Cash'}
                    onChange={(e) => setBillInput(p.id, 'mode', e.target.value)}
                    className="col-span-4 border rounded-lg px-2 py-1.5 text-sm bg-white"
                  >
                    {['Cash', 'UPI', 'Card', 'Insurance', 'Other'].map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                  <button onClick={() => addPayment(p)} className="col-span-4 bg-green-600 text-white rounded-lg text-xs font-semibold">
                    + Receive Payment
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t">
                  <div className="text-sm space-y-0.5">
                    <p>
                      Total: <b>₹ {t.total}</b>
                    </p>
                    <p className="flex items-center gap-1">
                      Discount ₹{' '}
                      <input
                        type="number"
                        defaultValue={t.discount || ''}
                        key={`${p.id}-${t.discount}`}
                        onBlur={(e) => setBillDiscount(p, e.target.value)}
                        className="w-20 border rounded px-1 py-0.5 text-xs"
                      />
                    </p>
                    <p>
                      Paid: <b className="text-green-700">₹ {t.paid}</b>
                    </p>
                    <p>
                      Balance: <b className={t.due > 0 ? 'text-red-600' : 'text-green-700'}>₹ {t.due}</b>
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button onClick={() => printBill(p)} className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-bold">
                      🖨️ Print Bill
                    </button>
                    {b.cleared ? (
                      <button onClick={() => reopenBill(p)} className="bg-gray-200 text-gray-700 px-4 py-2 rounded-lg text-sm font-bold">
                        Reopen
                      </button>
                    ) : (
                      <button
                        onClick={() => clearBill(p)}
                        disabled={t.due > 0}
                        className="bg-green-700 text-white px-4 py-2 rounded-lg text-sm font-bold disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        ✓ Mark Bill Cleared
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    );
  };

  // ---------- Admission desk charge -> Billing ----------
  const renderAdmissionCharge = (p) => {
    const inp = admissionChargeInputs[p.id] || {};
    return (
      <div className="flex gap-2 mb-2 items-center">
        <input
          type="number"
          placeholder="Admission / Package charge ₹"
          value={inp.amount || ''}
          onChange={(e) => setAdmissionChargeInputs((prev) => ({ ...prev, [p.id]: { amount: e.target.value } }))}
          className="border rounded-lg px-3 py-1.5 text-sm w-60"
        />
        <button
          type="button"
          onClick={() => {
            const amount = Number(inp.amount);
            if (!amount) {
              showToast('Amount lakho.');
              return;
            }
            addBillItems(p, [{ dept: 'Admission', desc: 'Admission / Package', amount }]);
            setAdmissionChargeInputs((prev) => ({ ...prev, [p.id]: { amount: '' } }));
            showToast('Admission charge Billing department ma share thayo.');
          }}
          className="bg-amber-600 text-white px-3 py-1.5 rounded-lg text-xs font-bold"
        >
          Share to Billing
        </button>
      </div>
    );
  };

  // ================= NEW BLOCK END =================

  // ================= REG CARD + FEE RECEIPT BLOCK START =================
  const [regSuccess, setRegSuccess] = useState(null);

  // { p, doctor, feeInput }
  const [regPayMode, setRegPayMode] = useState('Cash');

  const getRegFeeItem = (r) => {
    if (!r?.p) return null;
    const target = latestP(r.p) || r.p;
    return (getBilling(target)?.items || []).find((i) => i.ref === 'regfee') || null;
  };


  
  const openRegSuccess = (p, doctorOverride, isFollowUp = false) => {
    const doctor = doctorOverride || getTreatingDoctor(p);
    const info = getConsultFee(p.department, doctor, p.visitType, isFollowUp);
    setRegPayMode('Cash');
    setRegSuccess({ p, doctor, feeInput: info?.fee ? String(info.fee) : '' });
  };

  const collectRegFee = () => {
    const r = regSuccess;
    const amount = Number(r.feeInput) || 0;
    if (!amount) {
      showToast('Fee amount lakho.');
      return null;
    }
    const lp = latestP(r.p);
    const b = getBilling(lp);
    const now = new Date().toISOString();
    const by = currentRole?.userName || '';
    const item = {
      id: Date.now() + Math.random(),
      date: now,
      by,
      dept: 'Consultation',
      desc: `Consultation (${r.p.visitType || 'OPD'}) - ${r.doctor}`,
      amount,
      ref: 'regfee',
      payMode: regPayMode,
      receiptNo: `RC-${now.slice(0, 10).replace(/-/g, '')}-${String(Date.now()).slice(-4)}`,
    };
    saveBilling(lp, {
      ...b,
      items: [...b.items, item],
      payments: [...b.payments, { id: Date.now() + Math.random(), amount, mode: regPayMode, date: now, by }],
      cleared: false,
    });
    return item;
  };

  const regReceiptItem = () => getRegFeeItem(regSuccess) || collectRegFee();

  const regHeaderHtml = () => `
    <div style="display:flex;align-items:center;justify-content:center;gap:10px;border-bottom:2px solid #333;padding-bottom:6px;margin-bottom:6px;">
      ${hospitalInfo.logoLeft ? `<img src="${hospitalInfo.logoLeft}" style="height:40px;object-fit:contain;" />` : ''}
      <div style="text-align:center;">
        <div style="font-size:15px;font-weight:bold;">${esc(hospitalInfo.name)}</div>
        <div style="font-size:10px;">${esc(hospitalInfo.address)}</div>
        <div style="font-size:10px;">Contact: ${esc(hospitalInfo.contact)}</div>
      </div>
      ${hospitalInfo.logoRight ? `<img src="${hospitalInfo.logoRight}" style="height:40px;object-fit:contain;" />` : ''}
    </div>`;

  const buildRegCardHtml = (p, doctor) => {
    const emer = p.visitType === 'Emergency';
    const row = (a, b) =>
      `<tr><td style="padding:3px 4px;color:#555;width:38%;">${a}</td><td style="padding:3px 4px;font-weight:bold;">${esc(b || '-')}</td></tr>`;
    return `
    <div style="font-family:Arial,sans-serif;width:380px;border:2px solid #333;border-radius:10px;padding:12px;font-size:12px;margin:0 auto 14px auto;">
      ${regHeaderHtml()}
      <div style="text-align:center;background:${emer ? '#b91c1c' : '#111'};color:#fff;padding:3px;margin:6px 0;letter-spacing:1px;font-size:12px;">
        REGISTRATION CARD ${emer ? '(EMERGENCY)' : '(OPD)'}
      </div>
      <div style="text-align:center;margin:6px 0;">
        <div style="font-size:11px;color:#555;">UHID</div>
        <div style="font-size:26px;font-weight:bold;letter-spacing:2px;">${esc(p.uhid)}</div>
      </div>
      <table style="width:100%;border-collapse:collapse;">
        ${row('Patient Name', p.name)}
        ${row('Age / Sex', `${p.age} / ${p.gender}`)}
        ${row('Contact', p.contact)}
        ${row('Address', p.address)}
        ${row('Department', p.department)}
        ${row('Doctor / Unit', doctor)}
        ${row('Reg. Date', new Date().toLocaleString('en-IN'))}
      </table>
      <div style="text-align:center;font-size:10px;color:#666;margin-top:8px;">Darek visit ma aa card sathe lavo ane UHID batavo.</div>
    </div>`;
  };

  const buildRegReceiptHtml = (p, doctor, item) => `
    <div style="font-family:Arial,sans-serif;width:380px;border:2px solid #333;border-radius:10px;padding:12px;font-size:12px;margin:0 auto 14px auto;">
      ${regHeaderHtml()}
      <div style="text-align:center;background:#065f46;color:#fff;padding:3px;margin:6px 0;letter-spacing:1px;font-size:12px;">FEE RECEIPT</div>
      <p style="margin:2px 0;"><b>Receipt No:</b> ${esc(item.receiptNo)} &nbsp;|&nbsp; <b>Date:</b> ${new Date(item.date).toLocaleString('en-IN')}</p>
      <p style="margin:2px 0;"><b>Patient:</b> ${esc(p.name)} (${esc(p.age)}/${esc(p.gender)})</p>
      <p style="margin:2px 0;"><b>UHID:</b> ${esc(p.uhid)} &nbsp;|&nbsp; <b>${esc(p.visitType || 'OPD')}</b></p>
      <p style="margin:2px 0;"><b>Dept:</b> ${esc(p.department)} &nbsp;|&nbsp; <b>Doctor:</b> ${esc(doctor)}</p>
      <table style="width:100%;border-collapse:collapse;margin-top:8px;">
        <tr style="background:#eee;"><th style="padding:5px;text-align:left;">Description</th><th style="padding:5px;text-align:right;">Amount</th></tr>
        <tr><td style="padding:5px;border-bottom:1px solid #ddd;">Consultation Charge</td><td style="padding:5px;border-bottom:1px solid #ddd;text-align:right;">₹ ${Number(item.amount) || 0}</td></tr>
        <tr><td style="padding:5px;text-align:right;"><b>Paid (${esc(item.payMode)})</b></td><td style="padding:5px;text-align:right;"><b>₹ ${Number(item.amount) || 0}</b></td></tr>
      </table>
      <p style="text-align:right;margin-top:22px;">Receptionist Sign: ______________</p>
    </div>`;

  const openPrintDoc = (html, title) => {
    const w = window.open('', '_blank');
    if (!w) {
      showToast('Popup block thayu che. Browser ma popup allow karo.');
      return;
    }
    w.document.write(
      `<html><head><title>${esc(title)}</title><style>@page{size:A4;margin:10mm} body{margin:0;padding:10px;} img{max-width:100%;}</style></head><body>${html}</body></html>`
    );
    w.document.close();
    setTimeout(() => w.print(), 400);
  };

  const regPrintCard = () => openPrintDoc(buildRegCardHtml(regSuccess.p, regSuccess.doctor), `Card - ${regSuccess.p.uhid}`);

  const regPrintReceipt = () => {
    const item = regReceiptItem();
    if (!item) return;
    openPrintDoc(buildRegReceiptHtml(regSuccess.p, regSuccess.doctor, item), `Receipt - ${regSuccess.p.uhid}`);
  };

  const regPrintBoth = () => {
    const item = regReceiptItem();
    if (!item) return;
    openPrintDoc(
      buildRegCardHtml(regSuccess.p, regSuccess.doctor) + buildRegReceiptHtml(regSuccess.p, regSuccess.doctor, item),
      `Card+Receipt - ${regSuccess.p.uhid}`
    );
  };

  const regSharePdf = () => {
    const item = regReceiptItem();
    if (!item) return;
    const html = buildRegCardHtml(regSuccess.p, regSuccess.doctor) + buildRegReceiptHtml(regSuccess.p, regSuccess.doctor, item);
    generateAndSharePDF(html, `Registration_${String(regSuccess.p.uhid).replace(/[\/\\]/g, '-')}.pdf`);
  };

  const regSendWhatsapp = () => {
    const item = regReceiptItem();
    if (!item) return;
    const p = regSuccess.p;
    if (!p.contact) {
      showToast('Patient no contact number nathi.');
      return;
    }
    const text = `${hospitalInfo.name}\nRegistration & Fee Receipt\n\nPatient: ${p.name} (${p.age}/${p.gender})\nUHID: ${p.uhid}\nDept: ${p.department}\nDoctor: ${regSuccess.doctor}\nType: ${p.visitType || 'OPD'}\nFee Paid: ₹ ${item.amount} (${item.payMode})\nReceipt No: ${item.receiptNo}\n\nDarek visit ma UHID batavo.`;
    window.open(buildWhatsappLink(p.contact, text), '_blank');
  };

  const renderRegSuccessModal = () => {
    if (!regSuccess) return null;
    const r = regSuccess;
    const item = getRegFeeItem(r);
    return (
      <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[60] p-4">
        <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
          <div className="flex justify-between items-start">
            <div>
              <h3 className="text-lg font-bold text-green-700">✓ Registration Done</h3>
              <p className="text-xs text-gray-500">
                {r.p.name} • {r.p.age} • {r.p.gender}
              </p>
            </div>
            <button onClick={() => setRegSuccess(null)} className="text-gray-400 hover:text-gray-600 text-xl">
              &times;
            </button>
          </div>

          <div className="text-center bg-gray-50 border rounded-xl p-3">
            <p className="text-[11px] text-gray-500 uppercase font-bold">
              UHID {r.p.visitType === 'Emergency' ? '(🚨 Emergency)' : '(OPD)'}
            </p>
            <p className="text-2xl font-bold tracking-widest text-gray-900">{r.p.uhid}</p>
            <p className="text-xs text-gray-500 mt-1">
              {r.p.department} • 👨‍⚕️ {r.doctor}
            </p>
          </div>

          <button onClick={regPrintCard} className="w-full bg-slate-800 text-white py-2.5 rounded-lg text-sm font-bold">
            🪪 Print Registration Card
          </button>

          <div className="border rounded-xl p-3 space-y-2 bg-emerald-50 border-emerald-200">
            <p className="text-xs font-bold text-emerald-700 uppercase">Consultation Fee</p>
            {item ? (
              <div className="text-sm">
                <p className="font-semibold text-green-700">
                  ✓ Collected ₹ {item.amount} ({item.payMode})
                </p>
                <p className="text-[11px] text-gray-500">Receipt: {item.receiptNo}</p>
              </div>
            ) : (
              <div className="grid grid-cols-12 gap-2 items-center">
                <span className="col-span-1 text-sm text-gray-600">₹</span>
                <input
                  type="number"
                  value={r.feeInput}
                  onChange={(e) => setRegSuccess((prev) => ({ ...prev, feeInput: e.target.value }))}
                  placeholder="Fee"
                  className="col-span-5 border rounded-lg px-2 py-1.5 text-sm font-bold bg-white"
                />
                <select
                  value={regPayMode}
                  onChange={(e) => setRegPayMode(e.target.value)}
                  className="col-span-6 border rounded-lg px-2 py-1.5 text-sm bg-white"
                >
                  {['Cash', 'UPI', 'Card', 'Insurance', 'Free / Govt'].map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <button onClick={regPrintReceipt} className="bg-blue-600 text-white py-2 rounded-lg text-xs font-bold">
                {item ? '🖨️ Print Receipt' : '✓ Collect & Print Receipt'}
              </button>
              <button onClick={regPrintBoth} className="bg-indigo-600 text-white py-2 rounded-lg text-xs font-bold">
                🖨️ Card + Receipt
              </button>
              <button onClick={regSharePdf} className="bg-emerald-600 text-white py-2 rounded-lg text-xs font-bold">
                📄 Send PDF (Online)
              </button>
              <button onClick={regSendWhatsapp} className="bg-green-500 text-white py-2 rounded-lg text-xs font-bold">
                📱 WhatsApp Message
              </button>
            </div>
          </div>

          <button
            onClick={() => setRegSuccess(null)}
            className="w-full bg-white border text-gray-600 py-2.5 rounded-lg text-sm font-semibold"
          >
            Close
          </button>
        </div>
      </div>
    );
  };

  const value = {
    newPatientPmjay,
    setNewPatientPmjay,
    newPatientPmjayCard,
    setNewPatientPmjayCard,
    newPatientPmjayFamily,
    setNewPatientPmjayFamily,
    admissionBedNo,
    setAdmissionBedNo,
    activeDepartmentNames,
    addBillItems,
    addManualCharge,
    addPayment,
    admissionChargeInputs,
    admissionSearch,
    admissionSelectedDept,
    admissionSelectedDoctor,
    billingFilter,
    billingInputs,
    billingSearch,
    buildRegCardHtml,
    buildRegReceiptHtml,
    clearBill,
    collectRegFee,
    confirmWardAdmission,
    currentRole,
    dashboardDept,
    dashboardPatient,
    dashboardStatusOverride,
    dashboardType,
    deletePatient,
    doctorSearchAtReception,
    followUpPreview,
    followUpUhid,
    generateAndSharePDF,
    generateNextUhid,
    getBillTotals,
    getConsultFee,
    getDeptInfo,
    getDoctorListForDept,
    getRegFeeItem,
    getTreatingDoctor,
    getWardStats,
    handleAddPatient,
    hospitalInfo,
    isSubmittingPatient,
    latestP,
    newPatientAbhaAddress,
    newPatientAbhaNumber,
    newPatientAddress,
    newPatientAge,
    newPatientContact,
    newPatientDepartment,
    newPatientEmail,
    newPatientGender,
    newPatientInsuranceId,
    newPatientName,
    newPatientOccupation,
    newPatientSelectedDoctor,
    newPatientTriage,
    newPatientVisitType,
    newPatientWhatsapp,
    openPrintDoc,
    openRegSuccess,
    openWardModalForAdmission,
    patients,
    printBill,
    receptionSearch,
    receptionSubTab,
    regHeaderHtml,
    regPayMode,
    regPrintBoth,
    regPrintCard,
    regPrintReceipt,
    regReceiptItem,
    regSendWhatsapp,
    regSharePdf,
    regSuccess,
    removeBillItem,
    removePayment,
    renderAdmissionCharge,
    renderBilling,
    renderConsultFeeBox,
    renderFeeTag,
    renderRegSuccessModal,
    reopenBill,
    resolveDutyDoctor,
    saveBilling,
    searchFollowUpPatient,
    selectedWardForAdmission,
    setAdmissionChargeInputs,
    setAdmissionSearch,
    setAdmissionSelectedDept,
    setAdmissionSelectedDoctor,
    setBillDiscount,
    setBillInput,
    setBillingFilter,
    setBillingInputs,
    setBillingSearch,
    setDashboardDept,
    setDashboardPatient,
    setDashboardStatusOverride,
    setDashboardType,
    setDoctorSearchAtReception,
    setFollowUpPreview,
    setFollowUpUhid,
    setIsSubmittingPatient,
    setNewPatientAbhaAddress,
    setNewPatientAbhaNumber,
    setNewPatientAddress,
    setNewPatientAge,
    setNewPatientContact,
    setNewPatientDepartment,
    setNewPatientEmail,
    setNewPatientGender,
    setNewPatientInsuranceId,
    setNewPatientName,
    setNewPatientOccupation,
    setNewPatientSelectedDoctor,
    setNewPatientTriage,
    setNewPatientVisitType,
    setNewPatientWhatsapp,
    setPatients,
    setReceptionSearch,
    setReceptionSubTab,
    setRegPayMode,
    setRegSuccess,
    setSelectedWardForAdmission,
    setShowAddPatientModal,
    setShowWardModal,
    setWardAdmissionPatient,
    showAddPatientModal,
    showWardModal,
    updatePatientInDb,
    wardAdmissionPatient,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useReception() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useReception must be used inside <ReceptionProvider>');
  return ctx;
}
