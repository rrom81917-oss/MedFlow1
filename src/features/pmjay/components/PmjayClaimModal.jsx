// features/pmjay/components/PmjayClaimModal.jsx
// PMJAY / MA Yojana claim: beneficiary toggle, package, claim-status pipeline, document checklist + the claims list (Admission Desk).
import { useState } from 'react';

export const CLAIM_STATUSES = ['Documents Pending', 'Pre-Auth Sent', 'Approved', 'Discharge Uploaded', 'Claim Settled'];

const DOCS = [
  { key: 'aadhaar_card', label: 'Aadhaar / PMJAY Card' },
  { key: 'clinical_notes', label: 'Clinical Notes' },
  { key: 'lab_reports', label: 'Lab Reports' },
  { key: 'discharge_summary', label: 'Discharge Summary' },
  { key: 'geotagged_photo', label: 'Geo-tagged Patient Photo' },
];

// Sirf package NAAM ni suggestion list. Official codes verify nathi, etle code official HBP / MA package list mathi manually lakho.
const PACKAGE_SUGGESTIONS = [
  'Normal Delivery',
  'Caesarean Section (LSCS)',
  'Appendectomy',
  'Hernia Repair',
  'Cholecystectomy',
  'Hysterectomy',
  'Cataract Surgery',
  'Fracture Fixation (ORIF)',
  'Medical Management - Pneumonia',
  'Medical Management - Dengue / Malaria',
  'Medical Management - Typhoid',
  'Dialysis Session',
  'Newborn Care (NICU)',
];

export const statusClass = (s) =>
  ({
    'Documents Pending': 'bg-yellow-100 text-yellow-800 border-yellow-300',
    'Pre-Auth Sent': 'bg-blue-100 text-blue-800 border-blue-300',
    Approved: 'bg-green-100 text-green-800 border-green-300',
    'Discharge Uploaded': 'bg-purple-100 text-purple-800 border-purple-300',
    'Claim Settled': 'bg-emerald-600 text-white border-emerald-600',
  })[s] || 'bg-gray-100 text-gray-600 border-gray-300';

