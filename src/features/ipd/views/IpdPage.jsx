// features/ipd/views/IpdPage.jsx
// Extracted from App.jsx (refactor Phase 5: "ipd" tab). State/handlers used only by this tab now live here.
import { BedDouble, Search } from 'lucide-react';
import { DepartmentPickerButton } from '../../../shared/ui';
import { matchesSearch } from '../../../domain/patientAccess';
import { useAuth, useHospitalSettings, useWorkspace, usePatients } from '../../../providers';
import { useWardStats } from '../../../shared/hooks/useWardStats';
import { useConsultation } from '../../doctor';
import { usePmjay } from '../../pmjay';
import { IcuMonitor, useIcu } from '../../icu';
import { IpdPatientDetails } from '../components/IpdPatientDetails';

export function IpdPage() {
  const { currentRole } = useAuth();
  const { hospitalInfo, getDeptInfo, activeDepartmentNames } = useHospitalSettings();
  const { ipdDoctorFilter, setIpdDoctorFilter } = useWorkspace();
  const { getWardStats } = useWardStats();
  const {
    ipdDeptFilter,
    ipdExpandedIds,
    ipdPatientMatchesFilters,
    ipdSearch,
    ipdWardFilter,
    ipdWardSearch,
    openDischargeModal,
    setIpdDeptFilter,
    setIpdSearch,
    setIpdWardFilter,
    setIpdWardSearch,
    toggleIpdExpanded,
  } = useConsultation();
  const patients = usePatients();
  const { openPmjay } = usePmjay();
  const { icuEnabled, ipdIcuView, setIpdIcuView } = useIcu();

  if (icuEnabled && ipdIcuView) {
    return (
      <div className="max-w-6xl mx-auto">
        <IcuMonitor />
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-xl font-bold text-gray-700 mr-2">IPD Ward</h2>
        {icuEnabled && (
          <>
            <button
              onClick={() => setIpdIcuView(false)}
              className="px-3 py-1.5 rounded-full text-xs font-bold border bg-gray-800 text-white border-gray-800"
            >
              Ward Patients
            </button>
            <button
              onClick={() => setIpdIcuView(true)}
              className="px-3 py-1.5 rounded-full text-xs font-bold border bg-white text-red-600 border-red-300 hover:bg-red-50"
            >
              🫀 ICU Monitor (Live)
            </button>
          </>
        )}
      </div>

      <div className="bg-white p-3 rounded-xl border shadow-sm space-y-2">
        <div className="flex items-center gap-2">
          <BedDouble size={16} className="text-gray-400 shrink-0" />
          <input
            type="text"
            value={ipdWardSearch}
            onChange={(e) => setIpdWardSearch(e.target.value)}
            placeholder="Search ward..."
            className="w-full outline-none text-sm"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setIpdWardFilter('All')}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${ipdWardFilter === 'All' ? 'bg-red-600 text-white border-red-600' : 'bg-white text-gray-600 border-gray-300 hover:border-red-300'}`}
          >
            All Wards
          </button>
          {getWardStats()
            .filter((w) => w.name.toLowerCase().includes(ipdWardSearch.trim().toLowerCase()))
            .map((w) => (
              <button
                key={w.name}
                onClick={() => setIpdWardFilter(w.name)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border flex items-center gap-1.5 ${ipdWardFilter === w.name ? 'bg-red-600 text-white border-red-600' : 'bg-white text-gray-600 border-gray-300 hover:border-red-300'}`}
              >
                {w.name}
                <span className={`text-[10px] ${ipdWardFilter === w.name ? 'text-red-100' : 'text-gray-400'}`}>
                  ({w.occupied}/{w.capacity})
                </span>
              </button>
            ))}
        </div>
      </div>

      <div className="bg-white p-2 rounded-xl border shadow-sm flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1.5 w-48 shrink-0">
          <Search size={14} className="text-gray-400 shrink-0" />
          <input
            type="text"
            value={ipdSearch}
            onChange={(e) => setIpdSearch(e.target.value)}
            placeholder="UHID/name..."
            className="w-full outline-none text-xs"
          />
        </div>
        <div className="h-6 w-px bg-gray-200"></div>
        <div className="flex items-center gap-1">
          <span className="text-xs font-semibold text-gray-500 uppercase">Department:</span>
          <DepartmentPickerButton
            selected={ipdDeptFilter === 'All' ? '' : ipdDeptFilter}
            options={activeDepartmentNames}
            onSelect={(d) => {
              setIpdDeptFilter(d);
              setIpdDoctorFilter('All');
            }}
          />
        </div>
        <div className="h-6 w-px bg-gray-200"></div>
        <div className={`flex items-center gap-1 flex-wrap ${['doctor', 'ipd_doctor'].includes(currentRole?.role) ? 'hidden' : ''}`}>
          <span className="text-xs font-semibold text-gray-500 uppercase">Doctor:</span>
          <button
            onClick={() => setIpdDoctorFilter('All')}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${ipdDoctorFilter === 'All' ? 'bg-red-600 text-white border-red-600' : 'bg-white text-gray-600 border-gray-300 hover:border-red-300'}`}
          >
            All Doctors
          </button>
          {(ipdDeptFilter === 'All'
            ? hospitalInfo.departments || []
            : (hospitalInfo.departments || []).filter((d) => d.name === ipdDeptFilter)
          )
            .flatMap((d) => (d.doctors && d.doctors.length > 0 ? d.doctors : d.doctorName ? [{ name: d.doctorName }] : []))
            .filter((doc, i, arr) => doc.name && arr.findIndex((x) => x.name === doc.name) === i)
            .map((doc) => (
              <button
                key={doc.name}
                onClick={() => setIpdDoctorFilter(doc.name)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${ipdDoctorFilter === doc.name ? 'bg-red-600 text-white border-red-600' : 'bg-white text-gray-600 border-gray-300 hover:border-red-300'}`}
              >
                {doc.name}
              </button>
            ))}
        </div>
      </div>

      {patients.filter(
        (p) =>
          p.status === 'IPD' &&
          matchesSearch(p, ipdSearch) &&
          (ipdWardFilter === 'All' || p.ward === ipdWardFilter) &&
          ipdPatientMatchesFilters(p)
      ).length === 0 ? (
        <div className="bg-white p-8 rounded-xl border text-center text-gray-400">No matching admitted patients.</div>
      ) : (
        patients
          .filter(
            (p) =>
              p.status === 'IPD' &&
              matchesSearch(p, ipdSearch) &&
              (ipdWardFilter === 'All' || p.ward === ipdWardFilter) &&
              ipdPatientMatchesFilters(p)
          )
          .map((p) => (
            <div key={p.id} className="bg-white p-4 rounded-xl border shadow-sm">
              <div className="flex justify-between items-start">
                <div>
                  <h3 className="font-bold">
                    {p.name}{' '}
                    <span className="text-sm text-gray-500">
                      ({p.age}, {p.gender})
                    </span>
                  </h3>
                  <p className="text-xs text-gray-500">
                    {p.uhid} • {p.department}
                  </p>
                  <p className="text-xs font-semibold text-gray-600 mt-0.5">
                    👨‍⚕️ {p.ipdDoctorName || getDeptInfo(p.department).doctorName || 'Not assigned'}
                  </p>
                  <p className="text-sm text-indigo-700 font-medium mt-1">{(p.diagnoses || []).join(', ')}</p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <span className="text-[10px] font-bold px-2 py-1 rounded-full bg-red-100 text-red-700 border border-red-200">
                    ADMITTED
                  </span>
                  {p.ward && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                      {p.ward}
                    </span>
                  )}
                </div>
              </div>

              <button
                onClick={() => toggleIpdExpanded(p.id)}
                className="mt-3 text-xs font-semibold text-indigo-600 hover:text-indigo-800 flex items-center gap-1"
              >
                {ipdExpandedIds[p.id] ? '▲ Hide Details' : '▼ View Details (Orders, Investigations, Pharmacy Requests)'}
              </button>

              <IpdPatientDetails p={p} />

              <div className="mt-3 flex justify-end gap-2">
                <button
                  onClick={() => openPmjay(p.id)}
                  className={`px-4 py-2 rounded-lg text-sm font-semibold border ${p.isPmjay ? 'bg-amber-500 text-white border-amber-500' : 'bg-white text-amber-700 border-amber-300 hover:bg-amber-50'}`}
                >
                  🏥 PMJAY Claim{p.isPmjay && p.pmjayClaimStatus ? ` • ${p.pmjayClaimStatus}` : ''}
                </button>
                <button
                  disabled={false}
                  onClick={() => openDischargeModal(p)}
                  className={`px-4 py-2 rounded-lg text-sm font-semibold text-white bg-purple-600 hover:bg-purple-700 `}
                >
                  Discharge → Send to Pharmacy
                </button>
              </div>
            </div>
          ))
      )}
    </div>
  );
}
