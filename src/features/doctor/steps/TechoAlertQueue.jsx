// features/doctor/steps/TechoAlertQueue.jsx
// "TeCHO+ Alert" tab: waiting patients that have an active TeCHO+ (ASHA / maternal / child / NCD) alert, with [ Rx ] to start.
import { useState } from 'react';
import { Loader2, WifiOff } from 'lucide-react';
import { techoIdentifier } from '../../../services/bridge/techoAlerts';
import { topAlertSeverity } from '../../../domain/doctorQueue';
import { QueueRow } from '../components/QueueRow';

const SEV = {
  HIGH: 'bg-red-50 border-red-300 text-red-800',
  MEDIUM: 'bg-amber-50 border-amber-300 text-amber-800',
  INFO: 'bg-sky-50 border-sky-200 text-sky-800',
};

export function TechoAlertQueue({ patients, results, onOpen }) {
  const [showAll, setShowAll] = useState(false);
  const rows = patients.map((p) => ({ p, r: results[p.id] }));
  const withAlerts = rows.filter(({ r }) => r?.status === 'ok' && r.alerts.length > 0);
  const loading = rows.some(({ r }) => r?.status === 'loading');
  const offline = rows.some(({ r }) => r?.status === 'error' && r.offline);
  const shown = showAll ? rows : withAlerts;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs text-gray-500">
        <span className="flex items-center gap-1.5">
          {loading && <Loader2 size={13} className="animate-spin" />}
          {loading ? 'Checking TeCHO+ alerts…' : `${withAlerts.length} patient(s) with active TeCHO+ alerts`}
          {offline && (
            <span className="flex items-center gap-1 text-red-600 font-semibold">
              <WifiOff size={12} /> Bridge offline — some alerts unavailable
            </span>
          )}
        </span>
        <label className="flex items-center gap-1.5 cursor-pointer">
          <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
          Show all waiting patients
        </label>
      </div>

      {shown.length === 0 ? (
        <div className="bg-white p-8 rounded-xl border border-dashed border-gray-300 text-center text-sm text-gray-500">
          {loading ? 'Please wait…' : 'No TeCHO+ alerts for the waiting patients.'}
        </div>
      ) : (
        shown.map(({ p, r }) => {
          const sev = topAlertSeverity(r?.alerts);
          return (
            <QueueRow
              key={p.id}
              patient={p}
              onOpen={() => onOpen(p.id)}
              sub={
                !techoIdentifier(p) ? (
                  <span className="text-[11px] text-gray-400">No ABHA / mobile — TeCHO+ lookup not possible</span>
                ) : r?.status === 'loading' ? (
                  <span className="text-[11px] text-gray-400">Checking…</span>
                ) : r?.status === 'error' ? (
                  <span className="text-[11px] text-gray-400">{r.offline ? 'TeCHO+ unavailable (offline)' : r.message}</span>
                ) : (r?.alerts || []).length === 0 ? (
                  <span className="text-[11px] text-green-700">No active alerts</span>
                ) : (
                  <span className="flex flex-wrap gap-1.5">
                    {r.alerts.map((a, i) => (
                      <span key={i} className={`text-[11px] font-semibold border rounded-full px-2 py-0.5 ${SEV[a.severity] || SEV.INFO}`}>
                        {a.message}
                      </span>
                    ))}
                  </span>
                )
              }
              highlight={sev === 'HIGH'}
            />
          );
        })
      )}
    </div>
  );
}
