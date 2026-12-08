// domain/dutyRoster.js
// Pure business rules. No React, no I/O, no component state: input in, output out. Unit-tested.
// Extracted verbatim from App.jsx (refactor Phase 1).
import { WEEKDAYS } from '../shared/constants/schedule';

export const getDoctorDutySlots = (doc) => {
  if (doc.dutySlots && doc.dutySlots.length > 0) return doc.dutySlots;
  // Juna data format (single days[]/dutyType/startTime/endTime) hoy to slots ma convert karo
  if (doc.days && doc.days.length > 0) {
    return doc.days.map(day => ({ day, type: doc.dutyType || 'Both', start: doc.startTime || '', end: doc.endTime || '' }));
  }
  return [{ day: 'All', type: doc.dutyType || 'Both', start: doc.startTime || '', end: doc.endTime || '' }];
};

export const isTimeInRange = (start, end) => {
  if (!start || !end) return true; // time set na kari hoy to hammesha valid
  const now = new Date();
  const cur = now.getHours() * 60 + now.getMinutes();
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  const s = sh * 60 + sm, e = eh * 60 + em;
  if (s <= e) return cur >= s && cur <= e;
  return cur >= s || cur <= e; // overnight duty (e.g. 20:00-08:00)
};

// True if the doctor has ANY duty slot (OPD / IPD / both) covering the current day and time.
export const doctorOnDutyNowAnyType = (doc) => {
  const todayName = WEEKDAYS[new Date().getDay()];
  return getDoctorDutySlots(doc).some(slot => {
    const dayOk = !slot.day || slot.day === 'All' || slot.day === todayName;
    const timeOk = isTimeInRange(slot.start, slot.end);
    return dayOk && timeOk;
  });
};

// True if the doctor has a duty slot covering today + now for this visit type (OPD / IPD; 'Both' slots match either).
export const doctorOnDutyNow = (doc, visitType) => {
  const todayName = WEEKDAYS[new Date().getDay()];
  return getDoctorDutySlots(doc).some(slot => {
    const dayOk = !slot.day || slot.day === 'All' || slot.day === todayName;
    const typeOk = !slot.type || slot.type === 'Both' || slot.type === visitType;
    const timeOk = isTimeInRange(slot.start, slot.end);
    return dayOk && typeOk && timeOk;
  });
};
