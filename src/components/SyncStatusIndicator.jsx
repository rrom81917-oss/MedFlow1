import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Wifi, WifiOff, RefreshCw, CloudOff, AlertCircle } from 'lucide-react';
import { bridgeFetch } from '../lib/bridgeApi';

export default function SyncStatusIndicator({ facilityId }) {
  const [browserOnline, setBrowserOnline] = useState(navigator.onLine);
  const [status, setStatus] = useState(null);
  const [serverDown, setServerDown] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [open, setOpen] = useState(false);
  const boxRef = useRef(null);

  const load = useCallback(async () => {
    if (!facilityId) return;
    try { setStatus(await bridgeFetch('/sync/status', { facilityId, timeoutMs: 6000 })); setServerDown(false); }
    catch { setServerDown(true); }
  }, [facilityId]);

  const syncNow = useCallback(async () => {
    if (!facilityId || syncing) return;
    setSyncing(true);
    try {
      const r = await bridgeFetch('/sync/now', { method: 'POST', facilityId, timeoutMs: 30000 });
      setStatus((s) => ({ ...(s || {}), worker: r.worker, counts: r.counts }));
      setServerDown(false);
    } catch { setServerDown(true); }
    finally { setSyncing(false); }
  }, [facilityId, syncing]);

  const retryFailed = async () => {
    try { await bridgeFetch('/sync/retry-failed', { method: 'POST', facilityId }); await syncNow(); } catch { /* ignore */ }
  };

  useEffect(() => {
    const on = () => { setBrowserOnline(true); syncNow(); };
    const off = () => setBrowserOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, [syncNow]);

  useEffect(() => {
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    const close = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const pending = status?.counts?.pending ?? 0;
  const failed = status?.counts?.failed ?? 0;
  const workerOffline = status?.worker?.online === false;
  const offline = !browserOnline || serverDown || workerOffline;
  const mock = status?.worker?.mock;

  return (
    <div className="relative" ref={boxRef}>
      <div className="flex items-center gap-1.5">
        <button type="button" onClick={() => setOpen((o) => !o)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-semibold ${offline ? 'bg-red-50 border-red-300 text-red-700' : 'bg-green-50 border-green-300 text-green-700'}`}>
          {offline ? <WifiOff size={13} /> : <Wifi size={13} />}
          {!browserOnline ? 'Offline' : serverDown ? 'Bridge down' : workerOffline ? 'SDC unreachable' : 'Online'}
          {pending > 0 && <span className="ml-1 px-1.5 rounded-full bg-amber-500 text-white text-[10px]">{pending}</span>}
          {failed > 0 && <span className="px-1.5 rounded-full bg-red-600 text-white text-[10px]">{failed}!</span>}
        </button>
        <button type="button" onClick={syncNow} disabled={syncing || !browserOnline || serverDown}
                title="Sync now" className="p-1.5 rounded-full border bg-white text-gray-600 hover:text-indigo-600 disabled:opacity-40">
          <RefreshCw size={13} className={syncing ? 'animate-spin' : ''} />
        </button>
      </div>

      {open && (
        <div className="absolute right-0 mt-2 w-72 bg-white border rounded-xl shadow-lg p-3 z-40 text-xs space-y-2">
          <p className="font-bold text-gray-800 flex items-center gap-1.5">
            {offline ? <CloudOff size={14} className="text-red-500" /> : <Wifi size={14} className="text-green-600" />} State Data Center sync
          </p>
          {mock && <p className="text-[11px] text-amber-700 bg-amber-50 rounded px-2 py-1">Mock mode — nothing is sent externally</p>}
          {serverDown && <p className="text-red-600">Cannot reach the MedFlow bridge server.</p>}
          {status && (
            <>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-amber-50 p-2"><p className="text-lg font-bold text-amber-700">{pending}</p><p className="text-[10px] text-gray-500">Pending</p></div>
                <div className="rounded-lg bg-red-50 p-2"><p className="text-lg font-bold text-red-700">{failed}</p><p className="text-[10px] text-gray-500">Failed</p></div>
                <div className="rounded-lg bg-green-50 p-2"><p className="text-lg font-bold text-green-700">{status.counts?.synced24h ?? 0}</p><p className="text-[10px] text-gray-500">Synced 24h</p></div>
              </div>
              {Object.keys(status.counts?.byTarget || {}).length > 0 && (
                <p className="text-gray-500">Pending by system: {Object.entries(status.counts.byTarget).map(([k, v]) => `${k} ${v}`).join(' • ')}</p>
              )}
              {status.counts?.oldestPending && <p className="text-gray-500">Oldest pending: {new Date(status.counts.oldestPending).toLocaleString('en-IN')}</p>}
              <p className="text-gray-400">Last run: {status.worker?.lastRunAt ? new Date(status.worker.lastRunAt).toLocaleTimeString('en-IN') : '—'}</p>
              {status.worker?.lastError && <p className="text-red-600 flex items-start gap-1"><AlertCircle size={12} className="mt-0.5 shrink-0" /> {status.worker.lastError}</p>}
            </>
          )}
          <div className="flex gap-2 pt-1">
            <button onClick={syncNow} disabled={syncing || !browserOnline || serverDown} className="flex-1 bg-indigo-600 text-white font-semibold py-1.5 rounded-lg disabled:opacity-40">
              {syncing ? 'Syncing…' : 'Sync Now'}
            </button>
            {failed > 0 && <button onClick={retryFailed} className="flex-1 bg-white border border-red-300 text-red-700 font-semibold py-1.5 rounded-lg">Retry failed</button>}
          </div>
        </div>
      )}
    </div>
  );
}
