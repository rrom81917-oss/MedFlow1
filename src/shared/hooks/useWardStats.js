// shared/hooks/useWardStats.js
// Moved from App.jsx (refactor Phase 5). Reads what it needs from the providers; returns the same functions App.jsx used to define inline.
import { computeWardStats } from '../../domain/wards';
import { useHospitalSettings, usePatients } from '../../providers';

export function useWardStats() {
  const { hospitalInfo } = useHospitalSettings();
  const patients = usePatients();

  const getWardStats = () => computeWardStats(hospitalInfo.wards, patients);

  return { getWardStats };
}
