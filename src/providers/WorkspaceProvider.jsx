// providers/WorkspaceProvider.jsx
// Cross-tab "workspace" state: the filters / view selections that several tabs read or that login + role presets set
// (e.g. a nurse logging in for the Cardiology bifurcation pre-selects it on the Nursing tab).
// Page-local state (search boxes, expanded cards, drafts) does NOT belong here - it stays inside each feature page.
import { createContext, useContext, useState } from 'react';
import { useHospitalSettings } from './HospitalSettingsProvider';
import { showToast } from '../shared/ui/toast';
import { loadSession } from '../shared/utils/session';

const WorkspaceContext = createContext(null);

export function WorkspaceProvider({ children }) {
  const { getDoctorListForDept } = useHospitalSettings();

  // Which tab is open (restored from the saved session after a refresh)
  const [activeTab, setActiveTab] = useState(() => loadSession()?.activeTab || 'reception');

  const [reviewDoctorFilter, setReviewDoctorFilter] = useState('All');
  const [doctorFilterUnlocked, setDoctorFilterUnlocked] = useState({});   // { [filterKey]: doctorName } PIN-unlocked doctor filters
  const [doctorTabDoctorFilter, setDoctorTabDoctorFilter] = useState('All');
  const [nursingDoctorFilter, setNursingDoctorFilter] = useState('All');
  const [receptionSubTab, setReceptionSubTab] = useState('opd'); // 'opd' | 'emergency' | 'admission'
  const [nursingBifurcation, setNursingBifurcation] = useState('All'); // 'All' | 'Emergency' | <dept name>
  const [ipdDoctorFilter, setIpdDoctorFilter] = useState('All');
  const [ipdNurseWardFilter, setIpdNurseWardFilter] = useState('All');
  const [labCategoryFilter, setLabCategoryFilter] = useState('All');
  const [ipdActiveDayMap, setIpdActiveDayMap] = useState({});     // { [patientId]: dayId } active IPD day tab per patient (doctor + nurse views)

  // Ward-admission workflow, shared by Reception (ward modal) and the Doctor (admit from consultation / IPD):
  const [showWardModal, setShowWardModal] = useState(false);
  const [selectedWardForAdmission, setSelectedWardForAdmission] = useState('');
  const [admissionSelectedDept, setAdmissionSelectedDept] = useState('');
  const [admissionSelectedDoctor, setAdmissionSelectedDoctor] = useState('');
  const [wardAdmissionPatient, setWardAdmissionPatient] = useState(null);

  // Doctor filters can be PIN-protected per doctor (Settings). Unlocking is remembered per filter until logout/refresh.
  const selectDoctorFilterWithPin = (filterKey, deptName, doctorName, setFilterFn) => {
    if (doctorName === 'All') { setFilterFn('All'); return; }
    if (doctorFilterUnlocked[filterKey] === doctorName) { setFilterFn(doctorName); return; }
    const docObj = getDoctorListForDept(deptName).find(d => d.name === doctorName);
    const requiredPin = docObj?.pin;
    if (!requiredPin) {
      setFilterFn(doctorName);
      setDoctorFilterUnlocked(prev => ({ ...prev, [filterKey]: doctorName }));
      return;
    }
    const entered = window.prompt(`Enter PIN to view ${doctorName}'s patients:`);
    if (entered === null) return;
    if (entered === requiredPin) {
      setFilterFn(doctorName);
      setDoctorFilterUnlocked(prev => ({ ...prev, [filterKey]: doctorName }));
    } else {
      showToast('Incorrect PIN.');
    }
  };

  const value = {
    reviewDoctorFilter, setReviewDoctorFilter, doctorFilterUnlocked, setDoctorFilterUnlocked,
    doctorTabDoctorFilter, setDoctorTabDoctorFilter, nursingDoctorFilter, setNursingDoctorFilter,
    receptionSubTab, setReceptionSubTab, nursingBifurcation, setNursingBifurcation,
    ipdDoctorFilter, setIpdDoctorFilter, ipdNurseWardFilter, setIpdNurseWardFilter,
    labCategoryFilter, setLabCategoryFilter, ipdActiveDayMap, setIpdActiveDayMap,
    showWardModal, setShowWardModal, selectedWardForAdmission, setSelectedWardForAdmission,
    admissionSelectedDept, setAdmissionSelectedDept, admissionSelectedDoctor, setAdmissionSelectedDoctor,
    wardAdmissionPatient, setWardAdmissionPatient,
    selectDoctorFilterWithPin, activeTab, setActiveTab,
  };
  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used inside <WorkspaceProvider>');
  return ctx;
}
