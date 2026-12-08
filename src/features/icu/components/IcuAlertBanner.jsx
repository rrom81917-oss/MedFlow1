// features/icu/components/IcuAlertBanner.jsx
// Red banner on top of every Doctor tab while any ICU bed is Critical (optional chime).
import { useMemo, useState, useEffect, useRef } from 'react';
import { useWorkspace } from '../../../providers';
import { evaluateIcu } from '../../../domain/icu';
import { useIcu } from '../state/IcuProvider';

const chime = () => {
  try {
    const C = window.AudioContext || window.webkitAudioContext;
    const ctx = new C();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.15, ctx.currentTime + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.6);
    o.connect(g);
    g.connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.65);
  } catch {
    /* ignore */
  }
};

export function IcuAlertBanner() {
  const { icu, icuEnabled, setIpdIcuView } = useIcu();
  const { setActiveTab } = useWorkspace();
  const alerts = useMemo(
    () =>
      (icu.beds || [])
        .filter((b) => b.patient_id)
        .map((b) => ({ bed: b, ev: evaluateIcu(icu.latest[b.id]) }))
        .filter((x) => x.ev.level === 'Critical'),
    [icu.beds, icu.latest]
  );
  const [sound, setSound] = useState(false);
  const prev = useRef('');
  const sig = alerts.map((a) => a.bed.id + ':' + a.ev.reasons.join(',')).join('|');
  useEffect(() => {
    if (sig && sig !== prev.current && sound) chime();
    prev.current = sig;
  }, [sig, sound]);

  if (!icuEnabled || !alerts.length) return null;
  return (
    <div className="mb-4 bg-red-600 text-white rounded-xl p-3 shadow-lg animate-pulse">
      <div className="flex items-center justify-between gap-2">
        <p className="font-bold text-sm">🚨 CRITICAL ICU ALERT ({alerts.length})</p>
        <div className="flex gap-2">
          <button
            onClick={() => {
              setSound((s) => !s);
              if (!sound) chime();
            }}
            className="text-xs font-bold bg-white/20 rounded px-2 py-1"
          >
            {sound ? '🔔 Sound ON' : '🔕 Sound OFF'}
          </button>
          <button
            onClick={() => {
              setActiveTab('ipd');
              setIpdIcuView(true);
            }}
            className="text-xs font-bold bg-white text-red-700 rounded px-2 py-1"
          >
            Open ICU Monitor
          </button>
        </div>
      </div>
      <ul className="mt-1 space-y-0.5 text-sm">
        {alerts.map(({ bed, ev }) => (
          <li key={bed.id}>
            Critical Alert: Bed {bed.bed_code} ({bed.patients?.name || '-'}) — NEWS2: {ev.news2 ?? '-'} | qSOFA: {ev.qsofa ?? '-'}/3
            {ev.qsofa >= 2 ? ' (Suspected Sepsis/Shock)' : ''} — {ev.reasons.join('; ')} — Review immediately
          </li>
        ))}
      </ul>
    </div>
  );
}
