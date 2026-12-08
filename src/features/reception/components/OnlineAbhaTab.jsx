// features/reception/components/OnlineAbhaTab.jsx
// "Online": CareLink online appointments + 14-digit ABHA verify + ABHA scan-and-share.
import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { bridgeFetch } from '../../../lib/bridgeApi';
import { useReception } from '../state/ReceptionProvider';
import { showToast } from '../../../shared/ui';
import { CheckCircle2, Loader2, QrCode, RefreshCw, Search, ShieldCheck, Smartphone, WifiOff } from 'lucide-react';
import { abhaDigits, fmtAbha } from '../hooks/useDeskActions';

function FacilityQr({ facilityId }) {
  const [qr, setQr] = useState(null);
  const [err, setErr] = useState('');
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!facilityId) return;
    let alive = true;
    setErr('');
    bridgeFetch('/abha/facility-qr', { facilityId })
      .then((r) => alive && setQr(r))
      .catch((e) => alive && setErr(e.message || 'State bridge unreachable'));
    return () => { alive = false; };
  }, [facilityId, tick]);

  return (
    <div className="flex flex-col sm:flex-row items-center gap-4 rounded-xl border border-teal-200 bg-teal-50/60 p-4">
      <div className="bg-white p-3 rounded-lg border shrink-0">
        {qr?.qrPayload ? (
          <>
            <QRCodeSVG value={qr.qrPayload} size={130} includeMargin />
            <p className="text-[10px] text-center text-gray-500 mt-1">{qr.facilityName || 'Facility'} • Counter {qr.counterId}</p>
          </>
        ) : (
          <div className="w-[130px] h-[130px] flex flex-col items-center justify-center text-center text-[11px] text-gray-400 px-2 gap-2">
            <span>{err || 'Loading QR...'}</span>
            {err && <button type="button" onClick={() => setTick((t) => t + 1)} className="text-indigo-600 font-semibold underline">Retry</button>}
          </div>
        )}
      </div>
      <p className="text-xs text-gray-600">
        Patient aa QR ABHA app ma scan kari ne <b>Share</b> kare athva <b>CareLink App</b> mathi online appointment book kare to details niche dekhase.
      </p>
    </div>
  );
}

