// features/doctor/components/ConsultStepper.jsx
// Horizontal 5-step progress bar (replaces the old vertical stepper). Same step ids as before.
import { ClipboardCheck, FlaskConical, FileText, Stethoscope, Pill, Check } from 'lucide-react';

export const CONSULT_STEPS = [
  { id: 'history', label: 'History & Symptoms', icon: ClipboardCheck },
  { id: 'exams', label: 'Examination & Investigation', icon: FlaskConical },
  { id: 'findings', label: 'Clinical Summary', icon: FileText },
  { id: 'diagnosis', label: 'Diagnosis', icon: Stethoscope },
  { id: 'plan', label: 'Rx (Treatment Plan)', icon: Pill },
];

export function ConsultStepper({ consultStep, onSelect }) {
  const activeIdx = CONSULT_STEPS.findIndex((s) => s.id === consultStep);
  return (
    <nav className="bg-white rounded-xl border shadow-sm px-3 py-2 overflow-x-auto" aria-label="Consultation steps">
      <ol className="flex items-center min-w-max">
        {CONSULT_STEPS.map((step, idx) => {
          const isActive = idx === activeIdx;
          const isDone = idx < activeIdx;
          return (
            <li key={step.id} className="flex items-center flex-1 last:flex-none">
              <button
                type="button"
                onClick={() => onSelect(step.id)}
                aria-current={isActive ? 'step' : undefined}
                className="flex items-center gap-2 text-left py-1 pr-2"
              >
                <span
                  className={`w-8 h-8 rounded-full border-2 flex items-center justify-center shrink-0 ${
                    isActive
                      ? 'border-indigo-600 text-indigo-600 bg-indigo-50'
                      : isDone
                        ? 'border-green-500 text-white bg-green-500'
                        : 'border-gray-300 text-gray-400 bg-white'
                  }`}
                >
                  {isDone ? <Check size={15} /> : <step.icon size={15} />}
                </span>
                <span className={`text-xs sm:text-sm whitespace-nowrap ${isActive ? 'font-bold text-gray-900' : isDone ? 'text-gray-600' : 'text-gray-400'}`}>
                  {step.label}
                </span>
              </button>
              {idx < CONSULT_STEPS.length - 1 && <div className={`h-px flex-1 min-w-[16px] mx-1 ${isDone ? 'bg-green-400' : 'bg-gray-200'}`} />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
