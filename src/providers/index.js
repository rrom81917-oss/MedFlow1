// providers - public API. Add each new provider here AND to app/Providers.jsx.
export { ToastProvider, useToast } from './ToastProvider';
export { AuthProvider, useAuth } from './AuthProvider';
export { HospitalSettingsProvider, useHospitalSettings } from './HospitalSettingsProvider';
export { InventoryProvider, useInventory } from './InventoryProvider';
export { PatientsProvider, usePatients, usePatientActions } from './PatientsProvider';
export { WorkspaceProvider, useWorkspace } from './WorkspaceProvider';
