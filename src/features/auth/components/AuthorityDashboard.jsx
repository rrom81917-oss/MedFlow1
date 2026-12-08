// features/auth/components/AuthorityDashboard.jsx
// THO / CDHO / RDD dashboard. Oversight (live aggregates for every facility in the jurisdiction) is read-only for all three roles.
//   RDD  : + "Create CHC Admin Credentials" tab (+ create facility)        THO : + "Create PHC Admin Credentials" tab
//   CDHO : strictly read-only - no provisioning tab or button (and the database rejects it as well)
import { useState, useEffect, useCallback } from 'react';
import { listFacilitiesForAuthority, fetchFacilityStats } from '../../../services/supabase/authorityRepo';
import { createFacility } from '../../../services/supabase/appUsersRepo';
import { ProvisionAdminPanel } from './ProvisionAdminPanel';

// What each role can SEE (oversight) ...
const VISIBLE_TYPES = { THO: ['PHC', 'SC'], CDHO: ['PHC', 'CHC', 'SDH', 'CIVIL'], RDD: ['PHC', 'CHC', 'SDH', 'CIVIL'] };
// ... which facility admins it can issue credentials to (CDHO: none) ...
const PROVISION_TYPES = { RDD: ['CHC', 'SDH', 'CIVIL'], THO: ['PHC'] };
const PROVISION_TAB = { RDD: 'Create CHC Admin Credentials', THO: 'Create PHC Admin Credentials' };
// ... and who may register a new facility record.
const CAN_CREATE_FACILITY = { RDD: ['CHC', 'SDH', 'CIVIL', 'PHC'] };

const scopeLabel = (a) =>
  a.role === 'THO'
    ? `Taluka: ${a.taluka || '-'}${a.district ? ', ' + a.district : ''}`
    : a.role === 'CDHO'
      ? `District: ${a.district || '-'}`
      : `Region: ${a.region || '-'}`;

