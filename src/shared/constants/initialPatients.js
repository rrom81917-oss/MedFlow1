// shared/constants/initialPatients.js
// Static data. No React, no I/O.
// Extracted verbatim from App.jsx (refactor Phase 1).

// --- Initial Patients List ---
export const INITIAL_PATIENTS = [
  { id: '#9', name: 'chaudhary', age: '28y', gender: 'male', uhid: 'EHR572288', triage: 'GREEN', status: 'Doctor', complaint: 'Headache for 2 days', vitals: { bp: '120/80', pulse: '78', temp: '98.6', spo2: '98' } },
  { id: '#8', name: 'Kavitha Rao', age: '24y', gender: 'female', uhid: 'EHR100004', triage: 'GREEN', status: 'Doctor', complaint: 'Labour pain, 38 wks', vitals: { bp: '130/85', pulse: '82', temp: '99.0', spo2: '99' } },
  { id: '#7', name: 'Hadiya', age: '23y', gender: 'female', uhid: 'EHR614172', triage: 'GREEN', status: 'Doctor', complaint: 'Poor feeding in baby', vitals: { bp: '110/70', pulse: '110', temp: '98.4', spo2: '97' } },
  { id: '#3', name: 'viko', age: '58y', gender: 'male', uhid: 'EHR100003', triage: 'RED', status: 'Nursing', complaint: 'Head injury after RTA', vitals: null },
  { id: '#1', name: 'Ramesh chaudhary', age: '45y', gender: 'male', uhid: 'EHR100001', triage: 'GREEN', status: 'Pharmacy', complaint: 'Fever and body ache', vitals: { bp: '124/82', pulse: '88', temp: '101.2', spo2: '96' }, diagnoses: ['Viral Fever'], prescriptions: [{id: 1, name: 'Tab Paracetamol 500mg', dosage: '1-1-1', duration: '3 Days'}] },
];
