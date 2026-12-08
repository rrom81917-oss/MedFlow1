// features/doctor/components/DoctorDeptSelect.jsx
// "Department [Select]" control shown in the app header on the Doctor's Desk.
// In the queue it is the same department picker as before; inside a consultation it is a read-only label.
import { DepartmentPickerButton } from '../../../shared/ui';
import { useHospitalSettings, useWorkspace } from '../../../providers';
import { useConsultation } from '../state/ConsultationProvider';

export function DoctorDeptSelect() {
  const { activeDepartmentNames, loggedDoctor } = useHospitalSettings();
  const { setDoctorTabDoctorFilter } = useWorkspace();
  const { doctorDeptFilter, setDoctorDeptFilter, activePatient } = useConsultation();

  if (activePatient) {
    const dept = doctorDeptFilter !== 'All' ? doctorDeptFilter : activePatient.department;
    return (
      <div className="flex items-center gap-1.5 ml-4 normal-case">
        <span className="text-xs font-semibold text-gray-500">Department:</span>
        <span className="px-2.5 py-1 rounded-lg text-xs font-semibold border bg-gray-50 text-gray-700 border-gray-200">{dept || '-'}</span>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1.5 ml-4 normal-case">
      <span className="text-xs font-semibold text-gray-500">Department:</span>
      <DepartmentPickerButton
        selected={doctorDeptFilter === 'All' ? '' : doctorDeptFilter}
        options={activeDepartmentNames}
        onSelect={(d) => {
          setDoctorDeptFilter(d);
          setDoctorTabDoctorFilter(loggedDoctor || 'All');
        }}
        placeholder="Select"
      />
    </div>
  );
}
