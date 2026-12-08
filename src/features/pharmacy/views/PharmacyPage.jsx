// features/pharmacy/views/PharmacyPage.jsx
// Extracted from App.jsx (refactor Phase 5: "pharmacy" tab). State/handlers used only by this tab now live here.
import React, { useState, useEffect, useRef } from 'react';
import { Pill, Search, Camera, Trash2, CheckCircle2, Check } from 'lucide-react';
import { getDbJwt } from '../../../lib/supabaseClient';
import GmsclStockBadge, { GmsclAlertPanel } from '../../../components/GmsclStockBadge';
import { matchesSearch, getPendingPharmacyMeds } from '../../../domain/patientAccess';
import { normalizeExpiry } from '../../../domain/inventory';
import { showToast, QueueBadges } from '../../../shared/ui';
import {
  insertInventoryItem,
  updateInventoryItem,
  deleteInventoryItem,
  insertInventoryRows,
  listInventory,
} from '../../../services/supabase/inventoryRepo';
import { COMMON_DRUGS } from '../../../shared/constants/commonDrugs';
import { normDrug, invUnitPrice } from '../../../domain/pharmacyPricing';
import { parseDurationDays } from '../../../domain/medications';
import { esc } from '../../../shared/print/escapeHtml';
import { isIndoorPatient } from '../../../domain/billing';
import { bridgeFetch } from '../../../lib/bridgeApi';
import { useAuth, useHospitalSettings, useInventory, usePatients, usePatientActions } from '../../../providers';
import { useBillingActions } from '../../billing';

