// providers/PatientsProvider.jsx
// The live patient list for the current hospital (Supabase fetch + realtime), shared by every role.
//
// Two contexts on purpose:
//   usePatients()       -> the array (changes on every realtime update)
//   usePatientActions() -> stable functions/refs (never change identity), so components that only
//                          *write* patients don't re-render when the list changes.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from './AuthProvider';
import { listActivePatients, subscribeToPatients, updatePatient, deletePatientRow } from '../services/supabase/patientRepo';
import { showToast } from '../shared/ui/toast';
import { mapDbPatientToUi } from '../services/supabase/mappers/patientMapper';

const PatientsStateContext = createContext(null);
const PatientsActionsContext = createContext(null);

export function PatientsProvider({ children }) {
  const { currentRole } = useAuth();
  const hospitalId = currentRole?.hospitalId;
  const [patients, setPatients] = useState([]);

  // Always points at the newest list. Handlers that run after awaits read this instead of a stale closure.
  const patientsRef = useRef([]);
  patientsRef.current = patients;
  const latestP = useCallback((p) => patientsRef.current.find(x => x.id === p.id) || p, []);

  const fetchPatients = useCallback(async () => {
    if (!hospitalId) return;
    // Discharged patients normally leave the list - EXCEPT while their lab is still pending or a
    // doctor review is due (Lab tab / Doctor follow-up need them). listActivePatients encodes that rule.
    const { data, error } = await listActivePatients(hospitalId);
    if (!error) setPatients(data.map(mapDbPatientToUi));
  }, [hospitalId]);

  // Live sync so Reception/Nursing/Doctor/Lab/Pharmacy all see updates instantly
  useEffect(() => {
    if (!hospitalId) return;
    fetchPatients();
    return subscribeToPatients(hospitalId, fetchPatients);
  }, [hospitalId, fetchPatients]);

  const updatePatientInDb = useCallback(async (dbId, patch) => {
    const { error } = await updatePatient(dbId, patch);
    if (error) console.error('Supabase update error:', error);
  }, []);

  // Permanently deletes a patient (asks for confirmation first).
  const deletePatient = useCallback(async (patient) => {
    if (!window.confirm(`Delete patient "${patient.name}" (${patient.uhid})? This cannot be undone.`)) return;
    const { error } = await deletePatientRow(patient.dbId);
    if (error) { showToast('Could not delete patient: ' + error.message); return; }
    setPatients(prev => prev.filter(p => p.id !== patient.id));
  }, []);

  const actions = useMemo(
    () => ({ setPatients, fetchPatients, updatePatientInDb, latestP, patientsRef, deletePatient }),
    [fetchPatients, updatePatientInDb, latestP, deletePatient]
  );

  return (
    <PatientsStateContext.Provider value={patients}>
      <PatientsActionsContext.Provider value={actions}>{children}</PatientsActionsContext.Provider>
    </PatientsStateContext.Provider>
  );
}

export function usePatients() {
  const ctx = useContext(PatientsStateContext);
  if (ctx === null) throw new Error('usePatients must be used inside <PatientsProvider>');
  return ctx;
}

export function usePatientActions() {
  const ctx = useContext(PatientsActionsContext);
  if (!ctx) throw new Error('usePatientActions must be used inside <PatientsProvider>');
  return ctx;
}
