// features/reception/components/WardAssignmentModal.jsx
// Split out of ReceptionPage.jsx (refactor: smaller files). Same JSX, same hooks; renders nothing unless its condition holds.
import { useReception } from '../state/ReceptionProvider';
import { DepartmentPickerButton } from '../../../shared/ui';

export function WardAssignmentModal() {
  const {
    activeDepartmentNames,
    admissionSelectedDept,
    admissionBedNo,
    admissionSelectedDoctor,
    confirmWardAdmission,
    getDeptInfo,
    getWardStats,
    hospitalInfo,
    selectedWardForAdmission,
    setAdmissionBedNo,
    setAdmissionSelectedDept,
    setAdmissionSelectedDoctor,
    setSelectedWardForAdmission,
    setShowWardModal,
    setWardAdmissionPatient,
    showWardModal,
    wardAdmissionPatient,
  } = useReception();

  return (
    <>
      {showWardModal && wardAdmissionPatient && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div>
              <h3 className="text-lg font-bold text-gray-900">Complete Indoor Admission</h3>
              <p className="text-xs text-gray-500">
                {wardAdmissionPatient.name} — {wardAdmissionPatient.uhid}
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1.5 uppercase tracking-wide">Indoor Department</label>
              <DepartmentPickerButton
                selected={admissionSelectedDept}
                options={activeDepartmentNames}
                onSelect={(d) => {
                  setAdmissionSelectedDept(d);
                  setAdmissionSelectedDoctor(getDeptInfo(d).doctorName || '');
                }}
                placeholder="Choose department"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1.5 uppercase tracking-wide">Doctor / Unit In-charge</label>
              {(() => {
                const deptObj = (hospitalInfo.departments || []).find((d) => d.name === admissionSelectedDept);
                const doctorList = deptObj
                  ? deptObj.doctors && deptObj.doctors.length > 0
                    ? deptObj.doctors
                    : deptObj.doctorName
                      ? [{ name: deptObj.doctorName }]
                      : []
                  : [];
                if (doctorList.length === 0) {
                  return <p className="text-xs text-gray-400 italic">No doctors/units configured for this department in Settings.</p>;
                }
                return (
                  <div className="flex flex-wrap gap-2">
                    {doctorList
                      .filter((d) => d.name)
                      .map((doc, i) => (
                        <button
                          key={i}
                          onClick={() => setAdmissionSelectedDoctor(doc.name)}
                          className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${
                            admissionSelectedDoctor === doc.name
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-white text-gray-600 border-gray-300 hover:border-indigo-300'
                          }`}
                        >
                          {doc.name}
                        </button>
                      ))}
                  </div>
                );
              })()}
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1.5 uppercase tracking-wide">Select Ward</label>
              <input
                type="text"
                value={admissionBedNo}
                onChange={(e) => setAdmissionBedNo(e.target.value)}
                placeholder="Bed No. (e.g., 4)"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-2"
              />
              {getWardStats().length === 0 ? (
                <p className="text-sm text-red-600">No wards configured. Please add wards from Settings first.</p>
              ) : (
                <div className="space-y-2">
                  {getWardStats().map((w) => (
                    <button
                      key={w.name}
                      disabled={w.available <= 0}
                      onClick={() => setSelectedWardForAdmission(w.name)}
                      className={`w-full flex justify-between items-center px-4 py-3 rounded-lg border text-left ${
                        selectedWardForAdmission === w.name
                          ? 'bg-red-600 text-white border-red-600'
                          : w.available <= 0
                            ? 'bg-gray-100 text-gray-400 border-gray-200 cursor-not-allowed'
                            : 'bg-white text-gray-800 border-gray-300 hover:border-red-300'
                      }`}
                    >
                      <span className="font-medium">{w.name}</span>
                      <span
                        className={`text-xs font-bold ${selectedWardForAdmission === w.name ? 'text-white' : w.available <= 0 ? 'text-red-500' : 'text-green-600'}`}
                      >
                        {w.available > 0 ? `${w.available} beds free` : 'FULL'}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex gap-2 pt-2">
              <button
                onClick={() => {
                  setShowWardModal(false);
                  setWardAdmissionPatient(null);
                  setAdmissionSelectedDept('');
                  setAdmissionSelectedDoctor('');
                }}
                className="flex-1 bg-white border text-gray-600 px-4 py-2.5 rounded-lg text-sm font-semibold hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                disabled={!selectedWardForAdmission || !admissionSelectedDept}
                onClick={confirmWardAdmission}
                className="flex-1 bg-red-600 text-white px-4 py-2.5 rounded-lg text-sm font-bold disabled:opacity-40 disabled:cursor-not-allowed hover:bg-red-700"
              >
                Confirm Admission
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
