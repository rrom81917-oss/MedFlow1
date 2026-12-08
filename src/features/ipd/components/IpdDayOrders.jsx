// features/ipd/components/IpdDayOrders.jsx
// Split out of IpdPatientDetails.jsx (refactor: smaller files). Same JSX, same hooks; renders nothing unless its condition holds.
import { useIpdOrders } from '../hooks/useIpdOrders';
import { useConsultation } from '../../doctor';
import { Trash2, Plus } from 'lucide-react';
import { VoiceField } from '../../../shared/ui';

export function IpdDayOrders({ p }) {
  const { getActiveIpdDay } = useIpdOrders();
  const {
    addIpdAdvice,
    addIpdMedication,
    addIpdProcedure,
    handleIpdMedInputChange,
    ipdAdviceInputs,
    ipdMedInputs,
    ipdProcedureInputs,
    removeIpdAdvice,
    removeIpdMedication,
    removeIpdProcedure,
    renderCourseBadge,
    setIpdAdviceInputs,
    setIpdProcedureInputs,
    setIpdProcedureOutcome,
  } = useConsultation();

  return (
    <>
      {(p.dailyOrders || []).length === 0 ? (
        <p className="text-sm text-gray-400 italic mb-3">No days added yet — click "New Day" to start ordering.</p>
      ) : (
        (() => {
          const activeDay = getActiveIpdDay(p);
          if (!activeDay) return null;

          return (
            <div className="border rounded-lg p-3 bg-gray-50 space-y-4">
              {/* Vitals for this day — read-only (recorded by Nursing) */}
              <div>
                <h5 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">
                  Vitals — {activeDay.label} <span className="font-normal text-gray-400">(recorded by nursing staff)</span>
                </h5>
                {(activeDay.vitalsLog || []).length === 0 ? (
                  <p className="text-sm text-gray-400 italic mb-2">No readings recorded yet.</p>
                ) : (
                  <div className="space-y-1.5 mb-2">
                    {activeDay.vitalsLog.map((v) => (
                      <div key={v.id} className="grid grid-cols-5 gap-2 bg-white border rounded-lg p-2 items-center">
                        <div>
                          <p className="text-[10px] text-gray-400">Time</p>
                          <p className="text-sm font-bold text-red-600">{v.time}</p>
                        </div>
                        <div>
                          <p className="text-[10px] text-gray-400">BP</p>
                          <p className="text-sm font-semibold">{v.bp}</p>
                        </div>
                        <div>
                          <p className="text-[10px] text-gray-400">Pulse</p>
                          <p className="text-sm font-semibold">{v.pulse}</p>
                        </div>
                        <div>
                          <p className="text-[10px] text-gray-400">Temp</p>
                          <p className="text-sm font-semibold">{v.temp}</p>
                        </div>
                        <div>
                          <p className="text-[10px] text-gray-400">SpO2</p>
                          <p className="text-sm font-semibold">{v.spo2}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Medications for this day */}

              <div>
                <h5 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">
                  Medications — {activeDay.label} <span className="font-normal text-gray-400">(given status set by nursing staff)</span>
                </h5>
                {activeDay.meds.length === 0 ? (
                  <p className="text-sm text-gray-400 italic mb-2">None added for this day.</p>
                ) : (
                  <ul className="divide-y border rounded-lg bg-white mb-2">
                    {activeDay.meds.map((m) => (
                      <li key={m.id} className={`flex items-center justify-between px-3 py-2 ${m.given ? 'bg-green-50' : ''}`}>
                        <div className="flex items-center gap-2 flex-1">
                          <span className={`text-sm ${m.given ? 'text-gray-400 line-through' : 'text-gray-800'}`}>
                            <span className="font-medium">{m.name}</span> — {m.dosage}, {m.duration}
                            {renderCourseBadge(m)}
                          </span>
                          {m.given ? (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-green-100 text-green-700 shrink-0">
                              Given
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-yellow-100 text-yellow-700 shrink-0">
                              Pending
                            </span>
                          )}
                        </div>
                        <button
                          onClick={() => removeIpdMedication(p, activeDay.id, m.id)}
                          className="text-red-400 hover:text-red-600 p-1 shrink-0"
                        >
                          <Trash2 size={14} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <div className="sm:col-span-5">
                    <VoiceField
                      as="input"
                      type="text"
                      placeholder="e.g., Inj. Ceftriaxone 1g IV"
                      value={ipdMedInputs[p.id]?.name || ''}
                      onChange={(e) => handleIpdMedInputChange(p.id, 'name', e.target.value)}
                      className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-red-400 outline-none"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <input
                      type="text"
                      placeholder="Dosage (e.g., BD)"
                      value={ipdMedInputs[p.id]?.dosage ?? '1-0-1'}
                      onChange={(e) => handleIpdMedInputChange(p.id, 'dosage', e.target.value)}
                      className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-red-400 outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <input
                      type="text"
                      placeholder="Days (e.g. 7 Days)"
                      value={ipdMedInputs[p.id]?.duration ?? ''}
                      onChange={(e) => handleIpdMedInputChange(p.id, 'duration', e.target.value)}
                      className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-red-400 outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      onClick={() => addIpdMedication(p)}
                      className="w-full bg-red-600 text-white px-3 py-2 rounded-lg text-sm font-medium hover:bg-red-700 transition-colors h-full flex justify-center items-center gap-1"
                    >
                      <Plus size={16} /> Add
                    </button>
                  </div>
                </div>
              </div>

              {/* Advice for this day */}
              <div>
                <h5 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">
                  Advice / Nursing Instructions — {activeDay.label}
                </h5>
                {activeDay.advice.length === 0 ? (
                  <p className="text-sm text-gray-400 italic mb-2">None added for this day.</p>
                ) : (
                  <ul className="divide-y border rounded-lg bg-white mb-2">
                    {activeDay.advice.map((a) => (
                      <li key={a.id} className="flex items-center justify-between px-3 py-2">
                        <span className="text-sm text-gray-800">{a.text}</span>
                        <button onClick={() => removeIpdAdvice(p, activeDay.id, a.id)} className="text-red-400 hover:text-red-600 p-1">
                          <Trash2 size={14} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="flex gap-2">
                  <VoiceField
                    as="input"
                    type="text"
                    placeholder="e.g., Monitor vitals 4-hourly, NPO after midnight, elevate limb"
                    value={ipdAdviceInputs[p.id] || ''}
                    onChange={(e) => setIpdAdviceInputs((prev) => ({ ...prev, [p.id]: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addIpdAdvice(p);
                      }
                    }}
                    className="flex-1 border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-red-400 outline-none"
                  />
                  <button
                    onClick={() => addIpdAdvice(p)}
                    className="bg-gray-800 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-gray-900 flex items-center gap-1"
                  >
                    <Plus size={16} /> Add
                  </button>
                </div>
              </div>

              {/* Procedures for this day */}
              <div>
                <h5 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">
                  Procedures — {activeDay.label}
                  {(activeDay.procedures || []).length > 0 && (
                    <span className="ml-2 inline-flex items-center justify-center w-5 h-5 rounded-full bg-purple-100 text-purple-700 text-[10px] font-bold align-middle">
                      {(activeDay.procedures || []).length}
                    </span>
                  )}
                </h5>
                {(activeDay.procedures || []).length === 0 ? (
                  <p className="text-sm text-gray-400 italic mb-2">None added for this day.</p>
                ) : (
                  <ul className="divide-y border rounded-lg bg-white mb-2">
                    {activeDay.procedures.map((pr) => (
                      <li key={pr.id} className="px-3 py-2">
                        <div className="flex items-center justify-between">
                          <span className="text-sm text-gray-800">
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-purple-700 mr-2">
                              Procedure
                            </span>
                            {pr.text}
                          </span>
                          <button
                            onClick={() => removeIpdProcedure(p, activeDay.id, pr.id)}
                            className="text-red-400 hover:text-red-600 p-1"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                          <span className="text-[10px] font-bold text-gray-400 uppercase">Outcome:</span>
                          {['Successful', 'Complication', 'Failed'].map((o) => (
                            <button
                              key={o}
                              onClick={() => setIpdProcedureOutcome(p, activeDay.id, pr.id, 'outcome', o)}
                              className={`text-[10px] font-bold px-2 py-1 rounded-full border ${
                                pr.outcome === o
                                  ? o === 'Successful'
                                    ? 'bg-green-600 text-white border-green-600'
                                    : o === 'Complication'
                                      ? 'bg-yellow-500 text-white border-yellow-500'
                                      : 'bg-red-600 text-white border-red-600'
                                  : 'bg-white text-gray-400 border-gray-300'
                              }`}
                            >
                              {o}
                            </button>
                          ))}
                        </div>
                        {pr.outcome && (
                          <input
                            type="text"
                            defaultValue={pr.outcomeNotes || ''}
                            onBlur={(e) => setIpdProcedureOutcome(p, activeDay.id, pr.id, 'outcomeNotes', e.target.value)}
                            placeholder="Outcome notes (optional)..."
                            className="w-full mt-1.5 border rounded-lg px-2 py-1 text-xs"
                          />
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                <div className="flex gap-2">
                  <VoiceField
                    as="input"
                    type="text"
                    placeholder="e.g., Incision & drainage, wound dressing, catheterization"
                    value={ipdProcedureInputs[p.id] || ''}
                    onChange={(e) => setIpdProcedureInputs((prev) => ({ ...prev, [p.id]: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addIpdProcedure(p);
                      }
                    }}
                    className="flex-1 border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-purple-400 outline-none"
                  />
                  <button
                    onClick={() => addIpdProcedure(p)}
                    className="bg-purple-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-purple-700 flex items-center gap-1"
                  >
                    <Plus size={16} /> Add
                  </button>
                </div>
              </div>
            </div>
          );
        })()
      )}
    </>
  );
}
