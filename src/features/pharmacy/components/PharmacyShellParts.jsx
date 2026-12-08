// features/pharmacy/components/PharmacyShellParts.jsx
// Pieces the app shell shows around the Pharmacy desk: sidebar pending badge, header refresh button, alert bell.
// They live here because they read the live patient list / inventory, which the shell itself does not.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, RefreshCw } from 'lucide-react';
import { useAuth, useInventory, usePatientActions, usePatients } from '../../../providers';
import { getPharmacyCounts, stockStatus } from '../../../domain/pharmacyQueue';
import { listInventory } from '../../../services/supabase/inventoryRepo';
import { bridgeFetch } from '../../../lib/bridgeApi';

export const PHARMACY_GOTO_EVENT = 'pharmacy-goto';

export function PharmacySidebarBadge() {
  const n = getPharmacyCounts(usePatients()).pending;
  if (n === 0) return null;
  return (
    <span className="ml-auto min-w-[20px] text-center text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-red-500 text-white" title={`${n} pending pharmacy patient(s)`}>
      {n}
    </span>
  );
}

// Reloads patients and inventory on demand (live subscriptions already refresh them automatically).
export function PharmacyRefreshButton() {
  const { currentRole } = useAuth();
  const { fetchPatients } = usePatientActions();
  const { setInventory } = useInventory();
  const [spinning, setSpinning] = useState(false);
  const refresh = async () => {
    setSpinning(true);
    try {
      await fetchPatients();
      if (currentRole?.hospitalId) {
        const { data } = await listInventory(currentRole.hospitalId);
        if (data) setInventory(data);
      }
    } finally {
      setSpinning(false);
    }
  };
  return (
    <button type="button" onClick={refresh} disabled={spinning} title="Refresh pharmacy data" aria-label="Refresh pharmacy data" className="p-1.5 rounded-full border bg-white text-gray-600 hover:text-indigo-600 disabled:opacity-40">
      <RefreshCw size={13} className={spinning ? 'animate-spin' : ''} />
    </button>
  );
}

// Low stock / near expiry / urgent requests / failed GMSCL indents.
export function PharmacyAlertBell() {
  const { currentRole } = useAuth();
  const { inventory } = useInventory();
  const patients = usePatients();
  const [open, setOpen] = useState(false);
  const [failedIndents, setFailedIndents] = useState(0);
  const boxRef = useRef(null);

  useEffect(() => {
    if (!currentRole?.hospitalId) return undefined;
    let alive = true;
    const load = async () => {
      try {
        const data = await bridgeFetch('/gmscl/alerts', { facilityId: currentRole.hospitalId });
        if (alive) setFailedIndents((data.indents || []).filter((i) => i.status === 'FAILED').length);
      } catch {
        /* bridge offline: the local alerts below still work */
      }
    };
    load();
    const t = setInterval(load, 60000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [currentRole?.hospitalId]);

  useEffect(() => {
    const close = (e) => {
      if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const counts = useMemo(() => {
    const c = { low: 0, expiring: 0, expired: 0 };
    inventory.forEach((i) => {
      const k = stockStatus(i).key;
      if (k !== 'ok') c[k] += 1;
    });
    return { ...c, urgent: getPharmacyCounts(patients).urgent };
  }, [inventory, patients]);

  const items = [
    { n: counts.urgent, label: 'urgent request(s) waiting', tab: 'urgent', tone: 'text-red-700' },
    { n: counts.expired, label: 'expired item(s) in stock', tab: 'inventory', tone: 'text-red-700' },
    { n: counts.expiring, label: 'item(s) expiring within 90 days', tab: 'inventory', tone: 'text-amber-700' },
    { n: counts.low, label: 'low-stock item(s)', tab: 'inventory', tone: 'text-amber-700' },
    { n: failedIndents, label: 'GMSCL indent(s) failed to sync', tab: 'inventory', tone: 'text-red-700' },
  ].filter((x) => x.n > 0);
  const total = items.reduce((s, x) => s + x.n, 0);

  return (
    <div className="relative" ref={boxRef}>
      <button type="button" onClick={() => setOpen((o) => !o)} title="Alerts" aria-label="Alerts" className="relative p-1.5 rounded-full border bg-white text-gray-600 hover:text-indigo-600">
        <Bell size={14} />
        {total > 0 && <span className="absolute -top-1 -right-1 min-w-[16px] text-center text-[9px] font-bold px-1 rounded-full bg-red-600 text-white">{total > 99 ? '99+' : total}</span>}
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-72 bg-white border rounded-xl shadow-lg p-3 z-40 text-xs space-y-1.5">
          <p className="font-bold text-gray-800">Pharmacy alerts</p>
          {items.length === 0 && <p className="text-green-700">No alerts. Stock and queues look fine.</p>}
          {items.map((x) => (
            <button
              key={x.label}
              onClick={() => {
                window.dispatchEvent(new CustomEvent(PHARMACY_GOTO_EVENT, { detail: x.tab }));
                setOpen(false);
              }}
              className="w-full text-left rounded-lg border px-2.5 py-2 hover:bg-gray-50"
            >
              <b className={x.tone}>{x.n}</b> {x.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
