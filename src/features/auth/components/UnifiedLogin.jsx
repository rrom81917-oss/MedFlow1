// features/auth/components/UnifiedLogin.jsx
// Two-step login.
//   Step 1  (default)   Hospital ID only + "Are you THO / CDHO / RDD?" link
//   Step 2  (staff)     Facility Staff & Role Login for the verified hospital (User ID + Password),
//                       with "First-Time User? Set Your Password" (activate with Temporary User ID + PIN -> permanent User ID + password)
//   Supervisory         THO / CDHO / RDD: User ID + Password
// All credential checks run in the database (verify_user_login / activate_user_with_pin); the browser never sees password hashes.
import { useState } from 'react';
import { resolveHospitalByCode, fetchLoginSettings } from '../../../services/supabase/staffAuthRepo';
import { verifyUserLogin, activateUserWithPin } from '../../../services/supabase/appUsersRepo';
import { setDbSession } from '../../../lib/supabaseClient';
import { useUserIdAvailability, USER_ID_TAKEN_MSG } from '../../../shared/hooks/useUserIdAvailability';

// app_users.role_key -> shell role (+ nursing dept / ward / lab pick)
const roleFromKey = (key, labs) => {
  if (key.startsWith('nursing_dept:')) return { role: 'nursing', nursingDept: key.slice(13) };
  if (key.startsWith('ipd_ward:')) return { role: 'ipd_ward', ward: key.slice(9) };
  if (key.startsWith('lab:')) {
    const lab = key.slice(4);
    return { role: 'lab', lab, labCategory: (labs || []).find((l) => l.name === lab)?.category || 'All' };
  }
  if (key === 'lab') return { role: 'lab', lab: 'Lab Billing', labCategory: 'Billing' };
  return { role: key };
};

const inputCls = 'w-full border rounded-lg p-2.5 text-sm mt-1';
const lockedCls = `${inputCls} bg-gray-100 text-gray-600`;
const labelCls = 'text-xs font-semibold text-gray-700 uppercase';
const linkCls = 'block w-full text-xs font-semibold text-indigo-600 hover:underline';
const EMPTY = { code: '', userId: '', password: '', tempUserId: '', pin: '', permUserId: '', newPw: '', newPw2: '' };

