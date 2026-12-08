// features/reception/views/ReceptionPage.jsx
import { ReceptionProvider, useReception } from '../state/ReceptionProvider';
import { ReceptionDesk } from '../components/ReceptionDesk';
import { ReceptionDashboard } from '../components/ReceptionDashboard';
import { AdmissionDesk } from '../components/AdmissionDesk';
import { WardAssignmentModal } from '../components/WardAssignmentModal';

function ReceptionShell(props) {
  const {
    currentRole,
    receptionSubTab,
    renderBilling,
    renderRegSuccessModal,
  } = useReception();

  const activeSub = currentRole?.sub || receptionSubTab || 'opd';

  return (
    <div className="max-w-6xl mx-auto space-y-6 p-4">
      {(activeSub === 'opd' || activeSub === 'emergency') && <ReceptionDesk {...props} />}
      {activeSub === 'admission' && <AdmissionDesk />}
      {activeSub === 'dashboard' && <ReceptionDashboard />}
      {activeSub === 'billing' && typeof renderBilling === 'function' && renderBilling()}

      <WardAssignmentModal />
      {typeof renderRegSuccessModal === 'function' && renderRegSuccessModal()}
    </div>
  );
}

export function ReceptionPage(props) {
  return (
    <ReceptionProvider {...props}>
      <ReceptionShell {...props} />
    </ReceptionProvider>
  );
}

export default ReceptionPage;
