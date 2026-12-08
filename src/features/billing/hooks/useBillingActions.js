// features/billing/hooks/useBillingActions.js
// Billing writes shared by several tabs (Reception, Doctor, Lab, Pharmacy, Review).
// Reads/writes the patient through PatientsProvider; every change is persisted to Supabase.
import { useAuth } from '../../../providers';
import { usePatientActions } from '../../../providers';
import { getBilling } from '../../../domain/billing';

export function useBillingActions() {
  const { currentRole } = useAuth();
  const { setPatients, updatePatientInDb, latestP } = usePatientActions();

  const saveBilling = (p, billing) => {
    setPatients(prev => prev.map(x => x.id === p.id ? { ...x, billing } : x));
    updatePatientInDb(p.dbId, { billing });
  };

  // items: [{ dept, desc, amount }]; stamps id/date/by and un-clears the bill.
  const addBillItems = (p, items) => {
    const lp = latestP(p);
    const b = getBilling(lp);
    const stamped = items.map(i => ({ id: Date.now() + Math.random(), date: new Date().toISOString(), by: currentRole?.userName || '', ...i }));
    saveBilling(lp, { ...b, items: [...b.items, ...stamped], cleared: false });
  };

  return { saveBilling, addBillItems };
}
