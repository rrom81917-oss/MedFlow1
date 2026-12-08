// features/ipd/hooks/useIpdOrders.js
// Moved from App.jsx (refactor Phase 5). Reads what it needs from the providers; returns the same functions App.jsx used to define inline.
import { useRef } from 'react';
import { autoQueueDayMeds } from '../../../domain/medications';
import { usePatientActions, useWorkspace } from '../../../providers';

export function useIpdOrders() {
  const { setPatients, updatePatientInDb } = usePatientActions();
  const { ipdActiveDayMap } = useWorkspace();

  const ipdVitalRefs = useRef({});

  // { [patientId]: { time, bp, pulse, temp, spo2 } refs }

  const setIpdVitalRef = (patientId, field, el) => {
    if (!ipdVitalRefs.current[patientId]) ipdVitalRefs.current[patientId] = {};
    ipdVitalRefs.current[patientId][field] = el;
  };

  const getActiveIpdDay = (patient) => {
    const days = patient.dailyOrders || [];
    const activeId = ipdActiveDayMap[patient.id];
    return days.find((d) => d.id === activeId) || days[days.length - 1] || null;
  };

  const saveIpdDailyOrders = (patient, updatedDays, baseRequests = patient.ipdDrugRequests || []) => {
    let days = updatedDays;
    let requests = baseRequests;
    if (patient.status === 'IPD') {
      const q = autoQueueDayMeds(days, requests);
      days = q.days;
      requests = q.requests;
    }
    setPatients((prev) => prev.map((p) => (p.id === patient.id ? { ...p, dailyOrders: days, ipdDrugRequests: requests } : p)));
    updatePatientInDb(patient.dbId, { daily_orders: days, ipd_drug_requests: requests });
  };

  const toggleIpdMedGiven = (patient, dayId, medId) => {
    const updatedDays = (patient.dailyOrders || []).map((d) =>
      d.id === dayId ? { ...d, meds: d.meds.map((m) => (m.id === medId ? { ...m, given: !m.given } : m)) } : d
    );
    saveIpdDailyOrders(patient, updatedDays);
  };

  const IPD_DEFAULT_VITALS = { bp: '120/80', pulse: '78', temp: '98.6', spo2: '98' };

  const saveIpdDayVitals = (patient) => {
    const activeDay = getActiveIpdDay(patient);
    if (!activeDay) return;
    const refs = ipdVitalRefs.current[patient.id] || {};
    const defaultTime = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });

    const timeVal = refs.time?.value?.trim();
    const bpVal = refs.bp?.value?.trim();
    const pulseVal = refs.pulse?.value?.trim();
    const tempVal = refs.temp?.value?.trim();
    const spo2Val = refs.spo2?.value?.trim();

    const newReading = {
      id: Date.now() + Math.random(),
      time: timeVal || defaultTime,
      bp: bpVal || IPD_DEFAULT_VITALS.bp,
      pulse: pulseVal || IPD_DEFAULT_VITALS.pulse,
      temp: tempVal || IPD_DEFAULT_VITALS.temp,
      spo2: spo2Val || IPD_DEFAULT_VITALS.spo2,
    };

    const updatedDays = (patient.dailyOrders || []).map((d) =>
      d.id === activeDay.id ? { ...d, vitalsLog: [...(d.vitalsLog || []), newReading] } : d
    );
    saveIpdDailyOrders(patient, updatedDays);

    // Input fields khali kari do (uncontrolled, DOM direct clear)
    ['time', 'bp', 'pulse', 'temp', 'spo2'].forEach((f) => {
      if (refs[f]) refs[f].value = '';
    });
  };

  return { getActiveIpdDay, saveIpdDailyOrders, saveIpdDayVitals, toggleIpdMedGiven, ipdVitalRefs, setIpdVitalRef, IPD_DEFAULT_VITALS };
}
