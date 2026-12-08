// features/doctor/views/DoctorQueueView.jsx
// Screen 1 of the Doctor's Desk: the waiting-patient queue (OPD | Emergency | Referral | TeCHO+ Alert). [ Rx ] opens the consultation.
import { useMemo } from 'react';
import { Search } from 'lucide-react';
import { matchesSearch } from '../../../domain/patientAccess';
import { QUEUE_TABS, normalizeQueueTab, matchesQueueTab } from '../../../domain/doctorQueue';
import { useAuth, useHospitalSettings, useWorkspace, usePatients } from '../../../providers';
import { useConsultation } from '../state/ConsultationProvider';
import { useTechoQueueAlerts } from '../hooks/useTechoQueueAlerts';
import { QueueRow } from '../components/QueueRow';
import { ReferralQueue } from '../steps/ReferralQueue';
import { TechoAlertQueue } from '../steps/TechoAlertQueue';

export function DoctorQueueView() {
  const { currentRole } = useAuth();
  const { getDoctorListForDept, loggedDoctor, doctorCanSee } = useHospitalSettings();
  const { doctorTabDoctorFilter, setDoctorTabDoctorFilter, selectDoctorFilterWithPin } = useWorkspace();
  const {
    doctorDeptFilter,
    doctorQueueSearch,
    doctorVisitTypeFilter,
    getReferralQueue,
    setDoctorQueueSearch,
    setDoctorVisitTypeFilter,
    setSelectedPatientId,
  } = useConsultation();
  const patients = usePatients();

  const tab = normalizeQueueTab(doctorVisitTypeFilter);

  // Same waiting-queue rules as before (status Doctor, this doctor / department), split into tabs below.
  const waiting = useMemo(
    () =>
      patients.filter(
        (p) =>
          p.status === 'Doctor' &&
          doctorCanSee(p) &&
          (doctorDeptFilter === 'All' ||
            p.department === doctorDeptFilter ||
            (p.referrals || []).some((r) => r.toDept === doctorDeptFilter && r.status === 'Pending')) &&
          (loggedDoctor || doctorTabDoctorFilter === 'All' || p.assignedDoctor === doctorTabDoctorFilter)
      ),
    [patients, doctorCanSee, doctorDeptFilter, loggedDoctor, doctorTabDoctorFilter]
  );

  const searched = waiting.filter((p) => matchesSearch(p, doctorQueueSearch));
  const inTab = searched.filter((p) => matchesQueueTab(p, tab));

  const techoResults = useTechoQueueAlerts(searched, currentRole?.hospitalId, tab === 'TeCHO');
  const techoCount = Object.values(techoResults).filter((r) => r.status === 'ok' && r.alerts.length > 0).length;

  const counts = {
    OPD: waiting.filter((p) => matchesQueueTab(p, 'OPD')).length,
    Emergency: waiting.filter((p) => matchesQueueTab(p, 'Emergency')).length,
    Reference: getReferralQueue().length,
    TeCHO: techoCount,
  };

  const showDoctorPills = doctorDeptFilter !== 'All' && !(['doctor', 'ipd_doctor'].includes(currentRole?.role) && currentRole?.doctorName);

  return (
    <div className="flex flex-col h-full min-h-0 gap-3">
      {showDoctorPills && (
        <div className="bg-white rounded-xl border shadow-sm px-3 py-2 flex items-center gap-1 flex-wrap">
          <span className="text-xs font-semibold text-gray-500 uppercase">Doctor/Unit:</span>
          <button
            onClick={() => setDoctorTabDoctorFilter('All')}
            className={`px-2.5 py-1 rounded-full text-xs font-bold border ${doctorTabDoctorFilter === 'All' ? 'bg-gray-800 text-white border-gray-800' : 'bg-white text-gray-600 border-gray-300'}`}
          >
            All
          </button>
          {getDoctorListForDept(doctorDeptFilter)
            .filter((d) => d.name)
            .map((doc) => (
              <button
                key={doc.name}
                onClick={() => selectDoctorFilterWithPin('doctorTab', doctorDeptFilter, doc.name, setDoctorTabDoctorFilter)}
                className={`px-2.5 py-1 rounded-full text-xs font-bold border ${doctorTabDoctorFilter === doc.name ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-gray-600 border-gray-300'}`}
              >
                {doc.pin ? '🔒 ' : ''}
                {doc.name}
              </button>
            ))}
        </div>
      )}

      {/* Filter tabs */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Queue type">
        {QUEUE_TABS.map((t) => {
          const active = tab === t.id;
          const tone =
            t.id === 'Emergency' ? 'bg-red-600 border-red-600' : t.id === 'Reference' ? 'bg-purple-600 border-purple-600' : t.id === 'TeCHO' ? 'bg-sky-600 border-sky-600' : 'bg-gray-800 border-gray-800';
          return (
            <button
              key={t.id}
              role="tab"
              aria-selected={active}
              onClick={() => setDoctorVisitTypeFilter(t.id)}
              className={`px-4 py-2 rounded-lg text-sm font-bold border flex items-center gap-2 ${active ? `${tone} text-white` : 'bg-white text-gray-600 border-gray-300 hover:border-gray-400'}`}
            >
              {t.id === 'Emergency' ? '🚨 ' : ''}
              {t.label}
              {(counts[t.id] > 0 || t.id !== 'TeCHO') && (
                <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${active ? 'bg-white/25' : 'bg-gray-100 text-gray-600'}`}>{counts[t.id]}</span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab content */}
      <div className="flex-1 min-h-0 overflow-y-auto space-y-3 pb-6">
        {tab === 'Reference' ? (
          <ReferralQueue />
        ) : (
          <>
            <div className="bg-white p-3 rounded-xl border shadow-sm flex items-center gap-2">
              <Search size={16} className="text-gray-400 shrink-0" />
              <input
                type="text"
                value={doctorQueueSearch}
                onChange={(e) => setDoctorQueueSearch(e.target.value)}
                placeholder="Search queue by UHID or patient name..."
                className="w-full outline-none text-sm bg-transparent"
              />
            </div>

            {tab === 'TeCHO' ? (
              <TechoAlertQueue patients={searched} results={techoResults} onOpen={setSelectedPatientId} />
            ) : inTab.length === 0 ? (
              <div className="bg-white p-10 rounded-xl border border-dashed border-gray-300 text-center text-sm text-gray-500">
                No matching patients in queue
              </div>
            ) : (
              <div className="space-y-2">
                {inTab.map((p) => (
                  <QueueRow key={p.id} patient={p} onOpen={() => setSelectedPatientId(p.id)} />
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
