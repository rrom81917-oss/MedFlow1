// app/Providers.jsx
// Single composition point for all context providers (outermost first).
// Order matters: everything below AuthProvider reads currentRole.hospitalId.
import {
  ToastProvider, AuthProvider, HospitalSettingsProvider, WorkspaceProvider, InventoryProvider, PatientsProvider,
} from '../providers';
import { ConsultationProvider } from '../features/doctor';
import { PmjayProvider } from '../features/pmjay';
import { IcuProvider } from '../features/icu';

export function Providers({ children }) {
  return (
    <ToastProvider>
      <AuthProvider>
        <HospitalSettingsProvider>
          <WorkspaceProvider>
            <InventoryProvider>
              <PatientsProvider>
                <PmjayProvider>
                  <IcuProvider>
                    <ConsultationProvider>{children}</ConsultationProvider>
                  </IcuProvider>
                </PmjayProvider>
              </PatientsProvider>
            </InventoryProvider>
          </WorkspaceProvider>
        </HospitalSettingsProvider>
      </AuthProvider>
    </ToastProvider>
  );
}
