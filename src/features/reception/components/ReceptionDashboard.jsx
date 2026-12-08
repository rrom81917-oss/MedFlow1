// features/reception/components/ReceptionDashboard.jsx
import { useMemo, useState } from 'react';
import { ChevronRight, Printer, Trash2, CheckCircle2, Activity, Search } from 'lucide-react';
import { useReception } from '../state/ReceptionProvider';
import { usePatientActions } from '../../../providers';
import { DashboardPatientModal } from './DashboardPatientModal';
import { esc } from '../../../shared/print/escapeHtml';

const hasCompletedDiagnosis = (p) => {
  const hasDxArray = Array.isArray(p?.diagnoses) && p.diagnoses.some((d) => String(typeof d === 'string' ? d : d?.text || d?.name || '').trim());
  const hasDxStr = typeof p?.diagnoses === 'string' && p.diagnoses.trim().length > 0;
  const hasSingleDx = Boolean(p?.diagnosis || p?.finalDiagnosis || p?.provisionalDiagnosis);
  return hasDxArray || hasDxStr || hasSingleDx || String(p?.status || '').toLowerCase() === 'discharged' || Boolean(p?.dischargedAt);
};

const getDiagnosisSummary = (p) => {
  if (Array.isArray(p?.diagnoses) && p.diagnoses.length > 0) {
    const txt = p.diagnoses
      .map((d) => (typeof d === 'string' ? d : d?.text || d?.name || ''))
      .map((s) => String(s || '').trim())
      .filter(Boolean)
      .join(', ');
    if (txt) return txt;
  }
  if (typeof p?.diagnoses === 'string' && p.diagnoses.trim()) return p.diagnoses.trim();
  if (p?.finalDiagnosis) return `Final: ${p.finalDiagnosis}`;
  if (p?.provisionalDiagnosis) return `Provisional: ${p.provisionalDiagnosis}`;
  if (p?.diagnosis) return String(p.diagnosis);
  return 'Diagnosis pending';
};

const getPatientDate = (p) => {
  const raw = p?.dischargedAt || p?.updatedAt || p?.updated_at || p?.createdAt || p?.created_at;
  const dt = raw ? new Date(raw) : new Date();
  return Number.isNaN(dt.getTime()) ? new Date() : dt;
};

const matchesPeriod = (dt, mode, selectedDate, selectedMonth, selectedYear) => {
  if (mode === 'all') return true;
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  const isoDay = `${y}-${m}-${d}`;
  const isoMonth = `${y}-${m}`;

  if (mode === 'day') return !selectedDate || isoDay === selectedDate;
  if (mode === 'month') return !selectedMonth || isoMonth === selectedMonth;
  if (mode === 'year') return !selectedYear || String(y) === String(selectedYear);
  return true;
};

