// features/ipd/views/IpdWardDesk.jsx
// Ward PC workstation for IPD nurses: ward-locked, bed-first queue on the left, zero-scroll 4-tab care workspace on the right.
import { useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { useAuth, useHospitalSettings, usePatients, useWorkspace } from '../../../providers';
import {
  admittedInWard, bedLabel, bedOccupancy, dueSummary, flagVital, matchesBedSearch, pendingSampleTests, sortByBed,
} from '../../../domain/ipdNursing';
import { formatAgeSex } from '../../../domain/labQueue';
import { useWardActions } from '../hooks/useWardActions';
import { useWardNotifications } from '../hooks/useWardNotifications';
import { useCasePaper } from '../hooks/useCasePaper';
import { WardAlertStrip } from '../components/WardAlertStrip';
import { PatientBedCard } from '../components/PatientBedCard';
import { VitalsIoTab } from '../components/VitalsIoTab';
import { MedicationMarTab } from '../components/MedicationMarTab';
import { PharmacyLabBloodTab } from '../components/PharmacyLabBloodTab';
import { ShiftHandoverTab } from '../components/ShiftHandoverTab';

const TABS = [
  { id: 'vitals', label: 'Vitals & I/O' },
  { id: 'mar', label: 'Medications (MAR)' },
  { id: 'lab', label: 'Pharmacy / Lab & Blood' },
  { id: 'notes', label: 'Shift Notes & Handover' },
];

export function IpdWardDesk() {
  const { currentRole } = useAuth();
  const { hospitalInfo, getDeptInfo } = useHospitalSettings();
  const { ipdActiveDayMap, setIpdActiveDayMap, ipdNurseWardFilter, setIpdNurseWardFilter } = useWorkspace();
  const allPatients = usePatients();
  const actions = useWardActions();
  const printCasePaper = useCasePaper();

  const lockedWard = currentRole?.ward || null; // a ward login only ever sees its own ward
  const ward = lockedWard || (ipdNurseWardFilter && ipdNurseWardFilter !== 'All' ? ipdNurseWardFilter : null);

  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [tab, setTab] = useState('vitals');
  const [mobileView, setMobileView] = useState('list');
  const [printed, setPrinted] = useState({});
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60000); // keeps due / overdue badges current
    return () => clearInterval(t);
  }, []);

  const admitted = useMemo(() => sortByBed(admittedInWard(allPatients, ward)), [allPatients, ward]);
  const visible = useMemo(() => admitted.filter((p) => matchesBedSearch(p, search)), [admitted, search]);
  const current = admitted.find((p) => p.id === selectedId) || visible[0] || null;

  const notifications = useWardNotifications(admitted, currentRole?.hospitalId, ward);

  const flagsById = useMemo(() => {
    const out = {};
    admitted.forEach((p) => {
      const d = dueSummary(p, now);
      out[p.id] = { ...d, samples: pendingSampleTests(p).length, updates: notifications.unseen.filter((u) => u.patient.id === p.id).length };
    });
    return out;
  }, [admitted, now, notifications.unseen]);

  const strip = useMemo(() => {
    const dueP = admitted.filter((p) => flagsById[p.id].overdue + flagsById[p.id].due > 0);
    const smpP = admitted.filter((p) => flagsById[p.id].samples > 0);
    return {
      occupancy: bedOccupancy(allPatients, hospitalInfo.wards, ward),
      due: { patients: dueP, overdue: dueP.reduce((s, p) => s + flagsById[p.id].overdue, 0), due: dueP.reduce((s, p) => s + flagsById[p.id].due, 0) },
      samples: { patients: smpP, tests: smpP.reduce((s, p) => s + flagsById[p.id].samples, 0) },
    };
  }, [admitted, allPatients, flagsById, hospitalInfo.wards, ward]);

  const open = (p, t) => {
    setSelectedId(p.id);
    setTab(t);
    setMobileView('work');
  };

  const doctorOf = (p) => p.ipdDoctorName || getDeptInfo(p.department).doctorName || 'Not assigned';
  const days = current?.dailyOrders || [];
  const activeDay = current ? days.find((d) => d.id === ipdActiveDayMap[current.id]) || days[days.length - 1] || null : null;
  const print = (p) => {
    printCasePaper(p);
    setPrinted((prev) => ({ ...prev, [p.id]: true }));
  };

  const tabBadge = (id) => {
    if (!current) return null;
    const f = flagsById[current.id];
    if (id === 'vitals') {
      const bad = (activeDay?.vitalsLog || []).filter((v) => ['bp', 'pulse', 'temp', 'spo2', 'rbs'].some((k) => flagVital(k, v[k]) === 'red')).length;
      return bad > 0 ? { n: bad, cls: 'bg-red-600 text-white' } : null;
    }
    if (id === 'mar') return f.overdue + f.due > 0 ? { n: f.overdue + f.due, cls: f.overdue > 0 ? 'bg-red-600 text-white' : 'bg-amber-500 text-white' } : null;
    if (id === 'lab') return f.samples + f.updates > 0 ? { n: f.samples + f.updates, cls: 'bg-indigo-600 text-white' } : null;
    return null;
  };

  return (
    <div className="h-[calc(100vh-7rem)] min-h-[520px] flex flex-col gap-3">
      <WardAlertStrip
        occupancy={strip.occupancy}
        due={strip.due}
        samples={strip.samples}
        unseen={notifications.unseen}
        onOpen={open}
        onMarkSeen={notifications.markSeen}
      />

      <div className="flex-1 min-h-0 grid lg:grid-cols-[23rem_1fr] gap-3">
        {/* ---- bed-first queue ---- */}
        <aside className={`${mobileView === 'work' ? 'hidden' : 'flex'} lg:flex flex-col min-h-0 gap-2`}>
          <div className="bg-white p-2.5 rounded-xl border shadow-sm flex items-center gap-2">
            <Search size={16} className="text-gray-400 shrink-0" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by Bed No., UHID or patient name..."
              className="w-full outline-none text-sm"
            />
          </div>
          {!lockedWard && (
            <select value={ipdNurseWardFilter || 'All'} onChange={(e) => setIpdNurseWardFilter(e.target.value)} className="border rounded-lg px-2 py-1.5 text-sm bg-white">
              <option value="All">All wards</option>
              {(hospitalInfo.wards || []).map((w) => (
                <option key={w.name} value={w.name}>
                  {w.name}
                </option>
              ))}
            </select>
          )}
          <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-1">
            {visible.length === 0 ? (
              <div className="bg-white p-8 rounded-xl border text-center text-gray-400">No matching admitted patients.</div>
            ) : (
              visible.map((p) => (
                <PatientBedCard
                  key={p.id}
                  p={p}
                  doctor={doctorOf(p)}
                  selected={current?.id === p.id}
                  flags={flagsById[p.id]}
                  printed={!!printed[p.id]}
                  onSelect={() => open(p, tab)}
                  onPrint={() => print(p)}
                />
              ))
            )}
          </div>
        </aside>

        {/* ---- care workspace ---- */}
        <section className={`${mobileView === 'list' ? 'hidden' : 'flex'} lg:flex flex-col min-h-0 bg-white border rounded-xl shadow-sm overflow-hidden`}>
          {!current ? (
            <div className="flex-1 flex items-center justify-center text-gray-400 text-sm">Select a patient from the bed list.</div>
          ) : (
            <>
              <div className="px-4 py-2.5 border-b bg-gray-50 flex flex-wrap items-center gap-x-4 gap-y-1">
                <button onClick={() => setMobileView('list')} className="lg:hidden text-xs font-semibold text-indigo-600">
                  ← Beds
                </button>
                <span className="bg-red-600 text-white text-sm font-extrabold px-2.5 py-1 rounded-lg">{bedLabel(current.bedNo)}</span>
                <div className="min-w-0">
                  <p className="font-bold text-gray-900 leading-tight">
                    {current.name} <span className="text-xs font-normal text-gray-500">{formatAgeSex(current)} • {current.uhid}</span>
                  </p>
                  <p className="text-[11px] text-gray-500 truncate">
                    👨‍⚕️ {doctorOf(current)} • {(current.diagnoses || []).join(', ') || 'Diagnosis not recorded'}
                  </p>
                </div>
                <div className="ml-auto flex items-center gap-1" role="group" aria-label="Day">
                  {days.map((d) => (
                    <button
                      key={d.id}
                      onClick={() => setIpdActiveDayMap((prev) => ({ ...prev, [current.id]: d.id }))}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border ${activeDay?.id === d.id ? 'bg-gray-800 text-white border-gray-800' : 'bg-white text-gray-600'}`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>

              <div role="tablist" className="flex border-b overflow-x-auto">
                {TABS.map((t) => {
                  const b = tabBadge(t.id);
                  return (
                    <button
                      key={t.id}
                      role="tab"
                      aria-selected={tab === t.id}
                      onClick={() => setTab(t.id)}
                      className={`px-4 py-2.5 text-sm font-semibold whitespace-nowrap flex items-center gap-1.5 border-b-2 ${tab === t.id ? 'border-red-600 text-red-700' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                    >
                      {t.label}
                      {b && <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${b.cls}`}>{b.n}</span>}
                    </button>
                  );
                })}
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto p-4">
                {tab === 'vitals' && <VitalsIoTab key={current.id} patient={current} day={activeDay} actions={actions} />}
                {tab === 'mar' && <MedicationMarTab key={current.id} patient={current} day={activeDay} now={now} actions={actions} />}
                {tab === 'lab' && <PharmacyLabBloodTab key={current.id} patient={current} actions={actions} />}
                {tab === 'notes' && <ShiftHandoverTab key={current.id} patient={current} day={activeDay} now={now} actions={actions} onPrintFinal={() => print(current)} />}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
