// features/pmjay/state/PmjayProvider.jsx
// Shared by the IPD Doctor card ("PMJAY Claim" button) and the Admission Desk (claims list): which patient's claim is open,
// the save handler (patients table) and the modal itself.
import { createContext, useContext, useState, useMemo } from 'react';
import { usePatients, usePatientActions } from '../../../providers';
import { updatePatient } from '../../../services/supabase/patientRepo';
import { showToast } from '../../../shared/ui';
import PmjayClaimModal from '../components/PmjayClaimModal';

const PmjayContext = createContext(null);

export function PmjayProvider({ children }) {
  const patients = usePatients();
  const { setPatients } = usePatientActions();
  const [pmjayPatientId, setPmjayPatientId] = useState(null);

  const savePmjay = async (patient, f) => {
    const patch = {
      is_pmjay: f.isPmjay,
      pmjay_card_no: f.cardNo.trim(),
      pmjay_family_id: f.familyId.trim(),
      pmjay_package_name: f.packageName.trim(),
      pmjay_package_code: f.packageCode.trim(),
      pmjay_approved_amount: f.amount === '' ? null : Number(f.amount),
      pmjay_claim_status: f.isPmjay ? f.status : null,
      pmjay_docs: f.docs,
      pmjay_updated_at: new Date().toISOString(),
    };
    const { error } = await updatePatient(patient.dbId, patch);
    if (error) {
      console.error(error);
      showToast('PMJAY save failed: ' + error.message);
      return false;
    }
    setPatients((prev) =>
      prev.map((p) =>
        p.id === patient.id
          ? {
              ...p,
              isPmjay: f.isPmjay,
              pmjayCardNo: patch.pmjay_card_no,
              pmjayFamilyId: patch.pmjay_family_id,
              pmjayPackageName: patch.pmjay_package_name,
              pmjayPackageCode: patch.pmjay_package_code,
              pmjayApprovedAmount: patch.pmjay_approved_amount ?? '',
              pmjayClaimStatus: patch.pmjay_claim_status || '',
              pmjayDocs: f.docs,
            }
          : p
      )
    );
    showToast('PMJAY claim saved.');
    return true;
  };

  const value = useMemo(() => ({ openPmjay: setPmjayPatientId }), []);
  const pp = pmjayPatientId ? patients.find((x) => x.id === pmjayPatientId) : null;

  return (
    <PmjayContext.Provider value={value}>
      {children}
      {pp && <PmjayClaimModal key={pp.id} patient={pp} onClose={() => setPmjayPatientId(null)} onSave={(f) => savePmjay(pp, f)} />}
    </PmjayContext.Provider>
  );
}

export function usePmjay() {
  // No provider (e.g. a page rendered alone in a test) -> harmless no-op instead of a crash.
  return useContext(PmjayContext) || { openPmjay: () => {} };
}
