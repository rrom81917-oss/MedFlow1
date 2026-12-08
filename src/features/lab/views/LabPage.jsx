// features/lab/views/LabPage.jsx
// Extracted from App.jsx (refactor Phase 5: "lab" tab). State/handlers used only by this tab now live here.
import { useState, useEffect } from 'react';
import { Search, Plus, Camera } from 'lucide-react';
import { matchesSearch } from '../../../domain/patientAccess';
import { getTestCategory, labCategoryMatches, getTestParams, getBilledTestNames } from '../../../domain/labTests';
import { listLabBillRows } from '../../../services/supabase/patientRepo';
import { showToast, QueueBadges } from '../../../shared/ui';
import { isIndoorPatient } from '../../../domain/billing';
import { uploadImageToStorage } from '../../../services/supabase/storageService';
import { useAuth, useHospitalSettings, usePatients, usePatientActions, useWorkspace } from '../../../providers';
import { useBillingActions } from '../../billing';
import { useBloodRequests } from '../../blood-bank';

export function LabPage({ activeTab }) {
  const { labCategoryFilter, setLabCategoryFilter, receptionSubTab, setReceptionSubTab } = useWorkspace();
  const { currentRole } = useAuth();
  const { hospitalInfo, getTreatingDoctor } = useHospitalSettings();
  const { addBillItems } = useBillingActions();
  const { markBloodRequestIssued } = useBloodRequests();
  const patients = usePatients();
  const { setPatients, updatePatientInDb } = usePatientActions();

  const collectTestResults = (patientId, testEntries) => {
    return testEntries
      .map(({ inv, idx }) => {
        const params = getTestParams(inv);
        const paramResults = params
          .map((param, pIdx) => {
            const valEl = document.getElementById(`lab-val-${patientId}-${idx}-${pIdx}`);
            const refEl = document.getElementById(`lab-ref-${patientId}-${idx}-${pIdx}`);
            const val = valEl ? valEl.value : '';
            const ref = refEl ? refEl.value : '';
            return `${param.name}: ${val || 'N/A'} (Ref: ${ref || 'N/A'})`;
          })
          .join(', ');
        return `${inv} [${paramResults}]`;
      })
      .join('; ');
  };

  const printLabValues = (patient, section, entries) => {
    const combined = collectTestResults(patient.id, entries);
    const printWindow = window.open('', '_blank');
    printWindow.document.write(`
          <html><head><title>Lab Report - ${patient.name}</title></head>
          <body style="font-family: Arial, sans-serif; padding: 30px;">
        <div style="display:flex; align-items:center; justify-content:center; gap:20px; border-bottom:2px solid #333; padding-bottom:10px; margin-bottom:20px;">
                    ${hospitalInfo.logoLeft ? `<img src="${hospitalInfo.logoLeft}" style="height:55px; object-fit:contain;" />` : ''}
          <div style="text-align:center;">
            <h2 style="margin:0;">${hospitalInfo.name}</h2>
            <p style="margin:2px 0; font-size:13px;">${hospitalInfo.address}</p>
          </div>
                   ${hospitalInfo.logoRight ? `<img src="${hospitalInfo.logoRight}" style="height:55px; object-fit:contain;" />` : ''}
        </div>
        <p><b>Patient:</b> ${patient.name} | <b>UHID:</b> ${patient.uhid} | <b>Age/Sex:</b> ${patient.age}/${patient.gender}</p>
        <p><b>Section:</b> ${section === 'radiology' ? 'Radiology' : 'Diagnostic Lab'}</p><hr/>
        <div style="white-space:pre-wrap; font-size:14px;">${combined.replace(/</g, '&lt;')}</div>
        <br/><br/><p style="text-align:right;">Lab Technician Signature: ___________________</p>
      </body></html>`);
    printWindow.document.close();
    printWindow.print();
  };

  const sendLabSection = (patient, section) => {
    const invList =
      patient.investigationsOrdered && patient.investigationsOrdered.length > 0 ? patient.investigationsOrdered : ['General Test'];
    const completed = patient.completedTests || [];
    const entries = invList
      .map((inv, idx) => ({ inv, idx }))
      .filter(({ inv }) => (section === 'radiology' ? getTestCategory(inv) === 'Radiology' : getTestCategory(inv) !== 'Radiology'))
      .filter(({ inv }) => !completed.includes(inv))
      .filter(({ inv }) => labCategoryMatches(labCategoryFilter, inv));
    if (entries.length === 0) return;

    const combined = collectTestResults(patient.id, entries);
    const images = section === 'radiology' ? radiologyImages[patient.id] || [] : [];
    const sectionLabel = section === 'radiology' ? 'RADIOLOGY' : 'DIAGNOSTIC LAB (Path/Micro/Biochem)';

    const appended = `${sectionLabel}: ${combined}`;
    const newResults = patient.labResults ? `${patient.labResults}; ${appended}` : appended;
    const newCompletedTests = Array.from(new Set([...completed, ...entries.map((e) => e.inv)]));
    const allDone = invList.every((inv) => newCompletedTests.includes(inv));
    const newLabImages = section === 'radiology' ? [...(patient.labImages || []), ...images] : patient.labImages || [];
    const wasDischarged = patient.status === 'Discharged';
    const newStatus = allDone ? (patient.status === 'IPD' ? 'IPD' : wasDischarged ? 'Discharged' : 'Doctor') : patient.status;
    const newLabStatus = allDone ? 'Completed' : 'Pending';
    const newPendingDoctorReview = allDone && wasDischarged ? true : patient.pendingDoctorReview;
    setPatients((prev) =>
      prev.map((p) => {
        if (p.id !== patient.id) return p;
        return {
          ...p,
          labResults: newResults,
          labImages: newLabImages,
          completedTests: newCompletedTests,
          status: newStatus,
          labStatus: newLabStatus,
          pendingDoctorReview: newPendingDoctorReview,
        };
      })
    );

    updatePatientInDb(patient.dbId, {
      lab_results: newResults,
      completed_tests: newCompletedTests,
      status: newStatus,
      lab_status: newLabStatus,
      lab_images: newLabImages,
      pending_doctor_review: newPendingDoctorReview,
    });

    if (section === 'radiology') {
      setRadiologyImages((prev) => {
        const next = { ...prev };
        delete next[patient.id];
        return next;
      });
    }
  };

  const [labSearch, setLabSearch] = useState('');

  const [labBillPrices, setLabBillPrices] = useState({});

  const [labBillExtLab, setLabBillExtLab] = useState({});

  // { "patientId_test": labId }
  const getSelectedExtLab = (key) => {
    const labs = (hospitalInfo.externalLabs || []).filter((l) => l.name);
    if (labs.length === 0) {
      return hospitalInfo.externalLabName ? { name: hospitalInfo.externalLabName, phone: hospitalInfo.externalLabPhone } : null;
    }
    if (labs.length === 1) return labs[0];
    return labs.find((l) => String(l.id) === String(labBillExtLab[key])) || null;
  };

  const [labBillingView, setLabBillingView] = useState('live');

  // 'live' | 'dashboard'
  const [labDashTile, setLabDashTile] = useState(null);

  const [labBillArchive, setLabBillArchive] = useState([]);

  const [viewLabBill, setViewLabBill] = useState(null);

  const loadLabBillArchive = async () => {
    if (!currentRole?.hospitalId) return;
    const { data } = await listLabBillRows(currentRole.hospitalId);
    if (data) setLabBillArchive(data.filter((r) => Array.isArray(r.lab_bills) && r.lab_bills.length > 0));
  };

  useEffect(() => {
    if (activeTab === 'lab' && labCategoryFilter === 'Billing' && labBillingView === 'dashboard') loadLabBillArchive();
  }, [activeTab, labCategoryFilter, labBillingView, patients]);

  const getUnbilledTests = (p) => {
    const billed = getBilledTestNames(p);
    return (p.investigationsOrdered || []).filter((inv) => !billed.includes(inv));
  };

  const printLabBill = (patient, bill) => {
    const inHouse = (bill.items || []).filter((i) => !i.outside);
    const outside = (bill.items || []).filter((i) => i.outside);
    const rows = inHouse
      .map(
        (i, idx) => `
      <tr>
        <td style="padding:8px;border-bottom:1px solid #ddd;">${idx + 1}. ${i.name}${i.labName ? `<br/><span style="font-size:11px;color:#92400e;">Lab: ${i.labName}${i.labPhone ? ' (' + i.labPhone + ')' : ''}</span>` : ''}</td>
        <td style="padding:8px;border-bottom:1px solid #ddd;text-align:right;">₹ ${Number(i.price) || 0}</td>
      </tr>`
      )
      .join('');
    const outsideHtml =
      outside.length > 0
        ? `
      <div style="margin-top:20px;padding:12px;border:1px dashed #dc2626;background:#fef2f2;border-radius:6px;">
        <h4 style="margin:0 0 6px 0;color:#b91c1c;">Tests not available in hospital (get done from outside lab):</h4>
        <ul style="margin:0;padding-left:20px;font-size:13px;color:#7f1d1d;">${outside.map((t) => `<li><b>${t.name}</b></li>`).join('')}</ul>
      </div>`
        : '';
    const w = window.open('', '_blank');
    if (!w) {
      showToast('please allow popups for this site');
      return;
    }
    w.document.write(`
      <html><head><title>Lab Bill - ${patient.name}</title></head>
      <body style="font-family: Arial, sans-serif; padding: 30px;">
        <div style="text-align:center;border-bottom:2px solid #333;padding-bottom:10px;margin-bottom:20px;">
          <h2 style="margin:0;">${hospitalInfo.name}</h2>
          <p style="margin:2px 0;font-size:13px;">${hospitalInfo.address}</p>
          <h4 style="margin:8px 0 0 0;">LABORATORY BILL${hospitalInfo.labMode === 'EXTERNAL' ? ' / REFERRAL RECEIPT' : ''}</h4>
        </div>
        <p><b>Bill No:</b> ${bill.billNo || bill.id} | <b>Date:</b> ${new Date(bill.date).toLocaleString('en-IN')}</p>
        <p><b>Patient:</b> ${patient.name} | <b>UHID:</b> ${patient.uhid} | <b>Age/Sex:</b> ${patient.age}/${patient.gender}</p>
        <p><b>Doctor:</b> ${patient.doctor || getTreatingDoctor(patient)}</p>
        ${
          inHouse.length > 0
            ? `
        <table style="width:100%;border-collapse:collapse;margin-top:15px;">
          <thead><tr style="background:#eee;text-align:left;"><th style="padding:8px;">Investigation</th><th style="padding:8px;text-align:right;">Amount</th></tr></thead>
          <tbody>${rows}</tbody>
          <tfoot><tr><td style="padding:10px;font-weight:bold;text-align:right;">Total:</td><td style="padding:10px;font-weight:bold;text-align:right;">₹ ${Number(bill.total) || 0}</td></tr></tfoot>
        </table>`
            : '<p style="color:#666;font-style:italic;">No billed tests.</p>'
        }
        ${outsideHtml}
        <br/><br/><p style="text-align:right;">Billing Clerk Signature: ___________________</p>
      </body></html>`);
    w.document.close();
    w.print();
  };

  const finalizeLabBill = (p) => {
    const pending = getUnbilledTests(p);
    if (pending.length === 0) return;
    const extMode = hospitalInfo.labMode === 'EXTERNAL';
    if (extMode && (hospitalInfo.externalLabs || []).some((l) => l.name)) {
      const missing = pending.filter((inv) => !unavailableTests[`${p.id}_${inv}`] && !getSelectedExtLab(`${p.id}_${inv}`));
      if (missing.length) {
        showToast('Please select a lab for the following tests: ' + missing.join(', '));
        return;
      }
    }
    const items = pending.map((inv) => {
      const key = `${p.id}_${inv}`;
      const outside = !!unavailableTests[key];
      const ext = extMode ? getSelectedExtLab(key) : null;
      return {
        name: inv,
        price: outside ? 0 : Number(labBillPrices[key]) || 0,
        outside,
        labName: ext?.name || '',
        labPhone: ext?.phone || '',
      };
    });
    const bill = {
      id: `LB-${Date.now()}`,
      billNo: `LB-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${String(Date.now()).slice(-4)}`,
      date: new Date().toISOString(),
      items,
      total: items.reduce((s, i) => s + i.price, 0),
      printedBy: currentRole?.userName || '',
    };
    const updated = [...(p.labBills || []), bill];
    setPatients((prev) => prev.map((x) => (x.id === p.id ? { ...x, labBills: updated } : x)));
    updatePatientInDb(p.dbId, { lab_bills: updated });
    if (isIndoorPatient(p)) {
      const priced = items
        .filter((i) => !i.outside && i.price > 0)
        .map((i) => ({ dept: 'Lab', desc: i.name + (i.labName ? ` (${i.labName})` : ''), amount: i.price, ref: bill.id }));
      if (priced.length) addBillItems(p, priced);
      showToast('Lab bill Billing department ma share thayu.');
      if (items.some((i) => i.outside)) printLabBill(p, bill);
    } else {
      printLabBill(p, bill);
    }
  };

  const renderLabBilling = () => {
    const livePatientsAll = patients.filter((p) => getUnbilledTests(p).length > 0);
    const livePatients = livePatientsAll.filter((p) => matchesSearch(p, labSearch));
    const now = new Date();
    const isToday = (b) => new Date(b.date).toDateString() === now.toDateString();
    const isMonth = (b) => {
      const d = new Date(b.date);
      return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
    };
    const sumOf = (list) => list.reduce((s, b) => s + (Number(b.total) || 0), 0);
    const allBills = labBillArchive.flatMap((r) =>
      (r.lab_bills || []).map((b) => ({
        ...b,
        patient: {
          id: r.id,
          name: r.name,
          uhid: r.uhid,
          age: r.age,
          gender: r.gender,
          department: r.department,
          doctor: r.ipd_doctor_name || r.assigned_doctor || '',
        },
      }))
    );
    const tiles = [
      { id: 'today', label: 'Aaj na Bills', bills: allBills.filter(isToday) },
      { id: 'month', label: 'Aa Mahina na Bills', bills: allBills.filter(isMonth) },
      { id: 'all', label: 'Kul Bills', bills: allBills },
    ];
    const activeTile = tiles.find((t) => t.id === labDashTile);
    const groups = {};
    (activeTile?.bills || []).forEach((b) => {
      const k = b.patient.id;
      if (!groups[k]) groups[k] = { patient: b.patient, bills: [] };
      groups[k].bills.push(b);
    });
    const groupList = Object.values(groups).filter((g) => matchesSearch(g.patient, labSearch));

    return (
      <div className="space-y-4">
        <div className="flex gap-2">
          <button
            onClick={() => setLabBillingView('live')}
            className={`px-4 py-2 rounded-lg text-sm font-bold border flex items-center gap-2 ${labBillingView === 'live' ? 'bg-red-600 text-white border-red-600' : 'bg-white text-gray-600 border-gray-300'}`}
          >
            🔴 Live
            <span
              className={`text-[10px] px-1.5 py-0.5 rounded-full ${labBillingView === 'live' ? 'bg-white/25' : 'bg-red-100 text-red-700'}`}
            >
              {livePatientsAll.length}
            </span>
          </button>
          <button
            onClick={() => {
              setLabBillingView('dashboard');
              loadLabBillArchive();
            }}
            className={`px-4 py-2 rounded-lg text-sm font-bold border ${labBillingView === 'dashboard' ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-gray-600 border-gray-300'}`}
          >
            📊 Dashboard
          </button>
          <button
            onClick={() => setReceptionSubTab('billing')}
            className={`px-4 py-2 rounded-lg text-sm font-semibold border flex items-center gap-2 ${receptionSubTab === 'billing' ? 'bg-emerald-700 text-white border-emerald-700' : 'bg-white text-gray-600 border-gray-300 hover:border-emerald-400'}`}
          >
            🧾 Billing
          </button>
        </div>

        {labBillingView === 'live' &&
          (livePatients.length === 0 ? (
            <div className="bg-white p-8 rounded-xl border text-center text-gray-400">Koi bill print karva baki nathi.</div>
          ) : (
            livePatients.map((p) => {
              const invList = getUnbilledTests(p);
              const totalBill = invList.reduce(
                (s, inv) => s + (unavailableTests[`${p.id}_${inv}`] ? 0 : Number(labBillPrices[`${p.id}_${inv}`]) || 0),
                0
              );
              return (
                <div key={p.id} className="bg-white p-4 rounded-xl border shadow-sm space-y-3">
                  <div className="flex justify-between items-start border-b pb-2">
                    <div>
                      <h3 className="font-bold text-gray-900">
                        {p.name}{' '}
                        <span className="text-sm text-gray-500">
                          ({p.age}, {p.gender})
                        </span>
                      </h3>
                      <p className="text-xs text-gray-500">
                        UHID: {p.uhid} • {p.department} • 👨‍⚕️ {getTreatingDoctor(p)}
                      </p>
                    </div>
                    <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-red-100 text-red-700">{invList.length} bill baki</span>
                  </div>
                  <div className="space-y-2">
                    {invList.map((inv, i) => {
                      const key = `${p.id}_${inv}`;
                      const isUnavail = !!unavailableTests[key];
                      const ext = hospitalInfo.labMode === 'EXTERNAL' ? getSelectedExtLab(key) : null;
                      return (
                        <div
                          key={i}
                          className={`flex flex-wrap items-center justify-between px-3 py-2 rounded-lg border gap-2 ${isUnavail ? 'bg-red-50 border-red-200' : 'bg-gray-50'}`}
                        >
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className={`text-sm font-semibold ${isUnavail ? 'line-through text-gray-400' : 'text-gray-800'}`}>
                              {i + 1}. {inv}
                            </span>
                            <span className="text-[10px] px-2 py-0.5 rounded bg-white border text-gray-500">
                              {hospitalInfo.labMode === 'COMMON' ? 'Common Lab' : getTestCategory(inv)}
                            </span>
                            {ext && !isUnavail && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300">
                                🏥 {ext.name}
                                {ext.phone ? ` (${ext.phone})` : ''}
                              </span>
                            )}
                            {isUnavail && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-red-600 text-white">Outside Lab</span>
                            )}
                            {hospitalInfo.labMode === 'EXTERNAL' &&
                              !isUnavail &&
                              (hospitalInfo.externalLabs || []).filter((l) => l.name).length > 1 && (
                                <select
                                  value={labBillExtLab[key] || ''}
                                  onChange={(e) => setLabBillExtLab((prev) => ({ ...prev, [key]: e.target.value }))}
                                  className="text-[11px] border rounded px-1.5 py-0.5 bg-white font-semibold"
                                >
                                  <option value="">-- Lab select --</option>
                                  {(hospitalInfo.externalLabs || [])
                                    .filter((l) => l.name)
                                    .map((l) => (
                                      <option key={l.id} value={l.id}>
                                        {l.name}
                                        {l.phone ? ` (${l.phone})` : ''}
                                      </option>
                                    ))}
                                </select>
                              )}
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => toggleTestUnavailable(p, inv)}
                              className={`px-2.5 py-1 rounded text-xs font-semibold border ${isUnavail ? 'bg-red-600 text-white border-red-600' : 'bg-white text-gray-600 border-gray-300 hover:border-red-400 hover:text-red-600'}`}
                            >
                              {isUnavail ? '✕ Not Available' : 'Available'}
                            </button>
                            {!isUnavail && (
                              <div className="flex items-center gap-1">
                                <span className="text-xs text-gray-500">₹</span>
                                <input
                                  type="number"
                                  placeholder="Amount"
                                  value={labBillPrices[key] || ''}
                                  onChange={(e) => setLabBillPrices((prev) => ({ ...prev, [key]: e.target.value }))}
                                  className="w-24 border rounded px-2 py-1 text-sm text-right font-semibold bg-white"
                                />
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex justify-between items-center pt-2 border-t">
                    <div className="text-base font-bold text-gray-900">Total Bill: ₹ {totalBill}</div>
                    <button
                      onClick={() => finalizeLabBill(p)}
                      className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-bold hover:bg-blue-700"
                    >
                      🖨️ Print & Save Bill
                    </button>
                  </div>
                </div>
              );
            })
          ))}

        {labBillingView === 'dashboard' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {tiles.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setLabDashTile(t.id)}
                  className={`bg-white p-4 rounded-xl border shadow-sm text-left hover:border-indigo-300 ${labDashTile === t.id ? 'ring-2 ring-indigo-400' : ''}`}
                >
                  <p className="text-[11px] font-bold text-gray-400 uppercase">{t.label}</p>
                  <p className="text-3xl font-bold text-gray-800 mt-1">{t.bills.length}</p>
                  <p className="text-xs text-green-700 font-semibold mt-1">₹ {sumOf(t.bills)}</p>
                </button>
              ))}
              <button
                onClick={() => setLabBillingView('live')}
                className="bg-white p-4 rounded-xl border shadow-sm text-left hover:border-red-300"
              >
                <p className="text-[11px] font-bold text-gray-400 uppercase">Bill Baki (Live)</p>
                <p className="text-3xl font-bold text-red-600 mt-1">{livePatientsAll.length}</p>
                <p className="text-xs text-gray-400 mt-1">patients</p>
              </button>
            </div>

            {activeTile && (
              <div className="bg-white rounded-xl border shadow-sm overflow-hidden">
                <div className="px-4 py-2 bg-gray-50 border-b text-xs font-bold text-gray-500 uppercase">
                  {activeTile.label} — {groupList.length} patients
                </div>
                {groupList.length === 0 ? (
                  <p className="p-6 text-center text-sm text-gray-400">Koi bill nathi.</p>
                ) : (
                  <ul className="divide-y">
                    {groupList.map((g) => (
                      <li key={g.patient.id}>
                        <button
                          onClick={() =>
                            setViewLabBill({ patient: g.patient, bills: [...g.bills].sort((a, b) => new Date(b.date) - new Date(a.date)) })
                          }
                          className="w-full flex items-center justify-between px-4 py-3 hover:bg-indigo-50 text-left"
                        >
                          <span>
                            <span className="font-semibold text-indigo-700 underline">{g.patient.name}</span>
                            <span className="block text-[11px] text-gray-500">
                              {g.patient.uhid} • {g.bills.length} bill
                            </span>
                          </span>
                          <span className="text-sm font-bold text-gray-700">₹ {sumOf(g.bills)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}

        {viewLabBill && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-start sm:items-center justify-center z-50 p-2 sm:p-4 overflow-y-auto">
            <div className="bg-white rounded-2xl max-w-lg w-full p-5 max-h-[90vh] overflow-y-auto space-y-3">
              <div className="flex justify-between items-start">
                <div>
                  <h3 className="text-lg font-bold text-gray-900">{viewLabBill.patient.name}</h3>
                  <p className="text-xs text-gray-500">
                    {viewLabBill.patient.uhid} • {viewLabBill.patient.age} • {viewLabBill.patient.gender}
                  </p>
                </div>
                <button onClick={() => setViewLabBill(null)} className="text-gray-400 hover:text-gray-600 text-xl">
                  &times;
                </button>
              </div>
              {viewLabBill.bills.map((b) => (
                <div key={b.id} className="border rounded-lg p-3 bg-gray-50 space-y-2">
                  <div className="flex justify-between text-xs text-gray-500">
                    <span className="font-bold text-gray-700">{b.billNo || b.id}</span>
                    <span>{new Date(b.date).toLocaleString('en-IN')}</span>
                  </div>
                  <ul className="text-sm divide-y">
                    {(b.items || []).map((i, idx) => (
                      <li key={idx} className="py-1 flex justify-between">
                        <span>
                          {i.name}
                          {i.outside ? ' (Outside)' : ''}
                          {i.labName ? ` — ${i.labName}` : ''}
                        </span>
                        <span className="font-semibold">₹ {Number(i.price) || 0}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="flex justify-between items-center pt-1">
                    <span className="font-bold">Total: ₹ {Number(b.total) || 0}</span>
                    <button
                      onClick={() => printLabBill(viewLabBill.patient, b)}
                      className="bg-blue-600 text-white px-3 py-1.5 rounded-lg text-xs font-bold"
                    >
                      🖨️ Print Again
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  const [unavailableTests, setUnavailableTests] = useState({});

  // { "patientId_testName": true }

  const toggleTestUnavailable = (patient, testName) => {
    const key = `${patient.id}_${testName}`;
    const isNowUnavailable = !unavailableTests[key];
    setUnavailableTests((prev) => ({ ...prev, [key]: isNowUnavailable }));

    // જો ટેસ્ટ હોસ્પિટલમાં ન થતો હોય, તો તેને pending લિસ્ટમાંથી ક્લિયર કરી દો જેથી પેશન્ટ અટકે નહીં
    const invList = patient.investigationsOrdered || [];
    const completed = patient.completedTests || [];
    let updatedCompleted = isNowUnavailable ? Array.from(new Set([...completed, testName])) : completed.filter((t) => t !== testName);

    const allDone = invList.every((inv) => updatedCompleted.includes(inv));
    const newStatus = allDone ? (patient.status === 'IPD' ? 'IPD' : 'Doctor') : patient.status;
    const newLabStatus = allDone ? 'Completed' : 'Pending';
    const noteText = isNowUnavailable ? `${testName}: Not Available in Hospital (Referred Outside)` : '';
    const updatedResults = isNowUnavailable
      ? patient.labResults
        ? `${patient.labResults}; ${noteText}`
        : noteText
      : (patient.labResults || '')
          .replace(`; ${testName}: Not Available in Hospital (Referred Outside)`, '')
          .replace(`${testName}: Not Available in Hospital (Referred Outside)`, '');

    setPatients((prev) =>
      prev.map((p) =>
        p.id === patient.id
          ? {
              ...p,
              completedTests: updatedCompleted,
              status: newStatus,
              labStatus: newLabStatus,
              labResults: updatedResults,
            }
          : p
      )
    );

    updatePatientInDb(patient.dbId, {
      completed_tests: updatedCompleted,
      status: newStatus,
      lab_status: newLabStatus,
      lab_results: updatedResults,
    });
  };

  const [labExpandedIds, setLabExpandedIds] = useState({});

  const toggleLabExpanded = (patientId) => {
    setLabExpandedIds((prev) => ({ ...prev, [patientId]: !prev[patientId] }));
  };

  const [radiologyImages, setRadiologyImages] = useState({});

  // { [patientId]: [{id, name, dataUrl}] }

  const handleRadiologyImageUpload = async (patientId, e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    for (const file of files) {
      const publicUrl = await uploadImageToStorage(file, 'radiology');
      if (publicUrl) {
        setRadiologyImages((prev) => ({
          ...prev,
          [patientId]: [...(prev[patientId] || []), { id: Date.now() + Math.random(), name: file.name, dataUrl: publicUrl }],
        }));
      }
    }
  };

  const removeRadiologyImage = (patientId, imgId) => {
    setRadiologyImages((prev) => ({
      ...prev,
      [patientId]: (prev[patientId] || []).filter((img) => img.id !== imgId),
    }));
  };

  // Lab tab (Blood Bank user) ma dekhatu
  const renderBloodRequests = () => {
    const list = patients.filter((p) => (p.bloodRequests || []).some((r) => r.status === 'Pending') && matchesSearch(p, labSearch));
    return (
      <div className="bg-white p-4 rounded-xl border-2 border-red-200 shadow-sm space-y-3">
        <h3 className="text-sm font-bold text-red-700 uppercase tracking-wider">🩸 Blood Bank — Pending Demands ({list.length})</h3>
        {list.length === 0 ? (
          <p className="text-sm text-gray-400 italic">Koi blood demand pending nathi.</p>
        ) : (
          list.map((p) => (
            <div key={p.id} className="border rounded-lg p-3 bg-red-50">
              <p className="text-sm font-semibold text-gray-800 mb-2">
                {p.name}{' '}
                <span className="text-xs text-gray-500">
                  ({p.uhid}) • {p.ward || p.department}
                </span>
              </p>
              <ul className="space-y-1.5">
                {p.bloodRequests
                  .filter((r) => r.status === 'Pending')
                  .map((r) => (
                    <li key={r.id} className="flex items-center justify-between bg-white rounded-lg px-3 py-2 border">
                      <span className="text-sm text-gray-700">
                        {r.component} × {r.units} {r.bloodGroup ? `(${r.bloodGroup})` : ''}
                        {r.urgency === 'Urgent' && <span className="ml-1 text-[10px] font-bold text-red-600">URGENT</span>}
                        <span className="block text-[11px] text-gray-400">
                          {r.requestedAt}
                          {r.requestedBy ? ` • ${r.requestedBy}` : ''}
                        </span>
                      </span>
                      <button
                        onClick={() => markBloodRequestIssued(p, r.id)}
                        className="bg-green-600 text-white text-xs px-3 py-1.5 rounded-lg font-semibold hover:bg-green-700"
                      >
                        Mark as Issued
                      </button>
                    </li>
                  ))}
              </ul>
            </div>
          ))
        )}
      </div>
    );
  };

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      <h2 className="text-xl font-bold text-gray-700">Laboratory</h2>
      <div className="bg-white p-3 rounded-xl border shadow-sm flex items-center gap-2">
        <Search size={16} className="text-gray-400 shrink-0" />
        <input
          type="text"
          value={labSearch}
          onChange={(e) => setLabSearch(e.target.value)}
          placeholder="Search by UHID or patient name..."
          className="w-full outline-none text-sm"
        />
      </div>

      <div className={`flex flex-wrap gap-2 ${currentRole?.labCategory && currentRole.labCategory !== 'All' ? 'hidden' : ''}`}>
        {['All', 'Billing', 'Radiology', 'Pathology', 'Microbiology', 'Biochemistry', 'Blood Bank', 'Other'].map((cat) => (
          <button
            key={cat}
            onClick={() => setLabCategoryFilter(cat)}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${
              labCategoryFilter === cat
                ? 'bg-gray-800 text-white border-gray-800'
                : 'bg-white text-gray-600 border-gray-300 hover:border-gray-400'
            }`}
          >
            {cat === 'Billing' ? '🧾 Lab Billing' : cat}
          </button>
        ))}
      </div>

      {(labCategoryFilter === 'Blood Bank' || labCategoryFilter === 'All') && renderBloodRequests()}

      {/* --- LAB BILLING COUNTER VIEW --- */}

      {labCategoryFilter === 'Billing' ? (
        renderLabBilling()
      ) : labCategoryFilter === '__old_billing__' ? (
        <div className="space-y-4">
          {patients.filter((p) => (p.investigationsOrdered || []).length > 0 && matchesSearch(p, labSearch)).length === 0 ? (
            <div className="bg-white p-8 rounded-xl border text-center text-gray-400">No investigations ordered for billing.</div>
          ) : (
            patients
              .filter((p) => (p.investigationsOrdered || []).length > 0 && matchesSearch(p, labSearch))
              .map((p) => {
                const invList = p.investigationsOrdered || [];
                const totalBill = invList.reduce((sum, inv) => sum + (Number(labBillPrices[`${p.id}_${inv}`]) || 0), 0);
                return (
                  <div key={p.id} className="bg-white p-4 rounded-xl border shadow-sm space-y-3">
                    <div className="flex justify-between items-start border-b pb-2">
                      <div>
                        <h3 className="font-bold text-gray-900">
                          {p.name}{' '}
                          <span className="text-sm text-gray-500">
                            ({p.age}, {p.gender})
                          </span>
                        </h3>
                        <p className="text-xs text-gray-500">
                          UHID: {p.uhid} • Dept: {p.department} • 👨‍⚕️ {getTreatingDoctor(p)}
                        </p>
                        {hospitalInfo.labMode === 'EXTERNAL' && (
                          <p className="text-xs font-bold text-amber-700 mt-1">
                            🏥 Referred to External Lab: {hospitalInfo.externalLabName || 'Outside Lab'} (
                            {hospitalInfo.externalLabPhone || ''})
                          </p>
                        )}
                      </div>
                      <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-indigo-100 text-indigo-700">
                        {invList.length} Reports
                      </span>
                    </div>

                    {/* ફક્ત રિપોર્ટના નામ અને પ્રાઈઝ નાખવાનું લિસ્ટ */}
                    <div className="space-y-2">
                      {invList.map((inv, i) => {
                        const key = `${p.id}_${inv}`;
                        const isUnavail = !!unavailableTests[key];
                        return (
                          <div
                            key={i}
                            className={`flex flex-wrap items-center justify-between px-3 py-2 rounded-lg border gap-2 ${isUnavail ? 'bg-red-50 border-red-200' : 'bg-gray-50'}`}
                          >
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className={`text-sm font-semibold ${isUnavail ? 'line-through text-gray-400' : 'text-gray-800'}`}>
                                {i + 1}. {inv}
                              </span>
                              <span className="text-[10px] px-2 py-0.5 rounded bg-white border text-gray-500">
                                {hospitalInfo.labMode === 'COMMON'
                                  ? 'Common Lab'
                                  : hospitalInfo.labMode === 'EXTERNAL'
                                    ? 'External Lab'
                                    : getTestCategory(inv)}
                              </span>
                              {isUnavail && (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-red-600 text-white">
                                  Outside Lab (બહાર કરાવવો)
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => toggleTestUnavailable(p, inv)}
                                className={`px-2.5 py-1 rounded text-xs font-semibold border ${isUnavail ? 'bg-red-600 text-white border-red-600' : 'bg-white text-gray-600 border-gray-300 hover:border-red-400 hover:text-red-600'}`}
                              >
                                {isUnavail ? '✕ Not Available' : 'Available'}
                              </button>
                              {!isUnavail && (
                                <div className="flex items-center gap-1">
                                  <span className="text-xs text-gray-500">₹</span>
                                  <input
                                    type="number"
                                    placeholder="Amount"
                                    value={labBillPrices[key] || ''}
                                    onChange={(e) => setLabBillPrices((prev) => ({ ...prev, [key]: e.target.value }))}
                                    className="w-24 border rounded px-2 py-1 text-sm text-right font-semibold bg-white"
                                  />
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex justify-between items-center pt-2 border-t">
                      <div className="text-base font-bold text-gray-900">Total Bill: ₹ {totalBill}</div>
                      <button
                        onClick={() => {
                          const availableList = invList.filter((inv) => !unavailableTests[`${p.id}_${inv}`]);
                          const outsideList = invList.filter((inv) => unavailableTests[`${p.id}_${inv}`]);
                          const rowsHtml = availableList
                            .map(
                              (inv, idx) => `
                                                <tr>
                                                  <td style="padding:8px;border-bottom:1px solid #ddd;">${idx + 1}. ${inv}</td>
                                                  <td style="padding:8px;border-bottom:1px solid #ddd;text-align:right;">₹ ${Number(labBillPrices[`${p.id}_${inv}`]) || 0}</td>
                                                </tr>
                                              `
                            )
                            .join('');
                          const outsideHtml =
                            outsideList.length > 0
                              ? `
                                                <div style="margin-top:20px; padding:12px; border:1px dashed #dc2626; background:#fef2f2; border-radius:6px;">
                                                  <h4 style="margin:0 0 6px 0; color:#b91c1c;">⚠️ Tests Not Available in Hospital (બહારની લેબમાંથી કરાવવાના રિપોર્ટ):</h4>
                                                  <ul style="margin:0; padding-left:20px; font-size:13px; color:#7f1d1d;">
                                                    ${outsideList.map((t) => `<li><b>${t}</b></li>`).join('')}
                                                  </ul>
                                                </div>
                                              `
                              : '';
                          const w = window.open('', '_blank');
                          w.document.write(`
                                                <html><head><title>Lab Bill - ${p.name}</title></head>
                                                <body style="font-family: Arial, sans-serif; padding: 30px;">
                                                  <div style="text-align:center; border-bottom:2px solid #333; padding-bottom:10px; margin-bottom:20px;">
                                                    <h2 style="margin:0;">${hospitalInfo.name}</h2>
                                                    <p style="margin:2px 0; font-size:13px;">${hospitalInfo.address}</p>
                                                    <h4 style="margin:8px 0 0 0;">LABORATORY BILL / REFERRAL RECEIPT</h4>
                                                  </div>
                                                  <p><b>Patient:</b> ${p.name} | <b>UHID:</b> ${p.uhid} | <b>Age/Sex:</b> ${p.age}/${p.gender}</p>
                                                  <p><b>Doctor:</b> ${getTreatingDoctor(p)} | <b>Date:</b> ${new Date().toLocaleDateString('en-GB')}</p>
                                                  ${hospitalInfo.labMode === 'EXTERNAL' ? `<p style="background:#fef3c7;padding:8px;border-radius:5px;"><b>Referred External Lab:</b> ${hospitalInfo.externalLabName || ''} (${hospitalInfo.externalLabPhone || ''})</p>` : ''}
                                                  ${
                                                    availableList.length > 0
                                                      ? `
                                                    <table style="width:100%; border-collapse:collapse; margin-top:15px;">
                                                      <thead><tr style="background:#eee; text-align:left;"><th style="padding:8px;">In-House Investigation</th><th style="padding:8px;text-align:right;">Amount</th></tr></thead>
                                                      <tbody>${rowsHtml}</tbody>
                                                      <tfoot><tr><td style="padding:10px;font-weight:bold;text-align:right;">Total Paid Amount:</td><td style="padding:10px;font-weight:bold;text-align:right;">₹ ${totalBill}</td></tr></tfoot>
                                                    </table>
                                                  `
                                                      : '<p style="color:#666;font-style:italic;">No in-house tests billed.</p>'
                                                  }
                                                  ${outsideHtml}
                                                  <br/><br/><p style="text-align:right;">Billing Clerk Signature: ___________________</p>
                                                </body></html>
                                              `);
                          w.document.close();
                          w.print();
                        }}
                        className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-bold hover:bg-blue-700"
                      >
                        🖨️ Print Lab Bill / Slip
                      </button>
                    </div>
                  </div>
                );
              })
          )}
        </div>
      ) : patients.filter(
          (p) =>
            p.labStatus === 'Pending' &&
            matchesSearch(p, labSearch) &&
            (((p.investigationsOrdered || []).length === 0 && (!labCategoryFilter || labCategoryFilter === 'All')) ||
              (p.investigationsOrdered || []).some(
                (inv) => !(p.completedTests || []).includes(inv) && labCategoryMatches(labCategoryFilter, inv)
              ))
        ).length === 0 ? (
        <div className="bg-white p-8 rounded-xl border text-center text-gray-400">No matching patients waiting for lab results.</div>
      ) : (
        <div className="space-y-4">
          {patients
            .filter(
              (p) =>
                p.labStatus === 'Pending' &&
                matchesSearch(p, labSearch) &&
                (((p.investigationsOrdered || []).length === 0 && (!labCategoryFilter || labCategoryFilter === 'All')) ||
                  (p.investigationsOrdered || []).some(
                    (inv) => !(p.completedTests || []).includes(inv) && labCategoryMatches(labCategoryFilter, inv)
                  ))
            )
            .sort((a, b) => (b.labPriority === 'Urgent') - (a.labPriority === 'Urgent'))
            .map((p) => (
              <div key={p.id} className="bg-white p-4 rounded-xl border shadow-sm">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-bold">
                    {p.name}{' '}
                    <span className="text-sm text-gray-500">
                      ({p.age}y, {p.gender})
                    </span>
                  </h3>
                  <QueueBadges p={p} priority={p.labPriority} />
                  {p.status === 'Discharged' && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 border border-slate-300">
                      ⚠ Already Discharged — report pending
                    </span>
                  )}
                </div>

                <p className="text-xs font-semibold text-gray-600 mb-1">👨‍⚕️ {getTreatingDoctor(p)}</p>
                <p className="text-sm text-gray-600 mb-2">
                  Investigations ordered:{(p.investigationsOrdered || []).join(', ') || 'General'}
                </p>

                <button
                  onClick={() => toggleLabExpanded(p.id)}
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 flex items-center gap-1 mb-2"
                >
                  {labExpandedIds[p.id] ? '▲ Hide Details' : '▼ View Details (Enter Results)'}
                </button>

                {labExpandedIds[p.id] &&
                  (() => {
                    const invList =
                      p.investigationsOrdered && p.investigationsOrdered.length > 0 ? p.investigationsOrdered : ['General Test'];

                    const completedList = p.completedTests || [];
                    const radiologyEntries = invList
                      .map((inv, idx) => ({ inv, idx }))
                      .filter(
                        ({ inv }) =>
                          getTestCategory(inv) === 'Radiology' && !completedList.includes(inv) && labCategoryMatches(labCategoryFilter, inv)
                      );
                    const diagLabEntries = invList
                      .map((inv, idx) => ({ inv, idx }))
                      .filter(
                        ({ inv }) =>
                          getTestCategory(inv) !== 'Radiology' && !completedList.includes(inv) && labCategoryMatches(labCategoryFilter, inv)
                      );

                    return (
                      <div className="space-y-5 mb-3">
                        {/* ===== RADIOLOGY SECTION ===== */}
                        {radiologyEntries.length > 0 && (
                          <div className="border-2 border-purple-200 rounded-lg p-3 bg-purple-50/40">
                            <h3 className="text-xs font-bold uppercase tracking-wider mb-2 px-2 py-1 rounded inline-block bg-purple-100 text-purple-700">
                              Radiology
                            </h3>
                            <div className="space-y-2">
                              {radiologyEntries.map(({ inv, idx }) => (
                                <div key={idx} className="border rounded-lg p-3 bg-white">
                                  <h4 className="text-sm font-bold text-gray-700 mb-2">{inv}</h4>
                                  {getTestParams(inv).map((param, pIdx) => (
                                    <div key={pIdx} className="grid grid-cols-3 gap-2 items-center mb-2">
                                      <span className="text-xs text-gray-600">{param.name}</span>
                                      <input
                                        type="text"
                                        placeholder="Value"
                                        className="border rounded p-2 text-sm"
                                        id={`lab-val-${p.id}-${idx}-${pIdx}`}
                                        disabled={p.radiologyDone}
                                      />
                                      <input
                                        type="text"
                                        defaultValue={param.ref}
                                        className="border rounded p-2 text-sm text-gray-600"
                                        id={`lab-ref-${p.id}-${idx}-${pIdx}`}
                                        disabled={p.radiologyDone}
                                      />
                                    </div>
                                  ))}
                                </div>
                              ))}
                            </div>

                            <div className="mt-2 border-2 border-dashed border-purple-200 rounded-lg p-3 bg-white">
                              <h5 className="text-xs font-bold text-purple-700 uppercase mb-2">Attach Radiology Images</h5>
                              <div className="flex flex-wrap gap-3">
                                {(radiologyImages[p.id] || []).map((img) => (
                                  <div key={img.id} className="relative w-20 h-20 rounded-lg overflow-hidden border">
                                    <img src={img.dataUrl} alt={img.name} className="w-full h-full object-cover" />
                                    <button
                                      onClick={() => removeRadiologyImage(p.id, img.id)}
                                      className="absolute top-0.5 right-0.5 bg-black/60 text-white rounded-full w-5 h-5 text-xs flex items-center justify-center"
                                    >
                                      ×
                                    </button>
                                  </div>
                                ))}
                                {!p.radiologyDone && (
                                  <>
                                    <label className="w-20 h-20 rounded-lg border-2 border-dashed border-purple-300 flex flex-col items-center justify-center text-purple-400 cursor-pointer hover:border-purple-500 hover:text-purple-600 bg-white">
                                      <Plus size={18} />
                                      <span className="text-[10px] mt-1">Gallery</span>
                                      <input
                                        type="file"
                                        accept="image/*"
                                        multiple
                                        onChange={(e) => handleRadiologyImageUpload(p.id, e)}
                                        className="hidden"
                                      />
                                    </label>
                                    <label className="w-20 h-20 rounded-lg border-2 border-dashed border-purple-300 flex flex-col items-center justify-center text-purple-400 cursor-pointer hover:border-purple-500 hover:text-purple-600 bg-white">
                                      <Camera size={18} />
                                      <span className="text-[10px] mt-1">Camera</span>
                                      <input
                                        type="file"
                                        accept="image/*"
                                        capture="environment"
                                        onChange={(e) => handleRadiologyImageUpload(p.id, e)}
                                        className="hidden"
                                      />
                                    </label>
                                  </>
                                )}
                              </div>
                            </div>
                            <button
                              onClick={() => printLabValues(p, 'radiology', radiologyEntries)}
                              className="w-full mt-3 py-2 rounded-lg text-sm font-bold border border-purple-300 text-purple-700 bg-white hover:bg-purple-50"
                            >
                              🖨️ Print Radiology Values
                            </button>
                            <button
                              onClick={() => sendLabSection(p, 'radiology')}
                              disabled={p.radiologyDone}
                              className={`w-full mt-3 py-2 rounded-lg text-sm font-bold ${p.radiologyDone ? 'bg-green-100 text-green-700 cursor-not-allowed' : 'bg-purple-600 text-white hover:bg-purple-700'}`}
                            >
                              {p.radiologyDone ? '✓ Radiology Sent to Doctor' : 'Send Radiology to Doctor'}
                            </button>
                          </div>
                        )}

                        {/* ===== DIAGNOSTIC LAB SECTION (Path + Micro + Biochem + Other) ===== */}
                        {diagLabEntries.length > 0 && (
                          <div className="border-2 border-blue-200 rounded-lg p-3 bg-blue-50/40">
                            <h3 className="text-xs font-bold uppercase tracking-wider mb-2 px-2 py-1 rounded inline-block bg-blue-100 text-blue-700">
                              Diagnostic Lab (Pathology / Microbiology / Biochemistry)
                            </h3>
                            <div className="space-y-2">
                              {diagLabEntries.map(({ inv, idx }) => (
                                <div key={idx} className="border rounded-lg p-3 bg-white">
                                  <div className="flex justify-between items-center mb-2">
                                    <h4 className="text-sm font-bold text-gray-700 flex items-center gap-2">
                                      {inv}
                                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">
                                        {getTestCategory(inv)}
                                      </span>
                                    </h4>
                                    <button
                                      type="button"
                                      onClick={() => toggleTestUnavailable(p, inv)}
                                      className="text-[11px] font-semibold px-2 py-0.5 rounded border border-red-200 text-red-600 bg-red-50 hover:bg-red-100"
                                    >
                                      ✕ Not Available (Outside)
                                    </button>
                                  </div>

                                  {getTestParams(inv).map((param, pIdx) => (
                                    <div key={pIdx} className="grid grid-cols-3 gap-2 items-center mb-2">
                                      <span className="text-xs text-gray-600">{param.name}</span>
                                      <input
                                        type="text"
                                        placeholder="Value"
                                        className="border rounded p-2 text-sm"
                                        id={`lab-val-${p.id}-${idx}-${pIdx}`}
                                        disabled={p.diagLabDone}
                                      />
                                      <input
                                        type="text"
                                        defaultValue={param.ref}
                                        className="border rounded p-2 text-sm text-gray-600"
                                        id={`lab-ref-${p.id}-${idx}-${pIdx}`}
                                        disabled={p.diagLabDone}
                                      />
                                    </div>
                                  ))}
                                </div>
                              ))}
                            </div>
                            <button
                              onClick={() => printLabValues(p, 'diaglab', diagLabEntries)}
                              className="w-full mt-3 py-2 rounded-lg text-sm font-bold border border-blue-300 text-blue-700 bg-white hover:bg-blue-50"
                            >
                              🖨️ Print Diagnostic Lab Values
                            </button>

                            <button
                              onClick={() => sendLabSection(p, 'diaglab')}
                              disabled={p.diagLabDone}
                              className={`w-full mt-3 py-2 rounded-lg text-sm font-bold ${p.diagLabDone ? 'bg-green-100 text-green-700 cursor-not-allowed' : 'bg-blue-600 text-white hover:bg-blue-700'}`}
                            >
                              {p.diagLabDone ? '✓ Diagnostic Lab Sent to Doctor' : 'Send Diagnostic Lab to Doctor'}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })()}
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
