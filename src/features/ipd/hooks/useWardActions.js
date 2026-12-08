// features/ipd/hooks/useWardActions.js
// Every write the ward nurse makes. Optimistic: the screen changes at once, Supabase is saved, and a failed save puts the
// touched fields back and tells the nurse. Nothing lives only in component state.
import { useCallback } from 'react';
import { useAuth, usePatientActions } from '../../../providers';
import { updatePatient } from '../../../services/supabase/patientRepo';
import { isMedComplete, medSlots } from '../../../domain/ipdNursing';
import { showToast } from '../../../shared/ui';

const nowParts = () => {
  const d = new Date();
  return { at: d.toISOString(), time: d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }) };
};

export function useWardActions() {
  const { currentRole } = useAuth();
  const { setPatients, latestP } = usePatientActions();
  const by = currentRole?.userName || 'Nurse';
  const ward = currentRole?.ward || '';

  // uiPatch: fields in the UI shape; dbPatch: columns in the DB shape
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

  const saveDays = useCallback(
    (patient, dayId, fn) => {
      const base = latestP(patient);
      const days = (base.dailyOrders || []).map((d) => (d.id === dayId ? fn(d) : d));
      return commit(base, { dailyOrders: days }, { daily_orders: days });
    },
    [commit, latestP]
  );

  // ---- vitals & I/O ----
  const addVitals = (patient, dayId, v) => {
    const { at, time } = nowParts();
    const reading = { id: Date.now() + Math.random(), time: v.time?.trim() || time, at, by, ward, bp: v.bp.trim(), pulse: v.pulse.trim(), temp: v.temp.trim(), spo2: v.spo2.trim(), rbs: v.rbs.trim() };
    return saveDays(patient, dayId, (d) => ({ ...d, vitalsLog: [...(d.vitalsLog || []), reading] }));
  };

  const addIo = (patient, dayId, e) => {
    const { at, time } = nowParts();
    const entry = { id: Date.now() + Math.random(), time, at, by, type: e.type, kind: e.kind, ml: Number(e.ml) };
    return saveDays(patient, dayId, (d) => ({ ...d, ioLog: [...(d.ioLog || []), entry] }));
  };

  const removeIo = (patient, dayId, entryId) => saveDays(patient, dayId, (d) => ({ ...d, ioLog: (d.ioLog || []).filter((x) => x.id !== entryId) }));

  // ---- MAR ----
  const markGiven = (patient, dayId, medId, slot) => {
    const { at, time } = nowParts();
    return saveDays(patient, dayId, (d) => ({
      ...d,
      meds: d.meds.map((m) => {
        if (m.id !== medId) return m;
        const keep = m.given && !(m.administrations || []).length ? [] : m.administrations || []; // legacy "given" has no slot detail
        const administrations = [...keep.filter((a) => a.slot !== slot), { slot, at, time, by, ward }];
        const next = { ...m, administrations };
        return { ...next, given: isMedComplete(next) };
      }),
    }));
  };

  const undoGiven = (patient, dayId, medId, slot) =>
    saveDays(patient, dayId, (d) => ({
      ...d,
      meds: d.meds.map((m) => {
        if (m.id !== medId) return m;
        const slots = medSlots(m);
        // a legacy tick covers every slot: expand it to explicit administrations, then drop this slot
        const existing = (m.administrations || []).length ? m.administrations : slots.filter((s) => s.given).map((s) => ({ slot: s.slot, at: null, time: 'earlier', by: '', ward: '' }));
        const administrations = existing.filter((a) => a.slot !== slot);
        const next = { ...m, administrations };
        return { ...next, given: isMedComplete(next) };
      }),
    }));

  // ---- lab samples ----
  const collectSamples = (patient, tests) => {
    const base = latestP(patient);
    const { at } = nowParts();
    const prev = base.labSample || {};
    const map = { ...(prev.tests || {}) };
    tests.forEach((t) => {
      map[t] = { at, by };
    });
    const sample = { collected: true, at, by, ward, tests: map };
    return commit(base, { labSample: sample }, { lab_sample: sample }).then((ok) => {
      if (ok) showToast(`${tests.join(', ')} — sample collected & sent to Lab.`);
      return ok;
    });
  };

  // ---- pharmacy ----
  const requestDrug = (patient, name, priority) => {
    const base = latestP(patient);
    const text = name.trim();
    if (!text) return Promise.resolve(false);
    const dup = (base.ipdDrugRequests || []).some((r) => r.name.trim().toLowerCase() === text.toLowerCase() && r.status !== 'Sent' && r.status !== 'Rejected');
    if (dup) {
      showToast(`"${text}" is already requested and pending at Pharmacy. Avoid a duplicate request — it causes double stock deduction.`);
      return Promise.resolve(false);
    }
    const req = { id: Date.now() + Math.random(), name: text, status: 'Pending', priority, requestedAt: new Date().toLocaleString('en-IN'), requestedBy: by, ward };
    const updated = [...(base.ipdDrugRequests || []), req];
    return commit(base, { ipdDrugRequests: updated }, { ipd_drug_requests: updated });
  };

  // ---- blood bank ----
  const requestBlood = (patient, f) => {
    const base = latestP(patient);
    const req = {
      id: Date.now() + Math.random(), component: f.component, units: f.units || '1', bloodGroup: f.bloodGroup || '', urgency: f.urgency || 'Routine',
      note: '', status: 'Pending', requestedAt: new Date().toLocaleString('en-IN'), requestedBy: by, ward,
    };
    const updated = [...(base.bloodRequests || []), req];
    return commit(base, { bloodRequests: updated }, { blood_requests: updated });
  };

  const cancelBlood = (patient, reqId) => {
    const base = latestP(patient);
    const updated = (base.bloodRequests || []).filter((r) => r.id !== reqId);
    return commit(base, { bloodRequests: updated }, { blood_requests: updated });
  };

  // ---- shift notes, lines, discharge checklist (patient.wardNotes <-> ward_notes) ----
  const saveWardNotes = (patient, fn) => {
    const base = latestP(patient);
    const notes = fn(base.wardNotes || {});
    return commit(base, { wardNotes: notes }, { ward_notes: notes });
  };

  const addShiftNote = (patient, { shift, text, dayLabel }) =>
    saveWardNotes(patient, (n) => ({ ...n, shiftNotes: [...(n.shiftNotes || []), { id: Date.now() + Math.random(), shift, text: text.trim(), at: new Date().toISOString(), by, ward, dayLabel: dayLabel || '' }] }));

  const saveLine = (patient, key, line) => saveWardNotes(patient, (n) => ({ ...n, lines: { ...(n.lines || {}), [key]: { ...line, updatedAt: new Date().toISOString(), by } } }));

  const setDischargeItem = (patient, key, value) =>
    saveWardNotes(patient, (n) => ({ ...n, discharge: { ...(n.discharge || {}), items: { ...((n.discharge || {}).items || {}), [key]: value }, updatedAt: new Date().toISOString(), by } }));

  return { addVitals, addIo, removeIo, markGiven, undoGiven, collectSamples, requestDrug, requestBlood, cancelBlood, addShiftNote, saveLine, setDischargeItem };
}
