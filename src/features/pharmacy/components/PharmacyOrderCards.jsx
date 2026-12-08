// features/pharmacy/components/PharmacyOrderCards.jsx
// The two patient cards used by the OPD / IPD / Urgent tabs:
//   PrescriptionCard - prescription (or discharge) medicines with Qty, Amount and one Dispense button
//   RequestCard      - ward drug requests with Qty, Amount and a Mark as Sent / Dispense Now button per drug
import { useState } from 'react';
import { Check, X } from 'lucide-react';
import GmsclStockBadge from '../../../components/GmsclStockBadge';
import { QueueBadges } from '../../../shared/ui';
import { isIndoorPatient } from '../../../domain/billing';
import { medsOf } from '../../../domain/pharmacyQueue';

const ageSex = (p) => `${String(p.age ?? '').replace(/y$/i, '')}/${String(p.gender || '?').trim()[0]?.toUpperCase() || '?'}`;

function PatientHeader({ p, doctor, urgent, children }) {
  const indoor = isIndoorPatient(p);
  return (
    <div className={`p-4 border-b flex justify-between items-start gap-3 ${urgent ? 'bg-red-50' : 'bg-gray-50'}`}>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="font-bold text-gray-900 text-lg">{p.name}</h4>
          <span className="text-xs text-gray-500">{ageSex(p)}</span>
          <span className="text-xs font-mono text-gray-500 bg-white border px-1.5 py-0.5 rounded">{p.uhid}</span>
          {urgent && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-600 text-white animate-pulse">🔴 URGENT</span>}
        </div>
        <div className="flex flex-wrap gap-1 mt-1">
          <QueueBadges p={p} />
        </div>
        <p className="text-xs text-gray-600 mt-1">👨‍⚕️ {doctor}</p>
        {indoor && (
          <p className="text-xs font-semibold text-gray-700 mt-0.5">
            🛏 Ward: {p.ward || '—'} • Bed: {p.bedNo || '—'}
          </p>
        )}
        {p.diagnoses && p.diagnoses.length > 0 && (
          <p className="mt-1.5 text-xs">
            <span className="font-semibold text-gray-600 mr-1">Dx:</span>
            <span className="text-indigo-700 font-medium">{p.diagnoses.join(', ')}</span>
          </p>
        )}
      </div>
      {children}
    </div>
  );
}

// Qty input + (Amount input for private pharmacy / read-only value for government pharmacy)
function QtyAmount({ row, rx, noPriceHint }) {
  return (
    <div className="mt-2 space-y-1">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <label className="flex items-center gap-1 text-gray-500">
          Qty
          <input
            type="text"
            inputMode="decimal"
            aria-label="Qty"
            value={row.qtyShown}
            placeholder={String(row.qty)}
            onChange={(e) => rx.setQty(row.key, e.target.value)}
            className="w-16 border rounded px-2 py-1.5 text-sm"
          />
        </label>
        <span className="text-gray-500">× {row.unit ? `₹${row.unit.toFixed(2)}` : '—'}</span>
        <label className="flex items-center gap-1 text-gray-500">
          = ₹
          {rx.isPrivate ? (
            <input
              type="text"
              inputMode="decimal"
              aria-label="Amount"
              value={row.amountShown}
              placeholder="Amount"
              onChange={(e) => rx.setAmount(row.key, e.target.value)}
              className="w-24 border rounded px-2 py-1.5 text-sm font-semibold"
            />
          ) : (
            <span className="w-20 px-2 py-1.5 text-sm font-semibold text-gray-500 bg-gray-50 border rounded" title="Government pharmacy - not billed">
              {row.amount || 0}
            </span>
          )}
        </label>
        {!rx.isPrivate && <span className="text-[10px] text-gray-400">Govt • not billed</span>}
      </div>
      {rx.isPrivate && !row.inv && <p className="text-[10px] text-amber-600">{noPriceHint || 'Inventory ma aa drug nathi / price nathi — Amount manually lakho.'}</p>}
      {rx.isPrivate && row.inv && !row.unit && <p className="text-[10px] text-amber-600">Inventory ma price set nathi — Amount manually lakho.</p>}
    </div>
  );
}

function Totals({ p, rx }) {
  if (!rx.isPrivate) return null;
  const items = rx.billItems(p);
  const sub = items.reduce((s, i) => s + i.amount, 0);
  const d = rx.discDraft[p.id] || { type: 'amt', value: '' };
  const disc = rx.discountFor(p, sub);
  const net = Math.max(sub - disc, 0);
  const indoor = isIndoorPatient(p);
  return (
    <div className="w-full space-y-2 mb-1">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-gray-600 font-medium">Discount</span>
        <select value={d.type || 'amt'} onChange={(e) => rx.setDiscount(p.id, { type: e.target.value })} className="border rounded px-2 py-1.5 text-sm bg-white">
          <option value="amt">₹</option>
          <option value="pct">%</option>
        </select>
        <input
          type="text"
          inputMode="decimal"
          placeholder="0"
          value={d.value || ''}
          onChange={(e) => rx.setDiscount(p.id, { value: e.target.value.replace(/[^0-9.]/g, '') })}
          className="w-20 border rounded px-2 py-1.5 text-sm"
        />
        {disc > 0 && <span className="text-xs text-green-700 font-semibold">- ₹ {disc}</span>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm">
          <span className="text-gray-500">Sub Total: ₹ {sub}</span>
          <span className="block font-bold text-gray-900">Net Bill: ₹ {net}</span>
        </div>
        {indoor ? (
          <span className="text-[10px] text-amber-700 font-semibold">Dispense par Billing dept ma share thase</span>
        ) : (
          <button type="button" disabled={items.length === 0} onClick={() => rx.printBill(p, items, disc)} className="bg-blue-600 text-white px-3 py-2 rounded-lg text-xs font-bold disabled:opacity-40">
            🖨️ Print Bill
          </button>
        )}
      </div>
    </div>
  );
}

const REJECT_REASONS = ['Drug not available / out of stock', 'Patient left / not available', 'Not needed / cancelled'];

// Small inline reject box: pick a reason (or type one), confirm. Used for a whole prescription and for one ward request.
function RejectBox({ onConfirm, onCancel, busy }) {
  const [reason, setReason] = useState(REJECT_REASONS[0]);
  const [custom, setCustom] = useState('');
  return (
    <div className="w-full bg-red-50 border border-red-200 rounded-lg p-3 space-y-2">
      <p className="text-xs font-bold text-red-700">Reject - reason:</p>
      <div className="flex flex-wrap gap-1.5">
        {REJECT_REASONS.map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => {
              setReason(r);
              setCustom('');
            }}
            className={`text-[11px] px-2 py-1 rounded-full border ${reason === r && !custom ? 'bg-red-600 text-white border-red-600' : 'bg-white text-gray-700 border-gray-300'}`}
          >
            {r}
          </button>
        ))}
      </div>
      <input
        type="text"
        value={custom}
        onChange={(e) => setCustom(e.target.value)}
        placeholder="Other reason (optional)"
        aria-label="Other reject reason"
        className="w-full border rounded px-2 py-1.5 text-xs bg-white"
      />
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="text-xs font-semibold px-3 py-1.5 rounded-lg border bg-white text-gray-600">
          Cancel
        </button>
        <button type="button" disabled={busy} onClick={() => onConfirm(custom.trim() || reason)} className="text-xs font-bold px-3 py-1.5 rounded-lg bg-red-600 text-white disabled:opacity-60">
          Confirm Reject
        </button>
      </div>
    </div>
  );
}

