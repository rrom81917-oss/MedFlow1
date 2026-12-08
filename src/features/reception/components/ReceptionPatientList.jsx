// features/reception/components/ReceptionPatientList.jsx
// Live "Pt list": ONLY patients still waiting at the desk (status Reception).
// Once a patient is sent to Nursing / Doctor they leave this list and are edited from the Dashboard.
import { useState } from 'react';
import { ArrowRight, Search, Trash2 } from 'lucide-react';
import { useReception } from '../state/ReceptionProvider';
import { matchesSearch } from '../../../domain/patientAccess';
import { STATUS_RECEPTION } from '../hooks/useDeskActions';

const RANK = { RED: 0, YELLOW: 1, GREEN: 2 };
const TRIAGE_CLS = {
  RED: 'bg-red-100 text-red-700 border border-red-200',
  YELLOW: 'bg-yellow-100 text-yellow-700 border border-yellow-200',
  GREEN: 'bg-green-100 text-green-700 border border-green-200',
};

export function ReceptionPatientList({ mode, actions }) {
  const { patients, currentRole, getTreatingDoctor, renderFeeTag, openRegSuccess, setReceptionSubTab } = useReception();
  const [search, setSearch] = useState('');
  const emergency = mode === 'emergency';

  let list = patients.filter(
    (p) => p.status === STATUS_RECEPTION && (p.visitType || 'OPD') === actions.visitType && matchesSearch(p, search)
  );
  if (emergency) list = [...list].sort((a, b) => (RANK[a.triage] ?? 3) - (RANK[b.triage] ?? 3)); // RED first (stable sort)

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-bold text-gray-800">
          Pt list <span className="ml-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">{list.length}</span>
        </h3>
        <div className="flex items-center gap-2 bg-white border rounded-lg px-3 py-1.5 w-full max-w-xs">
          <Search size={14} className="text-gray-400 shrink-0" />
          <input
            type="text" value={search} onChange={(e) => setSearch(e.target.value)}
            placeholder="Search UHID or name..." className="w-full outline-none text-sm"
          />
        </div>
      </div>

      <div className="bg-white rounded-xl border shadow-sm overflow-hidden overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[900px]">
          <thead>
            <tr className="bg-gray-50 border-b text-xs font-bold text-gray-500 uppercase tracking-wider">
              <th className="p-3">UHID</th>
              <th className="p-3">Patient Name</th>
              <th className="p-3">Age / Gender</th>
              <th className="p-3">Occupation</th>
              <th className="p-3">Address</th>
              <th className="p-3">Department</th>
              <th className="p-3">Triage</th>
              <th className="p-3">Current Status</th>
              <th className="p-3">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 text-sm text-gray-700">
            {list.length === 0 && (
              <tr>
                <td colSpan={9} className="p-8 text-center text-gray-400">Reception par koi patient wait nathi karto.</td>
              </tr>
            )}
            {list.map((p) => {
              const saving = actions.isTemp(p);
              return (
                <tr key={p.id} className={`hover:bg-gray-50 transition-colors ${saving ? 'opacity-60' : ''}`}>
                  <td className="p-3 font-semibold text-blue-600 whitespace-nowrap">{p.uhid}</td>
                  <td className="p-3 font-medium text-gray-900">
                    {p.name}
                    {renderFeeTag(p)}
                    <span className="block text-[11px] font-normal text-gray-500">👨‍⚕️ {getTreatingDoctor(p)}</span>
                  </td>
                  <td className="p-3 whitespace-nowrap">{p.age} / <span className="capitalize">{p.gender}</span></td>
                  <td className="p-3 text-gray-600 max-w-[160px] truncate">{p.occupation || '-'}</td>
                  <td className="p-3 text-gray-600 max-w-[180px] truncate">{p.address || '-'}</td>
                  <td className="p-3">
                    <span className="text-xs font-semibold bg-blue-50 text-blue-700 px-2 py-1 rounded">{p.department}</span>
                    {p.visitType === 'Emergency' && <span className="ml-1 text-[10px] font-bold bg-red-600 text-white px-1.5 py-0.5 rounded">🚨 ER</span>}
                  </td>
                  <td className="p-3">
                    <span className={`text-[10px] font-bold px-2 py-1 rounded-full whitespace-nowrap ${TRIAGE_CLS[p.triage] || TRIAGE_CLS.GREEN}`}>{p.triage}</span>
                  </td>
                  <td className="p-3">
                    <span className="px-2.5 py-1 rounded-full text-xs font-semibold whitespace-nowrap bg-sky-100 text-sky-700">
                      {saving ? 'Saving...' : 'At Reception'}
                    </span>
                  </td>
                  <td className="p-3 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button" disabled={saving} onClick={() => openRegSuccess(p, undefined, false)}
                        title="Print registration card / fee receipt"
                        className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 px-2 py-1 rounded border border-indigo-200 hover:bg-indigo-50 disabled:opacity-40"
                      >
                        🪪 Card
                      </button>
                      <button
                        type="button" disabled={saving} onClick={() => actions.sendTo(p, 'Nursing')}
                        className="text-xs font-bold text-white bg-orange-500 hover:bg-orange-600 px-2.5 py-1 rounded flex items-center gap-1 disabled:opacity-40"
                      >
                        Nursing <ArrowRight size={12} />
                      </button>
                      <button
                        type="button" disabled={saving} onClick={() => actions.sendTo(p, 'Doctor')}
                        className="text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 px-2.5 py-1 rounded flex items-center gap-1 disabled:opacity-40"
                      >
                        Doctor <ArrowRight size={12} />
                      </button>
                      <button
                        type="button" disabled={saving} onClick={() => actions.deletePatient(p)} title="Delete mistaken registration"
                        className="text-red-500 hover:text-red-700 p-1.5 rounded hover:bg-red-50 disabled:opacity-40"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="text-[11px] text-gray-500">
        Nursing / Doctor ma gaya pachi patient ahi thi hati jay che — <b>માત્ર Dashboard માંથી edit કરી શકાય</b>.
        {!currentRole?.sub && (
          <button type="button" onClick={() => setReceptionSubTab('dashboard')} className="ml-2 font-semibold text-indigo-600 hover:underline">
            Open Dashboard →
          </button>
        )}
      </p>
    </div>
  );
}