export default function PmjayClaimModal({ patient, onClose, onSave }) {
  const [f, setF] = useState({
    isPmjay: patient.isPmjay !== false,
    cardNo: patient.pmjayCardNo || '',
    familyId: patient.pmjayFamilyId || '',
    packageName: patient.pmjayPackageName || '',
    packageCode: patient.pmjayPackageCode || '',
    amount: patient.pmjayApprovedAmount ?? '',
    status: patient.pmjayClaimStatus || CLAIM_STATUSES[0],
    docs: patient.pmjayDocs || {},
  });
  const [pkgQ, setPkgQ] = useState('');
  const [pkgOpen, setPkgOpen] = useState(false);
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  const set = (k, v) => setF((prev) => ({ ...prev, [k]: v }));
  const toggleDoc = (k) => setF((prev) => ({ ...prev, docs: { ...prev.docs, [k]: !prev.docs[k] } }));
  const docCount = DOCS.filter((d) => f.docs[d.key]).length;

  // System ma already hoy to hint batavo
  const availableHint = {
    lab_reports: !!patient.labResults,
    discharge_summary: !!patient.dischargeSummary,
    clinical_notes: !!(patient.savedManualHistory || (patient.dailyOrders || []).length),
  };

  const idx = CLAIM_STATUSES.indexOf(f.status);
  const filtered = PACKAGE_SUGGESTIONS.filter((p) => p.toLowerCase().includes(pkgQ.trim().toLowerCase()));

  const validate = () => {
    if (!f.isPmjay) return '';
    if (idx >= 1 && (!f.packageName.trim() || !f.packageCode.trim())) return 'Pre-Auth mate Package Name ane Package Code lakho.';
    if (idx >= 2 && !(Number(f.amount) > 0)) return 'Approved status mate Approved Package Amount (₹) lakho.';
    if (idx >= 3 && !f.docs.discharge_summary) return 'Discharge Uploaded mate "Discharge Summary" tick karo.';
    if (idx >= 1 && !(f.cardNo.trim() || f.familyId.trim())) return 'PMJAY / ABHA Card No. athva Family ID lakho.';
    return '';
  };

  const handleSave = async () => {
    const v = validate();
    if (v) {
      setErr(v);
      return;
    }
    setErr('');
    setSaving(true);
    const ok = await onSave(f);
    setSaving(false);
    if (ok) onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-start sm:items-center justify-center z-[70] p-2 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="p-5 border-b flex justify-between items-start sticky top-0 bg-white z-10">
          <div>
            <h3 className="text-lg font-bold text-gray-900">PMJAY / MA Yojana Claim</h3>
            <p className="text-xs text-gray-500">
              {patient.name} • {patient.uhid} • {patient.age} • {patient.gender}
              {patient.ward ? ` • ${patient.ward}${patient.bedNo ? ' - Bed ' + patient.bedNo : ''}` : ''}
            </p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-2xl leading-none">
            &times;
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Beneficiary toggle */}
          <label className="flex items-center gap-3 bg-amber-50 border border-amber-200 rounded-lg p-3 cursor-pointer">
            <input type="checkbox" checked={f.isPmjay} onChange={(e) => set('isPmjay', e.target.checked)} className="w-5 h-5" />
            <span className="font-semibold text-sm text-amber-900">PMJAY / Ayushman Beneficiary</span>
          </label>

          {f.isPmjay && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-gray-500 uppercase">ABHA / PMJAY Card Number</label>
                  <input
                    type="text"
                    value={f.cardNo}
                    onChange={(e) => set('cardNo', e.target.value)}
                    className="w-full border rounded-lg px-3 py-2 text-sm mt-1"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-gray-500 uppercase">Ration Card / Family ID</label>
                  <input
                    type="text"
                    value={f.familyId}
                    onChange={(e) => set('familyId', e.target.value)}
                    className="w-full border rounded-lg px-3 py-2 text-sm mt-1"
                  />
                </div>
              </div>

              {/* Package */}
              <div className="border rounded-xl p-3 space-y-3 bg-gray-50">
                <h4 className="text-xs font-bold text-gray-500 uppercase">Package</h4>
                <div className="relative">
                  <input
                    type="text"
                    value={pkgOpen ? pkgQ : f.packageName}
                    onFocus={() => {
                      setPkgOpen(true);
                      setPkgQ('');
                    }}
                    onChange={(e) => {
                      setPkgQ(e.target.value);
                      setPkgOpen(true);
                    }}
                    placeholder="Search package name (athva custom lakho)..."
                    className="w-full border rounded-lg px-3 py-2 text-sm bg-white"
                  />
                  {pkgOpen && (
                    <div className="absolute z-20 left-0 right-0 mt-1 max-h-44 overflow-y-auto border rounded-lg bg-white shadow-lg divide-y">
                      {filtered.map((p) => (
                        <button
                          type="button"
                          key={p}
                          onClick={() => {
                            set('packageName', p);
                            setPkgOpen(false);
                          }}
                          className="w-full text-left px-3 py-2 text-sm hover:bg-indigo-50"
                        >
                          {p}
                        </button>
                      ))}
                      {pkgQ.trim() && !PACKAGE_SUGGESTIONS.some((p) => p.toLowerCase() === pkgQ.trim().toLowerCase()) && (
                        <button
                          type="button"
                          onClick={() => {
                            set('packageName', pkgQ.trim());
                            setPkgOpen(false);
                          }}
                          className="w-full text-left px-3 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-50"
                        >
                          + Use "{pkgQ.trim()}"
                        </button>
                      )}
                      <button type="button" onClick={() => setPkgOpen(false)} className="w-full text-center px-3 py-1.5 text-xs text-gray-400">
                        close
                      </button>
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-bold text-gray-500 uppercase">Package Code</label>
                    <input
                      type="text"
                      value={f.packageCode}
                      onChange={(e) => set('packageCode', e.target.value)}
                      placeholder="Official HBP / MA code"
                      className="w-full border rounded-lg px-3 py-2 text-sm mt-1 bg-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-gray-500 uppercase">Approved Package Amount (₹)</label>
                    <input
                      type="number"
                      value={f.amount}
                      onChange={(e) => set('amount', e.target.value)}
                      className="w-full border rounded-lg px-3 py-2 text-sm mt-1 bg-white"
                    />
                  </div>
                </div>
              </div>

              {/* Claim status */}
              <div>
                <h4 className="text-xs font-bold text-gray-500 uppercase mb-2">Claim Status</h4>
                <div className="flex flex-wrap gap-2">
                  {CLAIM_STATUSES.map((s, i) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => set('status', s)}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold border ${
                        f.status === s
                          ? statusClass(s) + ' ring-2 ring-offset-1 ring-indigo-300'
                          : i < idx
                            ? 'bg-gray-100 text-gray-500 border-gray-200'
                            : 'bg-white text-gray-500 border-gray-300'
                      }`}
                    >
                      {i < idx ? '✓ ' : `${i + 1}. `}
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              {/* Documents */}
              <div>
                <h4 className="text-xs font-bold text-gray-500 uppercase mb-2">
                  Required Documents ({docCount}/{DOCS.length})
                </h4>
                <ul className="border rounded-lg divide-y">
                  {DOCS.map((d) => (
                    <li key={d.key}>
                      <label className="flex items-center gap-3 px-3 py-2 cursor-pointer hover:bg-gray-50">
                        <input type="checkbox" checked={!!f.docs[d.key]} onChange={() => toggleDoc(d.key)} className="w-4 h-4" />
                        <span className={`text-sm ${f.docs[d.key] ? 'text-green-700 font-medium' : 'text-gray-800'}`}>{d.label}</span>
                        {availableHint[d.key] && !f.docs[d.key] && (
                          <span className="text-[10px] font-semibold text-blue-600">(system ma available)</span>
                        )}
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            </>
          )}

          {err && <p className="text-sm text-red-600 font-medium">{err}</p>}
        </div>

        <div className="p-4 border-t flex gap-2 sticky bottom-0 bg-white">
          <button onClick={onClose} className="flex-1 bg-white border text-gray-600 py-2.5 rounded-lg text-sm font-semibold">
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex-1 bg-indigo-600 text-white py-2.5 rounded-lg text-sm font-bold disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save to Database'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---- PMJAY Claims list (Admission Desk ma dekhase) ----
export function PmjayClaimsList({ patients, onOpen }) {
  const list = patients.filter((p) => p.isPmjay);
  if (list.length === 0) return null;
  const counts = CLAIM_STATUSES.map((s) => ({ s, n: list.filter((p) => (p.pmjayClaimStatus || CLAIM_STATUSES[0]) === s).length }));
  return (
    <div className="bg-white rounded-xl border-2 border-amber-200 shadow-sm p-4 space-y-3">
      <h3 className="text-sm font-bold text-amber-800 uppercase tracking-wider">PMJAY / MA Claims ({list.length})</h3>
      <div className="flex flex-wrap gap-2">
        {counts.map((c) => (
          <span key={c.s} className={`text-[11px] font-bold px-2.5 py-1 rounded-full border ${statusClass(c.s)}`}>
            {c.s}: {c.n}
          </span>
        ))}
      </div>
      <ul className="divide-y border rounded-lg">
        {list.map((p) => {
          const st = p.pmjayClaimStatus || CLAIM_STATUSES[0];
          const done = DOCS.filter((d) => (p.pmjayDocs || {})[d.key]).length;
          return (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <div>
                <p className="text-sm font-semibold text-gray-800">
                  {p.name} <span className="text-xs text-gray-500">({p.uhid})</span>
                </p>
                <p className="text-[11px] text-gray-500">
                  {p.pmjayPackageName || 'Package not set'}
                  {p.pmjayApprovedAmount ? ` • ₹${p.pmjayApprovedAmount}` : ''} • Docs {done}/{DOCS.length}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className={`text-[10px] font-bold px-2 py-1 rounded-full border ${statusClass(st)}`}>{st}</span>
                <button onClick={() => onOpen(p.id)} className="text-xs font-bold text-indigo-600 hover:text-indigo-800">
                  Open Claim
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
