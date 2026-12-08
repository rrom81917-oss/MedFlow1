// shared/ui/ReferralAndPriority.jsx
// Small shared widgets: referral-hospital search picker, Routine/Urgent toggle, OPD/IPD + ward + bed + priority badges.
import { useState } from 'react';
import { Check } from 'lucide-react';

export const REFERRAL_HOSPITALS = [
  'SDH Tharad',
  'General Hospital Palanpur',
  'Civil Hospital Ahmedabad',
  'GMERS Dharpur',
];

export function HospitalReferralPicker({ value, onChange }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const term = q.trim().toLowerCase();
  const filtered = REFERRAL_HOSPITALS.filter((h) => h.toLowerCase().includes(term));
  const exact = REFERRAL_HOSPITALS.some((h) => h.toLowerCase() === term);
  return (
    <div>
      <label className="block text-[11px] font-bold text-amber-700 uppercase mb-1">Refer to Hospital (search & select)</label>
      <input
        type="text"
        value={q}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        placeholder="Search hospital..."
        className="w-full border rounded-lg px-3 py-2 text-sm bg-white"
      />
      {open && (
        <div className="max-h-40 overflow-y-auto border rounded-lg bg-white divide-y mt-1">
          {filtered.map((h) => (
            <button
              type="button"
              key={h}
              onClick={() => {
                onChange(h);
                setQ('');
                setOpen(false);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 text-left text-sm hover:bg-indigo-50"
            >
              <span
                className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${value === h ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-gray-300'}`}
              >
                {value === h && <Check size={12} />}
              </span>
              {h}
            </button>
          ))}
          {term && !exact && (
            <button
              type="button"
              onClick={() => {
                onChange(q.trim());
                setQ('');
                setOpen(false);
              }}
              className="w-full text-left px-3 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-50"
            >
              + Other hospital: "{q.trim()}"
            </button>
          )}
        </div>
      )}
      {value && (
        <p className="mt-1 text-sm font-semibold text-indigo-700">
          Selected: {value}{' '}
          <button type="button" onClick={() => onChange('')} className="text-xs text-red-500 ml-2">
            clear
          </button>
        </p>
      )}
    </div>
  );
}

export function PriorityToggle({ value, onChange }) {
  return (
    <span className="inline-flex items-center gap-1 align-middle">
      {['Routine', 'Urgent'].map((opt) => (
        <button
          key={opt}
          type="button"
          onClick={() => onChange(opt)}
          className={`text-[11px] font-bold px-2.5 py-1 rounded-full border ${
            value === opt
              ? opt === 'Urgent'
                ? 'bg-red-600 text-white border-red-600'
                : 'bg-green-600 text-white border-green-600'
              : opt === 'Urgent'
                ? 'bg-white text-red-600 border-red-300'
                : 'bg-white text-gray-500 border-gray-300'
          }`}
        >
          {opt === 'Urgent' ? '🔴 ' : ''}
          {opt}
        </button>
      ))}
      {!value && <span className="text-[10px] text-red-500 font-semibold">* required</span>}
    </span>
  );
}

// OPD / "IPD • Ward - Bed N" badge (+ Urgent / Routine badge when a priority is passed).
export function QueueBadges({ p, priority = null }) {
  const isIpd = p.status === 'IPD' || !!p.admittedAt;
  const place = isIpd ? `IPD${p.ward ? ` • ${p.ward}` : ''}${p.bedNo ? ` - Bed ${p.bedNo}` : ''}` : 'OPD';
  return (
    <>
      <span
        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${isIpd ? 'bg-red-100 text-red-700 border-red-200' : 'bg-blue-100 text-blue-700 border-blue-200'}`}
      >
        {place}
      </span>
      {priority === 'Urgent' && (
        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-600 text-white animate-pulse">🔴 URGENT</span>
      )}
      {priority === 'Routine' && (
        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 border border-gray-200">Routine</span>
      )}
    </>
  );
}
