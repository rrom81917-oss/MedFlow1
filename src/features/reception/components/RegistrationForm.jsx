// features/reception/components/RegistrationForm.jsx
// One form for "New Regi" and "Follow up" (follow-up = same form, auto-filled, identity locked).
import { useReception } from '../state/ReceptionProvider';
import { VoiceField } from '../../../shared/ui';
import { abhaDigits, fmtAbha } from '../hooks/useDeskActions';

const inputCls =
  'w-full border border-gray-300 rounded-lg px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all';
const lockedCls = 'bg-gray-100 text-gray-500 cursor-not-allowed';
const labelCls = 'block text-xs font-semibold text-gray-700 mb-1.5 uppercase tracking-wide';

export function RegistrationForm({ value, onChange, mode, onSubmit, submitting, submitLabel, followUp = false }) {
  const { activeDepartmentNames, getDoctorListForDept, getConsultFee, resolveDutyDoctor } = useReception();
  const emergency = mode === 'emergency';
  const visitType = emergency ? 'Emergency' : 'OPD';
  const set = (patch) => onChange({ ...value, ...patch });

  const doctors = getDoctorListForDept(value.department).filter((d) => d.name);
  const dutyDoctor = resolveDutyDoctor(value.department, visitType).doctorName || '';
  const info = getConsultFee(value.department, value.doctor || dutyDoctor, visitType, followUp);
  const suggestedFee = info && info.fee !== undefined && info.fee !== '' ? String(info.fee) : '';
  const fee = value.feeTouched ? value.fee : suggestedFee;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(value, fee);
      }}
      className="space-y-4"
    >
      {/* identity */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4">
        <div className="md:col-span-1">
          <label className={labelCls}>Full Name</label>
          <input
            type="text" required disabled={followUp} value={value.name}
            onChange={(e) => set({ name: e.target.value })} placeholder="e.g., Rajesh Sharma"
            className={`${inputCls} ${followUp ? lockedCls : ''}`}
          />
        </div>
        <div>
          <label className={labelCls}>Age</label>
          <input
            type="number" required disabled={followUp} value={value.age}
            onChange={(e) => set({ age: e.target.value })} placeholder="Years"
            className={`${inputCls} ${followUp ? lockedCls : ''}`}
          />
        </div>
        <div>
          <label className={labelCls}>Gender</label>
          <select
            value={value.gender} disabled={followUp} onChange={(e) => set({ gender: e.target.value })}
            className={`${inputCls} bg-white ${followUp ? lockedCls : ''}`}
          >
            <option value="male">Male</option>
            <option value="female">Female</option>
            <option value="other">Other</option>
          </select>
        </div>
      </div>
      {followUp && <p className="text-[11px] text-gray-400 -mt-2">Name / Age / Gender badalva hoy to Dashboard mathi edit karo.</p>}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
        <div>
          <label className={labelCls}>Mobile</label>
          <input
            type="tel" value={value.contact} onChange={(e) => set({ contact: e.target.value })}
            placeholder="10-digit mobile" className={inputCls}
          />
        </div>
        <div>
          <label className={labelCls}>ABHA ID (optional)</label>
          <input
            type="text" inputMode="numeric" value={fmtAbha(value.abha)}
            onChange={(e) => set({ abha: abhaDigits(e.target.value) })} placeholder="14-digit ABHA number" className={inputCls}
          />
        </div>
      </div>

      <div>
        <label className={labelCls}>Occupation</label>
        <VoiceField
          as="textarea" required={!followUp} value={value.occupation} onChange={(e) => set({ occupation: e.target.value })}
          placeholder="Brief occupation..." rows="2" className={`${inputCls} resize-none`}
        />
      </div>

      <div>
        <label className={labelCls}>Address</label>
        <input
          type="text" value={value.address} onChange={(e) => set({ address: e.target.value })}
          placeholder="e.g., Village, Taluka, District" className={inputCls}
        />
      </div>

      {/* visit fields (Triage Tag removed from Reception UI) */}
      <div className={`rounded-xl border p-3 sm:p-4 space-y-4 ${emergency ? 'bg-red-50/60 border-red-200' : 'bg-blue-50/40 border-blue-100'}`}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
          <div>
            <label className={labelCls}>Department</label>
            <select
              value={value.department}
              onChange={(e) => set({ department: e.target.value, doctor: '', feeTouched: false, fee: '' })}
              className={`${inputCls} bg-white`}
            >
              {(activeDepartmentNames.includes(value.department) ? activeDepartmentNames : [value.department, ...activeDepartmentNames]).map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>Assigned Doctor / Unit</label>
            <select
              value={value.doctor} onChange={(e) => set({ doctor: e.target.value, feeTouched: false, fee: '' })}
              className={`${inputCls} bg-white`}
            >
              <option value="">Auto — duty doctor{dutyDoctor ? ` (${dutyDoctor})` : ''}</option>
              {doctors.map((d) => (
                <option key={d.name} value={d.name}>{d.name}</option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className={labelCls}>Consult Fee (₹) — {visitType}{followUp ? ' follow-up' : ''}</label>
          <input
            type="number" min="0" value={fee}
            onChange={(e) => set({ fee: e.target.value, feeTouched: true })}
            placeholder={suggestedFee ? '' : 'Fee not set in Settings'} className={`${inputCls} bg-white font-bold text-emerald-700`}
          />
        </div>
      </div>

      {/* optional extras kept from the old form */}
      <details className="rounded-lg border border-gray-200 bg-white">
        <summary className="cursor-pointer px-3 py-2 text-xs font-semibold text-gray-600">More details (Insurance, Email, WhatsApp, PMJAY)</summary>
        <div className="p-3 space-y-3 border-t">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text" value={value.insuranceId} onChange={(e) => set({ insuranceId: e.target.value })}
              placeholder="Policy / Insurance ID" className={inputCls}
            />
            <input
              type="email" value={value.email} onChange={(e) => set({ email: e.target.value })}
              placeholder="patient@email.com" className={inputCls}
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
            <input type="checkbox" checked={value.whatsapp} onChange={(e) => set({ whatsapp: e.target.checked })} className="w-4 h-4" />
            WhatsApp this number
          </label>
          <div className="border border-amber-200 bg-amber-50 rounded-lg p-3 space-y-2">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={value.pmjay} onChange={(e) => set({ pmjay: e.target.checked })} className="w-4 h-4" />
              <span className="text-sm font-semibold text-amber-900">PMJAY / Ayushman Beneficiary</span>
            </label>
            {value.pmjay && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text" value={value.pmjayCard} onChange={(e) => set({ pmjayCard: e.target.value })}
                  placeholder="ABHA / PMJAY Card No." className="border rounded-lg px-3 py-2 text-sm bg-white"
                />
                <input
                  type="text" value={value.pmjayFamily} onChange={(e) => set({ pmjayFamily: e.target.value })}
                  placeholder="Ration Card / Family ID" className="border rounded-lg px-3 py-2 text-sm bg-white"
                />
              </div>
            )}
          </div>
        </div>
      </details>

      <button
        type="submit" disabled={submitting}
        className={`w-full text-white px-4 py-3 rounded-lg text-sm font-bold shadow-sm disabled:opacity-50 disabled:cursor-not-allowed ${
          emergency ? 'bg-red-600 hover:bg-red-700' : 'bg-blue-600 hover:bg-blue-700'
        }`}
      >
        {submitting ? 'Saving...' : submitLabel}
      </button>
    </form>
  );
}
