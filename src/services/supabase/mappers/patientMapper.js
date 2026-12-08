// services/supabase/mappers/patientMapper.js
// Row <-> UI shape mappers (pure).
// Extracted verbatim from App.jsx (refactor Phase 1).

// Text columns that may come back as {} (jsonb default) must not reach the screen as objects.
const str = (v) => (typeof v === 'string' || typeof v === 'number' ? v : '');

const mapRow = (row) => ({
  id: row.id,displayId: row.display_id, dbId: row.id, name: row.name, age: row.age, gender: row.gender,
  uhid: row.uhid, triage: str(row.triage), status: row.status, occupation: str(row.occupation),
  address: row.address,
  insuranceId: str(row.insurance_id), contact: str(row.contact),
  email: row.email || '', whatsappOptIn: row.whatsapp_opt_in !== false,
  assignedDoctor: row.assigned_doctor || '',
  department: row.department || 'General Medicine',
  complaint: row.complaint, vitals: row.vitals, diagnoses: row.diagnoses,
  prescriptions: row.prescriptions, savedSymptoms: row.saved_symptoms,
  savedNegativeHistory: row.saved_negative_history, savedInvestigations: row.saved_investigations,
  savedExamValues: row.saved_exam_values, savedAiResult: row.saved_ai_result,
  savedSelectedDdx: row.saved_selected_ddx, investigationsOrdered: row.investigations_ordered,
  savedManualHistory: row.saved_manual_history || '',
  savedPreviousHistory: row.saved_previous_history || '',
  savedFamilyHistory: row.saved_family_history || '',
  referrals: row.referrals || [],
  labStatus: row.lab_status, labResults: row.lab_results,
  radiologyDone: row.radiology_done, diagLabDone: row.diag_lab_done,
  completedTests: row.completed_tests || [],
  labImages: row.lab_images || [],
  dailyOrders: row.daily_orders || [],
  nonPharmManagement: row.non_pharm_management || [],
  followUpAdvice: row.follow_up_advice || '',
  admittedAt: row.admitted_at || null,
  dischargedAt: row.discharged_at || null,
  dischargeOutcome: row.discharge_outcome || '',
  dischargeConsent: row.discharge_consent || {},
  dischargeSummary: row.discharge_summary || '',
  visitHistory: row.visit_history || [],
  ipdDrugRequests: row.ipd_drug_requests || [],
  bloodRequests: row.blood_requests || [],
  ward: row.ward || '',
  pendingDoctorReview: row.pending_doctor_review || false,
  admissionProcedure: row.admission_procedure || '',
  admissionExpectedDays: row.admission_expected_days || '',
  admissionBillingNote: row.admission_billing_note || '',
  visitType: row.visit_type || 'OPD',
  ipdDoctorName: row.ipd_doctor_name || '',
  ipdDepartment: row.ipd_department || '',
  deliveryDetails: row.delivery_details || null,
  labBills: row.lab_bills || [],
  dischargeMeds: row.discharge_meds || [],
  billing: row.billing || {},
  labPriority: row.lab_priority || 'Routine', bedNo: row.bed_no || '',
  referredToHospital: row.referred_to_hospital || '', referralReason: row.referral_reason || '',
  isPmjay: row.is_pmjay || false, pmjayCardNo: row.pmjay_card_no || '',
  pmjayPackageCode: row.pmjay_package_code || '', pmjayClaimStatus: row.pmjay_claim_status || '',
  pmjayFamilyId: row.pmjay_family_id || '', pmjayPackageName: row.pmjay_package_name || '',
  pmjayApprovedAmount: row.pmjay_approved_amount ?? '', pmjayDocs: row.pmjay_docs || {},
  labTriage: row.lab_triage || {}, pharmacyRejection: row.pharmacy_rejection || null, wardNotes: row.ward_notes || {}, labSample: row.lab_sample || null, labWalkIn: row.lab_walk_in || false,
  abhaNumber: row.abha_number || '', abhaAddress: row.abha_address || '', techoMemberId: row.techo_member_id || '',
});

// Fields the screens print as plain text. If the database hands back an object (e.g. {}), React crashes with error #31, so these are forced to text.
const TEXT_FIELDS = [
  'name', 'age', 'gender', 'uhid', 'triage', 'status', 'occupation', 'address', 'insuranceId', 'contact', 'email',
  'assignedDoctor', 'department', 'complaint', 'labStatus', 'labResults', 'followUpAdvice', 'dischargeOutcome', 'dischargeSummary',
  'ward', 'bedNo', 'admissionProcedure', 'admissionExpectedDays', 'admissionBillingNote', 'visitType', 'ipdDoctorName', 'ipdDepartment',
  'labPriority', 'referredToHospital', 'referralReason', 'savedManualHistory', 'savedPreviousHistory', 'savedFamilyHistory',
  'pmjayCardNo', 'pmjayPackageCode', 'pmjayClaimStatus', 'pmjayFamilyId', 'pmjayPackageName', 'abhaNumber', 'abhaAddress', 'techoMemberId',
];

export const mapDbPatientToUi = (row) => {
  const ui = mapRow(row);
  TEXT_FIELDS.forEach((k) => {
    if (ui[k] !== undefined && ui[k] !== null) ui[k] = str(ui[k]);
  });
  return ui;
};

