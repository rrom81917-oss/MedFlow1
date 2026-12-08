// domain/departments.js
// Pure department / doctor selectors. They take hospitalInfo explicitly; the bound versions
// (no hospitalInfo argument) are exposed by useHospitalSettings().
import { doctorOnDutyNowAnyType, doctorOnDutyNow } from './dutyRoster';

// Department's doctor for display/printing: prefers a doctor currently on duty, else the first listed,
// else the hospital default doctor.
export const getDeptInfo = (hospitalInfo, deptName) => {
  const d = (hospitalInfo.departments || []).find(x => x.name === deptName);
  if (!d) return { doctorName: hospitalInfo.doctorName, doctorSign: hospitalInfo.doctorSign };

  const doctorList = (d.doctors && d.doctors.length > 0)
      ? d.doctors
      : (d.doctorName ? [{ name: d.doctorName, sign: d.doctorSign }] : []);

  if (doctorList.length === 0) {
    return { doctorName: hospitalInfo.doctorName, doctorSign: hospitalInfo.doctorSign };
  }

  const eligible = doctorList.filter(doc => doctorOnDutyNowAnyType(doc));
  const chosen = eligible[0] || doctorList[0];

  return {
    doctorName: chosen.name || hospitalInfo.doctorName,
    doctorSign: chosen.sign || hospitalInfo.doctorSign,
    allDoctors: doctorList,
  };
};

// Who treats this patient: IPD doctor, else the assigned doctor, else the department's doctor.
export const getTreatingDoctor = (hospitalInfo, p) =>
  p.ipdDoctorName || p.assignedDoctor || getDeptInfo(hospitalInfo, p.department).doctorName || '';

// Doctors configured for a department (new `doctors[]` list, or the legacy single doctorName/doctorPin).
export const getDoctorListForDept = (hospitalInfo, deptName) => {
  const d = (hospitalInfo.departments || []).find(x => x.name === deptName);
  if (!d) return [];
  return (d.doctors && d.doctors.length > 0) ? d.doctors : (d.doctorName ? [{ name: d.doctorName, pin: d.doctorPin }] : []);
};

// Doctor (name, signature, registration no.) to print on a patient's documents.
export const getPatientDoctor = (hospitalInfo, patient) => {
  const dept = patient.ipdDepartment || patient.department;
  const di = getDeptInfo(hospitalInfo, dept);
  const name = patient.ipdDoctorName || patient.assignedDoctor || di.doctorName || hospitalInfo.doctorName;
  const found = getDoctorListForDept(hospitalInfo, dept).find(d => d.name === name);
  let sign = found?.sign || '';
  if (!sign && name === di.doctorName) sign = di.doctorSign || '';
  if (!sign && name === hospitalInfo.doctorName) sign = hospitalInfo.doctorSign || '';
  return { name, sign, regNo: found?.regNo || '' };
};

// The logged-in doctor's name (doctor / ipd_doctor roles only), else null.
export const getLoggedDoctor = (currentRole) =>
  ['doctor', 'ipd_doctor'].includes(currentRole?.role) ? (currentRole?.doctorName || null) : null;

// Doctors see only their own patients (assigned, IPD, treating, or referred to them); every other role sees all.
export const canDoctorSee = (hospitalInfo, loggedDoctor, p) => {
  if (!loggedDoctor) return true;
  if (p.assignedDoctor === loggedDoctor || p.ipdDoctorName === loggedDoctor) return true;
  if (getTreatingDoctor(hospitalInfo, p) === loggedDoctor) return true;
  return (p.referrals || []).some(r =>
    r.toDoctor
      ? r.toDoctor === loggedDoctor
      : getDoctorListForDept(hospitalInfo, r.toDept).some(d => d.name === loggedDoctor)
  );
};

// Doctor to auto-assign for a department + visit type: the one on duty now, else the first listed, else the hospital default.
export const resolveDutyDoctor = (hospitalInfo, patients, deptName, visitType = 'OPD') => {
  const d = (hospitalInfo.departments || []).find(x => x.name === deptName);
  const doctorList = d
      ? ((d.doctors && d.doctors.length > 0) ? d.doctors : (d.doctorName ? [{ name: d.doctorName, sign: d.doctorSign }] : []))
      : [];
  if (doctorList.length === 0) return { doctorName: hospitalInfo.doctorName, doctorSign: hospitalInfo.doctorSign };

  const eligible = doctorList.filter(doc => doctorOnDutyNow(doc, visitType));
  const pool = eligible.length > 0 ? eligible : doctorList;

  let chosen = pool[0];
  if (pool.length > 1 && hospitalInfo.oddEvenEnabled) {
    // Load-balance: aa slot ma jena naam sathi sauthi ochha active patients
    // assign thaya hoy tene next patient aapo (odd-even jevo automatic vahenchvano)
    const counts = pool.map(doc => patients.filter(p => p.assignedDoctor === doc.name && p.status !== 'Discharged').length);
    let minIdx = 0;
    for (let i = 1; i < counts.length; i++) if (counts[i] < counts[minIdx]) minIdx = i;
    chosen = pool[minIdx];
  }
  return { doctorName: chosen.name || hospitalInfo.doctorName, doctorSign: chosen.sign || hospitalInfo.doctorSign, allDoctors: doctorList };
};
