import React, { useCallback, useEffect, useState } from 'react';
import { PackageX, Clock, TrendingDown, CheckCircle2, Loader2, ChevronDown, ChevronUp } from 'lucide-react';
import { bridgeFetch } from '../lib/bridgeApi';

/* ── batched lookup: many badges → one request ── */
const TTL = 30000;
const cache = new Map();
const pending = new Map();

function requestStock(facilityId, name) {
  const clean = String(name || '').trim();
  const key = `${facilityId}|${clean.toLowerCase()}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < TTL) return Promise.resolve(hit.data);
  return new Promise((resolve, reject) => {
    let batch = pending.get(facilityId);
    if (!batch) {
      batch = { names: new Set(), waiters: [] };
      pending.set(facilityId, batch);
      setTimeout(() => flush(facilityId), 60);
    }
    batch.names.add(clean);
    batch.waiters.push({ name: clean, resolve, reject });
  });
}

async function flush(facilityId) {
  const batch = pending.get(facilityId);
  pending.delete(facilityId);
  if (!batch) return;
  try {
    const res = await bridgeFetch('/gmscl/stock-lookup', { method: 'POST', facilityId, body: { names: [...batch.names] } });
    const byName = new Map(res.items.map((i) => [i.query.toLowerCase(), i]));
    batch.waiters.forEach((w) => {
      const item = byName.get(w.name.toLowerCase());
      if (item) { cache.set(`${facilityId}|${w.name.toLowerCase()}`, { t: Date.now(), data: item }); w.resolve(item); }
      else w.reject(new Error('no result'));
    });
  } catch (e) { batch.waiters.forEach((w) => w.reject(e)); }
}

const STYLE = {
  GREEN: { cls: 'bg-green-100 text-green-800 border-green-300', dot: 'bg-green-500', label: 'In stock' },
  AMBER: { cls: 'bg-amber-100 text-amber-800 border-amber-300', dot: 'bg-amber-500', label: 'Low / expiring' },
  RED: { cls: 'bg-red-100 text-red-800 border-red-300', dot: 'bg-red-500', label: 'Critical' },
  UNKNOWN: { cls: 'bg-gray-100 text-gray-500 border-gray-300', dot: 'bg-gray-400', label: 'Not in GMSCL list' },
};

export default function GmsclStockBadge({ facilityId, medicineName, compact = false }) {
  const [info, setInfo] = useState(null);
  const [state, setState] = useState('loading'); // loading | ok | offline

  useEffect(() => {
    let alive = true;
    if (!facilityId || !medicineName?.trim()) return undefined;
    setState('loading');
    requestStock(facilityId, medicineName)
      .then((d) => { if (alive) { setInfo(d); setState('ok'); } })
      .catch(() => { if (alive) setState('offline'); });
    return () => { alive = false; };
  }, [facilityId, medicineName]);

  if (!medicineName?.trim()) return null;
  if (state === 'loading') return <span className="inline-flex items-center text-[10px] text-gray-400 ml-2"><Loader2 size={11} className="animate-spin" /></span>;
  if (state === 'offline') return <span className="ml-2 text-[10px] text-gray-400" title="Stock status unavailable (offline)">stock —</span>;

  const st = STYLE[info.status] || STYLE.UNKNOWN;
  const label = info.status === 'RED' && info.reasons?.includes('OUT_OF_STOCK') ? 'Out of stock' : st.label;
  const tip = info.matched
    ? `${info.inventoryName}: ${info.totalStock} in stock${info.daysCover != null ? ` • ~${info.daysCover} days cover` : ''}${info.nearestExpiry ? ` • nearest expiry ${info.nearestExpiry}` : ''}${info.reasons?.length ? ` • ${info.reasons.join(', ')}` : ''}`
    : 'No matching item in facility inventory';

  return (
    <span title={tip} className={`inline-flex items-center gap-1 ml-2 border rounded-full font-semibold align-middle ${compact ? 'px-1.5 py-0 text-[10px]' : 'px-2 py-0.5 text-[11px]'} ${st.cls}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
      {compact ? (info.matched ? info.totalStock : '?') : label}
      {!compact && info.matched && <span className="font-normal opacity-80">({info.totalStock})</span>}
    </span>
  );
}

