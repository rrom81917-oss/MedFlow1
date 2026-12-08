// features/pharmacy/components/PharmacyInventoryTab.jsx
// Inventory: (1) GMSCL alerts, (2) Drug Add, (3) searchable, paginated Drug List with quick stock adjustment.
import { useMemo, useState } from 'react';
import { Pill, Trash2, Minus, Plus } from 'lucide-react';
import { GmsclAlertPanel } from '../../../components/GmsclStockBadge';
import { stockStatus } from '../../../domain/pharmacyQueue';
import { useAuth } from '../../../providers';
import { useInventoryActions } from '../hooks/useInventoryActions';
import { DrugAddModal, EMPTY_DRUG } from './DrugAddModal';

const PAGE_SIZE = 50;
const FILTERS = [
  ['all', 'All'],
  ['low', 'Low stock'],
  ['expiring', 'Expiring ≤ 90d'],
  ['expired', 'Expired'],
];

const STATUS_VIEW = {
  expired: (s) => <span className="text-red-700">⛔ Expired</span>,
  expiring: (s) => <span className="text-amber-600">⏳ Expiring ({s.daysLeft}d)</span>,
  low: () => <span className="text-red-600">⚠️ Low Stock</span>,
  ok: () => <span className="text-green-600">✓ OK</span>,
};

