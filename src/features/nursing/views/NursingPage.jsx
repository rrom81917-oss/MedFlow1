// features/nursing/views/NursingPage.jsx
// Extracted from App.jsx (refactor Phase 5: "nursing" tab). State/handlers used only by this tab now live here.
import { useState } from 'react';
import { Search, ActivitySquare, ArrowRight } from 'lucide-react';
import { DepartmentPickerButton } from '../../../shared/ui';
import { matchesSearch } from '../../../domain/patientAccess';
import { useAuth, useHospitalSettings, useWorkspace, usePatients, usePatientActions } from '../../../providers';
import { useDutyDoctor } from '../../../shared/hooks/useDutyDoctor';

export function NursingPage({ activeTab }) {
  const { currentRole } = useAuth();
  const { getTreatingDoctor, getDoctorListForDept, activeDepartmentNames } = useHospitalSettings();
  const { nursingDoctorFilter, setNursingDoctorFilter, nursingBifurcation, setNursingBifurcation, selectDoctorFilterWithPin } =
    useWorkspace();
  const { resolveDutyDoctor } = useDutyDoctor();
  const patients = usePatients();
  const { setPatients, updatePatientInDb } = usePatientActions();

  const [nursingSearch, setNursingSearch] = useState('');

  const [nursingExpandedIds, setNursingExpandedIds] = useState({});

  const toggleNursingExpanded = (patientId) => {
    setNursingExpandedIds((prev) => ({ ...prev, [patientId]: !prev[patientId] }));
  };

  // Nursing Station Vitals Input State
  const [vitalInputs, setVitalInputs] = useState({});

  // --- Nursing Station Actions ---
  const handleVitalsChange = (patientId, field, value) => {
    setVitalInputs((prev) => ({
      ...prev,
      [patientId]: {
        ...(prev[patientId] || patients.find((p) => p.id === patientId)?.vitals || { bp: '', pulse: '', temp: '', spo2: '' }),
        [field]: value,
      },
    }));
  };

  const updatePatientTriage = (patientId, triage) => {
    const target = patients.find((p) => p.id === patientId);
    setPatients(patients.map((p) => (p.id === patientId ? { ...p, triage } : p)));
    if (target) updatePatientInDb(target.dbId, { triage });
  };

  const forwardToDoctor = (patientId) => {
    const defaultVitals = { bp: '120/80', pulse: '78', temp: '98.6', spo2: '98' };
    const vitals = vitalInputs[patientId] || patients.find((p) => p.id === patientId)?.vitals || defaultVitals;

    const target = patients.find((p) => p.id === patientId);
    // Selective mode ma reception vakhte j doctor select thai gayo hoy to e j vaparo,
    // baki Automatic mode ma duty (day/time/OPD-Emergency) pramane resolve karo.
    const assignedDoc = target?.assignedDoctor
      ? target.assignedDoctor
      : resolveDutyDoctor(target?.department, target?.visitType || 'OPD').doctorName || '';
    setPatients(patients.map((p) => (p.id === patientId ? { ...p, status: 'Doctor', vitals, assignedDoctor: assignedDoc } : p)));
    updatePatientInDb(target.dbId, { status: 'Doctor', vitals, assigned_doctor: assignedDoc });

    setVitalInputs((prev) => {
      const newState = { ...prev };
      delete newState[patientId];
      return newState;
    });
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="bg-white p-1 rounded-xl border shadow-sm">
        <h1 className="text-lg font-bold text-gray-800">Nursing Station</h1>
        <p className="text-xs text-gray-500">Record vitals and assess patients before forwarding to the Medical Officer.</p>
      </div>
      <div className="bg-white p-1 rounded-xl border shadow-sm flex items-center gap-2">
        <Search size={16} className="text-gray-400 shrink-0" />
        <input
          type="text"
          value={nursingSearch}
          onChange={(e) => setNursingSearch(e.target.value)}
          placeholder="Search by UHID or patient name..."
          className="w-full outline-none text-sm"
        />
      </div>

      <div
        className={`bg-white p-2 rounded-xl border shadow-sm flex flex-wrap items-center gap-2 ${currentRole?.nursingDept ? 'hidden' : ''}`}
      >
        <span className="text-xs font-semibold text-gray-500 uppercase px-1">View:</span>
        <button
          onClick={() => setNursingBifurcation('All')}
          className={`px-3 py-1.5 rounded-full text-xs font-bold border ${nursingBifurcation === 'All' ? 'bg-gray-800 text-white border-gray-800' : 'bg-white text-gray-600 border-gray-300'}`}
        >
          All
        </button>
        <button
          onClick={() => setNursingBifurcation('OPD')}
          className={`px-3 py-1.5 rounded-full text-xs font-bold border ${nursingBifurcation === 'OPD' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-600 border-gray-300'}`}
        >
          OPD
        </button>
        <button
          onClick={() => setNursingBifurcation('Emergency')}
          className={`px-3 py-1.5 rounded-full text-xs font-bold border ${nursingBifurcation === 'Emergency' ? 'bg-red-600 text-white border-red-600' : 'bg-white text-gray-600 border-gray-300'}`}
        >
          🚨 Emergency
        </button>
        <div className="h-5 w-px bg-gray-200"></div>
        <span className="text-xs font-semibold text-gray-500 uppercase">Dept-wise:</span>
        <DepartmentPickerButton
          selected={['All', 'Emergency', 'OPD'].includes(nursingBifurcation) ? '' : nursingBifurcation}
          options={activeDepartmentNames}
          onSelect={(d) => {
            setNursingBifurcation(d);
            setNursingDoctorFilter('All');
          }}
        />
        {!['All', 'Emergency', 'OPD'].includes(nursingBifurcation) && (
          <>
            <div className="h-5 w-px bg-gray-200"></div>
            <span className="text-xs font-semibold text-gray-500 uppercase">Doctor:</span>
            <button
              onClick={() => setNursingDoctorFilter('All')}
              className={`px-2.5 py-1 rounded-full text-xs font-bold border ${nursingDoctorFilter === 'All' ? 'bg-gray-800 text-white border-gray-800' : 'bg-white text-gray-600 border-gray-300'}`}
            >
              All
            </button>
            {getDoctorListForDept(nursingBifurcation)
              .filter((d) => d.name)
              .map((doc) => (
                <button
                  key={doc.name}
                  onClick={() => selectDoctorFilterWithPin('nursingTab', nursingBifurcation, doc.name, setNursingDoctorFilter)}
                  className={`px-2.5 py-1 rounded-full text-xs font-bold border ${nursingDoctorFilter === doc.name ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-gray-600 border-gray-300'}`}
                >
                  {doc.pin ? '🔒 ' : ''}
                  {doc.name}
                </button>
              ))}
          </>
        )}
      </div>

      {currentRole?.nursingDept && (
        <div className="bg-white p-2 rounded-xl border shadow-sm flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold px-2 py-1 rounded-full bg-indigo-100 text-indigo-700">{currentRole.nursingDept}</span>
          <span className="text-xs font-semibold text-gray-500 uppercase">Doctor / Unit:</span>
          <button
            onClick={() => setNursingDoctorFilter('All')}
            className={`px-2.5 py-1 rounded-full text-xs font-bold border ${nursingDoctorFilter === 'All' ? 'bg-gray-800 text-white border-gray-800' : 'bg-white text-gray-600 border-gray-300'}`}
          >
            All
          </button>
          {getDoctorListForDept(currentRole.nursingDept)
            .filter((d) => d.name)
            .map((doc) => (
              <button
                key={doc.name}
                onClick={() => setNursingDoctorFilter(doc.name)}
                className={`px-2.5 py-1 rounded-full text-xs font-bold border ${nursingDoctorFilter === doc.name ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-gray-600 border-gray-300'}`}
              >
                {doc.name}
              </button>
            ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {patients.filter(
          (p) =>
            p.status === 'Nursing' &&
            matchesSearch(p, nursingSearch) &&
            (nursingBifurcation === 'All' ||
              (nursingBifurcation === 'Emergency'
                ? p.visitType === 'Emergency'
                : nursingBifurcation === 'OPD'
                  ? p.visitType === 'OPD'
                  : p.department === nursingBifurcation)) &&
            (nursingDoctorFilter === 'All' || getTreatingDoctor(p) === nursingDoctorFilter)
        ).length === 0 ? (
          <div className="col-span-full bg-white p-10 rounded-xl border border-dashed border-gray-300 text-center text-gray-500">
            <ActivitySquare className="w-12 h-12 mx-auto text-gray-300 mb-3" />
            <p className="font-medium">No patients currently at the Nursing Station.</p>
            <p className="text-xs mt-1">Patients registered at Reception will appear here.</p>
          </div>
        ) : (
          patients
            .filter(
              (p) =>
                p.status === 'Nursing' &&
                matchesSearch(p, nursingSearch) &&
                (nursingBifurcation === 'All' ||
                  (nursingBifurcation === 'Emergency'
                    ? p.visitType === 'Emergency'
                    : nursingBifurcation === 'OPD'
                      ? p.visitType === 'OPD'
                      : p.department === nursingBifurcation)) &&
                (nursingDoctorFilter === 'All' || getTreatingDoctor(p) === nursingDoctorFilter)
            )
            .map((p) => (
              <div key={p.id} className="bg-white rounded-xl border shadow-sm overflow-hidden flex flex-col">
                <div
                  className={`p-1 border-b flex justify-between items-center ${p.triage === 'RED' ? 'bg-red-50' : p.triage === 'YELLOW' ? 'bg-yellow-50' : 'bg-gray-50'}`}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="font-bold text-gray-900 text-lg">{p.name}</h4>
                      <span className="text-xs font-medium text-gray-500 bg-white px-2 py-0.5 rounded border">{p.uhid}</span>
                      {p.visitType === 'Emergency' && (
                        <span className="text-[10px] font-bold bg-red-600 text-white px-1.5 py-0.5 rounded">🚨 EMERGENCY</span>
                      )}
                    </div>
                    <p className="text-sm text-gray-600 mt-1">
                      {p.age} • {p.gender} • <span className="font-medium text-gray-800">{p.occupation}</span>
                    </p>
                  </div>
                  <div className="flex gap-1">
                    {['GREEN', 'YELLOW', 'RED'].map((t) => (
                      <button
                        key={t}
                        onClick={() => updatePatientTriage(p.id, t)}
                        className={`text-[10px] font-bold px-2 py-1 rounded-full border ${
                          p.triage === t
                            ? t === 'RED'
                              ? 'bg-red-600 text-white border-red-600'
                              : t === 'YELLOW'
                                ? 'bg-yellow-500 text-white border-yellow-500'
                                : 'bg-green-600 text-white border-green-600'
                            : 'bg-white text-gray-400 border-gray-300'
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="px-5 pt-3">
                  <p className="text-xs font-semibold text-gray-600 mb-1">👨‍⚕️ {getTreatingDoctor(p)}</p>
                  <button
                    onClick={() => toggleNursingExpanded(p.id)}
                    className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 flex items-center gap-1"
                  >
                    {nursingExpandedIds[p.id] ? '▲ Hide Details' : '▼ View Details (Record Vitals)'}
                  </button>
                </div>

                {nursingExpandedIds[p.id] && (
                  <div className="p-5 flex-1">
                    <h5 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">Record Vitals</h5>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">Blood Pressure (mmHg)</label>
                        <input
                          type="text"
                          placeholder="120/80"
                          value={vitalInputs[p.id]?.bp || ''}
                          onChange={(e) => handleVitalsChange(p.id, 'bp', e.target.value)}
                          className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-gray-50 focus:bg-white transition-colors"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">Heart Rate (bpm)</label>
                        <input
                          type="number"
                          placeholder="72"
                          value={vitalInputs[p.id]?.pulse || ''}
                          onChange={(e) => handleVitalsChange(p.id, 'pulse', e.target.value)}
                          className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-gray-50 focus:bg-white transition-colors"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">Temperature (°F)</label>
                        <input
                          type="number"
                          step="0.1"
                          placeholder="98.6"
                          value={vitalInputs[p.id]?.temp || ''}
                          onChange={(e) => handleVitalsChange(p.id, 'temp', e.target.value)}
                          className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-gray-50 focus:bg-white transition-colors"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">SpO2 (%)</label>
                        <input
                          type="number"
                          placeholder="98"
                          value={vitalInputs[p.id]?.spo2 || ''}
                          onChange={(e) => handleVitalsChange(p.id, 'spo2', e.target.value)}
                          className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-gray-50 focus:bg-white transition-colors"
                        />
                      </div>
                    </div>
                  </div>
                )}

                <div className="p-4 bg-gray-50 border-t flex justify-end">
                  <button
                    onClick={() => forwardToDoctor(p.id)}
                    className="bg-indigo-600 text-white px-5 py-2.5 rounded-lg text-sm font-semibold flex items-center gap-2 hover:bg-indigo-700 transition-colors shadow-sm"
                  >
                    Send to Doctor <ArrowRight size={16} />
                  </button>
                </div>
              </div>
            ))
        )}
      </div>
    </div>
  );
}
