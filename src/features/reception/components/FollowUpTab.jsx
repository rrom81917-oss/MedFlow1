// features/reception/components/FollowUpTab.jsx
// "Follow up": search by Name / UHID / ABHA -> pick -> form is auto-filled -> edit visit fields -> Pt list.
import { useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';
import { RegistrationForm } from './RegistrationForm';
import { fmtAbha, STATUS_RECEPTION } from '../hooks/useDeskActions';

const lastVisitSummary = (p) => {
  const last = p.visitHistory && p.visitHistory.length ? p.visitHistory[p.visitHistory.length - 1] : null;
  const when = p.dischargedAt || last?.date;
  const diag = (p.diagnoses && p.diagnoses.length ? p.diagnoses : last?.diagnoses || []).join(', ');
  return { date: when ? new Date(when).toLocaleDateString('en-GB') : '', diag };
};

export function FollowUpTab({ mode, actions }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [selected, setSelected] = useState(null);
  const [form, setForm] = useState(null);

  useEffect(() => {
    if (selected) return undefined;
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      return undefined;
    }
    let cancelled = false;
    setSearching(true);
    const t = setTimeout(async () => {
      try {
        const r = await actions.searchExisting(q);
        if (!cancelled) setResults(r);
      } catch {
        if (!cancelled) setResults([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, selected]);

  const pick = (p) => {
    setSelected(p);
    setForm(actions.formFromPatient(p)); // "Automatic Regi form fill"
  };
  const clear = () => {
    setSelected(null);
    setForm(null);
    setResults([]);
    setQuery('');
  };
  const submit = async (f, fee) => {
    const r = await actions.registerFollowUp(selected, f, fee);
    if (r.ok) clear();
  };

  const blocked = (p) => p.status === STATUS_RECEPTION || p.status === 'IPD' || p.status === 'Admission';
  const sum = selected ? lastVisitSummary(selected) : null;

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border shadow-sm p-4 space-y-3">
        <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wide">Search returning patient</label>
        <div className="flex items-center gap-2 border border-gray-300 rounded-lg px-3 py-2.5 focus-within:ring-2 focus-within:ring-blue-500">
          <Search size={16} className="text-gray-400 shrink-0" />
          <input
            type="text" value={query} disabled={!!selected} onChange={(e) => setQuery(e.target.value)}
            placeholder="Name, UHID (CHCD/2026/003001) or ABHA ID" className="w-full outline-none text-sm disabled:bg-transparent"
          />
          {(query || selected) && (
            <button type="button" onClick={clear} className="text-gray-400 hover:text-gray-600" title="Clear">
              <X size={16} />
            </button>
          )}
        </div>

        {!selected && searching && <p className="text-xs text-gray-400">Searching...</p>}
        {!selected && !searching && query.trim().length >= 2 && results.length === 0 && (
          <p className="text-xs text-gray-400">Koi patient malyo nahi. Navo patient hoy to “New Regi” tab vapro.</p>
        )}
        {!selected && results.length > 0 && (
          <ul className="divide-y border rounded-lg overflow-hidden">
            {results.map((p) => (
              <li key={p.id}>
                <button
                  type="button" disabled={blocked(p)} onClick={() => pick(p)}
                  className="w-full text-left px-3 py-2.5 hover:bg-blue-50 disabled:opacity-60 disabled:hover:bg-white flex items-center justify-between gap-3"
                >
                  <span>
                    <span className="font-semibold text-gray-900 text-sm">{p.name}</span>
                    <span className="text-xs text-gray-500"> • {p.age} / {p.gender}</span>
                    <span className="block text-[11px] text-gray-500">
                      {p.uhid}{p.abhaNumber ? ` • ABHA ${fmtAbha(p.abhaNumber)}` : ''}{p.address ? ` • ${p.address}` : ''}
                    </span>
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 whitespace-nowrap">
                    {p.status === STATUS_RECEPTION ? 'Already in Pt list' : p.status === 'IPD' || p.status === 'Admission' ? `Admitted (${p.status})` : p.status === 'Discharged' ? 'Discharged' : `Active: ${p.status}`}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {selected && form && (
        <div className="bg-white rounded-xl border shadow-sm p-4 sm:p-6 space-y-4">
          <div className={`rounded-lg border p-3 text-xs ${selected.status === 'Discharged' ? 'bg-amber-50 border-amber-200' : 'bg-green-50 border-green-200'}`}>
            <div className="flex items-center justify-between mb-1">
              <span className={`font-bold uppercase tracking-wide ${selected.status === 'Discharged' ? 'text-amber-700' : 'text-green-700'}`}>
                {selected.status === 'Discharged' ? '⚠ Previously discharged patient' : `✓ Existing patient (${selected.status})`} • {selected.uhid}
              </span>
              {sum.date && <span className="text-gray-500">Last visit {sum.date}</span>}
            </div>
            {sum.diag && <p className="text-gray-600">Last Dx: {sum.diag}</p>}
            {selected.pendingDoctorReview && (
              <p className="text-red-700 font-bold mt-1">⚠ New lab report aavi che - submit karta j patient seedho Doctor pase jase.</p>
            )}
            {!['Discharged'].includes(selected.status) && selected.status !== STATUS_RECEPTION && (
              <p className="text-amber-700 mt-1">Patient hal “{selected.status}” ma che - submit karva thi navi visit start thase.</p>
            )}
          </div>
          <RegistrationForm
            value={form} onChange={setForm} mode={mode} followUp onSubmit={submit} submitting={actions.submitting}
            submitLabel="Register Follow-up → Pt list"
          />
        </div>
      )}
    </div>
  );
}