// initialHospital: { id, name, code } - open straight at Step 2 (used after "Switch Role").
export function UnifiedLogin({ roleTabs, initialHospital = null, onStaff, onAuthority, onChangeHospital }) {
  const [mode, setMode] = useState(initialHospital ? 'staff' : 'hospital'); // hospital | staff | setpw | authority
  const [hospital, setHospital] = useState(initialHospital);
  const [f, setF] = useState(EMPTY);
  const [permTouched, setPermTouched] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);

  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
  const go = (m) => {
    setMode(m);
    setErr('');
    setOk('');
  };

  const sameAsTemp = !!f.tempUserId.trim() && f.permUserId.trim().toLowerCase() === f.tempUserId.trim().toLowerCase();
  const idState = useUserIdAvailability(mode === 'setpw' ? f.permUserId : '', { skip: sameAsTemp });

  // ---- Step 1 ----
  const continueWithHospital = async () => {
    const code = f.code.trim();
    if (!code) {
      setErr('Please enter the Hospital ID.');
      return;
    }
    const hosp = await resolveHospitalByCode(code);
    if (!hosp) {
      setErr('Hospital ID not found. Please check and try again.');
      return;
    }
    setHospital({ id: hosp.id, name: hosp.name, code: hosp.code || code });
    setF((p) => ({ ...p, userId: '', password: '' }));
    go('staff');
  };

  // ---- Step 2: staff / facility admin login ----
  const staffLogin = async () => {
    const uid = f.userId.trim();
    if (!uid || !f.password) {
      setErr('Please enter User ID and Password.');
      return;
    }
    const res = await verifyUserLogin({ facilityId: String(hospital.id), userId: uid, password: f.password });
    if (!res.ok) {
      setErr(res.message || 'Login failed. Please try again.');
      return;
    }
    setDbSession(res);   // JWT (hospital_id + role) for Row Level Security
    const u = res.user;
    const key = u.role_key || (u.role === 'FACILITY_ADMIN' ? 'admin' : '');
    let labs = [];
    if (key.startsWith('lab:')) {
      const { data: s } = await fetchLoginSettings(hospital.id);
      labs = s?.labs || [];
    }
    const r = roleFromKey(key, labs);
    if (!roleTabs[r.role]) {
      setErr('This user has no valid desk assigned. Please ask your admin.');
      return;
    }
    onStaff({
      hospitalId: hospital.id,
      hospitalName: hospital.name,
      hospitalCode: hospital.code,
      ...r,
      doctorName: u.role === 'DOCTOR' ? u.name : null,
      userName: u.name || u.user_id,
      userId: u.user_id,
      userDbId: u.id,
      appRole: u.role,
      token: res.token,
    });
  };

  // ---- Step 2: first-time activation ----
  const setPassword = async () => {
    const tempId = f.tempUserId.trim();
    const permId = f.permUserId.trim() || tempId;
    if (!tempId || !f.pin.trim()) {
      setErr('Please enter the Temporary User ID and Temporary PIN.');
      return;
    }
    if (idState.status !== 'available') {
      setErr(idState.status === 'taken' ? USER_ID_TAKEN_MSG : idState.message || 'Please enter a valid Permanent User ID.');
      return;
    }
    if (f.newPw.length < 8) {
      setErr('Password must be at least 8 characters.');
      return;
    }
    if (f.newPw !== f.newPw2) {
      setErr('Passwords do not match.');
      return;
    }
    const res = await activateUserWithPin({
      facilityId: String(hospital.id), tempUserId: tempId, tempPin: f.pin.trim(), newUserId: permId, password: f.newPw,
    });
    if (!res.ok) {
      setErr(res.error === 'USER_ID_TAKEN' ? USER_ID_TAKEN_MSG : res.message || 'Could not set the password.');
      return;
    }
    setF((p) => ({ ...EMPTY, code: p.code, userId: res.user_id }));
    setPermTouched(false);
    go('staff');
    setOk('Password set! Please log in with your User ID and new password.');
  };

  // ---- Supervisory (THO / CDHO / RDD) ----
  const authorityLogin = async () => {
    const uid = f.userId.trim();
    if (!uid || !f.password) {
      setErr('Please enter User ID and Password.');
      return;
    }
    const res = await verifyUserLogin({ facilityId: null, userId: uid, password: f.password });
    if (!res.ok) {
      setErr(res.message || 'Login failed. Please try again.');
      return;
    }
    setDbSession(res);
    const u = res.user;
    onAuthority({ id: u.id, name: u.name, role: u.role, userId: u.user_id, taluka: u.taluka, district: u.district, region: u.region, token: res.token });
  };

  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    setOk('');
    setBusy(true);
    try {
      if (mode === 'hospital') await continueWithHospital();
      else if (mode === 'staff') await staffLogin();
      else if (mode === 'setpw') await setPassword();
      else await authorityLogin();
    } catch (ex) {
      console.error(ex);
      setErr(ex.message || 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const changeHospital = () => {
    setHospital(null);
    setF(EMPTY);
    go('hospital');
    if (onChangeHospital) onChangeHospital();
  };

  const subtitle =
    mode === 'hospital' ? 'Hospital login'
    : mode === 'staff' ? 'Facility Staff & Role Login'
    : mode === 'setpw' ? 'First-time user: set your password'
    : 'Supervisory Login (THO / CDHO / RDD)';
  const submitLabel = mode === 'hospital' ? 'Continue' : mode === 'setpw' ? 'Set Password' : 'Login';
  const blocked = mode === 'setpw' && (idState.status === 'taken' || idState.status === 'checking' || idState.status === 'invalid');

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-100 font-sans p-4">
      <form onSubmit={submit} className="bg-white p-8 rounded-xl shadow-md w-full max-w-sm space-y-4">
        <div className="text-center mb-2">
          <h2 className="text-xl font-bold text-gray-800">MedFlow AI</h2>
          <p className="text-sm text-gray-500">{subtitle}</p>
          {(mode === 'staff' || mode === 'setpw') && hospital?.name && <p className="text-xs text-gray-400 mt-0.5">{hospital.name}</p>}
        </div>

        {/* locked Hospital ID / Code (Step 2) */}
        {(mode === 'staff' || mode === 'setpw') && (
          <div>
            <label className={labelCls}>{mode === 'setpw' ? 'Hospital Code / ID' : 'Hospital ID / Code'}</label>
            <input type="text" readOnly value={hospital?.code || ''} className={lockedCls} aria-label="Hospital ID (locked)" />
            {mode === 'staff' && (
              <button type="button" onClick={changeHospital} className="mt-1 text-xs font-semibold text-indigo-600 hover:underline">
                ← Change Hospital ID
              </button>
            )}
          </div>
        )}

        {/* Step 1 */}
        {mode === 'hospital' && (
          <div>
            <label className={labelCls}>Hospital ID</label>
            <input type="text" autoFocus aria-label="Hospital ID" value={f.code} onChange={set('code')} placeholder="Enter Hospital ID" className={inputCls} />
          </div>
        )}

        {/* Step 2 login / supervisory login */}
        {(mode === 'staff' || mode === 'authority') && (
          <>
            <div>
              <label className={labelCls}>User ID</label>
              <input type="text" aria-label="User ID" autoFocus={mode === 'authority'} autoComplete="username" value={f.userId} onChange={set('userId')} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Password</label>
              <input type="password" aria-label="Password" autoComplete="current-password" value={f.password} onChange={set('password')} className={inputCls} />
            </div>
          </>
        )}

        {/* Step 2 activation */}
        {mode === 'setpw' && (
          <>
            <div>
              <label className={labelCls}>Temporary User ID</label>
              <input
                type="text"
                aria-label="Temporary User ID"
                autoFocus
                value={f.tempUserId}
                onChange={(e) => {
                  const v = e.target.value;
                  setF((p) => ({ ...p, tempUserId: v, permUserId: permTouched ? p.permUserId : v }));
                }}
                placeholder="As given by RDD / THO / Facility Admin"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Temporary PIN (Admin e aapelo)</label>
              <input type="text" aria-label="Temporary PIN" inputMode="numeric" value={f.pin} onChange={set('pin')} placeholder="6-digit PIN" className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Permanent Unique User ID</label>
              <input
                type="text"
                aria-label="Permanent Unique User ID"
                value={f.permUserId}
                onChange={(e) => {
                  setPermTouched(true);
                  set('permUserId')(e);
                }}
                className={inputCls}
              />
              {idState.status === 'taken' && <p className="text-xs text-red-600 mt-1">{idState.message}</p>}
              {idState.status === 'invalid' && <p className="text-xs text-red-600 mt-1">{idState.message}</p>}
              {idState.status === 'error' && <p className="text-xs text-orange-600 mt-1">{idState.message}</p>}
              {idState.status === 'checking' && <p className="text-xs text-gray-400 mt-1">{idState.message}</p>}
              {idState.status === 'available' && f.permUserId.trim() && !sameAsTemp && <p className="text-xs text-green-700 mt-1">✓ {idState.message}</p>}
              <p className="text-[11px] text-gray-400 mt-1">Pre-filled with your Temporary User ID. You may change it; it must be unique across MedFlow AI.</p>
            </div>
            <div>
              <label className={labelCls}>New Password</label>
              <input type="password" aria-label="New Password" autoComplete="new-password" value={f.newPw} onChange={set('newPw')} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Confirm Password</label>
              <input type="password" aria-label="Confirm Password" autoComplete="new-password" value={f.newPw2} onChange={set('newPw2')} className={inputCls} />
            </div>
          </>
        )}

        {err && <p className="text-sm text-red-600">{err}</p>}
        {ok && <p className="text-sm text-green-700 font-medium">{ok}</p>}

        <button type="submit" disabled={busy || blocked} className="w-full bg-indigo-600 text-white py-2.5 rounded-lg font-semibold disabled:opacity-50">
          {busy ? 'Please wait...' : submitLabel}
        </button>

        <div className="text-center space-y-1.5 pt-1">
          {mode === 'hospital' && (
            <button type="button" onClick={() => go('authority')} className={linkCls}>
              Are you THO / CDHO / RDD?
            </button>
          )}
          {mode === 'staff' && (
            <button type="button" onClick={() => go('setpw')} className={linkCls}>
              First-Time User? Set Your Password
            </button>
          )}
          {mode === 'setpw' && (
            <button type="button" onClick={() => go('staff')} className={linkCls}>
              ← Back to Staff Login
            </button>
          )}
          {mode === 'authority' && (
            <button
              type="button"
              onClick={() => {
                setF((p) => ({ ...p, userId: '', password: '' }));
                go('hospital');
              }}
              className={linkCls}
            >
              ← Back to Hospital Login
            </button>
          )}
        </div>
        <p className="text-xs text-gray-400 text-center">Powered by Dr Ramesh Chaudhary Hospital AI Software.</p>
      </form>
    </div>
  );
}