export function PrescriptionCard({ p, rx, urgent = false }) {
  const [open, setOpen] = useState(true);
  const [rejecting, setRejecting] = useState(false);
  const meds = medsOf(p);
  const doctor = rx.getTreatingDoctor(p);
  const busy = !!rx.busy[p.id];
  return (
    <div className={`bg-white rounded-xl border shadow-sm overflow-hidden flex flex-col ${urgent ? 'border-2 border-red-300' : ''}`}>
      <PatientHeader p={p} doctor={doctor} urgent={urgent}>
        <button type="button" onClick={() => setOpen((o) => !o)} className="text-xs font-semibold text-purple-700 whitespace-nowrap">
          {open ? '▲ Hide' : `▼ ${meds.length} medicine${meds.length === 1 ? '' : 's'}`}
        </button>
      </PatientHeader>
      {open && (
        <ul className="divide-y">
          {meds.length === 0 ? (
            <li className="p-4 text-sm text-gray-500 italic">
              {p.admittedAt ? 'All medications were already given during admission.' : 'No medications prescribed.'}
            </li>
          ) : (
            meds.map((med, idx) => {
              const row = rx.medRow(p, med, idx);
              return (
                <li key={med.id || idx} className="p-3 px-4 hover:bg-slate-50">
                  <h5 className="font-bold text-sm text-gray-800">
                    {med.name}
                    <GmsclStockBadge facilityId={rx.facilityId} medicineName={med.name} />
                  </h5>
                  <p className="text-xs text-gray-500 mt-0.5">
                    <span className="font-semibold text-gray-700">{med.dosage}</span> for {med.duration}
                  </p>
                  <QtyAmount row={row} rx={rx} />
                </li>
              );
            })
          )}
        </ul>
      )}
      <div className="p-4 bg-white border-t flex flex-wrap justify-end gap-2">
        {rejecting ? (
          <RejectBox busy={busy} onCancel={() => setRejecting(false)} onConfirm={(reason) => rx.rejectPrescription(p.id, reason)} />
        ) : (
          <>
        <Totals p={p} rx={rx} />
        <button
          type="button"
          onClick={() => setRejecting(true)}
          disabled={busy}
          className="border border-red-300 text-red-600 bg-white hover:bg-red-50 px-4 py-2.5 rounded-lg text-sm font-semibold flex items-center gap-1.5 disabled:opacity-60"
        >
          <X size={16} /> Reject
        </button>
        <button
          onClick={() => rx.dispensePatient(p.id)}
          disabled={busy}
          className={`${urgent ? 'bg-red-600 hover:bg-red-700' : 'bg-purple-600 hover:bg-purple-700'} text-white px-5 py-2.5 rounded-lg text-sm font-semibold flex items-center gap-2 disabled:opacity-60`}
        >
          <Check size={18} /> {urgent ? 'Dispense Now & Send to MO Review' : 'Dispense & Send to MO Review'}
        </button>
          </>
        )}
      </div>
    </div>
  );
}