/** Near-expiry + low-stock + auto-indent status panel (Pharmacy / Rx tabs) */
export function GmsclAlertPanel({ facilityId }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(true);

  const load = useCallback(async () => {
    if (!facilityId) return;
    try { setData(await bridgeFetch('/gmscl/alerts', { facilityId })); setError(''); }
    catch (e) { setError(e.offline ? 'Offline — showing last loaded data' : e.message); }
  }, [facilityId]);

  useEffect(() => {
    load();
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
  }, [load]);

  if (!data) return error ? <div className="text-xs text-gray-500 p-2">{error}</div> : null;
  const total = data.nearExpiry.length + data.lowStock.length;
  const indStyle = { PENDING: 'bg-amber-100 text-amber-800', SYNCED: 'bg-green-100 text-green-800', FAILED: 'bg-red-100 text-red-800' };

  return (
    <div className="bg-white rounded-xl border shadow-sm">
      <button type="button" onClick={() => setOpen((o) => !o)} className="w-full flex items-center justify-between px-4 py-3">
        <span className="flex items-center gap-2 text-sm font-bold text-gray-800">
          <PackageX size={16} className="text-red-500" /> GMSCL Alerts — Near-Expiry / Auto-Indent
          {total > 0 && <span className="text-[11px] px-2 py-0.5 rounded-full bg-red-100 text-red-700">{total}</span>}
        </span>
        {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      </button>
      {open && (
        <div className="px-4 pb-4 grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div>
            <p className="text-[11px] font-bold text-gray-500 uppercase mb-1.5 flex items-center gap-1"><Clock size={12} /> Expiring within 90 days</p>
            {data.nearExpiry.length === 0 ? <p className="text-xs text-green-700 flex items-center gap-1"><CheckCircle2 size={12} /> None</p> : (
              <ul className="space-y-1 max-h-48 overflow-y-auto">
                {data.nearExpiry.map((x) => (
                  <li key={x.id} className={`text-xs rounded-lg border px-2 py-1.5 ${x.expired ? 'bg-red-50 border-red-200' : x.daysToExpiry <= 30 ? 'bg-amber-50 border-amber-200' : 'bg-gray-50'}`}>
                    <b>{x.name}</b> {x.dose || ''} • batch {x.batchNo || '-'} • {x.stock} left
                    <span className="block text-[11px] text-gray-500">{x.expired ? `Expired ${Math.abs(x.daysToExpiry)}d ago` : `${x.daysToExpiry}d left`} ({x.expiryDate}) — {x.suggestedAction.replace(/_/g, ' ').toLowerCase()}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <p className="text-[11px] font-bold text-gray-500 uppercase mb-1.5 flex items-center gap-1"><TrendingDown size={12} /> Low stock</p>
            {data.lowStock.length === 0 ? <p className="text-xs text-green-700 flex items-center gap-1"><CheckCircle2 size={12} /> None</p> : (
              <ul className="space-y-1 max-h-48 overflow-y-auto">
                {data.lowStock.map((x) => (
                  <li key={x.id} className="text-xs rounded-lg border bg-gray-50 px-2 py-1.5">
                    <b>{x.name}</b> {x.dose || ''} • {x.stock} left{x.daysCover != null ? ` (~${x.daysCover}d)` : ''}
                    <span className={`ml-1 text-[10px] font-bold px-1.5 rounded-full ${x.status === 'RED' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'}`}>{x.status}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <p className="text-[11px] font-bold text-gray-500 uppercase mb-1.5">Auto-indents to GMSCL (30 days)</p>
            {data.indents.length === 0 ? <p className="text-xs text-gray-400 italic">No indents raised</p> : (
              <ul className="space-y-1 max-h-48 overflow-y-auto">
                {data.indents.map((i) => (
                  <li key={i.queueId} className="text-xs rounded-lg border bg-gray-50 px-2 py-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span><b>{i.drugName}</b> × {i.requestedQty}</span>
                      <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${indStyle[i.status]}`}>{i.status}</span>
                    </div>
                    {i.warnings.length > 0 && <span className="block text-[10px] text-amber-700">⚠ {i.warnings.join(', ').replace(/_/g, ' ').toLowerCase()}</span>}
                    {i.lastError && <span className="block text-[10px] text-red-600 truncate" title={i.lastError}>{i.lastError}</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
