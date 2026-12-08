// features/icu/components/IcuMonitor.jsx
// "ICU Monitor (Live)" inside the IPD Doctor tab: bed cards, admit/free bed, quick grid, tele-ICU share link, Pi bridge drawer.
import { useState, useEffect } from 'react';
import { useAuth, useHospitalSettings, usePatients } from '../../../providers';
import { evaluateIcu } from '../../../domain/icu';
import {
  assignIcuBed, freeIcuBed, insertIcuBed, setIcuBridgeId, insertIcuShareLink,
} from '../../../services/supabase/icuRepo';
import { PI_SCRIPT } from './icuPiScript';
import { Telemetry, LEVEL_CLS, ago, copyText } from './IcuTelemetry';
import { IcuQuickGrid } from './IcuQuickGrid';
import { useIcu } from '../state/IcuProvider';

// ---------- BED CARD ----------
function BedCard({ bed, v, onAdmit, onQuick, onShare, onFree }) {
  const empty = !bed.patient_id;
  const ev = evaluateIcu(v);
  const level = empty ? 'Empty' : ev.level;
  const pt = bed.patients;
  return (
    <div
      className={`bg-slate-900 text-white rounded-xl p-3 border-2 ${level === 'Critical' ? 'border-red-500' : level === 'Watch' ? 'border-amber-500' : 'border-slate-700'}`}
    >
      <div className="flex items-center justify-between mb-2">
        <div>
          <p className="font-bold text-lg tracking-wide">{bed.bed_code}</p>
          {!empty && (
            <p className="text-xs text-slate-300">
              {pt?.name} • {pt?.age} • {pt?.gender}
            </p>
          )}
        </div>
        <span className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${LEVEL_CLS[level]}`}>{level}</span>
      </div>
      {empty ? (
        <div className="py-8 text-center">
          <button onClick={onAdmit} className="bg-slate-700 hover:bg-slate-600 text-white text-sm font-semibold px-4 py-2 rounded-lg">
            + Admit IPD Patient to ICU
          </button>
        </div>
      ) : (
        <>
          {v ? <Telemetry v={v} /> : <p className="text-sm text-slate-400 py-6 text-center">Haju koi reading nathi. Quick Vitals bharo ke Pi bridge chalu karo.</p>}
          {ev.reasons.length > 0 && <p className="mt-2 text-[11px] text-red-300 font-semibold">{ev.reasons.join(' • ')}</p>}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button onClick={onQuick} className="bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold py-2 rounded-lg">
              Quick Vitals / I-O Grid
            </button>
            <button onClick={onShare} className="bg-green-600 hover:bg-green-700 text-white text-sm font-bold py-2 rounded-lg">
              Share Live ICU / Refer
            </button>
          </div>
          <button onClick={onFree} className="mt-2 w-full text-[11px] text-slate-400 hover:text-red-300">
            Free bed (patient ICU mathi bahar)
          </button>
        </>
      )}
    </div>
  );
}

// ---------- SHARE MODAL ----------
const makeToken = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(18)))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

function ShareModal({ bed, v, hospitalId, hospitalName, userName, onClose }) {
  const [link, setLink] = useState('');
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);
  const pt = bed.patients;
  const ev = evaluateIcu(v);

  useEffect(() => {
    (async () => {
      const token = makeToken();
      const { error } = await insertIcuShareLink({
        hospital_id: hospitalId, bed_id: bed.id, patient_id: bed.patient_id, share_token: token,
        expires_at: new Date(Date.now() + 24 * 3600e3).toISOString(), created_by: userName || '',
      });
      if (error) setErr(error.message);
      else setLink(`${window.location.origin}/?icu_share=${token}`);
    })();
  }, [bed.id, bed.patient_id, hospitalId, userName]);

  const text = link
    ? [
        `🏥 Tele-ICU referral${hospitalName ? ' — ' + hospitalName : ''}`,
        `Patient: ${pt?.name}, ${pt?.age}/${pt?.gender} | Bed ${bed.bed_code}`,
        (pt?.diagnoses || []).length ? `Dx: ${pt.diagnoses.join(', ')}` : '',
        v
          ? `Vitals (${ago(v.recorded_at)}): HR ${v.hr ?? '-'} | SpO2 ${v.spo2 ?? '-'}% | BP ${v.sbp ?? '-'}/${v.dbp ?? '-'} | RR ${v.rr ?? '-'} | Temp ${v.temp ?? '-'}°C | GCS ${ev.gcsTotal ?? '-'}`
          : 'Vitals: not recorded',
        ev.news2 !== null ? `NEWS2: ${ev.news2} | qSOFA: ${ev.qsofa}/3` : '',
        `Live read-only link (valid 24h): ${link}`,
      ]
        .filter(Boolean)
        .join('\n')
    : '';

  return (
    <div className="fixed inset-0 bg-black/60 z-[70] flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3">
        <h3 className="text-lg font-bold">Share Live ICU / Refer — {bed.bed_code}</h3>
        {err ? (
          <p className="text-sm text-red-600">{err}</p>
        ) : !link ? (
          <p className="text-sm text-gray-500">Link banave che...</p>
        ) : (
          <>
            <input readOnly value={link} className="w-full border rounded-lg px-3 py-2 text-xs bg-gray-50" onFocus={(e) => e.target.select()} />
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={async () => {
                  await copyText(link);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
                className="bg-indigo-600 text-white py-2.5 rounded-lg text-sm font-bold"
              >
                {copied ? '✓ Copied' : 'Copy Live Link'}
              </button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(text)}`}
                target="_blank"
                rel="noreferrer"
                className="bg-green-500 text-white py-2.5 rounded-lg text-sm font-bold text-center"
              >
                Share on WhatsApp
              </a>
            </div>
            <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded p-2">
              Link kone pan khule (login vagar) ane 24 kalak chale. Patient nu naam, age, diagnosis ane vitals dekhase. Matr treating specialist ne j moklo.
            </p>
          </>
        )}
        <button onClick={onClose} className="w-full border rounded-lg py-2 text-sm font-semibold text-gray-600">
          Close
        </button>
      </div>
    </div>
  );
}

