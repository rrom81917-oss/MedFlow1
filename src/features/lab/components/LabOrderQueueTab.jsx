// features/lab/components/LabOrderQueueTab.jsx
// One component for the Routine, Urgent and IPD tabs: search, patient order cards, Accept / Reject triage per test,
// and the result-entry drawer (ResultEntryPanel) for accepted tests.
import { useState } from 'react';
import { Search } from 'lucide-react';
import { getTestCategory, labCategoryMatches } from '../../../domain/labTests';
import { REJECT_REASONS, formatAgeSex, getTriage, isAccepted, orderedTests, pendingEntries } from '../../../domain/labQueue';
import { useHospitalSettings } from '../../../providers';
import { QueueBadges } from '../../../shared/ui';
import { ResultEntryPanel } from './ResultEntryPanel';

const QUEUE_TEXT = {
  routine: { empty: 'No routine lab orders waiting.', search: 'Search by UHID, patient name or ABHA ID...' },
  urgent: { empty: 'No urgent / STAT lab orders waiting.', search: 'Search by UHID, patient name or ABHA ID...' },
  ipd: { empty: 'No inpatient lab orders waiting.', search: 'Search by UHID, name, ABHA ID or Ward / Bed No...' },
};

const fmtTime = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleString('en-GB', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
};