export function ReceptionDashboard() {
  const {
    activeDepartmentNames,
    currentRole,
    dashboardDept,
    getDeptInfo,
    getTreatingDoctor,
    hospitalInfo,
    patients,
    receptionSubTab,
    setDashboardDept,
    setDashboardPatient,
    setDashboardStatusOverride,
    setDashboardType,
    setPatients,
  } = useReception();

  const { deletePatient } = usePatientActions() || {};

  const [dashboardTab, setDashboardTab] = useState('active'); // 'active' | 'completed'
  const [searchQuery, setSearchQuery] = useState('');

  // Completed Pt time filter & delete/print controls
  const today = new Date();
  const defaultDay = today.toISOString().slice(0, 10);
  const defaultMonth = today.toISOString().slice(0, 7);
  const defaultYear = String(today.getFullYear());

  const [periodMode, setPeriodMode] = useState('all'); // 'all' | 'day' | 'month' | 'year'
  const [selectedDay, setSelectedDay] = useState(defaultDay);
  const [selectedMonth, setSelectedMonth] = useState(defaultMonth);
  const [selectedYear, setSelectedYear] = useState(defaultYear);
  const [deletingBatch, setDeletingBatch] = useState(false);

  const deptList = useMemo(() => {
    const fromPatients = (patients || []).map((p) => p.department).filter(Boolean);
    return Array.from(new Set([...(activeDepartmentNames || []), ...fromPatients]));
  }, [activeDepartmentNames, patients]);

  const activeList = useMemo(
    () => (patients || []).filter((p) => !hasCompletedDiagnosis(p)),
    [patients]
  );

  const completedAll = useMemo(
    () => (patients || []).filter((p) => hasCompletedDiagnosis(p)),
    [patients]
  );

  const completedPeriodFiltered = useMemo(() => {
    return completedAll.filter((p) =>
      matchesPeriod(getPatientDate(p), periodMode, selectedDay, selectedMonth, selectedYear)
    );
  }, [completedAll, periodMode, selectedDay, selectedMonth, selectedYear]);

  const baseList = dashboardTab === 'active' ? activeList : completedPeriodFiltered;

  const deptCounts = useMemo(() => {
    return deptList.map((dept) => {
      const count = baseList.filter((p) => (p.department || 'General Opd') === dept).length;
      return { dept, count };
    });
  }, [deptList, baseList]);

  const visibleList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return baseList.filter((p) => {
      if (dashboardDept && (p.department || 'General Opd') !== dashboardDept) return false;
      if (!q) return true;
      const singleLine = `${p.uhid || ''} ${p.name || ''} ${p.age || ''} ${p.gender || ''} ${p.department || ''} ${p.status || ''} ${getDiagnosisSummary(p)}`.toLowerCase();
      return singleLine.includes(q);
    });
  }, [baseList, dashboardDept, searchQuery]);

  const periodLabel = useMemo(() => {
    if (periodMode === 'day') return `Day (${selectedDay})`;
    if (periodMode === 'month') return `Month (${selectedMonth})`;
    if (periodMode === 'year') return `Year (${selectedYear})`;
    return 'All Time';
  }, [periodMode, selectedDay, selectedMonth, selectedYear]);

  const formatSingleLineRow = (p) => {
    const dx = getDiagnosisSummary(p);
    const dr = getTreatingDoctor(p) || '-';
    const dtStr = getPatientDate(p).toLocaleDateString('en-GB');
    return `${p.uhid || '-'} | ${p.name || '-'} (${p.age || '-'}/${p.gender || '-'}) | Dept: ${p.department || 'General Opd'} | Dr: ${dr} | Status: ${p.status || '-'} | Date: ${dtStr} | Diagnosis: ${dx}`;
  };

  const handlePrintList = () => {
    const hospName = hospitalInfo?.name || currentRole?.hospitalName || 'Hospital';
    const hospCode = hospitalInfo?.hospitalCode || currentRole?.hospitalCode || '';
    const title = dashboardTab === 'completed' ? 'Completed Patients Diagnosis List' : 'Active Patients List';

    const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${esc(title)}</title>
  <style>
    body { font-family: Arial, sans-serif; padding: 18px; color: #111827; }
    h1 { font-size: 17px; margin: 0 0 4px; }
    p.sub { font-size: 12px; color: #4b5563; margin: 0 0 14px; }
    .line { font-size: 12px; padding: 6px 4px; border-bottom: 1px solid #e5e7eb; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  </style>
</head>
<body>
  <h1>${esc(hospName)} ${hospCode ? `(${esc(hospCode)})` : ''} — ${esc(title)}</h1>
  <p class="sub">
    Department: ${esc(dashboardDept || 'All')} |
    Period: ${esc(periodLabel)} |
    Count: ${visibleList.length} |
    Printed: ${esc(new Date().toLocaleString('en-IN'))}
  </p>
  ${
    visibleList.length === 0
      ? '<p>No records to print.</p>'
      : visibleList
          .map((p, idx) => `<div class="line"><b>${idx + 1}.</b> ${esc(formatSingleLineRow(p))}</div>`)
          .join('')
  }
</body>
</html>`;

    const win = window.open('', '_blank', 'width=1000,height=680');
    if (!win) return;
    win.document.write(html);
    win.document.close();
    win.focus();
    win.print();
  };

  const handleDeleteFilteredCompleted = async () => {
    if (deletingBatch || visibleList.length === 0) return;
    const ok = window.confirm(
      `Delete ${visibleList.length} patient record(s) for [${dashboardDept || 'All Departments'} • ${periodLabel}]? This action cannot be undone.`
    );
    if (!ok) return;

    setDeletingBatch(true);
    try {
      for (const p of visibleList) {
        if (deletePatient) {
          await deletePatient(p);
        }
      }
      const idsToRemove = new Set(visibleList.map((x) => x.id));
      setPatients((prev) => prev.filter((x) => !idsToRemove.has(x.id)));
    } finally {
      setDeletingBatch(false);
    }
  };

  const openPatientModal = (p) => {
    setDashboardType(p.visitType || 'OPD');
    setDashboardDept(p.department || 'General Opd');
    setDashboardPatient(p);
    setDashboardStatusOverride(p.status || 'Discharged');
  };

  if (receptionSubTab && receptionSubTab !== 'dashboard') return null;

  return (
    <div className="space-y-4">
      {/* Top Bar: Total Patients + Superintendent Badge + Active/Completed Tabs */}
      <div className="bg-white p-4 rounded-xl border shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base font-bold text-gray-900">Hospital Dashboard</h2>
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800">
              Hospital Superintendent View
            </span>
          </div>
          <p className="text-xs text-gray-500 mt-0.5">
            Total Patients: <b>{(patients || []).length}</b> • Active: <b>{activeList.length}</b> • Completed Diagnosis: <b>{completedAll.length}</b>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setDashboardTab('active');
              setDashboardDept(null);
            }}
            className={`px-4 py-2 rounded-lg text-xs font-bold border flex items-center gap-1.5 ${
              dashboardTab === 'active'
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
            }`}
          >
            <Activity size={14} />
            Active Pt ({activeList.length})
          </button>

          <button
            type="button"
            onClick={() => {
              setDashboardTab('completed');
              setDashboardDept(null);
            }}
            className={`px-4 py-2 rounded-lg text-xs font-bold border flex items-center gap-1.5 ${
              dashboardTab === 'completed'
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
            }`}
          >
            <CheckCircle2 size={14} />
            Completed Pt ({completedPeriodFiltered.length})
          </button>
        </div>
      </div>

      {/* Period Filter (Day / Month / Year / All) + Print & Delete Options for Completed Pt */}
      {dashboardTab === 'completed' && (
        <div className="bg-white p-3.5 rounded-xl border shadow-sm flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap text-xs">
            <span className="font-bold text-gray-600 uppercase">Time Filter:</span>
            {[
              { id: 'all', label: 'All' },
              { id: 'day', label: 'Day wise' },
              { id: 'month', label: 'Month wise' },
              { id: 'year', label: 'Yearly' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPeriodMode(opt.id)}
                className={`px-3 py-1.5 rounded-lg font-bold border ${
                  periodMode === opt.id
                    ? 'bg-slate-800 text-white border-slate-800'
                    : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
                }`}
              >
                {opt.label}
              </button>
            ))}

            {periodMode === 'day' && (
              <input
                type="date"
                value={selectedDay}
                onChange={(e) => setSelectedDay(e.target.value)}
                className="border rounded-lg px-2.5 py-1.5 text-xs bg-white"
              />
            )}
            {periodMode === 'month' && (
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="border rounded-lg px-2.5 py-1.5 text-xs bg-white"
              />
            )}
            {periodMode === 'year' && (
              <input
                type="number"
                min="2020"
                max="2099"
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                placeholder="YYYY"
                className="border rounded-lg px-2.5 py-1.5 text-xs bg-white w-24"
              />
            )}
          </div>

          {/* 2 Options: Print & Delete */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrintList}
              className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 text-white hover:bg-indigo-700 flex items-center gap-1.5"
            >
              <Printer size={14} />
              Print
            </button>
            <button
              type="button"
              onClick={handleDeleteFilteredCompleted}
              disabled={deletingBatch || visibleList.length === 0}
              className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-red-600 text-white hover:bg-red-700 disabled:opacity-40 flex items-center gap-1.5"
            >
              <Trash2 size={14} />
              {deletingBatch ? 'Deleting...' : 'Delete'}
            </button>
          </div>
        </div>
      )}

      {/* Breadcrumb + Search */}
      <div className="bg-white p-3 rounded-xl border shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-600 flex-wrap">
          <button
            type="button"
            onClick={() => setDashboardDept(null)}
            className="text-indigo-600 hover:underline font-bold"
          >
            {dashboardTab === 'active' ? 'Active Pt' : 'Completed Pt'}
          </button>
          {dashboardDept && (
            <>
              <ChevronRight size={14} className="text-gray-400" />
              <span className="text-gray-900 font-bold">{dashboardDept}</span>
            </>
          )}
          <span className="text-gray-400">• Showing {visibleList.length}</span>
        </div>

        <div className="flex items-center gap-1.5 border rounded-lg px-2.5 py-1.5 bg-gray-50">
          <Search size={13} className="text-gray-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search name, UHID, diagnosis..."
            className="bg-transparent outline-none text-xs w-48 sm:w-64"
          />
        </div>
      </div>

      {/* Department-wise Count Cards (Click count to open department list) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
        {deptCounts.map(({ dept, count }) => {
          const isSelected = dashboardDept === dept;
          return (
            <button
              key={dept}
              type="button"
              onClick={() => setDashboardDept(isSelected ? null : dept)}
              className={`p-3.5 rounded-xl border text-left transition-all shadow-sm ${
                isSelected
                  ? 'bg-indigo-50 border-indigo-500 ring-2 ring-indigo-200'
                  : 'bg-white border-gray-200 hover:border-indigo-300'
              }`}
            >
              <p className="text-xs font-bold text-gray-800 truncate">{dept}</p>
              <p className="text-[11px] text-gray-500 truncate mt-0.5">
                {getDeptInfo(dept)?.doctorName || 'Doctor not assigned'}
              </p>
              <p className="text-2xl font-extrabold text-indigo-600 mt-2">
                {count} <span className="text-[11px] font-medium text-gray-500">pt</span>
              </p>
            </button>
          );
        })}
      </div>

      {/* Single-Line Patient Detail & Diagnosis List */}
      <div className="bg-white rounded-xl border shadow-sm divide-y">
        {visibleList.length === 0 ? (
          <div className="p-8 text-center text-sm text-gray-400">
            No patients found for the selected tab / department / period.
          </div>
        ) : (
          visibleList.map((p, idx) => (
            <div
              key={p.id}
              className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-gray-50"
            >
              <div className="min-w-0 flex-1 text-xs sm:text-sm text-gray-800 whitespace-nowrap overflow-hidden text-ellipsis">
                <span className="font-bold text-gray-400 mr-2">{idx + 1}.</span>
                <span className="font-bold text-blue-600">{p.uhid || '-'}</span>
                <span className="mx-1.5 text-gray-300">•</span>
                <span className="font-bold text-gray-900">{p.name || '-'}</span>
                <span className="mx-1.5 text-gray-300">•</span>
                <span>{p.age || '-'}/{p.gender || '-'}</span>
                <span className="mx-1.5 text-gray-300">•</span>
                <span className="font-semibold text-indigo-700">{p.department || 'General Opd'}</span>
                <span className="mx-1.5 text-gray-300">•</span>
                <span className="text-gray-600">Dr: {getTreatingDoctor(p) || '-'}</span>
                <span className="mx-1.5 text-gray-300">•</span>
                <span className="font-semibold text-slate-700">Status: {p.status || '-'}</span>
                {dashboardTab === 'completed' && (
                  <>
                    <span className="mx-1.5 text-gray-300">•</span>
                    <span className="font-semibold text-emerald-700">
                      Diagnosis: {getDiagnosisSummary(p)}
                    </span>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => openPatientModal(p)}
                className="shrink-0 px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
              >
                Edit / Status
              </button>
            </div>
          ))
        )}
      </div>

      <DashboardPatientModal />
    </div>
  );
}
