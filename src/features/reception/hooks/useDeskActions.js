// features/reception/hooks/useDeskActions.js
// All data actions of the Desk Reception (OPD) / Emergency Desk. Every action is OPTIMISTIC:
// the Pt list updates first, Supabase confirms after, and a failure rolls the UI back + toasts.
import { useCallback, useEffect, useState } from 'react';
import { bridgeFetch } from '../../../lib/bridgeApi';
import { supabase } from '../../../lib/supabaseClient';
import { usePatientActions } from '../../../providers';
import { insertPatient, updatePatient, searchPatientsForDesk } from '../../../services/supabase/patientRepo';
import { mapDbPatientToUi } from '../../../services/supabase/mappers/patientMapper';
import { splitLabResults } from '../../../domain/labTests';
import { showToast } from '../../../shared/ui';
import { useReception } from '../state/ReceptionProvider';

export const STATUS_RECEPTION = 'Reception'; // "waiting at the desk" - Nursing / Doctor pages never see this status
export const abhaDigits = (s) => String(s || '').replace(/\D/g, '').slice(0, 14);
export const fmtAbha = (s) => {
  const d = abhaDigits(s);
  return [d.slice(0, 2), d.slice(2, 6), d.slice(6, 10), d.slice(10, 14)].filter(Boolean).join('-');
};
const normGender = (g) => {
  const x = String(g || '').toLowerCase();
  if (x === 'm' || x === 'male') return 'male';
  if (x === 'f' || x === 'female') return 'female';
  return x ? 'other' : 'male';
};
const isTemp = (p) => String(p?.id || '').startsWith('tmp-');

/* ---------------- ABHA / CareLink online queue (polls both Supabase abha_scan_inbox & state bridge) ---------------- */
export function useAbhaInbox(facilityId, enabled = true) {
  const [items, setItems] = useState([]);
  const [offline, setOffline] = useState(false);

  const poll = useCallback(async () => {
    if (!facilityId || document.hidden) return;
    let bridgeItems = [];
    let dbItems = [];

    // 1. Direct Supabase abha_scan_inbox fetch (CareLink appointments + ABHA scans)
    try {
      const { data, error } = await supabase
        .from('abha_scan_inbox')
        .select('*')
        .eq('facility_id', String(facilityId))
        .eq('consumed', false)
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data)) {
        dbItems = data.map((row) => {
          const prof = row.profile || {};
          return {
            id: row.id,
            _fromDb: true,
            requestId: row.request_id,
            patientId: row.patient_id,
            uhid: row.uhid || prof.uhid || null,
            abhaNumber: row.abha_number || prof.abha_number || prof.abhaNumber || '',
            abhaAddress: row.abha_address || prof.abha_address || prof.abhaAddress || '',
            tokenLabel: row.token_label || (row.token_no ? `T-${row.token_no}` : ''),
            name: prof.name || prof.full_name || '',
            ageYears: prof.age ?? prof.ageYears ?? '',
            gender: prof.gender || '',
            contact: prof.mobile || prof.phone || prof.contact || '',
            address: prof.address || '',
            department: prof.department || '',
            doctorName: prof.doctor_name || prof.doctorName || '',
            source: prof.source || (String(row.request_id || '').startsWith('CARELINK-') ? 'CareLink' : 'ABHA'),
            carelinkPatientId: prof.carelink_patient_id || row.patient_id || null,
            carelinkAppointmentId: prof.carelink_appointment_id || null,
            appointmentDate: prof.appointment_date || '',
            slot: prof.slot || '',
            profile: prof,
          };
        });
      }
    } catch (_) {
      // ignore Supabase error and fall back to bridge
    }

    // 2. State bridge inbox (ABDM Scan & Share)
    try {
      const r = await bridgeFetch('/abha/inbox', { facilityId });
      bridgeItems = r.items || [];
      setOffline(false);
    } catch (e) {
      if (e?.offline) setOffline(true);
    }

    // 3. CareLink bookings (CareLink is a separate Supabase project -> read through the bridge)
    let clItems = [];
    try {
      const r = await bridgeFetch('/carelink/inbox', { facilityId });
      clItems = r.items || [];
    } catch (_) { /* optional source */ }

    // Merge without duplicates
    const seen = new Set(dbItems.map((x) => String(x.id)));
    const merged = [...dbItems, ...bridgeItems.filter((x) => !seen.has(String(x.id))), ...clItems];
    setItems(merged);
  }, [facilityId]);

  useEffect(() => {
    if (!enabled) return undefined;
    poll();
    const t = setInterval(poll, 4000);
    return () => clearInterval(t);
  }, [poll, enabled]);

  const consume = useCallback(
    (id) => {
      setItems((prev) => prev.filter((x) => x.id !== id));
      if (String(id).startsWith('cl:')) {
        bridgeFetch('/carelink/consume', { method: 'POST', facilityId, body: { appointmentId: String(id).slice(3) } }).catch(() => {});
        return;
      }
      supabase.from('abha_scan_inbox').update({ consumed: true }).eq('id', id).then(() => {});
      bridgeFetch(`/abha/inbox/${id}/consume`, { method: 'POST', facilityId }).catch(() => {});
    },
    [facilityId]
  );

  return { items, offline, refresh: poll, consume };
}

