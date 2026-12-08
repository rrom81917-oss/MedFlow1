// features/pharmacy/components/DrugAddModal.jsx
// "+ Drug Add" form: name, dose, batch, expiry, available qty, unit price, GMSCL code (+ QR scan to fill it in).
import { useEffect, useRef, useState } from 'react';
import { Camera, X } from 'lucide-react';
import { normalizeExpiry } from '../../../domain/inventory';
import { showToast } from '../../../shared/ui';

export const EMPTY_DRUG = { name: '', dose: '', batch: '', expiry: '', qty: '', price: '', per: '1', gmsclCode: '' };

// GS1 DataMatrix / QR parser (GMSCL & Govt supply strips mate)
const parseGs1Barcode = (raw) => {
  const clean = String(raw || '').replace(/[\x1d\x1e\x04]/g, '|').trim();
  const isGs1 =
    /^\(01\)\d{14}/.test(clean) ||
    /^01\d{14}(?:17\d{6}|10[A-Za-z0-9\-/]+)/.test(clean);

  if (!isGs1) return null;

  let gtin = '';
  let exp = '';
  let batch = '';

  // Bracketed GS1 format: (01)08901234567890(17)280430(10)PX25026
  if (clean.includes('(01)')) {
    const m01 = clean.match(/\(01\)(\d{14})/);
    const m17 = clean.match(/\(17\)(\d{6})/);
    const m10 = clean.match(/\(10\)([^(|]+)/);
    if (m01) gtin = m01[1];
    if (m17) exp = m17[1];
    if (m10) batch = m10[1].trim();
  } else {
    // Unbracketed FNC1 GS1 format: 01089012345678901728043010PX25026
    const m01 = clean.match(/^01(\d{14})(.*)$/);
    if (m01) {
      gtin = m01[1];
      let rest = m01[2];
      while (rest.length > 0) {
        rest = rest.replace(/^\|+/, '');
        if (rest.startsWith('17') && rest.length >= 8) {
          exp = rest.slice(2, 8);
          rest = rest.slice(8);
        } else if (rest.startsWith('11') && rest.length >= 8) {
          rest = rest.slice(8); // Mfg date skip
        } else if (rest.startsWith('10')) {
          const bPart = rest.slice(2).split('|')[0];
          batch = bPart.trim();
          break;
        } else if (rest.startsWith('21')) {
          rest = rest.slice(2).split('|').slice(1).join('|'); // Serial skip
        } else {
          break;
        }
      }
    }
  }

  // YYMMDD -> YYYY-MM-DD
  let formattedExp = '';
  if (/^\d{6}$/.test(exp)) {
    const yy = Number(exp.slice(0, 2));
    const mm = exp.slice(2, 4);
    const dd = exp.slice(4, 6);
    const yyyy = yy >= 80 ? 1900 + yy : 2000 + yy;
    const day = dd === '00' ? String(new Date(yyyy, Number(mm), 0).getDate()).padStart(2, '0') : dd;
    formattedExp = `${yyyy}-${mm}-${day}`;
  }

  return {
    name: '', // GS1 ma drug name nathi hotu, user manually lakhi sake athva existing name sachvay
    dose: '',
    batch,
    expiry: formattedExp || normalizeExpiry(exp),
    qty: '',
    gmsclCode: gtin,
  };
};

// QR may hold GS1, JSON {"name","dose","batch","expiry","qty"}, or "Name|Dose|Batch|Expiry|Qty"
const parseScan = (raw) => {
  // 1. Pehla GS1 (GMSCL strip) check karo
  const gs1 = parseGs1Barcode(raw);
  if (gs1) return gs1;

  // 2. JSON format check karo
  let d = null;
  try {
    const j = JSON.parse(raw);
    if (j && typeof j === 'object') d = j;
  } catch {
    /* not JSON */
  }

  // 3. Pipe/Delimiter format check karo
  if (!d) {
    const parts = String(raw).split(/[|;,\n]/).map((s) => s.trim());
    d = parts.length >= 2 ? { name: parts[0], dose: parts[1], batch: parts[2], expiry: parts[3], qty: parts[4] } : { name: String(raw).trim() };
  }
  return {
    name: d.name || d.drug || '',
    dose: d.dose || d.strength || '',
    batch: d.batch || d.batch_no || d.lot || '',
    expiry: normalizeExpiry(d.expiry || d.exp || d.expiry_date || ''),
    qty: d.qty || d.quantity ? String(d.qty || d.quantity) : '',
    gmsclCode: d.gmscl_drug_code || d.gmscl || d.code || '',
  };
};

const inputCls = 'w-full border rounded-lg p-2 text-sm bg-white';

export function DrugAddModal({ initial, onClose, onSubmit }) {
  const [form, setForm] = useState({ ...EMPTY_DRUG, ...(initial || {}) });
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const videoRef = useRef(null);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const handleScanResult = async (rawValue) => {
    const raw = String(rawValue || '').trim();
    const urlMatch = raw.match(/https?:\/\/[^\s]+/i);

    if (urlMatch) {
      try {
        showToast('Fetching drug details from QR link...');
        const base = (import.meta.env.VITE_BRIDGE_API_URL || '').replace(/\/$/, '');
        const res = await fetch(`${base}/api/state-bridge/parse-drug-url`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: urlMatch[0] }),
        });
        const data = await res.json();

        if (!res.ok) {
          showToast(`QR fetch error (${res.status}): ${data.error || 'Failed'}`);
          setForm((f) => ({ ...f, name: urlMatch[0] }));
          return;
        }

        if (data.drugName || data.batchNo) {
          setForm((f) => ({
            ...f,
            name: data.drugName || f.name,
            batch: data.batchNo || f.batch,
            expiry: data.expiryDate || normalizeExpiry(data.expiryDate || '') || f.expiry,
            price: data.price || f.price,
          }));
          showToast('Drug details auto-filled!');
          return;
        } else {
          showToast('Company page opened, but table format not matched.');
          setForm((f) => ({ ...f, name: urlMatch[0] }));
          return;
        }
      } catch (e) {
        showToast(`Network error: ${e.message}`);
        setForm((f) => ({ ...f, name: urlMatch[0] }));
        return;
      }
    }

    // GS1 (GMSCL) / JSON / Pipe QR fallback
    const d = parseScan(raw);
    setForm((f) => ({ ...f, ...Object.fromEntries(Object.entries(d).filter(([, v]) => v)) }));
    if (d.batch || d.gmsclCode) {
      showToast('GMSCL / GS1 barcode details filled!');
    }
  };

  useEffect(() => {
    if (!scanning) return undefined;
    let stream = null;
    let stopped = false;
    let timer = null;
    (async () => {
      if (!('BarcodeDetector' in window)) {
        showToast('QR scanning is not supported in this browser. Use Chrome or enter details manually.');
        setScanning(false);
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        const detector = new window.BarcodeDetector({ formats: ['qr_code', 'data_matrix', 'code_128', 'ean_13'] });
        const tick = async () => {
          if (stopped) return;
          try {
            const codes = await detector.detect(videoRef.current);
            if (codes.length > 0) {
              setScanning(false);
              await handleScanResult(codes[0].rawValue);
              return;
            }
          } catch {
            /* keep scanning */
          }
          timer = setTimeout(tick, 400);
        };
        tick();
      } catch {
        showToast('Please allow camera permission.');
        setScanning(false);
      }
    })();
    return () => {
      stopped = true;
      clearTimeout(timer);
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, [scanning]);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    const ok = await onSubmit(form);
    setSaving(false);
    if (ok) onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-start sm:items-center justify-center z-50 p-3 overflow-y-auto">
      <form onSubmit={submit} className="bg-white rounded-2xl w-full max-w-lg p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-gray-900">Add Drug</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="text-gray-400 hover:text-gray-600">
            <X size={20} />
          </button>
        </div>

        {scanning && (
          <div className="space-y-2">
            <video ref={videoRef} className="w-full rounded-lg bg-black" playsInline muted />
            <button type="button" onClick={() => setScanning(false)} className="w-full bg-gray-200 text-gray-700 py-2 rounded-lg text-sm font-semibold">
              Stop scanning
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <label className="col-span-2 text-xs font-semibold text-gray-500 space-y-1">
            Drug name *
            <input className={inputCls} placeholder="Drug name" value={form.name} onChange={(e) => set({ name: e.target.value })} autoFocus />
          </label>
          <label className="text-xs font-semibold text-gray-500 space-y-1">
            Dose
            <input className={inputCls} placeholder="Dose (500mg)" value={form.dose} onChange={(e) => set({ dose: e.target.value })} />
          </label>
          <label className="text-xs font-semibold text-gray-500 space-y-1">
            Batch No.
            <input className={inputCls} placeholder="Batch No." value={form.batch} onChange={(e) => set({ batch: e.target.value })} />
          </label>
          <label className="text-xs font-semibold text-gray-500 space-y-1">
            Expiry date
            <input type="date" className={inputCls} value={form.expiry} onChange={(e) => set({ expiry: e.target.value })} />
          </label>
          <label className="text-xs font-semibold text-gray-500 space-y-1">
            Available qty
            <input type="number" min="0" className={inputCls} placeholder="Available qty" value={form.qty} onChange={(e) => set({ qty: e.target.value })} />
          </label>
          <label className="text-xs font-semibold text-gray-500 space-y-1">
            Unit price ₹
            <input className={inputCls} inputMode="decimal" placeholder="Price ₹ (e.g. 40)" value={form.price} onChange={(e) => set({ price: e.target.value.replace(/[^0-9.]/g, '') })} />
          </label>
          <label className="text-xs font-semibold text-gray-500 space-y-1">
            …per qty
            <input className={inputCls} inputMode="decimal" placeholder="Per qty (e.g. 10)" value={form.per} onChange={(e) => set({ per: e.target.value.replace(/[^0-9.]/g, '') })} />
          </label>
          <label className="col-span-2 text-xs font-semibold text-gray-500 space-y-1">
            GMSCL code
            <input className={inputCls} placeholder="GMSCL code" value={form.gmsclCode} onChange={(e) => set({ gmsclCode: e.target.value })} />
          </label>
        </div>
        <p className="text-[11px] text-gray-400">Example: ₹40 for 10 tabs → Price 40, per qty 10. Inj ₹50 per unit → Price 50, per qty 1.</p>

        <div className="flex flex-wrap gap-2 pt-1">
          <button type="button" onClick={() => setScanning(true)} className="bg-gray-800 text-white px-4 py-2 rounded-lg text-sm font-semibold flex items-center gap-2">
            <Camera size={16} /> Scan QR Code
          </button>
          <button disabled={saving} className="bg-green-600 text-white px-4 py-2 rounded-lg text-sm font-semibold hover:bg-green-700 disabled:opacity-60 ml-auto">
            {saving ? 'Saving…' : '+ Add Medicine'}
          </button>
        </div>
      </form>
    </div>
  );
}