export function PharmacyInventoryTab() {
  const { currentRole } = useAuth();
  const inv = useInventoryActions();
  const { inventory } = inv;
  const [modal, setModal] = useState(null); // null | initial form values
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState(null); // { id, price, per }

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inventory
      .map((item) => ({ item, status: stockStatus(item) }))
      .filter(({ item, status }) => {
        if (filter !== 'all' && status.key !== filter) return false;
        return !q || (item.name || '').toLowerCase().includes(q) || (item.batch_no || '').toLowerCase().includes(q) || (item.gmscl_drug_code || '').toLowerCase().includes(q);
      });
  }, [inventory, search, filter]);

  const pages = Math.max(Math.ceil(rows.length / PAGE_SIZE), 1);
  const current = Math.min(page, pages - 1);
  const shown = rows.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);

  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <h3 className="text-sm font-bold text-gray-700 uppercase tracking-wider">GMSCL</h3>
        <GmsclAlertPanel facilityId={currentRole?.hospitalId} />
      </section>

      <section className="bg-white p-4 rounded-xl border shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-gray-700 uppercase tracking-wider">Drug Add</h3>
          <p className="text-xs text-gray-500">Add a new medicine or batch to the pharmacy stock.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={inv.seedCommonDrugs} className="bg-indigo-50 text-indigo-700 border border-indigo-200 px-3 py-2 rounded-lg text-xs font-semibold hover:bg-indigo-100">
            + Add 200 Common Drugs
          </button>
          <button onClick={() => setModal(EMPTY_DRUG)} className="bg-green-600 text-white px-4 py-2 rounded-lg text-sm font-bold hover:bg-green-700">
            + Drug Add
          </button>
        </div>
      </section>

      <section className="bg-white p-4 rounded-xl border shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-bold text-gray-700 uppercase tracking-wider">
            <Pill size={16} className="text-purple-600" /> Drug List
            <span className="text-xs font-normal text-gray-400">({inventory.length} items)</span>
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {FILTERS.map(([id, label]) => (
              <button
                key={id}
                onClick={() => {
                  setFilter(id);
                  setPage(0);
                }}
                className={`px-3 py-1 rounded-full text-xs font-semibold border ${filter === id ? 'bg-gray-800 text-white border-gray-800' : 'bg-white text-gray-600 border-gray-300'}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <input
          type="text"
          placeholder="Search medicine / batch / GMSCL code..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(0);
          }}
          className="border rounded-lg p-2 text-sm w-full"
        />

        <div className="overflow-auto border rounded-lg max-h-[32rem]">
          <table className="w-full text-sm min-w-[820px]">
            <thead className="sticky top-0 bg-gray-100">
              <tr className="text-left">
                <th className="p-2">Medicine</th>
                <th className="p-2">Batch</th>
                <th className="p-2">Expiry</th>
                <th className="p-2">Stock</th>
                <th className="p-2">Price</th>
                <th className="p-2">Status</th>
                <th className="p-2">Action</th>
              </tr>
            </thead>
            <tbody>
              {shown.length === 0 && (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-gray-400">
                    No medicines match.
                  </td>
                </tr>
              )}
              {shown.map(({ item, status }) => {
                const isEditing = editing?.id === item.id;
                const locked = !!item._pending;
                return (
                  <tr key={item.id} className={`border-b ${locked ? 'opacity-60' : ''}`}>
                    <td className="p-2">
                      {item.name} {item.dose ? <span className="text-gray-400 text-xs">{item.dose}</span> : null}
                      {item.gmscl_drug_code ? <span className="block text-[10px] text-gray-400">GMSCL {item.gmscl_drug_code}</span> : null}
                      {locked && <span className="block text-[10px] text-indigo-600">Saving…</span>}
                    </td>
                    <td className="p-2">{item.batch_no || '-'}</td>
                    <td className="p-2 whitespace-nowrap">{item.expiry_date ? new Date(item.expiry_date).toLocaleDateString('en-GB') : '-'}</td>
                    <td className="p-2">
                      <div className="flex items-center gap-1">
                        <button disabled={locked} onClick={() => inv.setStock(item, (Number(item.stock) || 0) - 1)} aria-label={`Decrease ${item.name}`} className="w-6 h-6 rounded border bg-white flex items-center justify-center disabled:opacity-40">
                          <Minus size={12} />
                        </button>
                        <input
                          type="number"
                          min="0"
                          disabled={locked}
                          aria-label={`Stock of ${item.name}`}
                          value={item.stock ?? 0}
                          onChange={(e) => inv.setStock(item, e.target.value)}
                          className="border px-1 py-1 w-16 rounded text-center"
                        />
                        <button disabled={locked} onClick={() => inv.setStock(item, (Number(item.stock) || 0) + 1)} aria-label={`Increase ${item.name}`} className="w-6 h-6 rounded border bg-white flex items-center justify-center disabled:opacity-40">
                          <Plus size={12} />
                        </button>
                        <button disabled={locked} onClick={() => inv.setStock(item, (Number(item.stock) || 0) + 10)} className="text-[10px] font-semibold px-1.5 py-1 rounded border bg-white text-gray-600 disabled:opacity-40">
                          +10
                        </button>
                      </div>
                    </td>
                    <td className="p-2 whitespace-nowrap">
                      {isEditing ? (
                        <span className="flex items-center gap-1">
                          ₹
                          <input type="text" inputMode="decimal" value={editing.price} onChange={(e) => setEditing({ ...editing, price: e.target.value.replace(/[^0-9.]/g, '') })} className="border px-2 py-1 w-16 rounded" />/
                          <input type="text" inputMode="decimal" value={editing.per} onChange={(e) => setEditing({ ...editing, per: e.target.value.replace(/[^0-9.]/g, '') })} className="border px-2 py-1 w-14 rounded" />
                        </span>
                      ) : Number(item.price) > 0 ? (
                        <span>
                          ₹{item.price} <span className="text-gray-400">/ {item.price_per || 1}</span>
                        </span>
                      ) : (
                        <span className="text-gray-400">-</span>
                      )}
                    </td>
                    <td className="p-2 text-xs font-semibold">{STATUS_VIEW[status.key](status)}</td>
                    <td className="p-2 whitespace-nowrap">
                      {isEditing ? (
                        <>
                          <button
                            onClick={async () => {
                              await inv.savePrice(item, editing);
                              setEditing(null);
                            }}
                            className="bg-blue-600 text-white px-2 py-1 rounded text-xs"
                          >
                            Save
                          </button>
                          <button onClick={() => setEditing(null)} className="ml-1 bg-gray-200 px-2 py-1 rounded text-xs">
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button disabled={locked} onClick={() => setEditing({ id: item.id, price: item.price ?? '', per: item.price_per ?? 1 })} className="bg-gray-200 px-2 py-1 rounded text-xs disabled:opacity-40">
                          Edit price
                        </button>
                      )}
                      <button disabled={locked} onClick={() => inv.deleteDrug(item)} className="ml-1 text-red-500 hover:text-red-700 p-1 align-middle disabled:opacity-40" title="Delete" aria-label={`Delete ${item.name}`}>
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between text-xs text-gray-500">
          <span>
            {rows.length === 0 ? 0 : current * PAGE_SIZE + 1}–{Math.min((current + 1) * PAGE_SIZE, rows.length)} of {rows.length}
          </span>
          <div className="flex items-center gap-2">
            <button disabled={current === 0} onClick={() => setPage(current - 1)} className="px-3 py-1 rounded border bg-white disabled:opacity-40">
              ← Prev
            </button>
            <span>
              Page {current + 1} / {pages}
            </span>
            <button disabled={current >= pages - 1} onClick={() => setPage(current + 1)} className="px-3 py-1 rounded border bg-white disabled:opacity-40">
              Next →
            </button>
          </div>
        </div>
      </section>

      {modal && <DrugAddModal initial={modal} onClose={() => setModal(null)} onSubmit={inv.addDrug} />}
    </div>
  );
}