function PatientOrderCard({ p, queue, categoryFilter, isUnavailable, expanded, onToggleExpanded, actions }) {
  const { getTreatingDoctor } = useHospitalSettings();
  const [rejecting, setRejecting] = useState(null); // { tests: [...], reason }
  const [busy, setBusy] = useState(false);

  const all = orderedTests(p)
    .map((inv, idx) => ({ inv, idx }))
    .filter(({ inv }) => labCategoryMatches(categoryFilter, inv));
  const completed = p.completedTests || [];
  const pending = pendingEntries(p, categoryFilter);
  const untriaged = pending.filter(({ inv }) => !getTriage(p, inv));
  const acceptable = untriaged.filter(({ inv }) => !isUnavailable(inv));
  const accepted = pending.filter(({ inv }) => isAccepted(p, inv));
  const radiologyEntries = accepted.filter(({ inv }) => getTestCategory(inv) === 'Radiology');
  const diagEntries = accepted.filter(({ inv }) => getTestCategory(inv) !== 'Radiology');
  const urgent = p.labPriority === 'Urgent' || p.visitType === 'Emergency';
  const sample = p.labSample || null;

  const run = async (fn) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  const startReject = (tests) =>
    setRejecting({ tests, reason: tests.length === 1 && isUnavailable(tests[0]) ? REJECT_REASONS[0] : '' });

  const confirmReject = () => {
    if (!rejecting?.reason) return;
    const { tests, reason } = rejecting;
    run(async () => {
      if (await actions.rejectTests(p, tests, reason)) setRejecting(null);
    });
  };

  return (
    <div className={`bg-white p-4 rounded-xl border shadow-sm ${urgent ? 'border-l-4 border-l-red-500' : ''}`}>
      <div className="flex items-center gap-2 flex-wrap">
        <h3 className="font-bold text-gray-900">{p.name}</h3>
        <span className="text-sm text-gray-500">{formatAgeSex(p)}</span>
        <span className="text-xs font-mono text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded">{p.uhid}</span>
        <QueueBadges p={p} priority={p.labPriority} />
        {queue === 'urgent' && (
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300">STAT PRIORITY</span>
        )}
        {p.labWalkIn && (
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-100 text-teal-700 border border-teal-200">Walk-in</span>
        )}
        {p.status === 'Discharged' && (
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 border border-slate-300">
            ⚠ Already Discharged — report pending
          </span>
        )}
      </div>

      {queue === 'ipd' ? (
        <div className="mt-1 space-y-0.5">
          <p className="text-xs font-semibold text-gray-700">
            🛏 {p.ward || 'Ward not set'}
            {p.bedNo ? ` • Bed ${p.bedNo}` : ''}
          </p>
          {sample?.collected ? (
            <p className="text-xs font-semibold text-emerald-700">
              ✅ Sample Collected &amp; Sent to Lab{sample.at ? ` • ${fmtTime(sample.at)}` : ''}
              {sample.by ? ` • ${sample.by}` : ''}
            </p>
          ) : (
            <p className="text-xs text-amber-700">⏳ Ward has not marked the sample as collected yet</p>
          )}
        </div>
      ) : (
        <p className="text-xs font-semibold text-gray-600 mt-1">
          👨‍⚕️ {getTreatingDoctor(p)}
          {queue === 'urgent' && p.ward ? ` • ${p.ward}${p.bedNo ? ` - Bed ${p.bedNo}` : ''}` : ''}
        </p>
      )}

      <div className="mt-3 space-y-1.5">
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-bold text-gray-400 uppercase">Ordered investigations</p>
          {acceptable.length > 1 && (
            <button
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await actions.acceptTests(
                    p,
                    acceptable.map((e) => e.inv)
                  );
                })
              }
              className="text-[11px] font-bold px-2.5 py-1 rounded-lg border border-green-300 text-green-700 bg-green-50 hover:bg-green-100 disabled:opacity-50"
            >
              ✓ Accept all ({acceptable.length})
            </button>
          )}
        </div>

        {all.map(({ inv, idx }) => {
          const triage = getTriage(p, inv);
          const isDone = completed.includes(inv);
          const unavailable = !isDone && !triage && isUnavailable(inv);
          return (
            <div
              key={idx}
              className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border ${
                isDone ? 'bg-gray-50 opacity-70' : unavailable ? 'bg-red-50 border-red-200' : 'bg-gray-50'
              }`}
            >
              <div className="flex items-center gap-2 flex-wrap min-w-0">
                <span className={`text-sm font-semibold ${isDone ? 'line-through text-gray-400' : 'text-gray-800'}`}>{inv}</span>
                <span className="text-[10px] px-2 py-0.5 rounded bg-white border text-gray-500">{getTestCategory(inv)}</span>
                {unavailable && <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-red-600 text-white">Not available in lab</span>}
                {isDone && triage?.status === 'rejected' && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-red-100 text-red-700">Rejected — {triage.reason}</span>
                )}
                {isDone && triage?.status !== 'rejected' && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-green-100 text-green-700">Reported</span>
                )}
                {!isDone && triage?.status === 'accepted' && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-green-100 text-green-700">✓ Accepted</span>
                )}
              </div>
              {!isDone && !triage && (
                <div className="flex items-center gap-1.5">
                  <button
                    disabled={busy || unavailable}
                    title={unavailable ? 'Marked unavailable in Settings - reject it instead' : 'Accept this test'}
                    onClick={() => run(() => actions.acceptTests(p, [inv]))}
                    className="px-3 py-1 rounded-lg text-xs font-bold bg-green-600 text-white hover:bg-green-700 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    Accept
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => startReject([inv])}
                    className="px-3 py-1 rounded-lg text-xs font-bold border border-red-300 text-red-600 bg-white hover:bg-red-50 disabled:opacity-50"
                  >
                    Reject
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {rejecting && (
        <div className="mt-3 border border-red-200 bg-red-50 rounded-lg p-3 space-y-2">
          <p className="text-xs font-bold text-red-700">Reject {rejecting.tests.join(', ')} — select a reason</p>
          <div className="flex flex-wrap gap-1.5">
            {REJECT_REASONS.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRejecting((prev) => ({ ...prev, reason: r }))}
                className={`text-[11px] font-semibold px-2.5 py-1 rounded-full border ${
                  rejecting.reason === r ? 'bg-red-600 text-white border-red-600' : 'bg-white text-gray-600 border-gray-300'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <button
              disabled={!rejecting.reason || busy}
              onClick={confirmReject}
              className="px-3 py-1.5 rounded-lg text-xs font-bold bg-red-600 text-white disabled:opacity-40"
            >
              Confirm Reject
            </button>
            <button onClick={() => setRejecting(null)} className="px-3 py-1.5 rounded-lg text-xs font-semibold border bg-white text-gray-600">
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="mt-3">
        {accepted.length > 0 ? (
          <button
            onClick={onToggleExpanded}
            className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 flex items-center gap-1 mb-2"
          >
            {expanded ? '▲ Hide Details' : '▼ View Details (Enter Results)'}
          </button>
        ) : (
          pending.length > 0 && <p className="text-[11px] text-gray-400 italic">Accept a test to unlock result entry.</p>
        )}
        {expanded && accepted.length > 0 && (
          <ResultEntryPanel
            patient={p}
            radiologyEntries={radiologyEntries}
            diagEntries={diagEntries}
            onFinalize={(section, entries, rows, images) => actions.finalizeSection(p, section, entries, rows, images)}
          />
        )}
      </div>
    </div>
  );
}

export function LabOrderQueueTab({ queue, patients, search, onSearch, categoryFilter, isUnavailable, expandedIds, onToggleExpanded, actions }) {
  const text = QUEUE_TEXT[queue];
  let lastWard = null;
  return (
    <div className="space-y-4">
      <div className="bg-white p-3 rounded-xl border shadow-sm flex items-center gap-2">
        <Search size={16} className="text-gray-400 shrink-0" />
        <input
          type="text"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          placeholder={text.search}
          className="w-full outline-none text-sm"
        />
      </div>

      {patients.length === 0 ? (
        <div className="bg-white p-8 rounded-xl border text-center text-gray-400">
          {search.trim() ? 'No matching patients waiting for lab results.' : text.empty}
        </div>
      ) : (
        <div className="space-y-4">
          {patients.map((p) => {
            const showWard = queue === 'ipd' && (p.ward || '') !== lastWard;
            if (queue === 'ipd') lastWard = p.ward || '';
            return (
              <div key={p.id} className="space-y-2">
                {showWard && <p className="text-xs font-bold text-red-700 uppercase tracking-wider pt-1">🛏 {p.ward || 'Ward not set'}</p>}
                <PatientOrderCard
                  p={p}
                  queue={queue}
                  categoryFilter={categoryFilter}
                  isUnavailable={isUnavailable}
                  expanded={!!expandedIds[p.id]}
                  onToggleExpanded={() => onToggleExpanded(p.id)}
                  actions={actions}
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
