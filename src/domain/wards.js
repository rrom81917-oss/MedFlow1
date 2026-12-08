// domain/wards.js
// Pure ward / department selectors derived from hospital settings + the patient list.
import { DEPARTMENTS } from '../shared/constants/departments';

// Per-ward occupancy: IPD patients currently in each ward vs. capacity.
export const computeWardStats = (wards, patients) =>
  (wards || []).map(w => {
    const occupied = patients.filter(p => p.status === 'IPD' && p.ward === w.name).length;
    return { ...w, occupied, available: Math.max(w.capacity - occupied, 0) };
  });

// Departments that are switched on in Settings; if none are, every standard department is offered.
export const getActiveDepartmentNames = (departments) =>
  (departments && departments.some(d => d.active))
    ? departments.filter(d => d.active).map(d => d.name)
    : DEPARTMENTS;
