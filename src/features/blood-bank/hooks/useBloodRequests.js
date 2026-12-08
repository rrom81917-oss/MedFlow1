// features/blood-bank/hooks/useBloodRequests.js
// Blood bank writes shared by Nursing (raise/cancel a request) and Lab (issue it).
// Requests live on the patient (patient.bloodRequests) and persist to the `blood_requests` column.
import { useAuth, usePatientActions } from '../../../providers';

export function useBloodRequests() {
  const { currentRole } = useAuth();
  const { setPatients, updatePatientInDb } = usePatientActions();

  const saveBloodRequests = (patient, updated) => {
    setPatients(prev => prev.map(p => p.id === patient.id ? { ...p, bloodRequests: updated } : p));
    updatePatientInDb(patient.dbId, { blood_requests: updated });
  };

  const markBloodRequestIssued = (patient, reqId) => {
    saveBloodRequests(patient, (patient.bloodRequests || []).map(r =>
      r.id === reqId ? { ...r, status: 'Issued', issuedAt: new Date().toLocaleString('en-IN'), issuedBy: currentRole?.userName || '' } : r));
  };

  const removeBloodRequest = (patient, reqId) => {
    saveBloodRequests(patient, (patient.bloodRequests || []).filter(r => r.id !== reqId));
  };

  return { saveBloodRequests, markBloodRequestIssued, removeBloodRequest };
}
