// features/lab/components/AddPatientTab.jsx
// Walk-in / direct ordering at the lab desk: find a hospital patient (UHID, name, ABHA) or register a walk-in,
// pick Routine / Urgent, choose tests from the Available Test List, and create the lab order.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X, UserPlus } from 'lucide-react';
import { useAuth } from '../../../providers';
import { PriorityToggle, showToast } from '../../../shared/ui';
import { matchesLabSearch, formatAgeSex } from '../../../domain/labQueue';
import { searchPatientsForLab } from '../../../services/supabase/labRepo';
import { mapDbPatientToUi } from '../../../services/supabase/mappers/patientMapper';

const EMPTY_WALKIN = { name: '', age: '', gender: 'male', contact: '', abhaNumber: '' };

export function AddPatientTab({ patients, catalog, actions, onOrderCreated }) {
  const { currentRole } = useAuth();
  const hospitalId = currentRole?.hospitalId;

  const [query, setQuery] = useState('');
  const [dbResults, setDbResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [selected, setSelected] = useState(null);
  const [showWalkIn, setShowWalkIn] = useState(false);
  const [walkIn, setWalkIn] = useState(EMPTY_WALKIN);
  const [priority, setPriority] = useState('Routine');
  const [tests, setTests] = useState([]);
  const [testQuery, setTestQuery] = useState('');
  const [testsOpen, setTestsOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const boxRef = useRef(null);

  const q = query.trim();
  const localResults = useMemo(() => (q.length >= 2 ? patients.filter((p) => matchesLabSearch(p, q)).slice(0, 8) : []), [patients, q]);

  // Also look in the database (finds discharged / older patients that are not in the live list).
  useEffect(() => {
    if (q.length < 2 || !hospitalId) {
      setDbResults([]);
      return undefined;
    }
    let cancelled = false;
    setSearching(true);
    const t = setTimeout(async () => {
      const { data, error } = await searchPatientsForLab(hospitalId, q);
      if (cancelled) return;
      setSearching(false);
      if (error) console.warn('patient lookup:', error.message);
      setDbResults(error ? [] : (data || []).map(mapDbPatientToUi));
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(t);
      setSearching(false);
    };
  }, [q, hospitalId]);

  const results = useMemo(() => {
    const seen = new Set(localResults.map((p) => p.id));
    return [...localResults, ...dbResults.filter((p) => !seen.has(p.id))].slice(0, 8);
  }, [localResults, dbResults]);

  useEffect(() => {
    const close = (e) => {
      if (boxRef.current && !boxRef.current.contains(e.target)) setTestsOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const pick = (p) => {
    setSelected(p);
    setQuery('');
    setDbResults([]);
    setShowWalkIn(false);
    setTests([]);
  };

  const submitWalkIn = async (e) => {
    e.preventDefault();
    if (!walkIn.name.trim() || !walkIn.age.trim()) {
      showToast('Name and age are required for a walk-in patient.');
      return;
    }
    setSaving(true);
    const created = await actions.createWalkIn(walkIn);
    setSaving(false);
    if (created) {
      setWalkIn(EMPTY_WALKIN);
      pick(created);
      showToast(`Walk-in registered: ${created.uhid}`);
    }
  };

  const testMatches = useMemo(() => {
    const t = testQuery.trim().toLowerCase();
    return catalog.filter((c) => !t || c.name.toLowerCase().includes(t) || c.category.toLowerCase().includes(t)).slice(0, 40);
  }, [catalog, testQuery]);

  const toggleTest = (name) => setTests((prev) => (prev.includes(name) ? prev.filter((t) => t !== name) : [...prev, name]));

  const submitOrder = async () => {
    if (!selected || tests.length === 0) return;
    setSaving(true);
    const placed = await actions.createOrder(selected, tests, priority);
    setSaving(false);
    if (placed) {
      showToast(`Lab order created for ${selected.name} — opening result entry.`);
      setSelected(null);
      setTests([]);
      setPriority('Routine');
      onOrderCreated(placed);
    }
  };

  return (
    <div className="space-y-4">
      {/* ---- 1. find patient ---- */}
      <div className="bg-white p-4 rounded-xl border shadow-sm space-y-3">
        <h3 className="text-sm font-bold text-gray-700 uppercase tracking-wider">1. Find patient</h3>
        {selected ? (
          <div className="flex items-start justify-between gap-3 bg-indigo-50 border border-indigo-200 rounded-lg p-3">
            <div>
              <p className="font-bold text-gray-900">
                {selected.name} <span className="text-sm font-normal text-gray-500">{formatAgeSex(selected)}</span>
              </p>
              <p className="text-xs text-gray-600">
                UHID: {selected.uhid}
                {selected.abhaNumber ? ` • ABHA: ${selected.abhaNumber}` : ''}
                {selected.labWalkIn ? ' • Walk-in' : ''}
              </p>
            </div>
            <button
              onClick={() => {
                setSelected(null);
                setTests([]);
              }}
              className="text-xs font-semibold text-indigo-700 flex items-center gap-1"
            >
              <X size={14} /> Change
            </button>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-2 border rounded-lg px-3 py-2">
              <Search size={16} className="text-gray-400 shrink-0" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by UHID, patient name or ABHA ID..."
                className="w-full outline-none text-sm"
              />
            </div>
            {results.length > 0 && (
              <ul className="border rounded-lg divide-y max-h-64 overflow-y-auto">
                {results.map((p) => (
                  <li key={p.id}>
                    <button onClick={() => pick(p)} className="w-full text-left px-3 py-2 hover:bg-indigo-50">
                      <span className="font-semibold text-gray-800">{p.name}</span>{' '}
                      <span className="text-xs text-gray-500">{formatAgeSex(p)}</span>
                      <span className="block text-[11px] text-gray-500">
                        {p.uhid}
                        {p.abhaNumber ? ` • ABHA ${p.abhaNumber}` : ''}
                        {p.status === 'Discharged' ? ' • Discharged' : ''}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {q.length >= 2 && !searching && results.length === 0 && (
              <p className="text-sm text-gray-500">No patient found for “{q}”.</p>
            )}
            {!showWalkIn && (
              <button
                onClick={() => {
                  setShowWalkIn(true);
                  if (q && !/^[\d/\-\s]+$/.test(q) && !walkIn.name) setWalkIn((w) => ({ ...w, name: q }));
                }}
                className="flex items-center gap-1.5 text-sm font-semibold text-indigo-700 hover:text-indigo-900"
              >
                <UserPlus size={15} /> Patient not registered? Create walk-in patient
              </button>
            )}
            {showWalkIn && (
              <form onSubmit={submitWalkIn} className="border rounded-lg p-3 bg-gray-50 grid grid-cols-2 gap-2">
                <p className="col-span-2 text-xs font-bold text-gray-500 uppercase">New walk-in patient</p>
                <input
                  className="col-span-2 border rounded p-2 text-sm"
                  placeholder="Full name *"
                  value={walkIn.name}
                  onChange={(e) => setWalkIn({ ...walkIn, name: e.target.value })}
                />
                <input
                  className="border rounded p-2 text-sm"
                  placeholder="Age (years) *"
                  inputMode="numeric"
                  value={walkIn.age}
                  onChange={(e) => setWalkIn({ ...walkIn, age: e.target.value.replace(/\D/g, '').slice(0, 3) })}
                />
                <select className="border rounded p-2 text-sm bg-white" value={walkIn.gender} onChange={(e) => setWalkIn({ ...walkIn, gender: e.target.value })}>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                </select>
                <input
                  className="border rounded p-2 text-sm"
                  placeholder="Mobile (optional)"
                  value={walkIn.contact}
                  onChange={(e) => setWalkIn({ ...walkIn, contact: e.target.value })}
                />
                <input
                  className="border rounded p-2 text-sm"
                  placeholder="ABHA number (optional)"
                  value={walkIn.abhaNumber}
                  onChange={(e) => setWalkIn({ ...walkIn, abhaNumber: e.target.value })}
                />
                <div className="col-span-2 flex gap-2">
                  <button disabled={saving} className="px-4 py-2 rounded-lg text-sm font-bold bg-indigo-600 text-white disabled:opacity-50">
                    {saving ? 'Saving…' : 'Register & select'}
                  </button>
                  <button type="button" onClick={() => setShowWalkIn(false)} className="px-4 py-2 rounded-lg text-sm font-semibold border bg-white text-gray-600">
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </>
        )}
      </div>

      {/* ---- 2. priority + tests ---- */}
      {selected && (
        <div className="bg-white p-4 rounded-xl border shadow-sm space-y-3" ref={boxRef}>
          <h3 className="text-sm font-bold text-gray-700 uppercase tracking-wider">2. Order tests</h3>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-gray-500">Priority</span>
            <PriorityToggle value={priority} onChange={setPriority} />
          </div>

          <div className="relative">
            <input
              type="text"
              value={testQuery}
              onFocus={() => setTestsOpen(true)}
              onChange={(e) => {
                setTestQuery(e.target.value);
                setTestsOpen(true);
              }}
              placeholder="Add Test — search the available test list..."
              className="w-full border rounded-lg px-3 py-2 text-sm"
            />
            {testsOpen && (
              <div className="absolute z-20 mt-1 w-full max-h-60 overflow-y-auto border rounded-lg bg-white shadow-lg divide-y">
                {testMatches.length === 0 && <p className="px-3 py-2 text-sm text-gray-400">No test found.</p>}
                {testMatches.map((c) => {
                  const on = tests.includes(c.name);
                  return (
                    <button
                      type="button"
                      key={c.name}
                      disabled={!c.available}
                      onClick={() => toggleTest(c.name)}
                      className="w-full flex items-center gap-2 px-3 py-2 text-left text-sm hover:bg-indigo-50 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-white"
                    >
                      <span className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 text-[10px] ${on ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-gray-300'}`}>
                        {on ? '✓' : ''}
                      </span>
                      <span className="flex-1">{c.name}</span>
                      <span className="text-[10px] text-gray-400">{c.category}</span>
                      {!c.available && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-600 text-white">Unavailable</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {tests.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {tests.map((t) => (
                <span key={t} className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-indigo-100 text-indigo-800">
                  {t}
                  <button onClick={() => toggleTest(t)} aria-label={`Remove ${t}`}>
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          )}

          <button
            onClick={submitOrder}
            disabled={saving || tests.length === 0}
            className="w-full py-2.5 rounded-lg text-sm font-bold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-40"
          >
            {saving ? 'Creating…' : `Create Lab Order${tests.length ? ` (${tests.length})` : ''} & Enter Results`}
          </button>
        </div>
      )}
    </div>
  );
}
