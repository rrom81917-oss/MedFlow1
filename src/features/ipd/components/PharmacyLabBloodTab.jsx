// features/ipd/components/PharmacyLabBloodTab.jsx
// Three work areas side by side: lab sample collection queue, drug request to Pharmacy, blood request to Blood Bank.
import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { VoiceField, showToast } from '../../../shared/ui';
import { esc } from '../../../shared/print/escapeHtml';
import { extractReport, labStage, patientLabTests, sampleHint } from '../../../domain/ipdNursing';

const BLOOD_COMPONENTS = ['Whole Blood', 'PRBC (Packed Red Cells)', 'FFP (Fresh Frozen Plasma)', 'Platelets (RDP)', 'Platelets (SDP)', 'Cryoprecipitate'];
const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown'];
const fmt = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '');

const STAGE = {
  ordered: ['Ordered by Dr', 'bg-yellow-100 text-yellow-700'],
  collected: ['Sample sent to Lab', 'bg-blue-100 text-blue-700'],
  accepted: ['Accepted by Lab', 'bg-indigo-100 text-indigo-700'],
  ready: ['Report Ready', 'bg-green-100 text-green-700'],
  rejected: ['Rejected by Lab', 'bg-red-100 text-red-700'],
};
const ORDER = { ordered: 0, rejected: 1, collected: 2, accepted: 3, ready: 4 };
const box = 'flex flex-col min-h-0 border rounded-xl p-3 bg-white';
const field = 'border rounded-lg px-2 py-1.5 text-sm bg-white';

function LabQueue({ patient, actions }) {
  const [openReport, setOpenReport] = useState(null);
  const [busy, setBusy] = useState(false);
  const tests = patientLabTests(patient)
    .map((t) => ({ t, st: labStage(patient, t) }))
    .sort((a, b) => ORDER[a.st.stage] - ORDER[b.st.stage]);
  const toCollect = tests.filter((x) => x.st.stage === 'ordered').map((x) => x.t);

  const collect = async (list) => {
    setBusy(true);
    await actions.collectSamples(patient, list);
    setBusy(false);
  };

  const printReport = (test, text) => {
    const w = window.open('', '_blank');
    if (!w) return showToast('please allow popups for this site');
    w.document.write(`<html><head><title>Lab report - ${esc(patient.name)}</title></head><body style="font-family:Arial;padding:24px;">
      <h3>Lab Report</h3><p><b>${esc(patient.name)}</b> • ${esc(patient.uhid)} • ${esc(patient.ward)} ${esc(patient.bedNo)}</p><hr/><p><b>${esc(test)}</b></p><p style="white-space:pre-wrap;">${esc(text || 'See case paper.')}</p></body></html>`);
    w.document.close();
    w.print();
    return undefined;
  };

  return (
    <section className={box}>
      <div className="flex items-center justify-between mb-2">
        <h5 className="text-xs font-bold text-gray-500 uppercase tracking-wider">🧪 Lab Investigations (Sample Collection)</h5>
        {toCollect.length > 1 && (
          <button disabled={busy} onClick={() => collect(toCollect)} className="text-[11px] font-bold px-2 py-1 rounded-lg bg-indigo-600 text-white disabled:opacity-60">
            Collect all ({toCollect.length})
          </button>
        )}
      </div>
      <ul className="flex-1 min-h-0 overflow-auto space-y-1.5">
        {tests.length === 0 && <li className="text-sm text-gray-400 italic">No investigations ordered by the doctor yet.</li>}
        {tests.map(({ t, st }) => {
          const [label, cls] = STAGE[st.stage];
          const text = st.stage === 'ready' ? extractReport(patient.labResults, t) : '';
          return (
            <li key={t} className="border rounded-lg p-2 bg-gray-50">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-gray-800">{t}</p>
                  <p className="text-[10px] text-gray-500">🧴 {sampleHint(t)}</p>
                </div>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap ${cls}`}>{label}</span>
              </div>
              {st.stage === 'ordered' && (
                <button disabled={busy} onClick={() => collect([t])} className="mt-1.5 w-full bg-indigo-600 text-white text-xs font-semibold py-1.5 rounded-lg hover:bg-indigo-700 disabled:opacity-60">
                  Mark Sample Collected &amp; Sent to Lab
                </button>
              )}
              {st.stage === 'collected' && <p className="text-[10px] text-gray-500 mt-1">Collected {fmt(st.at)}{st.by ? ` by ${st.by}` : ''}</p>}
              {st.stage === 'rejected' && <p className="text-[10px] text-red-600 mt-1">{st.reason || 'No reason given'} — re-collect / ask the doctor.</p>}
              {st.stage === 'ready' && (
                <div className="mt-1.5 flex gap-2">
                  <button onClick={() => setOpenReport(openReport === t ? null : t)} className="text-[11px] font-semibold text-indigo-600 underline">
                    {openReport === t ? 'Hide report' : 'View report'}
                  </button>
                  <button onClick={() => printReport(t, text)} className="text-[11px] font-semibold text-blue-600 underline">
                    Print
                  </button>
                </div>
              )}
              {openReport === t && <p className="mt-1 text-[11px] text-gray-700 bg-white border rounded p-2 whitespace-pre-wrap">{text || 'Report is saved in the case paper.'}</p>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function DrugRequests({ patient, actions }) {
  const [name, setName] = useState('');
  const [urgent, setUrgent] = useState(false);
  const [saving, setSaving] = useState(false);
  const reqs = [...(patient.ipdDrugRequests || [])].reverse();

  const send = async () => {
    setSaving(true);
    const ok = await actions.requestDrug(patient, name, urgent ? 'Urgent' : 'Routine');
    setSaving(false);
    if (ok) {
      setName('');
      setUrgent(false);
    }
  };

  return (
    <section className={box}>
      <h5 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">💊 Request Drug from Pharmacy</h5>
      <ul className="flex-1 min-h-0 overflow-auto divide-y border rounded-lg mb-2">
        {reqs.length === 0 && <li className="p-2 text-sm text-gray-400 italic">No requests yet.</li>}
        {reqs.map((r) => (
          <li key={r.id} className="flex items-center justify-between gap-2 px-2.5 py-1.5">
            <span className="text-sm text-gray-800 min-w-0">
              <span className="break-words">{r.name}</span>
              {r.priority === 'Urgent' && <span className="ml-1 text-[10px] font-bold text-red-600">STAT</span>}
              <span className="block text-[10px] text-gray-400">{r.requestedAt}</span>
            </span>
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap ${r.status === 'Sent' ? 'bg-green-100 text-green-700' : r.status === 'Rejected' ? 'bg-red-100 text-red-700' : 'bg-yellow-100 text-yellow-700'}`}>
              {r.status === 'Sent' ? '✓ Sent by Pharmacy' : r.status === 'Rejected' ? `✕ Rejected by Pharmacy${r.rejectReason ? `: ${r.rejectReason}` : ''}` : '⏳ Pending'}
            </span>
          </li>
        ))}
      </ul>
      <VoiceField
        as="input"
        type="text"
        placeholder="e.g., Inj. Ceftriaxone 1g, IV Fluid NS 500ml"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            send();
          }
        }}
        className={`${field} w-full mb-2 focus:ring-2 focus:ring-red-400 outline-none`}
      />
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          role="switch"
          aria-checked={urgent}
          aria-label="Urgent (STAT)"
          onClick={() => setUrgent((u) => !u)}
          className="flex items-center gap-2 text-xs font-semibold"
        >
          <span className={`w-9 h-5 rounded-full p-0.5 transition-colors ${urgent ? 'bg-red-600' : 'bg-gray-300'}`}>
            <span className={`block w-4 h-4 rounded-full bg-white shadow transition-transform ${urgent ? 'translate-x-4' : ''}`} />
          </span>
          <span className={urgent ? 'text-red-600' : 'text-gray-500'}>Urgent (STAT)</span>
        </button>
        <button disabled={saving || !name.trim()} onClick={send} className="bg-red-600 text-white px-3 py-1.5 rounded-lg text-sm font-medium hover:bg-red-700 disabled:opacity-50">
          + Send to Pharmacy
        </button>
      </div>
    </section>
  );
}