/* ---------------- main actions ---------------- */
export function useDeskActions(mode) {
  const {
    currentRole, setPatients, activeDepartmentNames, generateNextUhid, getConsultFee,
    openRegSuccess, setRegSuccess, resolveDutyDoctor, deletePatient,
  } = useReception();
  const { patientsRef } = usePatientActions();
  const [submitting, setSubmitting] = useState(false);

  const visitType = mode === 'emergency' ? 'Emergency' : 'OPD';
  const hospitalId = currentRole?.hospitalId;

  const defaultDept = () => {
    const names = activeDepartmentNames || [];
    if (mode === 'emergency') return names.find((n) => /emergency|casualty/i.test(n)) || names[0] || 'Emergency / Casualty';
    return names.includes('General Medicine') ? 'General Medicine' : names[0] || 'General Medicine';
  };

  const emptyForm = () => ({
    name: '', age: '', gender: 'male', contact: '', abha: '', abhaAddress: '', occupation: '', address: '',
    department: defaultDept(), doctor: '', fee: '', feeTouched: false,
    triage: mode === 'emergency' ? 'RED' : 'GREEN', // Emergency Desk defaults to high priority
    insuranceId: '', email: '', whatsapp: true, pmjay: false, pmjayCard: '', pmjayFamily: '',
  });

  // Follow-up: saved demographics -> form. Visit fields start from desk defaults (all editable).
  const formFromPatient = (p) => {
    const names = activeDepartmentNames || [];
    const dept = mode === 'emergency' ? defaultDept() : names.includes(p.department) ? p.department : defaultDept();
    const triage = mode === 'emergency' ? (['RED', 'YELLOW'].includes(p.triage) ? p.triage : 'RED') : p.triage || 'GREEN';
    return {
      ...emptyForm(),
      name: p.name || '', age: String(p.age || '').replace(/y$/i, ''), gender: p.gender || 'male',
      contact: p.contact || '', abha: abhaDigits(p.abhaNumber), abhaAddress: p.abhaAddress || '',
      occupation: p.occupation || '', address: p.address || '',
      department: dept, doctor: dept === p.department ? p.assignedDoctor || '' : '', triage,
      insuranceId: p.insuranceId || '', email: p.email || '', whatsapp: p.whatsappOptIn !== false,
      pmjay: !!p.isPmjay, pmjayCard: p.pmjayCardNo || '', pmjayFamily: p.pmjayFamilyId || '',
    };
  };

  const doctorFor = (form) => form.doctor || resolveDutyDoctor(form.department, visitType).doctorName || '';
  const applyFee = (fee) => {
    if (fee !== '' && fee != null) setRegSuccess((prev) => (prev ? { ...prev, feeInput: String(fee) } : prev));
  };
  const checkAbha = (form) => {
    const d = abhaDigits(form.abha);
    if (d && d.length !== 14) {
      showToast('ABHA ID 14 digit no hovo joie (athva khali rakho).');
      return false;
    }
    return true;
  };

  /* ---- New Regi (also accepts optional extraMeta for CareLink / ABHA linking) ---- */
  const registerNew = async (form, fee, extraMeta = null) => {
    if (submitting) return { ok: false };
    if (!hospitalId) {
      showToast('Hospital session expired. Fari login karo.');
      return { ok: false };
    }
    if (!form.name.trim() || !String(form.age).trim()) {
      showToast('Name ane Age lakho.');
      return { ok: false };
    }
    if (!checkAbha(form)) return { ok: false };
    setSubmitting(true);
    let tempId = null;
    try {
      const uhid = await generateNextUhid();
      const doctor = doctorFor(form);
      const abha = abhaDigits(form.abha);
      const cleanAbha = abha && abha.length === 14 ? abha : null;
      const cleanMobile = String(form.contact || '').trim();
      const defaultTriage = mode === 'emergency' ? 'RED' : 'GREEN';

      const row = {
        hospital_id: hospitalId,
        display_id: `#${Math.floor(Math.random() * 9000 + 10)}`,
        full_name: form.name.trim(),
        name: form.name.trim(),
        age: `${form.age}y`,
        gender: form.gender,
        uhid,
        triage: form.triage || defaultTriage,
        status: STATUS_RECEPTION,
        department: form.department,
        visit_type: visitType,
        occupation: form.occupation || '',
        address: form.address || '',
        insurance_id: form.insuranceId || '',
        mobile: cleanMobile,
        phone: cleanMobile,
        contact: cleanMobile,
        abha_number: cleanAbha,
        abha_address: form.abhaAddress || null,
        email: form.email || '',
        whatsapp_opt_in: form.whatsapp,
        is_pmjay: form.pmjay,
        pmjay_card_no: form.pmjay ? form.pmjayCard.trim() : null,
        pmjay_family_id: form.pmjay ? form.pmjayFamily.trim() : null,
        pmjay_claim_status: form.pmjay ? 'Documents Pending' : null,
        assigned_doctor: doctor,
        vitals: null,
        ...(extraMeta?.source ? { referred_by: extraMeta.source } : {}),
        extra_data: {
          source: extraMeta?.source || 'MedFlow',
          carelink_patient_id: extraMeta?.carelink_patient_id || null,
          carelink_appointment_id: extraMeta?.carelink_appointment_id || null,
          abha_number: cleanAbha,
        },
      };

      // optimistic: row shows in the Pt list immediately
      tempId = `tmp-${Date.now()}`;
      setPatients((prev) => [mapDbPatientToUi({ ...row, id: tempId }), ...prev]);

      const { data: inserted, error } = await insertPatient(row);
      if (error || !inserted) {
        console.error('Patient insert failed:', error);
        setPatients((prev) => prev.filter((p) => p.id !== tempId));
        showToast(`Could not register patient: ${error?.message || 'Permission or data error'}`);
        return { ok: false };
      }

      const real = mapDbPatientToUi(inserted);
      setPatients((prev) => [real, ...prev.filter((p) => p.id !== tempId && p.id !== real.id)]);
      if (typeof openRegSuccess === 'function') {
        openRegSuccess(real, doctor);
      }
      applyFee(fee);
      return { ok: true, patient: real };
    } catch (e) {
      console.error('registerNew exception:', e);
      if (tempId) setPatients((prev) => prev.filter((p) => p.id !== tempId));
      showToast(`Could not register patient: ${e?.message || e}`);
      return { ok: false };
    } finally {
      setSubmitting(false);
    }
  };


  
  /* ---- Follow up (returning patient -> new visit in today's Pt list) ---- */
  const registerFollowUp = async (existing, form, fee, extraMeta = null) => {
    if (submitting) return { ok: false };
    if (['IPD', 'Admission'].includes(existing.status)) {
      showToast('Patient admitted che - follow-up registration thai shake nahi.');
      return { ok: false };
    }
    if (existing.status === STATUS_RECEPTION) {
      showToast('Patient already Pt list ma che.');
      return { ok: false };
    }
    if (!checkAbha(form)) return { ok: false };
    setSubmitting(true);
    const wasLocal = patientsRef.current.some((p) => p.id === existing.id);
    try {
      const doctor = doctorFor(form);
      const abha = abhaDigits(form.abha);
      const cleanAbha = abha && abha.length === 14 ? abha : null;
      const cleanMobile = String(form.contact || '').trim();
      const lastLabBills = (existing.labBills || []).map((b) => ({ ...b, closed: true }));
      const historyEntry = {
        date: new Date().toISOString(),
        complaint: existing.complaint || '',
        diagnoses: existing.diagnoses || [],
        prescriptions: (existing.prescriptions || []).map((m) => ({ name: m.name, dosage: m.dosage, duration: m.duration })),
        dischargeSummary: existing.dischargeSummary || '',
        labResults: existing.labResults || '',
        pendingReports: (existing.investigationsOrdered || []).filter((inv) => !(existing.completedTests || []).includes(inv)),
      };
      const visitHistory =
        existing.diagnoses && existing.diagnoses.length > 0 ? [...(existing.visitHistory || []), historyEntry] : existing.visitHistory || [];

      const isReview = !!existing.pendingDoctorReview;
      const status = isReview ? 'Doctor' : STATUS_RECEPTION;
      let labResults = '';
      if (isReview) {
        const { current } = splitLabResults(existing.labResults || '');
        const carried = current || existing.labResults || '';
        labResults = carried ? `${carried}; FOLLOW-UP VISIT — no new investigation done yet this visit` : '';
      }

      const ui = {
        assignedDoctor: doctor, ipdDoctorName: '', ipdDepartment: '', status, complaint: 'Follow-up visit',
        triage: form.triage, department: form.department, visitType,
        vitals: null, savedSymptoms: [], savedNegativeHistory: [], savedInvestigations: [], savedExamValues: {},
        savedAiResult: null, savedSelectedDdx: [], investigationsOrdered: [], completedTests: [],
        labStatus: isReview ? 'Completed' : null, labResults, labImages: [], radiologyDone: false, diagLabDone: false,
        diagnoses: [], prescriptions: [], nonPharmManagement: [], followUpAdvice: '', dailyOrders: [],
        admittedAt: null, dischargedAt: null, dischargeOutcome: '', dischargeConsent: {}, dischargeSummary: '',
        ward: '', admissionProcedure: '', admissionExpectedDays: '', admissionBillingNote: '',
        ipdDrugRequests: [], dischargeMeds: [], billing: {}, labBills: lastLabBills, visitHistory,
        pendingDoctorReview: false,
        address: form.address, contact: cleanMobile, occupation: form.occupation,
        insuranceId: form.insuranceId, email: form.email, whatsappOptIn: form.whatsapp,
        ...(cleanAbha ? { abhaNumber: cleanAbha } : {}),
      };
      const db = {
        status, complaint: 'Follow-up visit', department: form.department, triage: form.triage, visit_type: visitType,
        vitals: null, saved_symptoms: [], saved_negative_history: [], saved_investigations: [], saved_exam_values: {},
        saved_ai_result: null, saved_selected_ddx: [], investigations_ordered: [], completed_tests: [],
        lab_status: isReview ? 'Completed' : null, lab_results: labResults, radiology_done: false, diag_lab_done: false,
        diagnoses: [], prescriptions: [], non_pharm_management: [], follow_up_advice: '', daily_orders: [],
        visit_history: visitHistory, admitted_at: null, discharged_at: null, discharge_outcome: '', discharge_consent: {},
        discharge_summary: '', ward: '', admission_procedure: '', admission_expected_days: '', admission_billing_note: '',
        ipd_drug_requests: [], discharge_meds: [], billing: {}, assigned_doctor: doctor, ipd_doctor_name: '',
        ipd_department: '', lab_bills: lastLabBills, pending_doctor_review: false,
        // editable demographics + main columns for sync
        address: form.address || '', mobile: cleanMobile, phone: cleanMobile, contact: cleanMobile,
        occupation: form.occupation || '', insurance_id: form.insuranceId || '', email: form.email || '', whatsapp_opt_in: form.whatsapp,
        ...(cleanAbha ? { abha_number: cleanAbha, abha_address: form.abhaAddress || existing.abhaAddress || null } : {}),
        ...(extraMeta
          ? {
              extra_data: {
                ...(existing.extraData || {}),
                source: extraMeta.source || 'CareLink',
                carelink_patient_id: extraMeta.carelink_patient_id || existing.extraData?.carelink_patient_id || null,
                carelink_appointment_id: extraMeta.carelink_appointment_id || null,
                abha_number: cleanAbha || existing.abhaNumber || null,
              },
            }
          : {}),
        ...(form.pmjay && !existing.isPmjay
          ? { is_pmjay: true, pmjay_card_no: form.pmjayCard.trim(), pmjay_family_id: form.pmjayFamily.trim(), pmjay_claim_status: 'Documents Pending' }
          : {}),
      };

      const merged = { ...existing, ...ui };
      setPatients((prev) => [merged, ...prev.filter((p) => p.id !== existing.id)]);

      const { error } = await updatePatient(existing.dbId, db);
      if (error) {
        setPatients((prev) => (wasLocal ? prev.map((p) => (p.id === existing.id ? existing : p)) : prev.filter((p) => p.id !== existing.id)));
        showToast(`Follow-up register na thayu: ${error.message}`);
        return { ok: false };
      }
      if (isReview) showToast('Lab report review - patient seedho Doctor ne mokalyo.');
      openRegSuccess(merged, doctor, true);
      applyFee(fee);
      return { ok: true, patient: merged };
    } catch (e) {
      setPatients((prev) => (wasLocal ? prev.map((p) => (p.id === existing.id ? existing : p)) : prev.filter((p) => p.id !== existing.id)));
      showToast(`Follow-up register na thayu: ${e?.message || e}`);
      return { ok: false };
    } finally {
      setSubmitting(false);
    }
  };

  /* ---- Online (CareLink / ABHA self-registered) arrival ---- */
  const confirmOnlineArrival = async (item) => {
    const prof = item.profile || {};
    const abha = abhaDigits(item.abhaNumber || item.abha_number || prof.abha_number || prof.abhaNumber);
    const mobile = String(item.contact || prof.mobile || prof.phone || '').trim();
    const extraMeta = {
      source: item.source || prof.source || 'CareLink',
      carelink_patient_id: item.carelinkPatientId || prof.carelink_patient_id || item.patientId || null,
      carelink_appointment_id: item.carelinkAppointmentId || prof.carelink_appointment_id || null,
      abha_number: abha.length === 14 ? abha : null,
    };

    const local = patientsRef.current;
    let existing = null;
    if (item.uhid) existing = local.find((p) => (p.uhid || '').toLowerCase() === String(item.uhid).toLowerCase()) || null;
    if (!existing && abha) existing = local.find((p) => abhaDigits(p.abhaNumber) === abha) || null;
    if (!existing && mobile.length >= 10) existing = local.find((p) => String(p.contact || '').endsWith(mobile.slice(-10))) || null;

    if (!existing && hospitalId && (item.uhid || abha || mobile)) {
      const { data } = await searchPatientsForDesk(hospitalId, item.uhid || abha || mobile, 5);
      existing =
        (data || [])
          .map(mapDbPatientToUi)
          .find(
            (p) =>
              (item.uhid && p.uhid === item.uhid) ||
              (abha && abhaDigits(p.abhaNumber) === abha) ||
              (mobile.length >= 10 && String(p.contact || '').endsWith(mobile.slice(-10)))
          ) || null;
    }

    const names = activeDepartmentNames || [];
    const targetDept = names.includes(item.department || prof.department) ? (item.department || prof.department) : defaultDept();

    if (existing) {
      if (existing.status === STATUS_RECEPTION) {
        showToast(`${existing.name} already Pt list ma che.`);
        return { ok: true };
      }
      const base = formFromPatient(existing);
      return registerFollowUp(
        existing,
        {
          ...base,
          department: targetDept,
          doctor: item.doctorName || prof.doctor_name || base.doctor,
          contact: mobile || base.contact,
          address: item.address || prof.address || base.address,
          abha: abha || base.abha,
          abhaAddress: item.abhaAddress || prof.abha_address || base.abhaAddress,
        },
        '',
        extraMeta
      );
    }

    const rawAge = item.ageYears ?? prof.age ?? '';
    const prefill = {
      name: item.name || prof.name || '',
      age: rawAge !== '' && rawAge != null ? String(rawAge).replace(/\D/g, '') : '',
      gender: normGender(item.gender || prof.gender),
      contact: mobile,
      address: item.address || prof.address || '',
      abha,
      abhaAddress: item.abhaAddress || prof.abha_address || '',
      department: targetDept,
      doctor: item.doctorName || prof.doctor_name || '',
    };
    if (!prefill.name || !prefill.age) {
      showToast('Online profile ma Name/Age nathi - New Regi ma complete karo.');
      return { ok: false, needsManual: true, prefill };
    }
    return registerNew({ ...emptyForm(), ...prefill }, '', extraMeta);
  };

  /* ---- 14-Digit ABHA Lookup (checks local/Supabase patients first, then ABDM bridge) ---- */
  const lookupAbhaNumber = async (rawAbha) => {
    const clean = abhaDigits(rawAbha);
    if (clean.length !== 14) {
      showToast('14-digit ABHA number enter karo.');
      return { ok: false };
    }
    // 1. Check local / Supabase patients first
    const localHit = patientsRef.current.find((p) => abhaDigits(p.abhaNumber) === clean);
    if (localHit) {
      return {
        ok: true,
        source: 'LOCAL_DB',
        existingPatient: localHit,
        profile: {
          name: localHit.name,
          age: String(localHit.age || '').replace(/\D/g, ''),
          gender: normGender(localHit.gender),
          contact: localHit.contact || '',
          address: localHit.address || '',
          abha: clean,
          abhaAddress: localHit.abhaAddress || '',
        },
      };
    }
    if (hospitalId) {
      const { data } = await searchPatientsForDesk(hospitalId, clean, 3);
      const remoteHit = (data || []).map(mapDbPatientToUi).find((p) => abhaDigits(p.abhaNumber) === clean);
      if (remoteHit) {
        return {
          ok: true,
          source: 'LOCAL_DB',
          existingPatient: remoteHit,
          profile: {
            name: remoteHit.name,
            age: String(remoteHit.age || '').replace(/\D/g, ''),
            gender: normGender(remoteHit.gender),
            contact: remoteHit.contact || '',
            address: remoteHit.address || '',
            abha: clean,
            abhaAddress: remoteHit.abhaAddress || '',
          },
        };
      }
    }
    // 2. Try ABDM state bridge verify endpoint
    try {
      const res = await bridgeFetch('/abha/verify', {
        method: 'POST',
        facilityId: hospitalId,
        body: { abhaNumber: fmtAbha(clean) },
      });
      if (res?.verified && res?.profile) {
        const p = res.profile;
        return {
          ok: true,
          source: 'ABDM',
          profile: {
            name: p.name || p.fullName || '',
            age: p.ageYears != null ? String(p.ageYears) : String(p.age || '').replace(/\D/g, ''),
            gender: normGender(p.gender),
            contact: p.mobile || p.contact || '',
            address: p.address || '',
            abha: clean,
            abhaAddress: p.abhaAddress || p.phrAddress || '',
          },
        };
      }
      if (res?.pendingSandbox || res?.method === 'PENDING_SANDBOX' || res?.method === 'FORMAT_ONLY') {
        return { ok: false, pendingSandbox: true, prefill: { abha: clean } };
      }
    } catch (e) {
      // Bridge offline or no credentials yet -> Pending Sandbox
    }
    return { ok: false, pendingSandbox: true, prefill: { abha: clean } };
  };


  /* ---- Reception -> Nursing / Doctor (patient then leaves the Pt list) ---- */
  const sendTo = async (p, status) => {
    if (isTemp(p)) return;
    const before = p.status;
    setPatients((prev) => prev.map((x) => (x.id === p.id ? { ...x, status } : x)));
    const { error } = await updatePatient(p.dbId, { status });
    if (error) {
      setPatients((prev) => prev.map((x) => (x.id === p.id ? { ...x, status: before } : x)));
      showToast(`${p.name}: ${status} ma mokli shakyu nahi (${error.message})`);
    } else {
      showToast(`${p.name} → ${status}`);
    }
  };

  /* ---- Follow-up search: Name / UHID / ABHA ID (live list first, then Supabase incl. discharged) ---- */
  const searchExisting = async (query) => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    const qd = q.replace(/\D/g, '');
    const local = patientsRef.current.filter(
      (p) =>
        !isTemp(p) &&
        ((p.name || '').toLowerCase().includes(q) ||
          (p.uhid || '').toLowerCase().includes(q) ||
          (qd.length >= 4 && abhaDigits(p.abhaNumber).includes(qd)))
    );
    let remote = [];
    if (hospitalId) {
      const { data } = await searchPatientsForDesk(hospitalId, query.trim(), 8);
      remote = (data || []).map(mapDbPatientToUi);
    }
    const seen = new Set();
    return [...local, ...remote].filter((p) => (seen.has(p.id) ? false : seen.add(p.id))).slice(0, 8);
  };

  return {
    mode, visitType, submitting, isTemp, defaultDept, emptyForm, formFromPatient,
    registerNew, registerFollowUp, confirmOnlineArrival, lookupAbhaNumber, sendTo, searchExisting, deletePatient,
  };
}
