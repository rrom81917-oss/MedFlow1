// features/lab/hooks/useLabActions.js
// Every lab write goes through here: apply to the UI immediately (optimistic), persist to Supabase, and if the save
// fails put back only the fields we touched and tell the technician. Nothing is kept only in component state.
import { useCallback } from 'react';
import { useAuth, usePatientActions } from '../../../providers';
import { updatePatient, insertPatient, findLastUhidWithPrefix, insertLabOrders } from '../../../services/supabase/patientRepo';
import { updateLabOrderStatus } from '../../../services/supabase/labRepo';
import { mapDbPatientToUi } from '../../../services/supabase/mappers/patientMapper';
import { formatRejectionNote, formatTestResult, isIpdOrder, isUrgentOrder, nextLabState } from '../../../domain/labQueue';
import { showToast } from '../../../shared/ui';

const warnOnError = (label) => (res) => {
  if (res?.error) console.warn(`${label}:`, res.error.message);
};

export function useLabActions() {
  const { currentRole } = useAuth();
  const { setPatients, latestP, patientsRef } = usePatientActions();
  const hospitalId = currentRole?.hospitalId;
  const by = currentRole?.userName || 'Lab';

  const commit = useCallback(
    async (p, uiPatch, dbPatch) => {
      const before = latestP(p);
      setPatients((prev) => prev.map((x) => (x.id === p.id ? { ...x, ...uiPatch } : x)));
      const { error } = await updatePatient(p.dbId, dbPatch);
      if (error) {
        const undo = Object.fromEntries(Object.keys(uiPatch).map((k) => [k, before[k]]));
        setPatients((prev) => prev.map((x) => (x.id === p.id ? { ...x, ...undo } : x)));
        showToast(`Could not save to server: ${error.message}`);
        return false;
      }
      return true;
    },
    [latestP, setPatients]
  );

  // keeps the lab_orders dashboard feed in step (best effort, never blocks the lab)
  const syncOrderRows = useCallback((patient, tests, patch) => {
    tests.forEach((t) => {
      try {
        Promise.resolve(updateLabOrderStatus(patient.dbId, t, patch)).then(warnOnError('lab_orders update'));
      } catch (e) {
        console.warn('lab_orders update:', e?.message);
      }
    });
  }, []);

  const acceptTests = useCallback(
    async (p, tests) => {
      const base = latestP(p);
      const at = new Date().toISOString();
      const triage = { ...(base.labTriage || {}) };
      tests.forEach((t) => {
        triage[t] = { ...(triage[t] || {}), status: 'accepted', by, at };
      });
      const ok = await commit(base, { labTriage: triage }, { lab_triage: triage });
      if (ok) syncOrderRows(base, tests, { status: 'Accepted' });
      return ok;
    },
    [by, commit, latestP, syncOrderRows]
  );

  // Reject = the test leaves the lab queue (counted as handled) with a visible reason, so the doctor / ward nurse
  // see it in the patient's lab results and the patient is not stuck waiting forever.
  const rejectTests = useCallback(
    async (p, tests, reason) => {
      const base = latestP(p);
      const at = new Date().toISOString();
      const triage = { ...(base.labTriage || {}) };
      tests.forEach((t) => {
        triage[t] = { status: 'rejected', reason, by, at };
      });
      const completed = Array.from(new Set([...(base.completedTests || []), ...tests]));
      const notes = tests.map((t) => formatRejectionNote(t, reason)).join('; ');
      const labResults = base.labResults ? `${base.labResults}; ${notes}` : notes;
      const next = nextLabState(base, completed);
      const ok = await commit(
        base,
        {
          labTriage: triage,
          completedTests: completed,
          labResults,
          status: next.status,
          labStatus: next.labStatus,
          pendingDoctorReview: next.pendingDoctorReview,
        },
        {
          lab_triage: triage,
          completed_tests: completed,
          lab_results: labResults,
          status: next.status,
          lab_status: next.labStatus,
          pending_doctor_review: next.pendingDoctorReview,
        }
      );
      if (ok) {
        syncOrderRows(base, tests, { status: 'Rejected', reject_reason: reason });
        showToast(`${tests.join(', ')} rejected - ${reason}. Doctor / ward notified.`);
      }
      return ok;
    },
    [by, commit, latestP, syncOrderRows]
  );

  // section: 'radiology' | 'diaglab'; entries: [{ inv, idx }]; rowsByInv: { [inv]: [{ name, val, ref }] }
  const finalizeSection = useCallback(
    async (p, section, entries, rowsByInv, images = []) => {
      const base = latestP(p);
      const at = new Date().toISOString();
      const sectionLabel = section === 'radiology' ? 'RADIOLOGY' : 'DIAGNOSTIC LAB (Path/Micro/Biochem)';
      const combined = entries.map(({ inv }) => formatTestResult(inv, rowsByInv[inv] || [])).join('; ');
      const appended = `${sectionLabel}: ${combined}`;
      const labResults = base.labResults ? `${base.labResults}; ${appended}` : appended;
      const completed = Array.from(new Set([...(base.completedTests || []), ...entries.map((e) => e.inv)]));
      const labImages = section === 'radiology' ? [...(base.labImages || []), ...images] : base.labImages || [];
      const next = nextLabState(base, completed);
      const triage = { ...(base.labTriage || {}) };
      entries.forEach(({ inv }) => {
        triage[inv] = { ...(triage[inv] || {}), status: 'accepted', resultAt: at, resultBy: by };
      });
      const ok = await commit(
        base,
        {
          labResults,
          labImages,
          completedTests: completed,
          labTriage: triage,
          status: next.status,
          labStatus: next.labStatus,
          pendingDoctorReview: next.pendingDoctorReview,
        },
        {
          lab_results: labResults,
          completed_tests: completed,
          status: next.status,
          lab_status: next.labStatus,
          lab_images: labImages,
          pending_doctor_review: next.pendingDoctorReview,
          lab_triage: triage,
        }
      );
      if (ok) {
        syncOrderRows(
          base,
          entries.map((e) => e.inv),
          { status: 'Completed' }
        );
        showToast(next.allDone ? 'Report finalized - patient sent back to the doctor.' : 'Report saved & finalized.');
      }
      return ok;
    },
    [by, commit, latestP, syncOrderRows]
  );

  // Add Pt tab: order tests directly at the lab desk. Desk-created tests start as Accepted (the technician is
  // the one ordering them), so the patient goes straight into result entry.
  const createOrder = useCallback(
    async (patient, tests, priority) => {
      const base = latestP(patient);
      const at = new Date().toISOString();
      const merged = Array.from(new Set([...(base.investigationsOrdered || []), ...tests]));
      const urgent = priority === 'Urgent' || (base.labStatus === 'Pending' && base.labPriority === 'Urgent');
      const labPriority = urgent ? 'Urgent' : 'Routine';
      const triage = { ...(base.labTriage || {}) };
      tests.forEach((t) => {
        triage[t] = { status: 'accepted', by, at, source: 'lab_desk' };
      });
      const completed = (base.completedTests || []).filter((t) => !tests.includes(t)); // re-ordering a finished test re-opens it
      const inList = patientsRef.current.some((x) => x.id === base.id);
      if (!inList) setPatients((prev) => [base, ...prev]); // patient came from a DB search (e.g. discharged)
      const ok = await commit(
        base,
        { investigationsOrdered: merged, labStatus: 'Pending', labPriority, labTriage: triage, completedTests: completed },
        { investigations_ordered: merged, lab_status: 'Pending', lab_priority: labPriority, lab_triage: triage, completed_tests: completed }
      );
      if (!ok) {
        if (!inList) setPatients((prev) => prev.filter((x) => x.id !== base.id));
        return null;
      }
      try {
        Promise.resolve(
          insertLabOrders(
            tests.map((t) => ({ hospital_id: hospitalId, patient_id: base.dbId, test_name: t, priority: labPriority, ordered_by: by }))
          )
        ).then(warnOnError('lab_orders insert'));
      } catch (e) {
        console.warn('lab_orders insert:', e?.message);
      }
      const placed = { ...base, labPriority };
      return { patientId: base.id, queue: isUrgentOrder(placed) ? 'urgent' : isIpdOrder(placed) ? 'ipd' : 'routine' };
    },
    [by, commit, hospitalId, latestP, patientsRef, setPatients]
  );

  const generateNextUhid = useCallback(async () => {
    const prefix = `CHCD/${new Date().getFullYear()}/`;
    const { data } = await findLastUhidWithPrefix(hospitalId, prefix);
    let nextNum = 3000;
    if (data && data.length > 0) {
      const last = parseInt(data[0].uhid.split('/').pop(), 10);
      if (!Number.isNaN(last)) nextNum = last + 1;
    }
    return `${prefix}${String(nextNum).padStart(6, '0')}`;
  }, [hospitalId]);

  const createWalkIn = useCallback(
    async ({ name, age, gender, contact, abhaNumber }) => {
      if (!hospitalId) return null;
      const uhid = await generateNextUhid();
      const { data, error } = await insertPatient({
        hospital_id: hospitalId,
        display_id: `#${Math.floor(Math.random() * 9000 + 10)}`,
        name: name.trim(),
        age: `${String(age).trim()}y`,
        gender,
        uhid,
        triage: 'GREEN',
        status: 'Lab',
        department: 'General Medicine',
        visit_type: 'OPD',
        contact: contact || '',
        abha_number: abhaNumber || null,
        lab_walk_in: true, // lab_status stays empty until tests are ordered, so the patient is not queued as "General Test"
        vitals: null,
      });
      if (error) {
        showToast(`Could not register walk-in patient: ${error.message}`);
        return null;
      }
      const mapped = mapDbPatientToUi(data);
      setPatients((prev) => [mapped, ...prev]);
      return mapped;
    },
    [generateNextUhid, hospitalId, setPatients]
  );

  return { acceptTests, rejectTests, finalizeSection, createOrder, createWalkIn };
}
