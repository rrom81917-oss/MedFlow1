// features/settings/components/StaffPinManager.jsx - "Manage Staff" (CHC / PHC Admin).
// Issue a Temporary User ID + 6-digit PIN for staff of THIS facility (Doctor, Reception, Nursing, General Ward, Lab, Pharmacy, Emergency),
// "Reset PIN" when a staff member forgets the password, disable / enable / delete. Staff then open
// Hospital ID -> Continue -> "First-Time User? Set Your Password" to choose their permanent User ID and password.
// Authority (facility admin of this facility only) and global User ID uniqueness are enforced in the database.
import { useState, useEffect, useCallback } from 'react';
import { issueTempCredentials, listManagedUsers, resetTempPin, manageUserStatus } from '../../../services/supabase/appUsersRepo';
import { useUserIdAvailability, USER_ID_TAKEN_MSG } from '../../../shared/hooks/useUserIdAvailability';
import { CredentialSlip } from '../../../shared/ui';

const RECEPTION_DESKS = [
  { value: 'reception_opd', label: 'OPD' },
  { value: 'reception_admission', label: 'Admission Desk' },
  { value: 'reception_dashboard', label: 'Dashboard' },
  { value: 'reception_billing', label: 'Billing' },
];

// roleKey(): desk key stored in app_users.role_key. choices(): second dropdown (desk / department / ward / lab), if the role needs one.
const buildRoles = (o) => [
  { id: 'DOCTOR', label: 'Doctor', role: 'DOCTOR', roleKey: () => 'doctor' },
  { id: 'RECEPTION', label: 'Reception', role: 'RECEPTION', pickLabel: 'Desk', choices: RECEPTION_DESKS.map((d) => ({ value: d.value, label: d.label })), roleKey: (v) => v },
  {
    id: 'NURSING_OPD', label: 'Nursing — OPD Department', role: 'NURSING', pickLabel: 'Department',
    choices: ['Emergency', ...(o.departments || [])].map((d) => ({ value: `nursing_dept:${d}`, label: d })), roleKey: (v) => v,
  },
  {
    id: 'WARD', label: 'General Ward (IPD Nursing)', role: 'NURSING', pickLabel: 'Ward',
    choices: (o.wards || []).map((w) => ({ value: `ipd_ward:${w}`, label: w })), roleKey: (v) => v,
  },
  {
    id: 'LAB', label: 'Laboratory', role: 'LAB', pickLabel: 'Lab / Counter',
    choices: ['Lab Billing', ...(o.labs || [])].map((l) => ({ value: `lab:${l}`, label: l })), roleKey: (v) => v,
  },
  { id: 'PHARMACY', label: 'Pharmacy', role: 'PHARMACY', roleKey: () => 'pharmacy' },
  { id: 'EMERGENCY', label: 'Emergency Desk', role: 'EMERGENCY', roleKey: () => 'reception_emergency' },
];

const describe = (u) => {
  const k = u.role_key || '';
  if (u.role === 'DOCTOR') return 'Doctor';
  if (u.role === 'PHARMACY') return 'Pharmacy';
  if (u.role === 'EMERGENCY') return 'Emergency Desk';
  if (u.role === 'RECEPTION') return `Reception — ${RECEPTION_DESKS.find((d) => d.value === k)?.label || k}`;
  if (u.role === 'LAB') return `Lab — ${k.replace(/^lab:?/, '') || 'Lab Billing'}`;
  if (k.startsWith('ipd_ward:')) return `General Ward — ${k.slice(9)}`;
  if (k.startsWith('nursing_dept:')) return `Nursing — ${k.slice(13)}`;
  return u.role;
};