// ---------- DEVICE BRIDGE DRAWER ----------
function BridgeDrawer({ beds, hospitalId, reload }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState('');
  const url = `${import.meta.env.VITE_SUPABASE_URL}/rest/v1/icu_vitals_log`;
  const cp = async (k, t) => {
    await copyText(t);
    setCopied(k);
    setTimeout(() => setCopied(''), 1500);
  };
  const saveBridgeId = async (bed, val) => {
    if ((bed.device_bridge_id || '') === val.trim()) return;
    await setIcuBridgeId(bed.id, val.trim());
    reload();
  };
  return (
    <div className="bg-white rounded-xl border shadow-sm">
      <button onClick={() => setOpen((o) => !o)} className="w-full flex justify-between items-center p-3 text-sm font-bold text-gray-700">
        <span>🔌 Device Bridge (Raspberry Pi 5)</span>
        <span className="text-xs text-indigo-600">{open ? '▲ Close' : '▼ Open'}</span>
      </button>
      {open && (
        <div className="p-3 border-t space-y-3 text-sm">
          <div>
            <p className="text-[11px] font-bold text-gray-500 uppercase">REST Endpoint (POST)</p>
            <div className="flex gap-2">
              <code className="flex-1 bg-gray-50 border rounded px-2 py-1 text-xs break-all">{url}</code>
              <button onClick={() => cp('url', url)} className="text-xs font-bold text-indigo-600">{copied === 'url' ? '✓' : 'Copy'}</button>
            </div>
          </div>
          <div>
            <p className="text-[11px] font-bold text-gray-500 uppercase">Facility (hospital_id)</p>
            <div className="flex gap-2">
              <code className="flex-1 bg-gray-50 border rounded px-2 py-1 text-xs break-all">{hospitalId}</code>
              <button onClick={() => cp('hid', hospitalId)} className="text-xs font-bold text-indigo-600">{copied === 'hid' ? '✓' : 'Copy'}</button>
            </div>
          </div>
          <div>
            <p className="text-[11px] font-bold text-gray-500 uppercase mb-1">Bed ID / Device Bridge ID mapping</p>
            <div className="border rounded-lg divide-y">
              {beds.length === 0 ? (
                <p className="p-2 text-xs text-gray-400">Koi bed nathi.</p>
              ) : (
                beds.map((b) => (
                  <div key={b.id} className="grid grid-cols-12 gap-2 items-center p-2">
                    <span className="col-span-2 font-bold text-xs">{b.bed_code}</span>
                    <code className="col-span-6 text-[10px] break-all text-gray-600">{b.id}</code>
                    <button onClick={() => cp(b.id, b.id)} className="col-span-1 text-[11px] font-bold text-indigo-600">{copied === b.id ? '✓' : 'Copy'}</button>
                    <input
                      defaultValue={b.device_bridge_id || ''}
                      placeholder="pi5-icu-01"
                      onBlur={(e) => saveBridgeId(b, e.target.value)}
                      className="col-span-3 border rounded px-1.5 py-1 text-xs"
                    />
                  </div>
                ))
              )}
            </div>
            <p className="text-[10px] text-gray-400 mt-1">Pi script ma darek Pi mate BED_ID = upar no uuid. Device Bridge ID matr label che.</p>
          </div>
          <pre className="bg-gray-900 text-green-300 rounded p-2 text-[11px] overflow-x-auto">{`SUPABASE_URL=${import.meta.env.VITE_SUPABASE_URL}
SUPABASE_ANON_KEY=<anon key>
DEVICE_KEY=<device key from icu_devices (admin creates it in the SQL editor)>
HOSPITAL_ID=${hospitalId}
BED_ID=<bed uuid>
MODE=mllp   # athva serial
python3 icu_bridge.py`}</pre>
          <button onClick={() => cp('py', PI_SCRIPT)} className="w-full bg-gray-900 text-white py-2.5 rounded-lg text-sm font-bold">
            {copied === 'py' ? '✓ Copied' : '📋 Copy Pi 5 Python Bridge Script'}
          </button>
          <ul className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded p-2 list-disc pl-5 space-y-0.5">
            <li>Service role key kyarey browser/app ma na muko. Te matr Pi na environment ma.</li>
            <li>Default 30 second interval che. 5–10 sec rakhsho to data jaldi vadhshe, juna pi_bridge rows 7 divas pachi delete karo.</li>
            <li>OBX codes darek monitor ma alag hoy che. Script ma KEYMAP tamara monitor na HL7 pramane badlo.</li>
          </ul>
        </div>
      )}
    </div>
  );
}

