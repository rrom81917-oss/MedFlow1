// features/doctor/components/PatientVitalsStrip.jsx
import { useState, useEffect, useRef } from 'react';
import { ageSexLabel } from '../../../domain/doctorQueue';

const txt = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '');

const Vital = ({ label, value, unit }) => (
  <div className="min-w-[64px] rounded-lg border bg-gray-50 hover:bg-indigo-50/60 hover:border-indigo-300 transition-colors px-2.5 py-1 text-center">
    <p className="text-[10px] font-semibold text-gray-500 uppercase leading-tight">{label}</p>
    <p className="text-sm font-bold text-gray-900 leading-tight">
      {value || value === '0' ? value : '--'}
      {unit && (value || value === '0') ? (
        <span className="ml-0.5 text-[9px] font-normal text-gray-400">{unit}</span>
      ) : null}
    </p>
  </div>
);

const Info = ({ label, children }) => (
  <div className="min-w-0">
    <p className="text-[10px] font-semibold text-gray-500 uppercase leading-tight">{label}</p>
    <p className="text-sm font-medium text-gray-800 leading-tight truncate">{children || '-'}</p>
  </div>
);

export function PatientVitalsStrip({ patient, treatingDoctor, onSaveVitals }) {
  const raw = patient?.vitals && typeof patient.vitals === 'object' ? patient.vitals : {};
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState({
    temp: txt(raw.temp),
    pulse: txt(raw.pulse),
    bp: txt(raw.bp),
    spo2: txt(raw.spo2),
  });

  const boxRef = useRef(null);

  useEffect(() => {
    if (!editing) {
      setDraft({
        temp: txt(raw.temp),
        pulse: txt(raw.pulse),
        bp: txt(raw.bp),
        spo2: txt(raw.spo2),
      });
    }
  }, [patient?.id, raw.temp, raw.pulse, raw.bp, raw.spo2, editing]);

  const commitSave = async () => {
    setEditing(false);
    const nextVitals = {
      ...raw,
      temp: draft.temp.trim(),
      pulse: draft.pulse.trim(),
      bp: draft.bp.trim(),
      spo2: draft.spo2.trim(),
    };

    const changed =
      nextVitals.temp !== txt(raw.temp) ||
      nextVitals.pulse !== txt(raw.pulse) ||
      nextVitals.bp !== txt(raw.bp) ||
      nextVitals.spo2 !== txt(raw.spo2);

    if (!changed || !onSaveVitals) return;

    setSaving(true);
    try {
      await onSaveVitals(nextVitals);
    } finally {
      setSaving(false);
    }
  };

  // Jyare input container ni bahar focus jay tyare auto-save
  const handleContainerBlur = (e) => {
    if (boxRef.current && !boxRef.current.contains(e.relatedTarget)) {
      commitSave();
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitSave();
    } else if (e.key === 'Escape') {
      setDraft({
        temp: txt(raw.temp),
        pulse: txt(raw.pulse),
        bp: txt(raw.bp),
        spo2: txt(raw.spo2),
      });
      setEditing(false);
    }
  };

  const triage = txt(patient?.triage);

  return (
    <div
      className="bg-white rounded-xl border shadow-sm px-4 py-2.5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2"
      data-testid="patient-strip"
    >
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 min-w-0">
        <div className="min-w-0">
          <h3 className="text-base font-bold text-gray-900 leading-tight">
            {txt(patient?.name)}{' '}
            <span className="text-sm font-medium text-gray-500">({ageSexLabel(patient)})</span>
          </h3>
          {txt(treatingDoctor) && (
            <p className="text-[11px] text-gray-500">👨‍⚕️ {txt(treatingDoctor)}</p>
          )}
        </div>
        <Info label="UHID">{txt(patient?.uhid)}</Info>
        <Info label="Occupation">{txt(patient?.occupation)}</Info>
        <Info label="Contact">{txt(patient?.contact)}</Info>
        {txt(patient?.insuranceId) && <Info label="Insurance ID">{txt(patient.insuranceId)}</Info>}
        {triage && (
          <span
            className={`text-[10px] font-bold px-2 py-1 rounded ${
              triage === 'RED' ? 'bg-red-100 text-red-700' : 'bg-gray-100 text-gray-600'
            }`}
          >
            {triage}
          </span>
        )}
      </div>

      {editing ? (
        <div
          ref={boxRef}
          onBlur={handleContainerBlur}
          onKeyDown={handleKeyDown}
          className="flex items-center gap-2"
          aria-label="Edit Vitals"
        >
          {[
            { key: 'temp', label: 'Temp (°F)', placeholder: '98.6', width: 'w-[68px]' },
            { key: 'pulse', label: 'Pulse', placeholder: '78', width: 'w-[62px]' },
            { key: 'bp', label: 'BP', placeholder: '120/80', width: 'w-[78px]' },
            { key: 'spo2', label: 'SpO2 %', placeholder: '99', width: 'w-[62px]' },
          ].map((f, idx) => (
            <div
              key={f.key}
              className={`${f.width} rounded-lg border border-indigo-400 bg-indigo-50/40 px-2 py-1 text-center`}
            >
              <label className="block text-[9px] font-semibold text-indigo-700 uppercase leading-tight">
                {f.label}
              </label>
              <input
                type="text"
                autoFocus={idx === 0}
                value={draft[f.key]}
                placeholder={f.placeholder}
                onChange={(e) => setDraft((prev) => ({ ...prev, [f.key]: e.target.value }))}
                className="w-full bg-transparent text-center text-sm font-bold text-gray-900 focus:outline-none"
              />
            </div>
          ))}
        </div>
      ) : (
        <div
          role="button"
          tabIndex={0}
          title="Vitals edit karva click karo"
          onClick={() => setEditing(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') setEditing(true);
          }}
          className="flex items-center gap-2 cursor-pointer"
          aria-label="Vitals"
        >
          <Vital label="Temp (T)" value={draft.temp} unit="°F" />
          <Vital label="Pulse (P)" value={draft.pulse} unit="bpm" />
          <Vital label="BP" value={draft.bp} unit="mmHg" />
          <Vital label="SpO2" value={draft.spo2} unit="%" />
          {saving && <span className="text-[10px] text-indigo-600 font-medium">Saving...</span>}
        </div>
      )}
    </div>
  );
}
