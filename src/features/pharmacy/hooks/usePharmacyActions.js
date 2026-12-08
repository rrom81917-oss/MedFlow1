// features/pharmacy/hooks/usePharmacyActions.js
// Dispensing logic shared by the OPD / IPD / Urgent tabs: qty + amount drafts, discounts, bills, stock deduction.
// Every write is optimistic: the screen updates first, Supabase is saved, and a failed save is rolled back with a message.
import { useState } from 'react';
import { showToast } from '../../../shared/ui';
import { esc } from '../../../shared/print/escapeHtml';
import { isIndoorPatient } from '../../../domain/billing';
import { bridgeFetch } from '../../../lib/bridgeApi';
import { updatePatient } from '../../../services/supabase/patientRepo';
import { updateInventoryItem } from '../../../services/supabase/inventoryRepo';
import { findInventoryForDrug, guessQty, medsOf, unitPriceOf } from '../../../domain/pharmacyQueue';
import { useAuth, useHospitalSettings, useInventory, usePatientActions } from '../../../providers';
import { useBillingActions } from '../../billing';

const money = (n) => Math.round(n * 100) / 100;

export function usePharmacyActions() {
  const { currentRole } = useAuth();
  const { hospitalInfo, getTreatingDoctor } = useHospitalSettings();
  const { addBillItems } = useBillingActions();
  const { inventory, setInventory } = useInventory();
  const { setPatients, latestP, patientsRef } = usePatientActions();

  const [qtyDraft, setQtyDraft] = useState({}); // { [rowKey]: '12' }
  const [amountDraft, setAmountDraft] = useState({}); // { [rowKey]: '40' } (manual override)
  const [discDraft, setDiscDraft] = useState({}); // { [patientId]: { type: 'amt'|'pct', value } }
  const [busy, setBusy] = useState({}); // { [rowKey or patientId]: true } while a save is running

  const isPrivate = hospitalInfo.pharmacyType === 'PRIVATE';
  const facilityId = currentRole?.hospitalId;

  const markBusy = (key, on) =>
    setBusy((prev) => {
      const next = { ...prev };
      if (on) next[key] = true;
      else delete next[key];
      return next;
    });

  const setQty = (key, v) => {
    setQtyDraft((prev) => ({ ...prev, [key]: v.replace(/[^0-9.]/g, '') }));
    setAmountDraft((prev) => {
      const n = { ...prev };
      delete n[key]; // changing qty re-prices the line
      return n;
    });
  };
  const setAmount = (key, v) => setAmountDraft((prev) => ({ ...prev, [key]: v.replace(/[^0-9.]/g, '') }));
  const setDiscount = (patientId, patch) => setDiscDraft((prev) => ({ ...prev, [patientId]: { type: 'amt', ...(prev[patientId] || {}), ...patch } }));

  // one row = qty + unit price + amount, for a prescription medicine or a ward drug request
  const buildRow = (key, drugName, defaultQty) => {
    const inv = findInventoryForDrug(inventory, drugName);
    const unit = unitPriceOf(inv);
    const qRaw = qtyDraft[key];
    const qty = qRaw !== undefined && qRaw !== '' ? Number(qRaw) || 0 : defaultQty;
    const aRaw = amountDraft[key];
    const amount = aRaw !== undefined && aRaw !== '' ? Number(aRaw) || 0 : money(unit * qty);
    return { key, inv, unit, qty, amount, qtyShown: qRaw ?? '', amountShown: aRaw ?? (amount || '') };
  };
  const medRow = (p, med, idx) => buildRow(`${p.id}_${med.id || idx}`, med.name, guessQty(med));
  const requestRow = (r) => buildRow(`req_${r.id}`, r.drugName || r.name, 1);

  const billItems = (p) =>
    medsOf(p)
      .map((m, idx) => {
        const r = medRow(p, m, idx);
        return {
          dept: 'Pharmacy', name: m.name, qty: r.qty, unit: r.unit, amount: r.amount,
          desc: `${m.name}${m.dosage ? ` (${m.dosage}, ${m.duration})` : ''} x ${r.qty}`,
        };
      })
      .filter((i) => i.amount > 0);

  const discountFor = (p, subtotal) => {
    const d = discDraft[p.id] || {};
    const v = Number(d.value) || 0;
    const disc = d.type === 'pct' ? Math.round(subtotal * v) / 100 : v;
    return Math.min(Math.max(disc, 0), subtotal);
  };

  const printBill = (patient, items, discount = 0) => {
    const sub = items.reduce((s, i) => s + i.amount, 0);
    const net = Math.max(sub - discount, 0);
    const rows = items
      .map((i, idx) => `<tr><td>${idx + 1}</td><td>${esc(i.name)}</td><td class="r">${i.qty}</td><td class="r">${i.unit ? '₹ ' + i.unit.toFixed(2) : '-'}</td><td class="r">₹ ${i.amount}</td></tr>`)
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

  // Local stock follows the deduction immediately; the realtime inventory refresh confirms the real number.
  const decrementLocal = (invId, qty) =>
    setInventory((prev) => prev.map((i) => (String(i.id) === String(invId) ? { ...i, stock: Math.max((Number(i.stock) || 0) - qty, 0) } : i)));

  // Prescription (OPD / emergency / discharge meds): save the status change first, then deduct stock and bill.
  const dispensePatient = async (patientId) => {
    const target = patientsRef.current.find((p) => p.id === patientId);
    if (!target || busy[patientId]) return false;
    markBusy(patientId, true);
    try {
      const before = { status: target.status, pharmacyDispensed: target.pharmacyDispensed };
      const meds = medsOf(target);
      const rows = meds.map((m, idx) => medRow(target, m, idx));
      const alreadyDispensed = !!target.pharmacyDispensed;

      setPatients((prev) => prev.map((p) => (p.id === patientId ? { ...p, status: 'Review', pharmacyDispensed: true } : p)));
      const { error } = await updatePatient(target.dbId, { status: 'Review' });
      if (error) {
        setPatients((prev) => prev.map((p) => (p.id === patientId ? { ...p, ...before } : p)));
        showToast(`Could not save dispense: ${error.message}`);
        return false;
      }

      if (!alreadyDispensed) {
        const deductions = {};
        rows.forEach((r) => {
          if (r.inv) deductions[r.inv.id] = (deductions[r.inv.id] || 0) + (Number(r.qty) || 1);
        });
        for (const [invId, qty] of Object.entries(deductions)) {
          const item = inventory.find((i) => String(i.id) === String(invId));
          try {
            await bridgeFetch('/gmscl/dispense', {
              method: 'POST',
              facilityId,
              body: { medicineId: invId, batchNo: item?.batch_no || '', qty, patientId: target.dbId },
            });
            decrementLocal(invId, qty);
          } catch (e) {
            showToast(`${item?.name}: ${e.message} - stock was NOT deducted, adjust it in Inventory.`);
          }
        }
      }

      if (isPrivate) {
        const items = billItems(target);
        if (items.length > 0) {
          const sub = items.reduce((s, i) => s + i.amount, 0);
          const disc = discountFor(target, sub);
          if (isIndoorPatient(target)) {
            const lines = items.map(({ dept, desc, amount }) => ({ dept, desc, amount }));
            if (disc > 0) lines.push({ dept: 'Pharmacy', desc: 'Pharmacy discount', amount: -disc });
            addBillItems(target, lines);
            showToast('Pharmacy bill Billing department ma share thayu.');
          } else {
            printBill(target, items, disc);
          }
        }
      }
      return true;
    } finally {
      markBusy(patientId, false);
    }
  };

  // Ward drug request: mark Sent (saved first), then bill (private) and deduct stock.
  const sendRequest = async (patient, requestId) => {
    const key = `req_${requestId}`;
    const base = latestP(patient);
    const request = (base.ipdDrugRequests || []).find((r) => r.id === requestId);
    if (!request || request.status === 'Sent' || busy[key]) return false;
    markBusy(key, true);
    try {
      const row = requestRow(request);
      const updated = (base.ipdDrugRequests || []).map((r) => (r.id === requestId ? { ...r, status: 'Sent' } : r));
      const previous = base.ipdDrugRequests || [];
      setPatients((prev) => prev.map((p) => (p.id === patient.id ? { ...p, ipdDrugRequests: updated } : p)));
      const { error } = await updatePatient(base.dbId, { ipd_drug_requests: updated });
      if (error) {
        setPatients((prev) => prev.map((p) => (p.id === patient.id ? { ...p, ipdDrugRequests: previous } : p)));
        showToast(`Could not save: ${error.message}`);
        return false;
      }

      if (isPrivate && row.amount > 0) {
        addBillItems(base, [{ dept: 'Pharmacy', desc: request.name, amount: row.amount }]);
        showToast('Bill Billing department ma share thayu.');
      }

      if (row.inv) {
        const qty = Number(row.qty) || 1;
        const item = row.inv;
        const stockBefore = Number(item.stock) || 0;
        decrementLocal(item.id, qty);
        const { error: invError } = await updateInventoryItem(item.id, { stock: Math.max(stockBefore - qty, 0) });
        if (invError) {
          setInventory((prev) => prev.map((i) => (i.id === item.id ? { ...i, stock: stockBefore } : i)));
          showToast(`${item.name}: stock not updated (${invError.message}) - adjust it in Inventory.`);
        }
      }
      return true;
    } finally {
      markBusy(key, false);
    }
  };

  // Reject one ward drug request (drug not available / not needed). The ward sees "Rejected by Pharmacy: <reason>".
  const rejectRequest = async (patient, requestId, reason) => {
    const key = `req_${requestId}`;
    const base = latestP(patient);
    const request = (base.ipdDrugRequests || []).find((r) => r.id === requestId);
    if (!request || request.status !== 'Pending' || busy[key]) return false;
    markBusy(key, true);
    try {
      const previous = base.ipdDrugRequests || [];
      const updated = previous.map((r) =>
        r.id === requestId ? { ...r, status: 'Rejected', rejectReason: reason || 'Not available', rejectedAt: new Date().toLocaleString('en-IN'), rejectedBy: currentRole?.userName || 'Pharmacy' } : r
      );
      setPatients((prev) => prev.map((p) => (p.id === patient.id ? { ...p, ipdDrugRequests: updated } : p)));
      const { error } = await updatePatient(base.dbId, { ipd_drug_requests: updated });
      if (error) {
        setPatients((prev) => prev.map((p) => (p.id === patient.id ? { ...p, ipdDrugRequests: previous } : p)));
        showToast(`Could not save: ${error.message}`);
        return false;
      }
      showToast('Request rejected - ward ne khabar padse.');
      return true;
    } finally {
      markBusy(key, false);
    }
  };

  // Reject a whole prescription (patient left / medicines not available): nothing is dispensed or billed, patient moves on to Review.
  const rejectPrescription = async (patientId, reason) => {
    const target = patientsRef.current.find((p) => p.id === patientId);
    if (!target || busy[patientId]) return false;
    markBusy(patientId, true);
    try {
      const before = { status: target.status, pharmacyRejection: target.pharmacyRejection };
      const rejection = { reason: reason || 'Not available', at: new Date().toISOString(), by: currentRole?.userName || 'Pharmacy' };
      setPatients((prev) => prev.map((p) => (p.id === patientId ? { ...p, status: 'Review', pharmacyRejection: rejection } : p)));
      const { error } = await updatePatient(target.dbId, { status: 'Review', pharmacy_rejection: rejection });
      if (error) {
        setPatients((prev) => prev.map((p) => (p.id === patientId ? { ...p, ...before } : p)));
        showToast(`Could not save: ${error.message}`);
        return false;
      }
      showToast('Prescription rejected - patient MO Review ma gayo.');
      return true;
    } finally {
      markBusy(patientId, false);
    }
  };

  return {
    isPrivate, facilityId, getTreatingDoctor, busy,
    medRow, requestRow, setQty, setAmount, setDiscount, discDraft, billItems, discountFor, printBill,
    dispensePatient, sendRequest, rejectRequest, rejectPrescription,
  };
}