export function StaffPinManager({ token, facilityId, options = {} }) {
  const roles = buildRoles(options);
  const [list, setList] = useState([]);
  const [roleId, setRoleId] = useState('');
  const [pick, setPick] = useState('');
  const [name, setName] = useState('');
  const [userId, setUserId] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [slip, setSlip] = useState(null);
  const idState = useUserIdAvailability(userId);
  const def = roles.find((r) => r.id === roleId);
  const doctors = options.doctors || [];

  const fail = (res) => setErr(res.error === 'USER_ID_TAKEN' ? USER_ID_TAKEN_MSG : res.message || 'Something went wrong.');

  const load = useCallback(async () => {
    if (!token) return;
    const res = await listManagedUsers(token);
    if (res.ok) setList((res.users || []).filter((u) => u.facility_id === String(facilityId)));
    else setErr(res.message || '');
  }, [token, facilityId]);
  useEffect(() => {
    load();
  }, [load]);

  if (!token) {
    return (
      <div className="space-y-1">
        <label className="text-xs font-semibold text-gray-700 uppercase block">Manage Staff</label>
        <p className="text-sm text-orange-700 bg-orange-50 border border-orange-200 rounded-lg p-2">
          Your login session has expired. Please log out and log in again to manage staff.
        </p>
      </div>
    );
  }

  const issue = async () => {
    setErr('');
    if (!def) {
      setErr('Select a role.');
      return;
    }
    if (def.choices && !pick) {
      setErr(def.choices.length ? `Select the ${def.pickLabel}.` : `No ${def.pickLabel} configured yet. Add it in Settings first.`);
      return;
    }
    if (def.id === 'DOCTOR' && !name.trim()) {
      setErr('Select / enter the Doctor name (same as in Departments).');
      return;
    }
    if (idState.status !== 'available') {
      setErr(idState.status === 'taken' ? USER_ID_TAKEN_MSG : idState.message || 'Enter a valid Temporary User ID.');
      return;
    }
    setBusy(true);
    const res = await issueTempCredentials({
      token, tempUserId: userId.trim(), role: def.role, facilityId: String(facilityId), name: name.trim() || null, roleKey: def.roleKey(pick),
    });
    setBusy(false);
    if (!res.ok) return fail(res);
    setSlip({ facilityName: res.facility_name, hospitalCode: res.hospital_code, userId: res.user_id, pin: res.temp_pin, roleLabel: def.label });
    setUserId('');
    setName('');
    setPick('');
    load();
  };

  const reset = async (u) => {
    if (!window.confirm(`Reset PIN for ${u.user_id}? The old password will stop working.`)) return;
    setErr('');
    const res = await resetTempPin(token, u.id);
    if (!res.ok) return fail(res);
    setSlip({ facilityName: res.facility_name, hospitalCode: res.hospital_code, userId: res.user_id, pin: res.temp_pin, roleLabel: describe(u) });
    load();
  };

  const act = async (u, action) => {
    if (action === 'delete' && !window.confirm(`Delete ${u.user_id}?`)) return;
    setErr('');
    const res = await manageUserStatus(token, u.id, action);
    if (!res.ok) return fail(res);
    load();
  };

  const cls = 'w-full border rounded-lg px-2 py-1.5 text-sm bg-white';
  return (
    <div className="space-y-3">
      <label className="text-xs font-semibold text-gray-700 uppercase block">Manage Staff (Temporary User ID + PIN → staff set their own password)</label>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <select className={cls} value={roleId} onChange={(e) => { setRoleId(e.target.value); setPick(''); }}>
          <option value="">Select Role...</option>
          {roles.map((r) => (
            <option key={r.id} value={r.id}>{r.label}</option>
          ))}
        </select>
        {def?.choices ? (
          <select className={cls} value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">Select {def.pickLabel}...</option>
            {def.choices.map((c) => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </select>
        ) : (
          <div />
        )}
        {def?.id === 'DOCTOR' && doctors.length > 0 ? (
          <select className={cls} value={name} onChange={(e) => setName(e.target.value)}>
            <option value="">Select Doctor...</option>
            {doctors.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        ) : (
          <input className={cls} placeholder={def?.id === 'DOCTOR' ? 'Doctor name (as in Departments)' : 'Staff name (optional)'} value={name} onChange={(e) => setName(e.target.value)} />
        )}
        <div>
          <input className={cls} placeholder="Temporary User ID (globally unique)" value={userId} onChange={(e) => setUserId(e.target.value)} />
          {(idState.status === 'taken' || idState.status === 'invalid') && <p className="text-xs text-red-600 mt-1">{idState.message}</p>}
          {idState.status === 'error' && <p className="text-xs text-orange-600 mt-1">{idState.message}</p>}
          {idState.status === 'checking' && <p className="text-xs text-gray-400 mt-1">{idState.message}</p>}
          {idState.status === 'available' && <p className="text-xs text-green-700 mt-1">✓ {idState.message}</p>}
        </div>
      </div>
      <button
        type="button"
        onClick={issue}
        disabled={busy || idState.status !== 'available'}
        className="bg-gray-800 text-white rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50"
      >
        {busy ? 'Creating...' : 'Generate 6-digit PIN'}
      </button>
      {err && <p className="text-sm font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg p-2">{err}</p>}

      {list.length === 0 ? (
        <p className="text-[11px] text-gray-400 italic">No staff accounts yet.</p>
      ) : (
        <ul className="divide-y border rounded-lg bg-gray-50 max-h-72 overflow-y-auto">
          {list.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <div>
                <p className={`text-sm font-semibold ${u.is_active ? 'text-gray-800' : 'text-gray-400 line-through'}`}>
                  {u.name} <span className="text-xs text-gray-500">({u.user_id})</span>
                </p>
                <p className="text-[11px] text-gray-500">{describe(u)}</p>
              </div>
              <div className="flex items-center gap-2 text-[11px]">
                {u.is_activated ? (
                  <span className="font-bold px-2 py-0.5 rounded-full bg-green-100 text-green-700">Activated ✓</span>
                ) : (
                  <span className="font-bold px-2 py-0.5 rounded-full bg-yellow-100 text-yellow-800">PIN pending</span>
                )}
                <button type="button" onClick={() => reset(u)} className="font-semibold text-indigo-600">Reset PIN</button>
                <button type="button" onClick={() => act(u, u.is_active ? 'disable' : 'enable')} className="font-semibold text-gray-600">{u.is_active ? 'Disable' : 'Enable'}</button>
                <button type="button" onClick={() => act(u, 'delete')} className="font-semibold text-red-500">Delete</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {slip && <CredentialSlip slip={slip} onClose={() => setSlip(null)} />}
    </div>
  );
}