// ---------- MAIN ICU VIEW ----------
export function IcuMonitor() {
  const { currentRole } = useAuth();
  const { hospitalInfo } = useHospitalSettings();
  const patients = usePatients();
  const { icu, setIpdIcuView } = useIcu();
  const hospitalId = currentRole?.hospitalId;
  const userName = currentRole?.userName;

  const [admitBed, setAdmitBed] = useState(null);
  const [quickBed, setQuickBed] = useState(null);
  const [shareBed, setShareBed] = useState(null);
  const [, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), 30000);
    return () => clearInterval(t);
  }, []);

  const inBed = new Set(icu.beds.map((b) => b.patient_id).filter(Boolean));
  const free = patients.filter((p) => p.status === 'IPD').filter((p) => !inBed.has(p.dbId || p.id));

  const admit = async (bed, p) => {
    const { error } = await assignIcuBed(bed.id, p.dbId || p.id);
    if (error) {
      alert(error.message);
      return;
    }
    setAdmitBed(null);
    icu.reload();
  };
  const freeBed = async (bed) => {
    if (!window.confirm(`${bed.bed_code}: ${bed.patients?.name} ne ICU mathi bahar kaadhvo?`)) return;
    await freeIcuBed(bed.id);
    icu.reload();
  };
  const addBed = async () => {
    const code = window.prompt('Navo ICU bed code:', `ICU-${String(icu.beds.length + 1).padStart(2, '0')}`);
    if (!code || !code.trim()) return;
    const { error } = await insertIcuBed(hospitalId, code.trim().toUpperCase());
    if (error) alert(error.message);
    else icu.reload();
  };

  const counts = { Critical: 0, Watch: 0, Stable: 0, Empty: 0 };
  icu.beds.forEach((b) => {
    counts[b.patient_id ? evaluateIcu(icu.latest[b.id]).level : 'Empty']++;
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold text-gray-700">🫀 ICU Monitor (Live)</h2>
        <div className="flex gap-2">
          <button onClick={addBed} className="border rounded-lg px-3 py-1.5 text-xs font-semibold text-gray-600">+ Add ICU Bed</button>
          <button onClick={() => setIpdIcuView(false)} className="bg-gray-800 text-white rounded-lg px-3 py-1.5 text-xs font-bold">← Ward Patients</button>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 text-xs font-bold">
        {Object.entries(counts).map(([k, c]) => (
          <span key={k} className={`px-3 py-1 rounded-full ${LEVEL_CLS[k].replace('animate-pulse', '')}`}>
            {k}: {c}
          </span>
        ))}
      </div>
      <BridgeDrawer beds={icu.beds} hospitalId={hospitalId} reload={icu.reload} />
      {icu.beds.length === 0 ? (
        <div className="bg-white p-8 rounded-xl border text-center text-gray-400">Koi ICU bed nathi. "+ Add ICU Bed" dabavo.</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {icu.beds.map((b) => (
            <BedCard
              key={b.id}
              bed={b}
              v={icu.latest[b.id]}
              onAdmit={() => setAdmitBed(b)}
              onQuick={() => setQuickBed(b)}
              onShare={() => setShareBed(b)}
              onFree={() => freeBed(b)}
            />
          ))}
        </div>
      )}

      {admitBed && (
        <div className="fixed inset-0 bg-black/60 z-[70] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3 max-h-[85vh] overflow-y-auto">
            <h3 className="text-lg font-bold">Admit to {admitBed.bed_code}</h3>
            {free.length === 0 ? (
              <p className="text-sm text-gray-400">Koi IPD patient free nathi (badha ICU ma che athva IPD ma koi nathi).</p>
            ) : (
              <ul className="divide-y border rounded-lg">
                {free.map((p) => (
                  <li key={p.id}>
                    <button onClick={() => admit(admitBed, p)} className="w-full text-left px-3 py-2 hover:bg-indigo-50">
                      <span className="font-semibold">{p.name}</span>{' '}
                      <span className="text-xs text-gray-500">
                        ({p.age}, {p.gender}) • {p.uhid}
                        {p.ward ? ` • ${p.ward}` : ''}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <button onClick={() => setAdmitBed(null)} className="w-full border rounded-lg py-2 text-sm font-semibold text-gray-600">
              Cancel
            </button>
          </div>
        </div>
      )}
      {quickBed && (
        <IcuQuickGrid
          bed={quickBed}
          hospitalId={hospitalId}
          userName={userName}
          last={icu.latest[quickBed.id]}
          onClose={() => setQuickBed(null)}
          onSaved={icu.reload}
        />
      )}
      {shareBed && (
        <ShareModal
          bed={shareBed}
          v={icu.latest[shareBed.id]}
          hospitalId={hospitalId}
          hospitalName={hospitalInfo.name}
          userName={userName}
          onClose={() => setShareBed(null)}
        />
      )}
    </div>
  );
}
