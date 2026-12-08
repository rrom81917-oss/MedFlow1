// features/reception/components/ReceptionDesk.jsx
// Desk Reception – OPD  /  Emergency Desk: 3-tab switcher (Online | New Regi | Follow up) + live Pt list.
// Same component for both desks; `mode` only changes defaults (Emergency dept, RED/YELLOW triage) and colours.
import { useState } from 'react';
import { useReception } from '../state/ReceptionProvider';
import { useAbhaInbox, useDeskActions } from '../hooks/useDeskActions';
import { OnlineAbhaTab } from './OnlineAbhaTab';
import { NewRegistrationTab } from './NewRegistrationTab';
import { FollowUpTab } from './FollowUpTab';
import { ReceptionPatientList } from './ReceptionPatientList';
import { getDeskMode } from './ReceptionShellParts';

const TABS = [
  { id: 'online', label: 'Online' },
  { id: 'new', label: 'New Regi' },
  { id: 'followup', label: 'Follow up' },
];

export function ReceptionDesk() {
  const { receptionSubTab, currentRole } = useReception();
  const [tab, setTab] = useState('new');
  const [prefill, setPrefill] = useState(null);

  const show = receptionSubTab === 'opd' || receptionSubTab === 'emergency';
  const mode = getDeskMode(currentRole, receptionSubTab);
  const emergency = mode === 'emergency';

  const actions = useDeskActions(mode);
  const inbox = useAbhaInbox(currentRole?.hospitalId, show);

  if (!show) return null;

  return (
    <div className="space-y-4">
      {emergency && (
        <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-2 text-xs text-red-700 font-semibold">
          🚨 Emergency Desk — navi entry default ma Emergency / Casualty department ane RED triage ma jase.
        </div>
      )}

      <div className="bg-white p-2 rounded-xl border shadow-sm flex gap-2">
        {TABS.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id} type="button" onClick={() => setTab(t.id)}
              className={`flex-1 px-4 py-2.5 rounded-lg text-sm font-bold border flex items-center justify-center gap-2 transition-colors ${
                active
                  ? emergency ? 'bg-red-600 text-white border-red-600' : 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-gray-600 border-gray-200 hover:border-gray-400'
              }`}
            >
              {t.label}
              {t.id === 'online' && inbox.items.length > 0 && (
                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${active ? 'bg-white/25' : 'bg-teal-100 text-teal-700'}`}>{inbox.items.length}</span>
              )}
            </button>
          );
        })}
      </div>

      {tab === 'online' && (
        <OnlineAbhaTab
          mode={mode} inbox={inbox} actions={actions}
          onManual={(p) => { setPrefill(p); setTab('new'); }}
        />
      )}
      {tab === 'new' && <NewRegistrationTab mode={mode} actions={actions} prefill={prefill} onPrefillUsed={() => setPrefill(null)} />}
      {tab === 'followup' && <FollowUpTab mode={mode} actions={actions} />}

      <ReceptionPatientList mode={mode} actions={actions} />
    </div>
  );
}
