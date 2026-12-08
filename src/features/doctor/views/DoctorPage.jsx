// features/doctor/views/DoctorPage.jsx
// Doctor's Desk = two screens. Default: the patient queue (DoctorQueueView). [ Rx ] selects a patient -> ConsultationWindow;
// "Back to Queue" clears the selection. The header (title + department + doctor/date/online) lives in the app shell.
import { Component } from 'react';
import { useConsultation } from '../state/ConsultationProvider';
import { DoctorQueueView } from './DoctorQueueView';
import { ConsultationWindow } from './ConsultationWindow';
import { AdmissionRequestModal } from '../steps/AdmissionRequestModal';

// Names of patient fields that hold an empty object - the usual cause of React error #31 (shown on the error screen).
const emptyObjectFields = (p) =>
  Object.entries(p || {})
    .filter(([, v]) => v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 0)
    .map(([k]) => k);

// If the consultation screen ever throws, show a message + "Back to Queue" instead of a blank page.
class ConsultErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error) {
    console.error('Consultation window crashed:', error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="bg-white p-8 rounded-xl border border-red-200 text-center space-y-3">
        <p className="text-sm font-bold text-red-700">Consultation screen could not open.</p>
        <p className="text-xs text-gray-500 break-words">{String(this.state.error?.message || this.state.error)}</p>
        {emptyObjectFields(this.props.patient).length > 0 && (
          <p className="text-xs text-red-600 break-words">Fields with empty object {'{}'}: {emptyObjectFields(this.props.patient).join(', ')}</p>
        )}
        <button
          type="button"
          onClick={() => {
            this.setState({ error: null });
            this.props.onBack();
          }}
          className="bg-indigo-600 text-white text-sm font-bold px-4 py-2 rounded-lg"
        >
          Back to Queue
        </button>
      </div>
    );
  }
}

export function DoctorPage() {
  const { activePatient, setSelectedPatientId } = useConsultation();

  return (
    <>
      <div className="flex flex-col h-full">
        {activePatient ? (
          <ConsultErrorBoundary key={activePatient.id} patient={activePatient} onBack={() => setSelectedPatientId(null)}>
            <ConsultationWindow />
          </ConsultErrorBoundary>
        ) : (
          <DoctorQueueView />
        )}
      </div>
      <AdmissionRequestModal />
    </>
  );
}