function CreateFacilityModal({ authority, onClose, onCreated, onSessionExpired }) {
  const types = CAN_CREATE_FACILITY[authority.role];
  const [f, setF] = useState({
    name: '',
    type: types[0],
    taluka: '',
    district: '',
    region: authority.region || '',
  });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
  const lockRegion = authority.role === 'RDD' && !!authority.region;

  const submit = async () => {
    const name = f.name.trim(), taluka = f.taluka.trim(), district = f.district.trim(), region = f.region.trim();
    if (!name || !taluka || !district || !region) {
      setErr('Name, Taluka, District ane Region badhu bharo.');
      return;
    }
    setBusy(true);
    setErr('');
    try {
      const res = await createFacility({ token: authority.token, name, type: f.type, taluka, district });
      if (!res.ok) {
        if (res.error === 'SESSION_EXPIRED') onSessionExpired?.();
        throw new Error(res.message || 'Facility could not be created.');
      }
      const hospital = { id: res.hospital_id };

      onCreated({ hospitalId: String(hospital.id), type: f.type });
    } catch (e) {
      console.error(e);
      setErr(e.message || 'Facility banavi shakyo nahi.');
    } finally {
      setBusy(false);
    }
  };

  const cls = 'w-full border rounded-lg px-3 py-2 text-sm mt-1';
  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-3 max-h-[92vh] overflow-y-auto">
        <h3 className="text-lg font-bold text-gray-900">+ Create New Facility</h3>
        <div>
          <label className="text-xs font-bold text-gray-500 uppercase">Facility Name</label>
          <input className={cls} value={f.name} onChange={set('name')} placeholder="e.g., PHC Lakhani" />
        </div>
        <div>
          <label className="text-xs font-bold text-gray-500 uppercase">Type</label>
          <div className="flex gap-2 mt-1">
            {types.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setF((p) => ({ ...p, type: t }))}
                className={`px-3 py-1.5 rounded-lg text-sm font-bold border ${f.type === t ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-gray-600 border-gray-300'}`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-bold text-gray-500 uppercase">Taluka</label>
            <input className={cls} value={f.taluka} onChange={set('taluka')} />
          </div>
          <div>
            <label className="text-xs font-bold text-gray-500 uppercase">District</label>
            <input className={cls} value={f.district} onChange={set('district')} />
          </div>
        </div>
        <div>
          <label className="text-xs font-bold text-gray-500 uppercase">Region (RDD)</label>
          <input className={cls + (lockRegion ? ' bg-gray-100' : '')} value={f.region} onChange={set('region')} readOnly={lockRegion} />
        </div>
        <p className="text-[11px] text-gray-400">Hospital Code is generated automatically. Create the admin credentials from the credentials tab afterwards.</p>
        {err && <p className="text-sm text-red-600">{err}</p>}
        <div className="flex gap-2 pt-1">
          <button onClick={onClose} className="flex-1 border rounded-lg py-2.5 text-sm font-semibold text-gray-600">Cancel</button>
          <button onClick={submit} disabled={busy} className="flex-1 bg-indigo-600 text-white rounded-lg py-2.5 text-sm font-bold disabled:opacity-50">
            {busy ? 'Creating...' : 'Create Facility'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function AuthorityDashboard({ authority, onLogout }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [updatedAt, setUpdatedAt] = useState(null);
  const [typeFilter, setTypeFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [tab, setTab] = useState('overview'); // overview | credentials
  const [preselect, setPreselect] = useState('');
  const canCreateFacility = !!CAN_CREATE_FACILITY[authority.role];
  const provisionTypes = PROVISION_TYPES[authority.role] || []; // CDHO -> [] -> no provisioning UI at all
  const canProvision = provisionTypes.length > 0;

  const load = useCallback(async () => {
    setErr('');
    const { data: fac, error } = await listFacilitiesForAuthority(authority, VISIBLE_TYPES[authority.role]);
    if (error) {
      setErr(error.message);
      setLoading(false);
      return;
    }
    const ids = (fac || []).map((x) => x.hospital_id);
    const stats = {};
    if (ids.length) {
      const { data: st, error: e2 } = await fetchFacilityStats(ids);
      if (e2) setErr('Stats load failed: ' + e2.message);
      (st || []).forEach((s) => {
        stats[s.hospital_id] = s;
      });
    }
    setRows(
      (fac || [])
        .map((x) => ({ ...x, s: stats[x.hospital_id] || {} }))
        .sort((a, b) => (a.hospital_code || '').localeCompare(b.hospital_code || ''))
    );
    setUpdatedAt(new Date());
    setLoading(false);
  }, [authority]);

  useEffect(() => {
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, [load]);

  const sum = (k) => rows.reduce((t, r) => t + (Number(r.s[k]) || 0), 0);
  const shown = rows.filter(
    (r) =>
      (typeFilter === 'All' || r.facility_type === typeFilter) &&
      ((r.name || '') + (r.hospital_code || '') + (r.taluka || '')).toLowerCase().includes(search.trim().toLowerCase())
  );

  const Card = ({ label, value, tone = 'text-gray-800' }) => (
    <div className="bg-white p-4 rounded-xl border shadow-sm">
      <p className="text-[11px] font-bold text-gray-400 uppercase">{label}</p>
      <p className={`text-3xl font-bold mt-1 ${tone}`}>{value}</p>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#f8fafc] font-sans">
      <header className="bg-white border-b shadow-sm px-4 md:px-6 py-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-bold text-gray-900">MedFlow AI — {authority.role} Dashboard</h1>
          <p className="text-xs text-gray-500">
            {authority.name} • {scopeLabel(authority)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-gray-400">{updatedAt ? `Updated ${updatedAt.toLocaleTimeString('en-IN')}` : ''}</span>
          <button onClick={load} className="border rounded-lg px-3 py-1.5 text-xs font-semibold text-gray-600">↻ Refresh</button>
          {canCreateFacility && (
            <button onClick={() => setShowCreate(true)} className="bg-indigo-600 text-white rounded-lg px-3 py-1.5 text-xs font-bold">
              + Create New Facility
            </button>
          )}
          <button onClick={onLogout} className="bg-red-600 text-white rounded-lg px-3 py-1.5 text-xs font-bold">Logout</button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-4 md:p-6 space-y-5">
        {err && <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg p-3">{err}</div>}

        {canProvision ? (
          <div className="flex gap-2 border-b">
            {[['overview', 'Facilities & Health Metrics'], ['credentials', PROVISION_TAB[authority.role]]].map(([id, label]) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={`px-4 py-2 text-sm font-bold border-b-2 -mb-px ${tab === id ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-gray-500 hover:text-gray-800'}`}
              >
                {label}
              </button>
            ))}
          </div>
        ) : (
          <p className="text-[11px] font-bold text-gray-500 uppercase">Read-only oversight view</p>
        )}

        {canProvision && tab === 'credentials' && (
          <ProvisionAdminPanel
            authority={authority}
            facilities={rows.filter((r) => provisionTypes.includes(String(r.facility_type || '').toUpperCase()))}
            preselectId={preselect}
            onSessionExpired={onLogout}
          />
        )}

        {tab === 'overview' && (<>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <Card label="Facilities" value={rows.length} />
          <Card label="OPD Today" value={sum('opd_today')} tone="text-blue-600" />
          <Card label="Active IPD" value={sum('active_ipd')} tone="text-indigo-600" />
          <Card label="Emergency / Red" value={sum('red_cases')} tone={sum('red_cases') > 0 ? 'text-red-600' : 'text-gray-800'} />
          <Card label="PMJAY Active Claims" value={sum('pmjay_active')} tone="text-amber-600" />
          <Card label="Low-Stock Items" value={sum('low_stock')} tone={sum('low_stock') > 0 ? 'text-orange-600' : 'text-gray-800'} />
        </div>

        <div className="bg-white p-3 rounded-xl border shadow-sm flex flex-wrap items-center gap-2">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search facility / code / taluka..."
            className="flex-1 min-w-[180px] outline-none text-sm px-2"
          />
          {['All', ...(VISIBLE_TYPES[authority.role] || [])].map((t) => (
            <button
              key={t}
              onClick={() => setTypeFilter(t)}
              className={`px-3 py-1 rounded-full text-xs font-bold border ${typeFilter === t ? 'bg-gray-800 text-white border-gray-800' : 'bg-white text-gray-600 border-gray-300'}`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="bg-white rounded-xl border shadow-sm overflow-x-auto">
          <table className="w-full text-left text-sm min-w-[900px]">
            <thead>
              <tr className="bg-gray-50 border-b text-[11px] font-bold text-gray-500 uppercase">
                <th className="p-3">Facility</th>
                <th className="p-3">Code</th>
                <th className="p-3">Type</th>
                <th className="p-3">Taluka / District</th>
                <th className="p-3 text-right">OPD Today</th>
                <th className="p-3 text-right">Active IPD</th>
                <th className="p-3 text-right">Emergency / Red</th>
                <th className="p-3 text-right">PMJAY Claims</th>
                <th className="p-3 text-right">Low Stock</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {loading ? (
                <tr><td colSpan={9} className="p-8 text-center text-gray-400">Loading...</td></tr>
              ) : shown.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-gray-400">
                    {rows.length === 0 ? 'Aapna jurisdiction ma koi facility nathi. Facility ma taluka / district / region set che ke check karo.' : 'Koi match nathi.'}
                  </td>
                </tr>
              ) : (
                shown.map((r) => (
                  <tr key={r.hospital_id} className="hover:bg-gray-50">
                    <td className="p-3 font-semibold text-gray-900">{r.name}</td>
                    <td className="p-3 text-blue-600 font-semibold whitespace-nowrap">{r.hospital_code}</td>
                    <td className="p-3"><span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">{r.facility_type}</span></td>
                    <td className="p-3 text-gray-600">{r.taluka}, {r.district}</td>
                    <td className="p-3 text-right">{Number(r.s.opd_today) || 0}</td>
                    <td className="p-3 text-right">{Number(r.s.active_ipd) || 0}</td>
                    <td className={`p-3 text-right font-bold ${Number(r.s.red_cases) > 0 ? 'text-red-600' : ''}`}>{Number(r.s.red_cases) || 0}</td>
                    <td className="p-3 text-right">{Number(r.s.pmjay_active) || 0}</td>
                    <td className={`p-3 text-right font-bold ${Number(r.s.low_stock) > 0 ? 'text-orange-600' : ''}`}>{Number(r.s.low_stock) || 0}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-gray-400">
          Auto-refresh darek 30 second. "OPD Today" = aaje navi registration thayeli OPD patients. Low stock = stock 30 ke ochhu.
        </p>
        </>)}
      </main>

      {showCreate && (
        <CreateFacilityModal
          authority={authority}
          onClose={() => setShowCreate(false)}
          onSessionExpired={onLogout}
          onCreated={({ hospitalId, type }) => {
            setShowCreate(false);
            load();
            if (PROVISION_TYPES[authority.role]?.includes(type)) {
              setPreselect(hospitalId);
              setTab('credentials');
            }
          }}
        />
      )}
    </div>
  );
}