export function OnlineAbhaTab({ mode, inbox, actions, onManual }) {
  const [busyId, setBusyId] = useState(null);
  const [abhaInput, setAbhaInput] = useState('');
  const [verifyingAbha, setVerifyingAbha] = useState(false);
  const [verifiedMatch, setVerifiedMatch] = useState(null);
  const emergency = mode === 'emergency';
  const { currentRole } = useReception();

  const handleAbhaVerify = async (e) => {
    e?.preventDefault();
    const digits = abhaDigits(abhaInput);
    if (digits.length !== 14) {
      showToast('14-digit ABHA number nakho (e.g. 91-1234-5678-9012).');
      return;
    }
    setVerifyingAbha(true);
    setVerifiedMatch(null);
    try {
      const res = await actions.lookupAbhaNumber(digits);
      if (res.ok && res.profile) {
        setVerifiedMatch(res);
        showToast(`ABHA Verified: ${res.profile.name}`);
      } else {
        showToast('ABHA registry offline / record nathi — New Regi ma ABHA number sathe details bharo.');
        onManual({ abha: digits });
      }
    } finally {
      setVerifyingAbha(false);
    }
  };

  const registerVerifiedAbha = async () => {
    if (!verifiedMatch?.profile) return;
    setBusyId('abha-verify');
    try {
      if (verifiedMatch.existingPatient) {
        const base = actions.formFromPatient(verifiedMatch.existingPatient);
        const r = await actions.registerFollowUp(verifiedMatch.existingPatient, base, '');
        if (r.ok) {
          setVerifiedMatch(null);
          setAbhaInput('');
        }
      } else {
        const p = verifiedMatch.profile;
        if (!p.name || !p.age) {
          onManual(p);
          return;
        }
        const r = await actions.registerNew({ ...actions.emptyForm(), ...p }, '', {
          source: 'ABHA Verify',
          abha_number: p.abha,
        });
        if (r.ok) {
          setVerifiedMatch(null);
          setAbhaInput('');
        }
      }
    } finally {
      setBusyId(null);
    }
  };

  const confirm = async (item) => {
    if (busyId) return;
    setBusyId(item.id);
    try {
      const r = await actions.confirmOnlineArrival(item);
      if (r.ok) inbox.consume(item.id);
      else if (r.needsManual) onManual(r.prefill);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="bg-white rounded-xl border shadow-sm p-4 sm:p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-bold text-gray-800 flex items-center gap-2">
            <QrCode size={16} className="text-teal-600" /> Online / CareLink / ABHA Pt
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-teal-50 text-teal-700">{inbox.items.length}</span>
          </h3>
          <p className="text-xs text-gray-500">CareLink online bookings, 14-digit ABHA verify, ane Scan &amp; Share patients.</p>
        </div>
        <div className="flex items-center gap-2">
          {inbox.offline && (
            <span className="text-[11px] font-semibold text-amber-600 flex items-center gap-1">
              <WifiOff size={12} /> ABDM Bridge offline (CareLink Live)
            </span>
          )}
          <button type="button" onClick={inbox.refresh} title="Refresh" className="p-1.5 rounded-full border bg-white text-gray-600 hover:text-indigo-600">
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      {/* 14-Digit ABHA Number Verify & Auto-Fill Box */}
      <form onSubmit={handleAbhaVerify} className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5 space-y-2.5">
        <label className="text-xs font-bold text-indigo-900 flex items-center gap-1.5">
          <ShieldCheck size={14} className="text-indigo-600" /> 14-Digit ABHA Number Verify &amp; Fetch Details
        </label>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={fmtAbha(abhaInput)}
            onChange={(e) => setAbhaInput(e.target.value)}
            placeholder="XX-XXXX-XXXX-XXXX (14-digit ABHA Number)"
            maxLength={17}
            className="flex-1 bg-white border border-indigo-200 rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-400"
          />
          <button
            type="submit"
            disabled={verifyingAbha || abhaDigits(abhaInput).length !== 14}
            className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 disabled:opacity-40 flex items-center justify-center gap-1.5 shrink-0"
          >
            {verifyingAbha ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
            Verify ABHA
          </button>
        </div>

        {verifiedMatch?.profile && (
          <div className="bg-white rounded-lg border border-indigo-200 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs space-y-0.5">
              <p className="font-bold text-gray-900 flex items-center gap-1.5">
                <CheckCircle2 size={14} className="text-emerald-600" />
                {verifiedMatch.profile.name}
                {verifiedMatch.existingPatient?.uhid && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700">
                    UHID: {verifiedMatch.existingPatient.uhid}
                  </span>
                )}
              </p>
              <p className="text-gray-600">
                {verifiedMatch.profile.age ? `${verifiedMatch.profile.age}y` : 'Age ?'} / {verifiedMatch.profile.gender} • Mobile: {verifiedMatch.profile.contact || '-'}
              </p>
              <p className="text-gray-400 font-mono">ABHA: {fmtAbha(verifiedMatch.profile.abha)}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onManual(verifiedMatch.profile)}
                className="px-3 py-1.5 rounded-lg border text-xs font-semibold text-gray-700 hover:bg-gray-50"
              >
                Edit in Form
              </button>
              <button
                type="button"
                disabled={!!busyId}
                onClick={registerVerifiedAbha}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50"
              >
                ✓ Register to Pt List
              </button>
            </div>
          </div>
        )}
      </form>

      <FacilityQr facilityId={currentRole?.hospitalId} />

      {inbox.items.length === 0 ? (
        <div className="border border-dashed rounded-xl p-8 text-center text-sm text-gray-400">
          Haji koi online patient nathi. CareLink app mathi appointment book thase athva QR scan thase etle ahi dekhase.
        </div>
      ) : (
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {inbox.items.map((it) => {
            const isCarelink = String(it.source || '').toLowerCase().includes('carelink');
            return (
              <li key={it.id} className="border rounded-xl p-3 flex items-start justify-between gap-3 hover:border-teal-300">
                <div className="min-w-0 text-sm">
                  <p className="font-bold text-gray-900 truncate flex items-center gap-1.5 flex-wrap">
                    <span>{it.name || 'Unnamed'}</span>
                    {isCarelink && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 inline-flex items-center gap-1">
                        <Smartphone size={10} /> CareLink
                      </span>
                    )}
                    {it.tokenLabel && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-teal-100 text-teal-700">{it.tokenLabel}</span>}
                    {it.uhid && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700">Existing • {it.uhid}</span>}
                  </p>
                  <p className="text-xs text-gray-500">
                    {it.ageYears !== '' && it.ageYears != null ? `${it.ageYears}y` : 'Age ?'} / {it.gender || '-'}
                    {it.contact ? ` • ${it.contact}` : ''}
                  </p>
                  {(it.department || it.slot) && (
                    <p className="text-[11px] font-medium text-teal-700">
                      {it.department || 'General Medicine'}{it.slot ? ` • Slot: ${it.slot}` : ''}
                    </p>
                  )}
                  {it.abhaNumber && <p className="text-[11px] text-gray-500 font-mono">ABHA {fmtAbha(it.abhaNumber)}</p>}
                  {it.address && <p className="text-[11px] text-gray-400 truncate">{it.address}</p>}
                </div>
                <button
                  type="button" disabled={!!busyId} onClick={() => confirm(it)}
                  className={`shrink-0 px-3 py-2 rounded-lg text-xs font-bold text-white disabled:opacity-50 flex items-center gap-1.5 ${emergency ? 'bg-red-600 hover:bg-red-700' : 'bg-teal-600 hover:bg-teal-700'}`}
                >
                  {busyId === it.id ? <Loader2 size={13} className="animate-spin" /> : '✓'} Confirm Arrival
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