export function PharmacyPage() {
  const { currentRole } = useAuth();
  const { hospitalInfo, getTreatingDoctor } = useHospitalSettings();
  const { addBillItems } = useBillingActions();
  const { inventory, setInventory } = useInventory();
  const patients = usePatients();
  const { setPatients, updatePatientInDb } = usePatientActions();

  const [pharmacySearch, setPharmacySearch] = useState('');

  const [editingStockId, setEditingStockId] = useState(null);

  const [stockInput, setStockInput] = useState('');

  const [newMedName, setNewMedName] = useState('');

  const [newMedStock, setNewMedStock] = useState('');

  const [inventorySearch, setInventorySearch] = useState('');

  const [newMedPrice, setNewMedPrice] = useState('');

  const [newMedPer, setNewMedPer] = useState('1');

  const [editPrice, setEditPrice] = useState('');

  const [editPer, setEditPer] = useState('1');

  // ===== INVENTORY V2 =====
  const [showInventory, setShowInventory] = useState(false);

  const [newMedDose, setNewMedDose] = useState('');

  const [newMedBatch, setNewMedBatch] = useState('');

  const [newMedExpiry, setNewMedExpiry] = useState('');

  const [showQrScanner, setShowQrScanner] = useState(false);

  const qrVideoRef = React.useRef(null);

  // URL QR + GS1/JSON/Pipe hybrid handler
  const applyScannedDrug = async (raw) => {
    const rawStr = String(raw || '').trim();
    const urlMatch = rawStr.match(/https?:\/\/[^\s]+/i);

    if (urlMatch) {
      try {
        const jwt = await getDbJwt();
        const res = await fetch(`${import.meta.env.VITE_BRIDGE_API_URL}/api/pharmacy/parse-drug-url`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}),
          },
          body: JSON.stringify({ url: urlMatch[0] }),
        });
        const data = await res.json();
        if (data.drugName || data.batchNo) {
          if (data.drugName) setNewMedName(data.drugName);
          if (data.batchNo) setNewMedBatch(data.batchNo);
          if (data.expiryDate) setNewMedExpiry(normalizeExpiry(data.expiryDate));
          return;
        }
      } catch (e) {
        console.error('URL QR parse failed:', e);
      }
    }

    // Haalnu JSON / Pipe / GS1 logic emnu em j
    let d = null;
    try {
      const j = JSON.parse(rawStr);
      if (j && typeof j === 'object') d = j;
    } catch {}
    if (!d) {
      const parts = rawStr
        .split(/[|;,\n]/)
        .map((s) => s.trim());
      d =
        parts.length >= 2
          ? { name: parts[0], dose: parts[1], batch: parts[2], expiry: parts[3], qty: parts[4] }
          : { name: rawStr };
    }
    setNewMedName(d.name || d.drug || '');
    setNewMedDose(d.dose || d.strength || '');
    setNewMedBatch(d.batch || d.batch_no || d.lot || '');
    setNewMedExpiry(normalizeExpiry(d.expiry || d.exp || d.expiry_date || ''));
    if (d.qty || d.quantity) setNewMedStock(String(d.qty || d.quantity));
  };

  useEffect(() => {

    if (!showQrScanner) return;
    let stream = null,
      stopped = false,
      timer = null;
    (async () => {
      if (!('BarcodeDetector' in window)) {
        showToast('QR scanning is not supported in this browser. Use Chrome or enter details manually.');
        setShowQrScanner(false);
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (qrVideoRef.current) {
          qrVideoRef.current.srcObject = stream;
          await qrVideoRef.current.play();
        }
        const detector = new window.BarcodeDetector({ formats: ['qr_code', 'data_matrix', 'code_128', 'ean_13'] });
        const tick = async () => {
          if (stopped) return;
          try {
            const codes = await detector.detect(qrVideoRef.current);
            if (codes.length > 0) {
              applyScannedDrug(codes[0].rawValue);
              setShowQrScanner(false);
              return;
            }
          } catch {}
          timer = setTimeout(tick, 400);
        };
        tick();
      } catch {
        showToast('Please allow camera permission.');
        setShowQrScanner(false);
      }
    })();
    return () => {
      stopped = true;
      clearTimeout(timer);
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, [showQrScanner]);

  const addNewMedicineV2 = async () => {
    const name = newMedName.trim();
    if (!name) {
      showToast('Please enter a medicine name.');
      return;
    }
    if (!currentRole?.hospitalId) {
      showToast('Hospital identification not found. Please log in again.');
      return;
    }
    const batch = newMedBatch.trim();
    if (
      inventory.some(
        (i) => (i.name || '').trim().toLowerCase() === name.toLowerCase() && (i.batch_no || '').trim().toLowerCase() === batch.toLowerCase()
      )
    ) {
      showToast('A medicine with this name and batch already exists. Please edit the existing entry.');
      return;
    }
    const { data: inserted, error } = await insertInventoryItem({
      hospital_id: currentRole.hospitalId,
      name,
      dose: newMedDose.trim(),
      batch_no: batch,
      expiry_date: newMedExpiry || null,
      stock: parseInt(newMedStock) || 0,
      price: newMedPrice === '' ? null : Number(newMedPrice),
      price_per: Number(newMedPer) || 1,
    });
    if (error) {
      console.error(error);
      showToast('Could not add medicine: ' + error.message);
      return;
    }
    setInventory((prev) => (prev.some((i) => i.id === inserted.id) ? prev : [...prev, inserted]));
    setNewMedName('');
    setNewMedStock('');
    setNewMedDose('');
    setNewMedBatch('');
    setNewMedExpiry('');
    setNewMedPrice('');
    setNewMedPer('1');
  };

  const saveInvEdit = async (item) => {
    const patch = {
      stock: parseInt(stockInput) || 0,
      price: editPrice === '' ? null : Number(editPrice),
      price_per: Number(editPer) || 1,
    };
    setInventory((prev) => prev.map((i) => (i.id === item.id ? { ...i, ...patch } : i)));
    setEditingStockId(null);
    setStockInput('');
    const { error } = await updateInventoryItem(item.id, patch);
    if (error) {
      console.error(error);
      showToast('Could not update: ' + error.message);
    }
  };

  const deleteMedicine = async (item) => {
    const { error } = await deleteInventoryItem(item.id);
    if (error) {
      console.error(error);
      showToast('Could not delete: ' + error.message);
      return;
    }
    setInventory((prev) => prev.filter((i) => i.id !== item.id));
  };

  // --- Pharmacy Actions ---

  const deductInventoryStock = async (deductionsMap) => {
    const entries = Object.entries(deductionsMap).filter(([, q]) => Number(q) > 0);
    if (entries.length === 0) return;

    const updatedList = inventory.map((item) => {
      const sub = Number(deductionsMap[item.id] || 0);
      if (!sub) return item;
      return { ...item, stock: Math.max((Number(item.stock) || 0) - sub, 0) };
    });
    setInventory(updatedList);

    for (const [invId, subQty] of entries) {
      const targetItem = updatedList.find((x) => String(x.id) === String(invId));
      if (!targetItem) continue;
      const { error } = await updateInventoryItem(targetItem.id, { stock: targetItem.stock });
      if (error) console.error('Inventory stock update failed:', error);
    }
  };

  const updateStock = async (id, newStock) => {
    const stockValue = parseInt(newStock) || 0;
    setInventory(inventory.map((item) => (item.id === id ? { ...item, stock: stockValue } : item)));
    setEditingStockId(null);
    setStockInput('');
    const { error } = await updateInventoryItem(id, { stock: stockValue });
    if (error) console.error('Inventory update failed:', error);
  };

  const addNewMedicine = async () => {
    const name = newMedName.trim();
    if (!name) {
      showToast('Please enter a medicine name.');
      return;
    }
    if (!currentRole?.hospitalId) {
      showToast('Hospital identification not found. Please log in again.');
      return;
    }
    if (inventory.some((i) => (i.name || '').trim().toLowerCase() === name.toLowerCase())) {
      showToast('A medicine with this name already exists.');
      return;
    }
    const { data: inserted, error } = await insertInventoryItem({
      hospital_id: currentRole.hospitalId,
      name,
      stock: parseInt(newMedStock) || 0,
    });
    if (error) {
      console.error(error);
      showToast('Could not add medicine: ' + error.message);
      return;
    }
    setInventory((prev) => (prev.some((i) => i.id === inserted.id) ? prev : [...prev, inserted]));
    setNewMedName('');
    setNewMedStock('');
  };

  const seedCommonDrugs = async () => {
    if (!currentRole?.hospitalId) return;
    if (!window.confirm('200 jevi common drugs (stock 100 sathe) add karvi? Je pehla thi che e skip thase.')) return;
    const existing = new Set(inventory.map((i) => (i.name || '').trim().toLowerCase()));
    const rows = COMMON_DRUGS.filter((n) => !existing.has(n.toLowerCase())).map((name) => ({
      hospital_id: currentRole.hospitalId,
      name,
      stock: 100,
    }));
    if (rows.length === 0) {
      showToast('All drugs have already been added.');
      return;
    }
    const { error } = await insertInventoryRows(rows);
    if (error) {
      console.error(error);
      showToast('Could not add drugs: ' + error.message);
      return;
    }
    const { data } = await listInventory(currentRole.hospitalId);
    if (data) setInventory(data);
    showToast(`${rows.length} drugs added.`);
  };

  const [pharmPrices, setPharmPrices] = useState({});

  const [pharmQty, setPharmQty] = useState({});

  const [pharmDisc, setPharmDisc] = useState({});

  // ---------- Pharmacy (Private mode billing) ----------

  const findInventoryForDrug = (name) => {
    const n = normDrug(name);
    if (!n) return null;
    let best = null,
      bestScore = 0;
    inventory.forEach((i) => {
      const base = normDrug(i.name);
      const full = normDrug(`${i.name} ${i.dose || ''}`);
      let score = 0;
      if (full === n || base === n) score = 100;
      else if (base.length >= 4 && n.includes(base)) score = 60 + base.length;
      else if (n.length >= 4 && base.includes(n)) score = 50 + n.length;
      if (score > 0 && Number(i.price) > 0) score += 5;
      if (score > bestScore) {
        best = i;
        bestScore = score;
      }
    });
    return best;
  };

  const FREQ_MAP = { q4h: 6, q6h: 4, q8h: 3, q12h: 2, qid: 4, tds: 3, tid: 3, bd: 2, bid: 2, od: 1, qd: 1, hs: 1, stat: 1, sos: 1 };

  const guessQty = (m) => {
    const days = parseDurationDays(m.duration) || 1;
    const d = String(m.dosage || '').toLowerCase();
    let perDay = 1;
    const x = d.replace(/\s/g, '').match(/^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)(?:-(\d+(?:\.\d+)?))?/);
    if (x) perDay = x.slice(1).reduce((s, v) => s + (parseFloat(v) || 0), 0);
    else {
      const k = Object.keys(FREQ_MAP).find((k) => new RegExp(`\\b${k}\\b`).test(d));
      if (k) perDay = FREQ_MAP[k];
    }
    return Math.max(Math.round(perDay * days), 1);
  };

  const getPharmRow = (p, med, idx) => {
    const key = `${p.id}_${med.id || idx}`;
    const inv = findInventoryForDrug(med.name);
    const unit = invUnitPrice(inv);
    const qRaw = pharmQty[key];
    const qty = qRaw !== undefined && qRaw !== '' ? Number(qRaw) || 0 : guessQty(med);
    const aRaw = pharmPrices[key];
    const amount = aRaw !== undefined && aRaw !== '' ? Number(aRaw) || 0 : Math.round(unit * qty * 100) / 100;
    return { key, inv, unit, qty, amount };
  };

  const getPharmItems = (p) =>
    getPendingPharmacyMeds(p)
      .map((m, idx) => {
        const r = getPharmRow(p, m, idx);
        return {
          dept: 'Pharmacy',
          name: m.name,
          qty: r.qty,
          unit: r.unit,
          desc: `${m.name}${m.dosage ? ` (${m.dosage}, ${m.duration})` : ''} x ${r.qty}`,
          amount: r.amount,
        };
      })
      .filter((i) => i.amount > 0);

  const getPharmDiscount = (p, subtotal) => {
    const d = pharmDisc[p.id] || {};
    const v = Number(d.value) || 0;
    const disc = d.type === 'pct' ? Math.round(subtotal * v) / 100 : v;
    return Math.min(Math.max(disc, 0), subtotal);
  };

  const printPharmacyBill = (patient, items, discount = 0) => {
    const sub = items.reduce((s, i) => s + i.amount, 0);
    const net = Math.max(sub - discount, 0);
    const rows = items
      .map(
        (i, idx) =>
          `<tr><td>${idx + 1}</td><td>${esc(i.name)}</td><td class="r">${i.qty}</td><td class="r">${i.unit ? '₹ ' + i.unit.toFixed(2) : '-'}</td><td class="r">₹ ${i.amount}</td></tr>`
      )
      .join('');
    const sw = Math.min(window.screen.availWidth || 1000, 1000);
    const sh = Math.min(window.screen.availHeight || 800, 900);
    const w = window.open('', '_blank', `width=${sw},height=${sh},scrollbars=yes,resizable=yes`);
    if (!w) {
      showToast('Popup block thayu che. Browser ma popup allow karo.');
      return;
    }
    w.document.write(`<html><head><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Pharmacy Bill</title>
      <style>
        @page{size:A4;margin:12mm}
        body{font-family:Arial,sans-serif;margin:0;padding:16px;background:#fff;color:#111}
        .wrap{max-width:820px;margin:0 auto}
        .head{text-align:center;border-bottom:2px solid #333;padding-bottom:8px;margin-bottom:12px}
        table{width:100%;border-collapse:collapse;font-size:15px}
        th,td{padding:8px;border-bottom:1px solid #ddd;text-align:left}
        th{background:#eee}
        .r{text-align:right}
        .tot td{border:0;font-size:16px}
        @media(max-width:600px){table{font-size:13px}th,td{padding:6px 4px}}
      </style></head><body><div class="wrap">
      <div class="head"><h2 style="margin:0;">${esc(hospitalInfo.name)}</h2><p style="margin:2px 0;font-size:13px;">${esc(hospitalInfo.address)}</p><h4 style="margin:6px 0 0 0;">PHARMACY BILL</h4></div>
      <p><b>Patient:</b> ${esc(patient.name)} | <b>UHID:</b> ${esc(patient.uhid)} | <b>Age/Sex:</b> ${esc(patient.age)}/${esc(patient.gender)}</p>
      <p><b>Date:</b> ${new Date().toLocaleString('en-IN')}</p>
      <table><thead><tr><th>#</th><th>Medicine</th><th class="r">Qty</th><th class="r">Rate</th><th class="r">Amount</th></tr></thead><tbody>${rows}</tbody>
      <tfoot>
        <tr class="tot"><td colspan="4" class="r">Sub Total:</td><td class="r">₹ ${sub}</td></tr>
        ${discount > 0 ? `<tr class="tot"><td colspan="4" class="r">Discount:</td><td class="r">- ₹ ${discount}</td></tr>` : ''}
        <tr class="tot"><td colspan="4" class="r"><b>Net Payable:</b></td><td class="r"><b>₹ ${net}</b></td></tr>
      </tfoot></table>
      <br/><p style="text-align:right;">Pharmacist Signature: ___________________</p></div></body></html>`);
    w.document.close();
    setTimeout(() => w.print(), 400);
  };

  const renderPharmPrice = (p, med, idx) => {
    if (hospitalInfo.pharmacyType !== 'PRIVATE') return null;
    const r = getPharmRow(p, med, idx);
    return (
      <div className="mt-2 space-y-1">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="flex items-center gap-1 text-gray-500">
            Qty
            <input
              type="text"
              inputMode="decimal"
              value={pharmQty[r.key] ?? ''}
              placeholder={String(guessQty(med))}
              onChange={(e) => {
                const v = e.target.value.replace(/[^0-9.]/g, '');
                setPharmQty((prev) => ({ ...prev, [r.key]: v }));
                setPharmPrices((prev) => {
                  const n = { ...prev };
                  delete n[r.key];
                  return n;
                });
              }}
              className="w-16 border rounded px-2 py-1.5 text-sm"
            />
          </label>
          <span className="text-gray-500">× {r.unit ? `₹${r.unit.toFixed(2)}` : '—'}</span>
          <label className="flex items-center gap-1 text-gray-500">
            = ₹
            <input
              type="text"
              inputMode="decimal"
              value={pharmPrices[r.key] ?? (r.amount || '')}
              placeholder="Amount"
              onChange={(e) => setPharmPrices((prev) => ({ ...prev, [r.key]: e.target.value.replace(/[^0-9.]/g, '') }))}
              className="w-24 border rounded px-2 py-1.5 text-sm font-semibold"
            />
          </label>
        </div>
        {!r.inv && <p className="text-[10px] text-amber-600">Inventory ma aa drug nathi / price nathi — Amount manually lakho.</p>}
        {r.inv && !r.unit && <p className="text-[10px] text-amber-600">Inventory ma price set nathi — Amount manually lakho.</p>}
      </div>
    );
  };

  const renderPharmTotal = (p) => {
    if (hospitalInfo.pharmacyType !== 'PRIVATE') return null;
    const items = getPharmItems(p);
    const sub = items.reduce((s, i) => s + i.amount, 0);
    const d = pharmDisc[p.id] || { type: 'amt', value: '' };
    const disc = getPharmDiscount(p, sub);
    const net = Math.max(sub - disc, 0);
    const indoor = isIndoorPatient(p);
    return (
      <div className="w-full space-y-2 mb-1">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-gray-600 font-medium">Discount</span>
          <select
            value={d.type || 'amt'}
            onChange={(e) => setPharmDisc((prev) => ({ ...prev, [p.id]: { ...(prev[p.id] || {}), type: e.target.value } }))}
            className="border rounded px-2 py-1.5 text-sm bg-white"
          >
            <option value="amt">₹</option>

            <option value="pct">%</option>
          </select>
          <input
            type="text"
            inputMode="decimal"
            placeholder="0"
            value={d.value || ''}
            onChange={(e) =>
              setPharmDisc((prev) => ({
                ...prev,
                [p.id]: { type: 'amt', ...(prev[p.id] || {}), value: e.target.value.replace(/[^0-9.]/g, '') },
              }))
            }
            className="w-20 border rounded px-2 py-1.5 text-sm"
          />
          {disc > 0 && <span className="text-xs text-green-700 font-semibold">- ₹ {disc}</span>}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm">
            <span className="text-gray-500">Sub Total: ₹ {sub}</span>
            <span className="block font-bold text-gray-900">Net Bill: ₹ {net}</span>
          </div>
          {indoor ? (
            <span className="text-[10px] text-amber-700 font-semibold">Dispense par Billing dept ma share thase</span>
          ) : (
            <button
              type="button"
              disabled={items.length === 0}
              onClick={() => printPharmacyBill(p, items, disc)}
              className="bg-blue-600 text-white px-3 py-2 rounded-lg text-xs font-bold disabled:opacity-40"
            >
              🖨️ Print Bill
            </button>
          )}
        </div>
      </div>
    );
  };

  const getReqAmount = (r) => {
    const raw = pharmPrices['req_' + r.id];
    if (raw !== undefined && raw !== '') return Number(raw) || 0;
    const inv = findInventoryForDrug(r.drugName || r.name);
    const q = Number(pharmQty['req_' + r.id]);
    return Math.round(invUnitPrice(inv) * (q > 0 ? q : 1) * 100) / 100;
  };

  const renderReqPrice = (r) => {
    if (hospitalInfo.pharmacyType !== 'PRIVATE') return null;
    return (
      <span className="flex items-center gap-1 mx-2">
        <input
          type="text"
          inputMode="decimal"
          placeholder="Qty"
          value={pharmQty['req_' + r.id] ?? ''}
          onChange={(e) => {
            setPharmQty((prev) => ({ ...prev, ['req_' + r.id]: e.target.value.replace(/[^0-9.]/g, '') }));
            setPharmPrices((prev) => {
              const n = { ...prev };
              delete n['req_' + r.id];
              return n;
            });
          }}
          className="w-14 border rounded px-2 py-1 text-xs"
        />
        <span className="text-xs text-gray-500">₹</span>
        <input
          type="text"
          inputMode="decimal"
          placeholder="Amount"
          value={pharmPrices['req_' + r.id] ?? (getReqAmount(r) || '')}
          onChange={(e) => setPharmPrices((prev) => ({ ...prev, ['req_' + r.id]: e.target.value.replace(/[^0-9.]/g, '') }))}
          className="w-20 border rounded px-2 py-1 text-xs font-semibold"
        />
      </span>
    );
  };

  const dispenseMedication = async (patientId) => {
    const target = patients.find((p) => p.id === patientId);
    if (!target) return;

    // --- NAVO CODE START: Inventory mathi stock ghatadva ---
    const pendingMeds = getPendingPharmacyMeds(target);
    const alreadyDispensed = !!target.pharmacyDispensed;
    const deductions = {};

    if (!alreadyDispensed) {
      pendingMeds.forEach((med, idx) => {
        const r = getPharmRow(target, med, idx);
        const qtyToDeduct = Number(r.qty) || 1;
        if (r.inv) {
          deductions[r.inv.id] = (deductions[r.inv.id] || 0) + qtyToDeduct;
        }
      });

      for (const [invId, qty] of Object.entries(deductions)) {
        const item = inventory.find((i) => String(i.id) === String(invId));
        try {
          await bridgeFetch('/gmscl/dispense', {
            method: 'POST',
            facilityId: currentRole.hospitalId,
            body: { medicineId: invId, batchNo: item?.batch_no || '', qty, patientId: target.dbId },
          });
        } catch (e) {
          showToast(`${item?.name}: ${e.message}`);
        }
      }
    }
    // --- NAVO CODE END ---

    if (hospitalInfo.pharmacyType === 'PRIVATE') {
      const items = getPharmItems(target);
      if (items.length > 0) {
        const sub = items.reduce((s, i) => s + i.amount, 0);
        const disc = getPharmDiscount(target, sub);
        if (isIndoorPatient(target)) {
          const billItems = items.map(({ dept, desc, amount }) => ({ dept, desc, amount }));
          if (disc > 0) billItems.push({ dept: 'Pharmacy', desc: 'Pharmacy discount', amount: -disc });
          addBillItems(target, billItems);
          showToast('Pharmacy bill Billing department ma share thayu.');
        } else {
          printPharmacyBill(target, items, disc);
        }
      }
    }

    setPatients((prev) => prev.map((p) => (p.id === patientId ? { ...p, status: 'Review', pharmacyDispensed: true } : p)));
    await updatePatientInDb(target.dbId, { status: 'Review' });
  };

  const markIpdDrugRequestSent = async (patient, requestId) => {
    const request = (patient.ipdDrugRequests || []).find((r) => r.id === requestId);
    if (!request || request.status === 'Sent') return;
    if (hospitalInfo.pharmacyType === 'PRIVATE') {
      const amt = getReqAmount(request);
      if (amt > 0) {
        addBillItems(patient, [{ dept: 'Pharmacy', desc: request.name, amount: amt }]);
        showToast('Bill Billing department ma share thayu.');
      }
    }
    const updated = (patient.ipdDrugRequests || []).map((r) => (r.id === requestId ? { ...r, status: 'Sent' } : r));
    setPatients((prev) => prev.map((p) => (p.id === patient.id ? { ...p, ipdDrugRequests: updated } : p)));
    await updatePatientInDb(patient.dbId, { ipd_drug_requests: updated });

    const match = findInventoryForDrug(request.drugName || request.name);
    if (match) {
      const qtyToDeduct = Number(pharmQty['req_' + request.id]) || 1;
      await deductInventoryStock({ [match.id]: qtyToDeduct });
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="bg-white p-1 rounded-xl border shadow-sm flex items-center gap-3">
        <div className="bg-purple-100 p-2 rounded-lg text-purple-600">
          <Pill size={24} />
        </div>
        <div>
          <h3 className="text-lg font-bold text-gray-800">Pharmacy Dispensing</h3>
          <p className="text-xs text-gray-500">Review prescriptions and dispense medication to patients.</p>
        </div>
      </div>
      <div className="bg-white p-1 rounded-xl border shadow-sm flex items-center gap-2">
        <Search size={16} className="text-gray-400 shrink-0" />
        <input
          type="text"
          value={pharmacySearch}
          onChange={(e) => setPharmacySearch(e.target.value)}
          placeholder="Search by UHID or patient name..."
          className="w-full outline-none text-sm"
        />
      </div>

      {patients.filter((p) => p.status === 'IPD' && (p.ipdDrugRequests || []).some((r) => r.status === 'Pending')).length > 0 && (
        <div className="bg-white p-4 rounded-xl border-2 border-red-200 shadow-sm space-y-3">
          <h3 className="text-sm font-bold text-red-700 uppercase tracking-wider">IPD Drug Requests — Pending</h3>
          {patients
            .filter((p) => p.status === 'IPD' && (p.ipdDrugRequests || []).some((r) => r.status === 'Pending'))
            .map((p) => (
              <div key={p.id} className="border rounded-lg p-3 bg-red-50">
                <p className="text-sm font-semibold text-gray-800 mb-2 flex flex-wrap items-center gap-1.5">
                  {p.name} <span className="text-xs text-gray-500">({p.uhid})</span> <QueueBadges p={p} />
                </p>
                <ul className="space-y-1.5">
                  {(p.ipdDrugRequests || [])
                    .filter((r) => r.status === 'Pending')
                    .map((r) => (
                      <li key={r.id} className="flex items-center justify-between bg-white rounded-lg px-3 py-2 border">
                        <span className="text-sm text-gray-700">
                          {r.name}{' '}
                          {r.priority === 'Urgent' ? (
                            <span className="ml-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-600 text-white animate-pulse">🔴 URGENT</span>
                          ) : (
                            <span className="ml-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-gray-100 text-gray-600">Routine</span>
                          )}
                        </span>
                        {renderReqPrice(r)}
                        <button
                          onClick={() => markIpdDrugRequestSent(p, r.id)}
                          className="bg-green-600 text-white text-xs px-3 py-1.5 rounded-lg font-semibold hover:bg-green-700"
                        >
                          Mark as Sent
                        </button>
                      </li>
                    ))}
                </ul>
              </div>
            ))}
        </div>
      )}

      <GmsclAlertPanel facilityId={currentRole?.hospitalId} />

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <>
          <button
            type="button"
            onClick={() => setShowInventory((s) => !s)}
            className="col-span-full bg-white p-4 rounded-xl border shadow-sm flex items-center justify-between hover:border-purple-300"
          >
            <span className="flex items-center gap-2 text-lg font-bold text-gray-800">
              <Pill size={20} className="text-purple-600" /> Pharmacy Inventory
              <span className="text-xs font-normal text-gray-400">({inventory.length} items)</span>
            </span>
            <span className="text-sm font-semibold text-purple-600">{showInventory ? '▲ Close' : '▼ Open'}</span>
          </button>

          {showInventory && (
            <div className="col-span-full bg-white p-6 rounded-xl border shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-gray-700 uppercase tracking-wider">Add Medicine / Stock</h3>
                <button
                  onClick={seedCommonDrugs}
                  className="bg-indigo-600 text-white px-3 py-2 rounded-lg text-xs font-semibold hover:bg-indigo-700"
                >
                  + Add 200 Common Drugs
                </button>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                <input
                  type="text"
                  placeholder="Drug name"
                  value={newMedName}
                  onChange={(e) => setNewMedName(e.target.value)}
                  className="col-span-2 border rounded-lg p-2 text-sm"
                />
                <input
                  type="text"
                  placeholder="Dose (500mg)"
                  value={newMedDose}
                  onChange={(e) => setNewMedDose(e.target.value)}
                  className="border rounded-lg p-2 text-sm"
                />
                <input
                  type="number"
                  placeholder="Quantity"
                  value={newMedStock}
                  onChange={(e) => setNewMedStock(e.target.value)}
                  className="border rounded-lg p-2 text-sm"
                />
                <input
                  type="text"
                  placeholder="Batch No."
                  value={newMedBatch}
                  onChange={(e) => setNewMedBatch(e.target.value)}
                  className="border rounded-lg p-2 text-sm"
                />
                <input
                  type="date"
                  title="Expiry date"
                  value={newMedExpiry}
                  onChange={(e) => setNewMedExpiry(e.target.value)}
                  className="border rounded-lg p-2 text-sm"
                />
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="Price ₹ (e.g. 40)"
                  value={newMedPrice}
                  onChange={(e) => setNewMedPrice(e.target.value.replace(/[^0-9.]/g, ''))}
                  className="border rounded-lg p-2 text-sm"
                />
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="Per qty (e.g. 10)"
                  value={newMedPer}
                  onChange={(e) => setNewMedPer(e.target.value.replace(/[^0-9.]/g, ''))}
                  className="border rounded-lg p-2 text-sm"
                />
              </div>
              <p className="text-[11px] text-gray-400">
                Example: 40 rs / 10 tab → Price 40, Per qty 10. Inj 50 rs per unit → Price 50, Per qty 1.
              </p>
              <div className="flex gap-2">
                <button
                  onClick={() => setShowQrScanner(true)}
                  className="bg-gray-800 text-white px-4 py-2 rounded-lg text-sm font-semibold hover:bg-gray-900 flex items-center gap-2"
                >
                  <Camera size={16} /> Scan QR Code
                </button>
                <button
                  onClick={addNewMedicineV2}
                  className="bg-green-600 text-white px-4 py-2 rounded-lg text-sm font-semibold hover:bg-green-700"
                >
                  + Add Medicine
                </button>
              </div>

              <input
                type="text"
                placeholder="Search medicine / batch..."
                value={inventorySearch}
                onChange={(e) => setInventorySearch(e.target.value)}
                className="border rounded-lg p-2 text-sm w-full"
              />

              <div className="max-h-96 overflow-auto border rounded-lg">
                <table className="w-full text-sm min-w-[760px]">
                  <thead className="sticky top-0 bg-gray-100">
                    <tr className="text-left">
                      <th className="p-2">Medicine</th>
                      <th className="p-2">Dose</th>
                      <th className="p-2">Batch</th>
                      <th className="p-2">Expiry</th>
                      <th className="p-2">Stock</th>
                      <th className="p-2">Price</th>
                      <th className="p-2">Status</th>
                      <th className="p-2">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {inventory
                      .filter((i) => {
                        const q = inventorySearch.trim().toLowerCase();
                        return (i.name || '').toLowerCase().includes(q) || (i.batch_no || '').toLowerCase().includes(q);
                      })
                      .map((item) => {
                        const daysLeft = item.expiry_date ? Math.ceil((new Date(item.expiry_date) - new Date()) / 86400000) : null;
                        const isEditing = editingStockId === item.id;
                        return (
                          <tr key={item.id} className="border-b">
                            <td className="p-2">{item.name}</td>
                            <td className="p-2">{item.dose || '-'}</td>
                            <td className="p-2">{item.batch_no || '-'}</td>
                            <td className="p-2 whitespace-nowrap">
                              {item.expiry_date ? new Date(item.expiry_date).toLocaleDateString('en-GB') : '-'}
                            </td>
                            <td className="p-2">
                              {isEditing ? (
                                <input
                                  type="number"
                                  value={stockInput}
                                  onChange={(e) => setStockInput(e.target.value)}
                                  className="border px-2 py-1 w-20 rounded"
                                  autoFocus
                                />
                              ) : (
                                item.stock
                              )}
                            </td>
                            <td className="p-2 whitespace-nowrap">
                              {isEditing ? (
                                <span className="flex items-center gap-1">
                                  ₹
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    value={editPrice}
                                    onChange={(e) => setEditPrice(e.target.value.replace(/[^0-9.]/g, ''))}
                                    className="border px-2 py-1 w-16 rounded"
                                  />
                                  /
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    value={editPer}
                                    onChange={(e) => setEditPer(e.target.value.replace(/[^0-9.]/g, ''))}
                                    className="border px-2 py-1 w-14 rounded"
                                  />
                                </span>
                              ) : Number(item.price) > 0 ? (
                                <span>
                                  ₹{item.price} <span className="text-gray-400">/ {item.price_per || 1}</span>
                                </span>
                              ) : (
                                <span className="text-gray-400">-</span>
                              )}
                            </td>
                            <td className="p-2 text-xs font-semibold">
                              {daysLeft !== null && daysLeft < 0 ? (
                                <span className="text-red-700">⛔ Expired</span>
                              ) : daysLeft !== null && daysLeft <= 90 ? (
                                <span className="text-amber-600">⏳ Expiring ({daysLeft}d)</span>
                              ) : item.stock <= (item.lowStockThreshold ?? 30) ? (
                                <span className="text-red-600">⚠️ Low Stock</span>
                              ) : (
                                <span className="text-green-600">✓ OK</span>
                              )}
                            </td>
                            <td className="p-2 whitespace-nowrap">
                              {isEditing ? (
                                <>
                                  <button onClick={() => saveInvEdit(item)} className="bg-blue-600 text-white px-2 py-1 rounded text-xs">
                                    Save
                                  </button>
                                  <button onClick={() => setEditingStockId(null)} className="ml-1 bg-gray-200 px-2 py-1 rounded text-xs">
                                    Cancel
                                  </button>
                                </>
                              ) : (
                                <button
                                  onClick={() => {
                                    setEditingStockId(item.id);
                                    setStockInput(String(item.stock ?? 0));
                                    setEditPrice(item.price ?? '');
                                    setEditPer(item.price_per ?? 1);
                                  }}
                                  className="bg-gray-200 px-2 py-1 rounded text-xs"
                                >
                                  Edit
                                </button>
                              )}
                              <button
                                onClick={() => deleteMedicine(item)}
                                className="ml-1 text-red-500 hover:text-red-700 p-1 align-middle"
                                title="Delete"
                              >
                                <Trash2 size={14} />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {showQrScanner && (
            <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
              <div className="bg-white rounded-2xl p-4 w-full max-w-md space-y-3">
                <h3 className="font-bold text-gray-900">Scan Drug QR Code</h3>
                <video ref={qrVideoRef} className="w-full rounded-lg bg-black" playsInline muted />
                <p className="text-xs text-gray-500">QR ma Name|Dose|Batch|Expiry|Qty athva JSON hoy to badhu auto bharai jase.</p>
                <button
                  onClick={() => setShowQrScanner(false)}
                  className="w-full bg-gray-200 text-gray-700 py-2 rounded-lg text-sm font-semibold"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </>
        <div className="hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h3 className="text-lg font-bold text-gray-800">
              Pharmacy Inventory <span className="text-xs font-normal text-gray-400">({inventory.length} medicines)</span>
            </h3>
            <button
              onClick={seedCommonDrugs}
              className="bg-indigo-600 text-white px-3 py-2 rounded-lg text-xs font-semibold hover:bg-indigo-700"
            >
              + Add 200 Common Drugs
            </button>
          </div>

          <div className="flex gap-2 mb-3">
            <input
              type="text"
              placeholder="New medicine name"
              value={newMedName}
              onChange={(e) => setNewMedName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') addNewMedicine();
              }}
              className="border rounded p-2 text-sm flex-1"
            />
            <input
              type="number"
              placeholder="Initial stock"
              value={newMedStock}
              onChange={(e) => setNewMedStock(e.target.value)}
              className="border rounded p-2 text-sm w-32"
            />
            <button onClick={addNewMedicine} className="bg-green-600 text-white px-4 py-2 rounded-lg text-sm font-semibold">
              + Add Medicine
            </button>
          </div>

          <input
            type="text"
            placeholder="Search medicine..."
            value={inventorySearch}
            onChange={(e) => setInventorySearch(e.target.value)}
            className="border rounded p-2 text-sm w-full mb-3"
          />

          <div className="max-h-96 overflow-y-auto border rounded-lg">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-gray-100">
                <tr className="text-left">
                  <th className="p-2">Medicine</th>
                  <th className="p-2">Stock</th>
                  <th className="p-2">Status</th>
                  <th className="p-2">Action</th>
                </tr>
              </thead>
              <tbody>
                {inventory
                  .filter((i) => (i.name || '').toLowerCase().includes(inventorySearch.trim().toLowerCase()))
                  .map((item) => (
                    <tr key={item.id} className="border-b">
                      <td className="p-2">{item.name}</td>
                      <td className="p-2">
                        {editingStockId === item.id ? (
                          <input
                            type="number"
                            value={stockInput}
                            onChange={(e) => setStockInput(e.target.value)}
                            className="border px-2 py-1 w-20 rounded"
                            autoFocus
                          />
                        ) : (
                          item.stock
                        )}
                      </td>
                      <td className="p-2">
                        {item.stock <= (item.lowStockThreshold ?? 30) ? (
                          <span className="text-red-600 font-semibold">⚠️ Low Stock</span>
                        ) : (
                          <span className="text-green-600">✓ OK</span>
                        )}
                      </td>
                      <td className="p-2">
                        {editingStockId === item.id ? (
                          <button
                            onClick={() => updateStock(item.id, stockInput)}
                            className="bg-blue-600 text-white px-2 py-1 rounded text-xs"
                          >
                            Save
                          </button>
                        ) : (
                          <button
                            onClick={() => {
                              setEditingStockId(item.id);
                              setStockInput(String(item.stock ?? 0));
                            }}
                            className="bg-gray-200 px-2 py-1 rounded text-xs"
                          >
                            Edit
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>

        {patients.filter((p) => p.status === 'Pharmacy' && matchesSearch(p, pharmacySearch)).length === 0 ? (
          <div className="col-span-full bg-white p-12 rounded-xl border border-dashed border-gray-300 text-center text-gray-500 flex flex-col items-center">
            <CheckCircle2 size={48} className="text-green-300 mb-4" />
            <h3 className="text-lg font-medium text-gray-800">Queue Clear</h3>
            <p className="text-sm mt-1">No pending prescriptions to dispense.</p>
          </div>
        ) : (
          patients
            .filter((p) => p.status === 'Pharmacy' && matchesSearch(p, pharmacySearch))
            .map((p) => (
              <div key={p.id} className="bg-white rounded-xl border shadow-sm overflow-hidden flex flex-col">
                <div className="p-4 bg-gray-50 border-b flex justify-between items-start">
                  <div>
                    <h4 className="font-bold text-gray-900 text-lg">{p.name}</h4>
                    <p className="text-xs text-gray-500 mt-0.5">
                      {p.age} • {p.gender} • UHID: {p.uhid}
                    </p>
                    <div className="flex flex-wrap gap-1 mt-1">
                      <QueueBadges p={p} />
                    </div>
                    <p className="text-xs text-gray-600 mt-0.5">👨‍⚕️ {getTreatingDoctor(p)}</p>
                    {p.diagnoses && p.diagnoses.length > 0 && (
                      <div className="mt-2 text-xs">
                        <span className="font-semibold text-gray-600 mr-1">Dx:</span>
                        <span className="text-indigo-700 font-medium">{p.diagnoses.join(', ')}</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="p-0 flex-1">
                  <ul className="divide-y">
                    {(() => {
                      const pendingMeds = getPendingPharmacyMeds(p);
                      if (pendingMeds.length === 0) {
                        return (
                          <li className="p-4 text-sm text-gray-500 italic">
                            {p.admittedAt ? 'All medications were already given during admission.' : 'No medications prescribed.'}
                          </li>
                        );
                      }
                      return pendingMeds.map((med, idx) => (
                        <li key={med.id || idx} className="p-3 px-4 hover:bg-slate-50 flex items-center justify-between">
                          <div>
                            <h5 className="font-bold text-sm text-gray-800">
                              {med.name}
                              <GmsclStockBadge facilityId={currentRole?.hospitalId} medicineName={med.name} />
                            </h5>
                            {renderPharmPrice(p, med, idx)}
                            <p className="text-xs text-gray-500 mt-0.5">
                              <span className="font-semibold text-gray-700">{med.dosage}</span> for {med.duration}
                            </p>
                          </div>
                          <input
                            type="checkbox"
                            className="w-5 h-5 text-purple-600 rounded border-gray-300 focus:ring-purple-500"
                            defaultChecked
                          />
                        </li>
                      ));
                    })()}
                  </ul>
                </div>

                <div className="p-4 bg-white border-t flex flex-wrap justify-end gap-2">
                  {renderPharmTotal(p)}
                  <button
                    onClick={() => dispenseMedication(p.id)}
                    className="bg-purple-600 text-white px-5 py-2.5 rounded-lg text-sm font-semibold flex items-center gap-2"
                  >
                    <Check size={18} /> Dispense & Send to MO Review
                  </button>
                </div>
              </div>
            ))
        )}
      </div>
    </div>
  );
}