export function RequestCard({ p, requests, rx, urgent = false }) {
  const [rejectingId, setRejectingId] = useState(null);
  const doctor = rx.getTreatingDoctor(p);
  return (
    <div className={`bg-white rounded-xl border shadow-sm overflow-hidden ${urgent ? 'border-2 border-red-300' : ''}`}>
      <PatientHeader p={p} doctor={doctor} urgent={urgent} />
      <ul className="divide-y">
        {requests.map((r) => {
          const row = rx.requestRow(r);
          const busy = !!rx.busy[row.key];
          return (
            <li key={r.id} className="p-3 px-4 flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-gray-800">
                  {r.name}
                  <GmsclStockBadge facilityId={rx.facilityId} medicineName={r.drugName || r.name} />
                </p>
                {r.requestedAt && <p className="text-[11px] text-gray-400">Requested {r.requestedAt}</p>}
                <QtyAmount row={row} rx={rx} />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRejectingId(r.id)}
                  disabled={busy}
                  className="border border-red-300 text-red-600 bg-white hover:bg-red-50 text-xs px-3 py-2 rounded-lg font-semibold disabled:opacity-60"
                >
                  Reject
                </button>
                <button
                  onClick={() => rx.sendRequest(p, r.id)}
                  disabled={busy}
                  className={`${urgent ? 'bg-red-600 hover:bg-red-700' : 'bg-green-600 hover:bg-green-700'} text-white text-xs px-3 py-2 rounded-lg font-semibold disabled:opacity-60`}
                >
                  {urgent ? 'Dispense Now' : 'Mark as Sent'}
                </button>
              </div>
              {rejectingId === r.id && (
                <RejectBox
                  busy={busy}
                  onCancel={() => setRejectingId(null)}
                  onConfirm={async (reason) => {
                    const ok = await rx.rejectRequest(p, r.id, reason);
                    if (ok) setRejectingId(null);
                  }}
                />
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
