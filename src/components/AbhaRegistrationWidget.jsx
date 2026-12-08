import React, { useCallback, useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { QrCode, ShieldCheck, Loader2, UserCheck, AlertTriangle, WifiOff } from 'lucide-react';
import { bridgeFetch } from '../lib/bridgeApi';

const digits = (s) => String(s || '').replace(/\D/g, '').slice(0, 14);
const fmt = (d) => [d.slice(0, 2), d.slice(2, 6), d.slice(6, 10), d.slice(10, 14)].filter(Boolean).join('-');

export default function AbhaRegistrationWidget({ facilityId, onAutofill }) {
  const [qr, setQr] = useState(null);
  const [qrError, setQrError] = useState('');
  const [inbox, setInbox] = useState([]);
  const [offline, setOffline] = useState(false);
  const [abhaInput, setAbhaInput] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [attached, setAttached] = useState('');

  useEffect(() => {
    if (!facilityId) return;
    bridgeFetch('/abha/facility-qr', { facilityId })
      .then(setQr)
      .catch((e) => setQrError(e.message));
  }, [facilityId]);

  const poll = useCallback(async () => {
    if (!facilityId || document.hidden) return;
    try {
      const r = await bridgeFetch('/abha/inbox', { facilityId });
      setInbox(r.items || []);
      setOffline(false);
    } catch (e) {
      if (e?.offline) setOffline(true);
    }
  }, [facilityId]);

  useEffect(() => {
    poll();
    const t = setInterval(poll, 4000);
    return () => clearInterval(t);
  }, [poll]);

  const useProfile = (p, source) => {
    onAutofill?.({
      name: p.name || '',
      ageYears: p.ageYears ?? '',
      gender: p.gender || 'male',
      address: p.address || '',
      contact: p.contact || '',
      abhaNumber: digits(p.abhaNumber || abhaInput),
      abhaAddress: p.abhaAddress || '',
      patientId: p.patientId || null,
      uhid: p.uhid || null,
      tokenLabel: p.tokenLabel || null,
      source,
    });
  };

  const useScan = async (item) => {
    useProfile(item, 'SCAN_AND_SHARE');
    setAttached(digits(item.abhaNumber));
    setInbox((prev) => prev.filter((x) => x.id !== item.id));
    bridgeFetch(`/abha/inbox/${item.id}/consume`, { method: 'POST', facilityId }).catch(() => {});
  };

  const verify = async (e) => {
    e?.preventDefault?.();
    e?.stopPropagation?.();
    const clean = digits(abhaInput);
    if (clean.length !== 14) return;
    setError('');
    setResult(null);
    setVerifying(true);
    try {
      const res = await bridgeFetch('/abha/verify', {
        method: 'POST',
        facilityId,
        body: { abhaNumber: clean },
      });
      setResult(res);
    } catch (err) {
      
      setError(err?.offline ? 'Offline — only the format check is available.' : err.message);
      setResult({
        valid: true,
        verified: false,
        method: 'OFFLINE_FORMAT_ONLY',
      });
    } finally {
      setVerifying(false);
    }
  };

    const useVerified = (e) => {
    e?.preventDefault?.();
    e?.stopPropagation?.();
    const clean = digits(abhaInput);
    if (clean.length !== 14) return;
    const ex = result?.existingPatient;
    const pr = result?.profile;
    if (ex) {
      useProfile({ ...ex, abhaNumber: clean, patientId: ex.patientId }, 'ABHA_EXISTING');
    } else if (pr) {
      useProfile({ ...pr, abhaNumber: clean }, 'ABHA_VERIFIED');
    } else {
      useProfile({ abhaNumber: clean }, 'ABHA_MANUAL');
    }
    setAttached(clean);
    setResult(null);
    setError('');
  };


  const cleanAbha = digits(abhaInput);

  return (
    <div
      className="rounded-xl border border-teal-200 bg-teal-50/60 p-4 space-y-4"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-bold text-teal-800 flex items-center gap-2">
          <QrCode size={16} /> ABHA — Scan &amp; Share
        </h4>
        {offline && (
          <span className="text-[11px] font-semibold text-red-600 flex items-center gap-1">
            <WifiOff size={12} /> Offline
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-[auto,1fr] gap-4 items-start">
        <div className="bg-white p-3 rounded-lg border w-fit mx-auto">
          {qr?.qrPayload ? (
            <>
              <QRCodeSVG value={qr.qrPayload} size={150} includeMargin />
              <p className="text-[10px] text-center text-gray-500 mt-1">
                {qr.facilityName || 'Facility'} • Counter {qr.counterId}
              </p>
            </>
          ) : (
            <div className="w-[150px] h-[150px] flex items-center justify-center text-center text-[11px] text-gray-400 px-2">
              {qrError || 'State bridge unreachable'}
            </div>
          )}
        </div>

        <div className="space-y-2 min-w-0">
          <p className="text-xs text-gray-600">
            Patient scans this QR in the ABHA app and taps Share. Their profile appears below with an OPD token.
          </p>
          {inbox.length === 0 ? (
            <p className="text-xs text-gray-400 italic">Waiting for a scan…</p>
          ) : (
            inbox.map((it) => (
              <div key={it.id} className="bg-white border border-green-300 rounded-lg p-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-gray-900 truncate">
                    {it.name} <span className="text-xs font-normal text-gray-500">({it.ageYears ?? '?'}y, {it.gender})</span>
                  </p>
                  <p className="text-[11px] text-gray-500 truncate">
                    ABHA {fmt(it.abhaNumber || '')} • {it.uhid}{it.isNewPatient ? ' • new' : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs font-bold px-2 py-1 rounded-full bg-indigo-100 text-indigo-700">{it.tokenLabel}</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      useScan(it);
                    }}
                    className="bg-green-600 text-white text-xs font-semibold px-3 py-1.5 rounded-lg flex items-center gap-1 touch-manipulation"
                  >
                    <UserCheck size={13} /> Use
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="border-t border-teal-200 pt-3 space-y-2">
        <label className="text-[11px] font-bold text-gray-500 uppercase">Or enter ABHA number</label>
        <div className="flex gap-2">
          <input
            type="text"
            inputMode="numeric"
            value={fmt(cleanAbha)}
            onChange={(e) => {
              setAbhaInput(digits(e.target.value));
              setResult(null);
              setError('');
            }}
            placeholder="XX-XXXX-XXXX-XXXX"
            className="flex-1 border rounded-lg px-3 py-2 text-sm font-mono tracking-wide bg-white"
          />
          <button
            type="button"
            onClick={verify}
            disabled={cleanAbha.length !== 14 || verifying}
            className="bg-teal-700 text-white text-sm font-semibold px-4 rounded-lg disabled:opacity-40 flex items-center gap-1.5 touch-manipulation"
          >
            {verifying ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />} Verify
          </button>
        </div>
        <p className="text-[11px] text-gray-400">{cleanAbha.length}/14 digits</p>

        {error && (
          <p className="text-xs text-amber-700 flex items-center gap-1">
            <AlertTriangle size={12} /> {error}
          </p>
        )}

{attached && (
  <div className="flex items-center justify-between rounded-lg border border-green-300 bg-green-50 px-3 py-2 text-xs text-green-800">
    <span>✓ ABHA {fmt(attached)} attached to this registration</span>
    <button
      type="button"
      className="font-semibold underline"
      onClick={() => { setAttached(''); onAutofill?.({ source: 'ABHA_CLEAR' }); }}
    >
      Remove
    </button>
  </div>
)}
        
        {result && (
          <div className={`rounded-lg border p-2.5 text-sm ${result.valid ? 'bg-white border-teal-300' : 'bg-red-50 border-red-200'}`}>
            {!result.valid ? (
              <p className="text-red-700 text-xs">{result.message}</p>
            ) : (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-teal-800">
  {result.verified
    ? '✓ Verified with ABDM'
    : 'Format valid — ABDM verification not available yet (sandbox M1 pending)'}
</p>
                {result.existingPatient && (
                  <p className="text-xs text-gray-700">
                    Existing patient: <b>{result.existingPatient.name}</b> • {result.existingPatient.uhid}
                  </p>
                )}
                {result.profile && (
                  <p className="text-xs text-gray-700">
                    ABDM profile: <b>{result.profile.name}</b>
                  </p>
                )}

                <button
  type="button"
  onClick={useVerified}
  className="bg-teal-700 text-white text-xs font-semibold px-4 py-2.5 rounded-lg cursor-pointer"
>
  {result.existingPatient
    ? 'Use existing patient'
    : result.profile
      ? 'Auto-fill from ABHA'
      : 'Attach ABHA number'}
</button>
                

                
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
