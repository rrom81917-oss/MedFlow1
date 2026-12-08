// features/reception/components/ReceptionShellParts.jsx
// Small pieces the app shell needs (header title + sidebar queue badge). They only read global providers,
// so they work outside <ReceptionProvider> (same pattern as LabSidebarBadge).
import { useAuth, usePatients, useWorkspace } from '../../../providers';

export const getDeskMode = (role, subTab) => ((role?.sub || subTab) === 'emergency' ? 'emergency' : 'opd');

export function receptionHeaderTitle(role, subTab) {
  const sub = role?.sub || subTab;
  if (sub === 'emergency') return 'Emergency Desk';
  if (sub === 'admission') return 'Admission Desk';
  if (sub === 'dashboard') return 'Reception Dashboard';
  if (sub === 'billing') return 'Billing Department';
  return 'Desk Reception – OPD';
}

// Active queue count = patients still waiting at the desk (status "Reception")
export function ReceptionSidebarBadge() {
  const { currentRole } = useAuth();
  const { receptionSubTab } = useWorkspace();
  const patients = usePatients();
  const sub = currentRole?.sub;
  const deskOnly = sub === 'opd' || sub === 'emergency';
  const visit = getDeskMode(currentRole, receptionSubTab) === 'emergency' ? 'Emergency' : 'OPD';
  const n = patients.filter((p) => p.status === 'Reception' && (!deskOnly || (p.visitType || 'OPD') === visit)).length;
  if (n === 0) return null;
  return (
    <span className="ml-auto min-w-[20px] text-center text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-red-500 text-white" title={`${n} patient(s) waiting at reception`}>
      {n}
    </span>
  );
}
