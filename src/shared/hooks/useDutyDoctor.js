// shared/hooks/useDutyDoctor.js
// Picks the doctor to auto-assign for a department + visit type (on duty now, else first listed; with odd/even
// load-balancing across active patients when enabled in Settings). Pure logic: domain/departments.js.
import { useHospitalSettings, usePatients } from '../../providers';
import { resolveDutyDoctor as pickDutyDoctor } from '../../domain/departments';

export function useDutyDoctor() {
  const { hospitalInfo } = useHospitalSettings();
  const patients = usePatients();
  const resolveDutyDoctor = (deptName, visitType = 'OPD') => pickDutyDoctor(hospitalInfo, patients, deptName, visitType);
  return { resolveDutyDoctor };
}