function BloodRequests({ patient, actions }) {
  const [f, setF] = useState({ component: '', bloodGroup: '', units: '', urgency: 'Routine' });
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));

  const send = async () => {
    if (!f.component) return showToast('Please select a blood component.');
    setSaving(true);
    const ok = await actions.requestBlood(patient, f);
    setSaving(false);
    if (ok) setF({ component: '', bloodGroup: '', units: '', urgency: 'Routine' });
    return undefined;
  };

  return (
    <section className={box}>
      <h5 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">🩸 Request Blood from Blood Bank</h5>
      <ul className="flex-1 min-h-0 overflow-auto divide-y border rounded-lg mb-2">
        {(patient.bloodRequests || []).length === 0 && <li className="p-2 text-sm text-gray-400 italic">No blood requests yet.</li>}
        {[...(patient.bloodRequests || [])].reverse().map((r) => (
          <li key={r.id} className="flex items-center justify-between gap-2 px-2.5 py-1.5">
            <span className="text-sm text-gray-800 min-w-0">
              {r.component} × {r.units} {r.bloodGroup ? `(${r.bloodGroup})` : ''}
              {r.urgency === 'Urgent' && <span className="ml-1 text-[10px] font-bold text-red-600">URGENT</span>}
              <span className="block text-[10px] text-gray-400">{r.requestedAt}</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap ${r.status === 'Issued' ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'}`}>
                {r.status === 'Issued' ? '✓ Issued by Blood Bank' : '⏳ Pending'}
              </span>
              {r.status === 'Pending' && (
                <button onClick={() => actions.cancelBlood(patient, r.id)} className="text-red-400 hover:text-red-600" aria-label="Cancel request">
                  <Trash2 size={13} />
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>
      <div className="grid grid-cols-2 gap-2">
        <select className={`${field} col-span-2`} value={f.component} onChange={set('component')}>
          <option value="">Component...</option>
          {BLOOD_COMPONENTS.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <select className={field} value={f.bloodGroup} onChange={set('bloodGroup')}>
          <option value="">Blood group</option>
          {BLOOD_GROUPS.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
        <input className={field} type="number" min="1" placeholder="Units" value={f.units} onChange={set('units')} />
        <select className={field} value={f.urgency} onChange={set('urgency')}>
          <option>Routine</option>
          <option>Urgent</option>
        </select>
        <button disabled={saving} onClick={send} className="bg-red-600 text-white px-3 py-1.5 rounded-lg text-sm font-medium hover:bg-red-700 disabled:opacity-50">
          Send
        </button>
      </div>
    </section>
  );
}

export function PharmacyLabBloodTab({ patient, actions }) {
  return (
    <div className="grid lg:grid-cols-3 gap-3 h-full min-h-0">
      <LabQueue patient={patient} actions={actions} />
      <DrugRequests patient={patient} actions={actions} />
      <BloodRequests patient={patient} actions={actions} />
    </div>
  );
}
