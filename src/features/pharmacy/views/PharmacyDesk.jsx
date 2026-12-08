// features/pharmacy/views/PharmacyDesk.jsx
// Pharmacy workspace: OPD / IPD / Urgent queues + Inventory (GMSCL, Drug Add, Drug List).
import { useEffect, useMemo, useState } from 'react';
import { usePatients } from '../../../providers';
import { PHARMACY_TABS, getPharmacyCounts } from '../../../domain/pharmacyQueue';
import { usePharmacyActions } from '../hooks/usePharmacyActions';
import { OpdPharmacyTab } from '../components/OpdPharmacyTab';
import { IpdPharmacyTab } from '../components/IpdPharmacyTab';
import { UrgentPharmacyTab } from '../components/UrgentPharmacyTab';
import { PharmacyInventoryTab } from '../components/PharmacyInventoryTab';
import { PHARMACY_GOTO_EVENT } from '../components/PharmacyShellParts';

export function PharmacyDesk() {
  const patients = usePatients();
  const rx = usePharmacyActions();
  const [tab, setTab] = useState('opd');
  const [searches, setSearches] = useState({ opd: '', ipd: '', urgent: '' });
  const counts = useMemo(() => getPharmacyCounts(patients), [patients]);

  // the header alert bell can jump to a tab
  useEffect(() => {
    const go = (e) => PHARMACY_TABS.some((t) => t.id === e.detail) && setTab(e.detail);
    window.addEventListener(PHARMACY_GOTO_EVENT, go);
    return () => window.removeEventListener(PHARMACY_GOTO_EVENT, go);
  }, []);

  const search = (id) => ({ search: searches[id], onSearch: (v) => setSearches((prev) => ({ ...prev, [id]: v })) });
  const badge = { opd: counts.opd, ipd: counts.ipd, urgent: counts.urgent };

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <div role="tablist" className="bg-white p-1.5 rounded-xl border shadow-sm grid grid-cols-4 gap-1">
        {PHARMACY_TABS.map((t) => {
          const on = tab === t.id;
          const n = badge[t.id];
          return (
            <button
              key={t.id}
              role="tab"
              aria-selected={on}
              onClick={() => setTab(t.id)}
              className={`py-2 px-1 rounded-lg text-sm font-bold flex items-center justify-center gap-1.5 transition-colors ${on ? 'bg-gray-800 text-white' : 'text-gray-600 hover:bg-gray-100'}`}
            >
              {t.label}
              {n > 0 && (
                <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${t.id === 'urgent' ? 'bg-red-600 text-white animate-pulse' : on ? 'bg-white/25 text-white' : 'bg-gray-200 text-gray-700'}`}>{n}</span>
              )}
            </button>
          );
        })}
      </div>

      {tab === 'opd' && <OpdPharmacyTab patients={patients} rx={rx} {...search('opd')} />}
      {tab === 'ipd' && <IpdPharmacyTab patients={patients} rx={rx} {...search('ipd')} urgentCount={counts.urgent} onOpenUrgent={() => setTab('urgent')} />}
      {tab === 'urgent' && <UrgentPharmacyTab patients={patients} rx={rx} {...search('urgent')} />}
      {tab === 'inventory' && <PharmacyInventoryTab />}
    </div>
  );
}
