// features/lab/views/LabDesk.jsx
// Laboratory Desk: 5-tab workspace (Routine / Urgent / IPD queues, Add Pt, Settings).
// Billing-counter and Blood-Bank logins keep using the existing LabPage (lab billing + blood demands).
import { useEffect, useMemo, useState } from 'react';
import { useAuth, usePatients, useWorkspace } from '../../../providers';
import { LAB_TABS, getLabCounts, getLabQueue } from '../../../domain/labQueue';
import { useLabTests } from '../hooks/useLabTests';
import { useLabActions } from '../hooks/useLabActions';
import { autoReconnect, loadAnalyzerConfig } from '../analyzer';
import { LabOrderQueueTab } from '../components/LabOrderQueueTab';
import { AddPatientTab } from '../components/AddPatientTab';
import { LabSettingsTab } from '../components/LabSettingsTab';
import { LabPage as LabBillingPage } from './LabPage';

export function LabDesk({ activeTab }) {
  const { currentRole } = useAuth();
  const { labCategoryFilter, setLabCategoryFilter } = useWorkspace();
  const patients = usePatients();
  const labTests = useLabTests(patients);
  const actions = useLabActions();

  const [tab, setTab] = useState('routine');
  const [searches, setSearches] = useState({ routine: '', urgent: '', ipd: '' });
  const [expandedIds, setExpandedIds] = useState({});
  const hospitalId = currentRole?.hospitalId;

  // after a page refresh, reopen the analyzer port the technician already allowed
  useEffect(() => {
    autoReconnect(loadAnalyzerConfig(hospitalId));
  }, [hospitalId]);

  const counts = useMemo(() => getLabCounts(patients, labCategoryFilter), [patients, labCategoryFilter]);
  const isQueue = tab === 'routine' || tab === 'urgent' || tab === 'ipd';
  const queue = useMemo(
    () => (isQueue ? getLabQueue(patients, tab, { categoryFilter: labCategoryFilter, search: searches[tab] }) : []),
    [patients, tab, isQueue, labCategoryFilter, searches]
  );
  const bloodDemands = useMemo(
    () => patients.filter((p) => (p.bloodRequests || []).some((r) => r.status === 'Pending')).length,
    [patients]
  );

  if (labCategoryFilter === 'Billing' || labCategoryFilter === 'Blood Bank') return <LabBillingPage activeTab={activeTab} />;

  const allCategories = !currentRole?.labCategory || currentRole.labCategory === 'All';
  const badge = { routine: counts.routine, urgent: counts.urgent, ipd: counts.ipd };

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      <div role="tablist" className="bg-white p-1.5 rounded-xl border shadow-sm grid grid-cols-5 gap-1">
        {LAB_TABS.map((t) => {
          const on = tab === t.id;
          const n = badge[t.id];
          return (
            <button
              key={t.id}
              role="tab"
              aria-selected={on}
              onClick={() => setTab(t.id)}
              className={`py-2 px-1 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors ${
                on ? 'bg-gray-800 text-white' : 'text-gray-600 hover:bg-gray-100'
              }`}
            >
              {t.label}
              {n !== undefined && n > 0 && (
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                    t.id === 'urgent' ? 'bg-red-600 text-white animate-pulse' : on ? 'bg-white/25 text-white' : 'bg-gray-200 text-gray-700'
                  }`}
                >
                  {n}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {allCategories && bloodDemands > 0 && (
        <button
          onClick={() => setLabCategoryFilter('Blood Bank')}
          className="w-full text-left text-sm font-semibold bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-2 hover:bg-red-100"
        >
          🩸 {bloodDemands} blood bank demand(s) pending — open Blood Bank
        </button>
      )}

      {isQueue && (
        <LabOrderQueueTab
          queue={tab}
          patients={queue}
          search={searches[tab]}
          onSearch={(v) => setSearches((prev) => ({ ...prev, [tab]: v }))}
          categoryFilter={labCategoryFilter}
          isUnavailable={labTests.isUnavailable}
          expandedIds={expandedIds}
          onToggleExpanded={(id) => setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }))}
          actions={actions}
        />
      )}

      {tab === 'add' && (
        <AddPatientTab
          patients={patients}
          catalog={labTests.catalog}
          actions={actions}
          onOrderCreated={({ queue: q, patientId }) => {
            setTab(q);
            setExpandedIds((prev) => ({ ...prev, [patientId]: true }));
          }}
        />
      )}

      {tab === 'settings' && <LabSettingsTab labTests={labTests} />}
    </div>
  );
}
