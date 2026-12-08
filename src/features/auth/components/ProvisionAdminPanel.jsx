// features/auth/components/ProvisionAdminPanel.jsx
// RDD: "Create CHC Admin Credentials" (CHC / SDH / Civil in the region).  THO: "Create PHC Admin Credentials" (PHC in the taluka).
// Pick a facility, enter a globally unique Temporary User ID (live check), the database generates the 6-digit PIN and we show a Copy / Share slip.
// Who may issue what is enforced in the database (issue_temp_credentials); this panel only hides what the role cannot do.
import { useState, useEffect, useCallback } from 'react';
import { issueTempCredentials, listManagedUsers, resetTempPin } from '../../../services/supabase/appUsersRepo';
import { useUserIdAvailability, USER_ID_TAKEN_MSG } from '../../../shared/hooks/useUserIdAvailability';
import { CredentialSlip } from '../../../shared/ui';

const suggestId = (fac) => (fac?.hospital_code ? `admin-${String(fac.hospital_code).toLowerCase()}` : '');

export function ProvisionAdminPanel({ authority, facilities, preselectId, onSessionExpired }) {
  const [facilityId, setFacilityId] = useState(preselectId || '');
  const [userId, setUserId] = useState('');
  const [touched, setTouched] = useState(false);
  const [name, setName] = useState('');
  const [users, setUsers] = useState([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [slip, setSlip] = useState(null);
  const idState = useUserIdAvailability(userId);
  const kind = authority.role === 'THO' ? 'PHC' : 'CHC';

  const handleFail = useCallback(
    (res) => {
      if (res.error === 'SESSION_EXPIRED') {
        onSessionExpired?.();
        return;
      }
      setErr(res.error === 'USER_ID_TAKEN' ? USER_ID_TAKEN_MSG : res.message || 'Something went wrong.');
    },
    [onSessionExpired]
  );

  const load = useCallback(async () => {
    const res = await listManagedUsers(authority.token);
    if (!res.ok) return handleFail(res);
    setUsers(res.users || []);
  }, [authority.token, handleFail]);
  useEffect(() => {
    load();
  }, [load]);

  const pick = (id) => {
    setFacilityId(id);
    if (!touched) setUserId(suggestId(facilities.find((x) => String(x.hospital_id) === id)));
  };
  useEffect(() => {
    if (preselectId) pick(String(preselectId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preselectId]);

  const fac = facilities.find((x) => String(x.hospital_id) === facilityId);
  const adminsHere = users.filter((u) => u.facility_id === facilityId);

  const issue = async () => {
    setErr('');
    if (!fac) {
      setErr(`Please select a ${kind} facility.`);
      return;
    }
    if (idState.status !== 'available') {
      setErr(idState.status === 'taken' ? USER_ID_TAKEN_MSG : idState.message || 'Enter a valid Temporary User ID.');
      return;
    }
    setBusy(true);
    const res = await issueTempCredentials({
      token: authority.token, tempUserId: userId.trim(), role: 'FACILITY_ADMIN', facilityId, name: name.trim() || null,
    });
    setBusy(false);
    if (!res.ok) return handleFail(res);
    setSlip({ facilityName: res.facility_name, hospitalCode: res.hospital_code, userId: res.user_id, pin: res.temp_pin, roleLabel: `${fac.facility_type} Admin` });
    setUserId('');
    setTouched(false);
    setName('');
    load();
  };

  const reset = async (u) => {
    if (!window.confirm(`Reset PIN for ${u.user_id}? The old password will stop working.`)) return;
    setErr('');
    const res = await resetTempPin(authority.token, u.id);
    if (!res.ok) return handleFail(res);
    setSlip({ facilityName: res.facility_name, hospitalCode: res.hospital_code, userId: res.user_id, pin: res.temp_pin, roleLabel: `${u.facility_name || ''} Admin`.trim() });
    load();
  };

  const cls = 'w-full border rounded-lg px-3 py-2 text-sm mt-1';
  return (
    <div className="space-y-5">
      <div className="bg-white rounded-xl border shadow-sm p-5 space-y-3 max-w-2xl">
        <h2 className="text-base font-bold text-gray-900">Create {kind} Admin Credentials</h2>
        <p className="text-xs text-gray-500">
          {authority.role === 'RDD'
            ? 'For CHC / SDH / Civil hospitals in your region. The admin activates the account from "First-Time User? Set Your Password".'
            : 'For PHCs in your taluka. The admin activates the account from "First-Time User? Set Your Password".'}
        </p>
        <div>
          <label className="text-xs font-bold text-gray-500 uppercase">Facility</label>
          <select className={`${cls} bg-white`} value={facilityId} onChange={(e) => pick(e.target.value)}>
            <option value="">Select {kind} facility...</option>
            {facilities.map((x) => (
              <option key={x.hospital_id} value={String(x.hospital_id)}>
                {x.name} ({x.hospital_code})
              </option>
            ))}
          </select>
          {facilities.length === 0 && <p className="text-[11px] text-orange-600 mt-1">No {kind} facility found in your jurisdiction.</p>}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-bold text-gray-500 uppercase">Temporary User ID (globally unique)</label>
            <input
              className={cls}
              value={userId}
              onChange={(e) => {
                setTouched(true);
                setUserId(e.target.value);
              }}
              placeholder="e.g., admin-chc-dhu-01"
            />
            {(idState.status === 'taken' || idState.status === 'invalid') && <p className="text-xs text-red-600 mt-1">{idState.message}</p>}
            {idState.status === 'error' && <p className="text-xs text-orange-600 mt-1">{idState.message}</p>}
            {idState.status === 'checking' && <p className="text-xs text-gray-400 mt-1">{idState.message}</p>}
            {idState.status === 'available' && <p className="text-xs text-green-700 mt-1">✓ {idState.message}</p>}
          </div>
          <div>
            <label className="text-xs font-bold text-gray-500 uppercase">Admin Name (optional)</label>
            <input className={cls} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g., Dr. Patel" />
          </div>
        </div>
        <p className="text-[11px] text-gray-400">A 6-digit Temporary PIN is generated automatically when you click the button.</p>
        {err && <p className="text-sm text-red-600">{err}</p>}
        <button
          onClick={issue}
          disabled={busy || !fac || idState.status !== 'available'}
          className="bg-indigo-600 text-white rounded-lg px-4 py-2.5 text-sm font-bold disabled:opacity-50"
        >
          {busy ? 'Creating...' : 'Generate Temporary PIN'}
        </button>
      </div>

      <div className="bg-white rounded-xl border shadow-sm overflow-x-auto">
        <p className="px-4 pt-3 text-xs font-bold text-gray-500 uppercase">{kind} admin accounts you issued {fac ? `(selected: ${fac.hospital_code}: ${adminsHere.length})` : ''}</p>
        <table className="w-full text-left text-sm min-w-[600px]">
          <thead>
            <tr className="border-b text-[11px] font-bold text-gray-500 uppercase">
              <th className="p-3">Facility</th>
              <th className="p-3">User ID</th>
              <th className="p-3">Status</th>
              <th className="p-3"></th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {users.length === 0 ? (
              <tr><td colSpan={4} className="p-6 text-center text-gray-400">No admin accounts yet.</td></tr>
            ) : (
              users.map((u) => (
                <tr key={u.id} className={u.facility_id === facilityId ? 'bg-indigo-50/40' : ''}>
                  <td className="p-3">
                    <span className="font-semibold text-gray-900">{u.facility_name}</span>{' '}
                    <span className="text-xs text-blue-600">{u.hospital_code}</span>
                  </td>
                  <td className="p-3 text-gray-700">{u.user_id}</td>
                  <td className="p-3">
                    {!u.is_active ? (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-gray-200 text-gray-600">Disabled</span>
                    ) : u.is_activated ? (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-green-100 text-green-700">Activated ✓</span>
                    ) : (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-yellow-100 text-yellow-800">PIN pending</span>
                    )}
                  </td>
                  <td className="p-3 text-right">
                    <button onClick={() => reset(u)} className="text-[11px] font-semibold text-indigo-600 hover:underline whitespace-nowrap">Reset PIN</button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {slip && <CredentialSlip slip={slip} onClose={() => setSlip(null)} />}
    </div>
  );
}
