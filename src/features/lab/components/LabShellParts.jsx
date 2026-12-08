// features/lab/components/LabShellParts.jsx
// Small pieces the app shell shows around the Laboratory Desk (sidebar count badge, header refresh button).
// They live in the lab feature because they read the live patient list, which the shell itself does not.
import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { usePatients, usePatientActions, useWorkspace } from '../../../providers';
import { getLabCounts } from '../../../domain/labQueue';

const useActiveLabCount = () => {
  const patients = usePatients();
  const { labCategoryFilter } = useWorkspace();
  const filter = labCategoryFilter === 'Billing' ? 'All' : labCategoryFilter;
  return getLabCounts(patients, filter).active;
};

// Total active lab patients, shown next to "Laboratory" in the sidebar.
export function LabSidebarBadge() {
  const n = useActiveLabCount();
  if (n === 0) return null;
  return (
    <span className="ml-auto min-w-[20px] text-center text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-red-500 text-white" title={`${n} active lab patient(s)`}>
      {n}
    </span>
  );
}

// Reloads the lab orders from Supabase on demand (the live subscription already does it automatically).
export function LabRefreshButton() {
  const { fetchPatients } = usePatientActions();
  const [spinning, setSpinning] = useState(false);
  const refresh = async () => {
    setSpinning(true);
    try {
      await fetchPatients();
    } finally {
      setSpinning(false);
    }
  };
  return (
    <button
      type="button"
      onClick={refresh}
      disabled={spinning}
      title="Refresh lab orders"
      aria-label="Refresh lab orders"
      className="p-1.5 rounded-full border bg-white text-gray-600 hover:text-indigo-600 disabled:opacity-40"
    >
      <RefreshCw size={13} className={spinning ? 'animate-spin' : ''} />
    </button>
  );
}
