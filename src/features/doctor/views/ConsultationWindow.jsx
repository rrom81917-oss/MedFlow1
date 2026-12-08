// features/doctor/views/ConsultationWindow.jsx
import { ArrowLeft } from 'lucide-react';
import { useAuth, useHospitalSettings, usePatients } from '../../../providers';
import TechoAlertBanner from '../../../components/TechoAlertBanner';
import { useConsultation } from '../state/ConsultationProvider';
import { PatientVitalsStrip } from '../components/PatientVitalsStrip';
import { ConsultStepper } from '../components/ConsultStepper';
import { ReferralsBox } from '../components/ReferralsBox';
import { HistoryStep } from '../steps/HistoryStep';
import { ExamsStep } from '../steps/ExamsStep';
import { FindingsStep } from '../steps/FindingsStep';
import { DiagnosisStep } from '../steps/DiagnosisStep';
import { PlanStep } from '../steps/PlanStep';

export function ConsultationWindow() {
  const { getTreatingDoctor } = useHospitalSettings();
  const { currentRole } = useAuth();
  const { updatePatient } = usePatients();
  const {
    activePatient,
    consultStep,
    setConsultStep,
    setSelectedPatientId,
    acceptedDiagnosis,
    prescriptions,
  } = useConsultation();
  const showReferrals = consultStep === 'diagnosis';

  const handleSaveVitals = async (nextVitals) => {
    if (!activePatient?.id) return;
    await updatePatient(activePatient.id, { vitals: nextVitals });
  };

  return (
    <div className="flex flex-col h-full min-h-0 gap-3">
      <div className="flex items-center">
        <button
          type="button"
          onClick={() => setSelectedPatientId(null)}
          className="flex items-center gap-1.5 text-sm font-semibold text-indigo-600 hover:text-indigo-800"
        >
          <ArrowLeft size={16} /> Back to Queue
        </button>
      </div>

      <PatientVitalsStrip
        patient={activePatient}
        treatingDoctor={getTreatingDoctor(activePatient)}
        onSaveVitals={handleSaveVitals}
      />

      <TechoAlertBanner
        facilityId={currentRole?.hospitalId}
        patient={activePatient}
        diagnoses={acceptedDiagnosis}
        prescriptions={prescriptions}
        deliveryDetails={activePatient?.deliveryDetails}
      />

      <ConsultStepper consultStep={consultStep} onSelect={setConsultStep} />

      <div
        className={`flex-1 min-h-0 grid gap-4 ${
          showReferrals ? 'lg:grid-cols-[minmax(0,1fr)_300px]' : 'grid-cols-1'
        }`}
      >
        <div className="bg-white rounded-xl border shadow-sm flex flex-col overflow-hidden min-h-[420px] lg:min-h-0">
          <HistoryStep />
          <ExamsStep />
          <FindingsStep />
          <DiagnosisStep />
          <PlanStep />
        </div>

        {showReferrals && (
          <aside className="min-h-0 overflow-y-auto">
            <ReferralsBox />
          </aside>
        )}
      </div>
    </div>
  );
}
