// features/lab/components/ResultEntryPanel.jsx
// Structured result entry for the tests a technician has ACCEPTED: parameter, value, unit, gender-specific reference
// range, abnormal flag, optional fill-from-analyzer, radiology image attach, print, and "Save & Finalize Report".
// Typed values are kept in localStorage per patient, so a refresh / tab switch never loses half-entered results.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Plus, Camera, Cpu } from 'lucide-react';
import { getTestCategory, getTestParams } from '../../../domain/labTests';
import { flagValue, splitRef } from '../../../domain/labQueue';
import { useAuth, useHospitalSettings } from '../../../providers';
import { showToast } from '../../../shared/ui';
import { esc } from '../../../shared/print/escapeHtml';
import { uploadImageToStorage } from '../../../services/supabase/storageService';
import { getSnapshot, loadAnalyzerConfig, parseAnalyzerText, subscribe, valueForParam } from '../analyzer';

const draftKey = (patientId) => `medflow.labDraft.v1.${patientId}`;
const loadDraft = (patientId) => {
  try {
    const d = JSON.parse(localStorage.getItem(draftKey(patientId)));
    return { values: d?.values || {}, images: d?.images || [] };
  } catch {
    return { values: {}, images: [] };
  }
};

const CATEGORY_ORDER = ['Pathology', 'Microbiology', 'Biochemistry', 'Blood Bank', 'Other'];

export function ResultEntryPanel({ patient, radiologyEntries = [], diagEntries = [], onFinalize }) {
  const { hospitalInfo } = useHospitalSettings();
  const { currentRole } = useAuth();
  const analyzer = useSyncExternalStore(subscribe, getSnapshot);
  const [values, setValues] = useState(() => loadDraft(patient.id).values); // { 'idx-pIdx': { val, ref } }
  const [images, setImages] = useState(() => loadDraft(patient.id).images);
  const [saving, setSaving] = useState(null);

  useEffect(() => {
    try {
      if (Object.keys(values).length === 0 && images.length === 0) localStorage.removeItem(draftKey(patient.id));
      else localStorage.setItem(draftKey(patient.id), JSON.stringify({ values, images }));
    } catch {
      /* storage blocked - typing still works, it just won't survive a refresh */
    }
  }, [patient.id, values, images]);

  const paramsFor = (inv) => getTestParams(inv).map((param) => ({ ...param, ...splitRef(param.ref, patient.gender) }));
  const cell = (idx, pIdx, param) => {
    const v = values[`${idx}-${pIdx}`] || {};
    return { val: v.val ?? '', ref: v.ref ?? param.text };
  };
  const setCell = (idx, pIdx, patch) =>
    setValues((prev) => ({ ...prev, [`${idx}-${pIdx}`]: { ...(prev[`${idx}-${pIdx}`] || {}), ...patch } }));

  const collectRows = (entries) => {
    const rowsByInv = {};
    entries.forEach(({ inv, idx }) => {
      rowsByInv[inv] = paramsFor(inv).map((param, pIdx) => {
        const c = cell(idx, pIdx, param);
        return { name: param.name, val: c.val.trim(), ref: c.ref.trim() };
      });
    });
    return rowsByInv;
  };

  const finalize = async (section, entries) => {
    const rowsByInv = collectRows(entries);
    for (const { inv } of entries) {
      const hasImages = section === 'radiology' && images.length > 0;
      if (!rowsByInv[inv].some((r) => r.val) && !hasImages) {
        showToast(`Enter at least one result for "${inv}" before finalizing.`);
        return;
      }
    }
    setSaving(section);
    const ok = await onFinalize(section, entries, rowsByInv, section === 'radiology' ? images : []);
    setSaving(null);
    if (ok) {
      const done = new Set(entries.map((e) => `${e.idx}-`));
      setValues((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => !done.has(k.split('-')[0] + '-'))));
      if (section === 'radiology') setImages([]);
    }
  };

  // The analyzer model chosen in Settings decides which tests it can fill (CBC analyzer -> Pathology, chemistry -> Biochemistry).
  const analyzerCategory = loadAnalyzerConfig(currentRole?.hospitalId).model === 'biochemistry' ? 'Biochemistry' : 'Pathology';
  const analyzerEntries = diagEntries.filter(({ inv }) => getTestCategory(inv) === analyzerCategory);

  const fillFromAnalyzer = () => {
    const parsed = parseAnalyzerText(analyzer.buffer);
    let filled = 0;
    const next = { ...values };
    analyzerEntries.forEach(({ inv, idx }) => {
      paramsFor(inv).forEach((param, pIdx) => {
        const v = valueForParam(parsed, param.name);
        if (v !== undefined) {
          next[`${idx}-${pIdx}`] = { ...(next[`${idx}-${pIdx}`] || {}), val: v };
          filled += 1;
        }
      });
    });
    setValues(next);
    showToast(
      filled > 0
        ? `${filled} value(s) filled from the analyzer - check the units and the sample ID before saving.`
        : 'No matching values in the latest analyzer data.'
    );
  };

  const handleImageUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    for (const file of files) {
      const publicUrl = await uploadImageToStorage(file, 'radiology');
      if (publicUrl) setImages((prev) => [...prev, { id: Date.now() + Math.random(), name: file.name, dataUrl: publicUrl }]);
    }
  };

  const printValues = (section, entries) => {
    const rowsByInv = collectRows(entries);
    const body = entries
      .map(
        ({ inv }) =>
          `<h4 style="margin:12px 0 4px;">${esc(inv)}</h4>` +
          rowsByInv[inv].map((r) => `<div>${esc(r.name)}: <b>${esc(r.val || 'N/A')}</b> <span style="color:#666;">(Ref: ${esc(r.ref || 'N/A')})</span></div>`).join('')
      )
      .join('');
    const w = window.open('', '_blank');
    if (!w) {
      showToast('please allow popups for this site');
      return;
    }
    w.document.write(`
      <html><head><title>Lab Report - ${esc(patient.name)}</title></head>
      <body style="font-family: Arial, sans-serif; padding: 30px;">
        <div style="display:flex; align-items:center; justify-content:center; gap:20px; border-bottom:2px solid #333; padding-bottom:10px; margin-bottom:20px;">
          ${hospitalInfo.logoLeft ? `<img src="${esc(hospitalInfo.logoLeft)}" style="height:55px; object-fit:contain;" />` : ''}
          <div style="text-align:center;"><h2 style="margin:0;">${esc(hospitalInfo.name)}</h2><p style="margin:2px 0; font-size:13px;">${esc(hospitalInfo.address)}</p></div>
          ${hospitalInfo.logoRight ? `<img src="${esc(hospitalInfo.logoRight)}" style="height:55px; object-fit:contain;" />` : ''}
        </div>
        <p><b>Patient:</b> ${esc(patient.name)} | <b>UHID:</b> ${esc(patient.uhid)} | <b>Age/Sex:</b> ${esc(patient.age)}/${esc(patient.gender)}</p>
        <p><b>Section:</b> ${section === 'radiology' ? 'Radiology' : 'Diagnostic Lab'}</p><hr/>
        ${body}
        <br/><br/><p style="text-align:right;">Lab Technician Signature: ___________________</p>
      </body></html>`);
    w.document.close();
    w.print();
  };

  const renderTest = ({ inv, idx }, section) => (
    <div key={idx} className="border rounded-lg p-3 bg-white">
      <div className="flex justify-between items-center mb-2">
        <h4 className="text-sm font-bold text-gray-700 flex items-center gap-2">
          {inv}
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">{getTestCategory(inv)}</span>
        </h4>
      </div>
      <div className="hidden sm:grid grid-cols-12 gap-2 text-[10px] font-bold text-gray-400 uppercase mb-1 px-0.5">
        <span className="col-span-4">Parameter</span>
        <span className="col-span-3">Result</span>
        <span className="col-span-1">Unit</span>
        <span className="col-span-4">Reference ({String(patient.gender || '').trim() || 'sex n/a'})</span>
      </div>
      {paramsFor(inv).map((param, pIdx) => {
        const c = cell(idx, pIdx, param);
        const flag = flagValue(c.val, c.ref);
        return (
          <div key={pIdx} className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-center mb-2">
            <span className="col-span-2 sm:col-span-4 text-xs text-gray-600">{param.name}</span>
            <div className="sm:col-span-3 relative">
              {section === 'radiology' ? (
                <textarea
                  rows={2}
                  placeholder="Findings / impression"
                  className="border rounded p-2 text-sm w-full"
                  id={`lab-val-${patient.id}-${idx}-${pIdx}`}
                  value={c.val}
                  onChange={(e) => setCell(idx, pIdx, { val: e.target.value })}
                />
              ) : (
                <input
                  type="text"
                  placeholder="Value"
                  className={`border rounded p-2 text-sm w-full ${flag ? 'border-red-400 bg-red-50 font-bold text-red-700' : ''}`}
                  id={`lab-val-${patient.id}-${idx}-${pIdx}`}
                  value={c.val}
                  onChange={(e) => setCell(idx, pIdx, { val: e.target.value })}
                />
              )}
              {flag && (
                <span className="absolute right-2 top-2 text-[10px] font-bold text-red-600">{flag === 'H' ? '↑ High' : '↓ Low'}</span>
              )}
            </div>
            <span className="sm:col-span-1 text-[11px] text-gray-500">{param.unit}</span>
            <input
              type="text"
              className="sm:col-span-4 border rounded p-2 text-sm text-gray-600"
              id={`lab-ref-${patient.id}-${idx}-${pIdx}`}
              value={c.ref}
              onChange={(e) => setCell(idx, pIdx, { ref: e.target.value })}
            />
          </div>
        );
      })}
    </div>
  );

  const diagGroups = CATEGORY_ORDER.map((cat) => ({
    cat,
    entries: diagEntries.filter(({ inv }) => (getTestCategory(inv) === 'Radiology' ? false : getTestCategory(inv) === cat)),
  })).filter((g) => g.entries.length > 0);

  return (
    <div className="space-y-5 mb-3">
      {radiologyEntries.length > 0 && (
        <div className="border-2 border-purple-200 rounded-lg p-3 bg-purple-50/40">
          <h3 className="text-xs font-bold uppercase tracking-wider mb-2 px-2 py-1 rounded inline-block bg-purple-100 text-purple-700">Radiology</h3>
          <div className="space-y-2">{radiologyEntries.map((e) => renderTest(e, 'radiology'))}</div>

          <div className="mt-2 border-2 border-dashed border-purple-200 rounded-lg p-3 bg-white">
            <h5 className="text-xs font-bold text-purple-700 uppercase mb-2">Attach Radiology Images</h5>
            <div className="flex flex-wrap gap-3">
              {images.map((img) => (
                <div key={img.id} className="relative w-20 h-20 rounded-lg overflow-hidden border">
                  <img src={img.dataUrl} alt={img.name} className="w-full h-full object-cover" />
                  <button
                    onClick={() => setImages((prev) => prev.filter((i) => i.id !== img.id))}
                    className="absolute top-0.5 right-0.5 bg-black/60 text-white rounded-full w-5 h-5 text-xs flex items-center justify-center"
                  >
                    ×
                  </button>
                </div>
              ))}
              <label className="w-20 h-20 rounded-lg border-2 border-dashed border-purple-300 flex flex-col items-center justify-center text-purple-400 cursor-pointer hover:border-purple-500 hover:text-purple-600 bg-white">
                <Plus size={18} />
                <span className="text-[10px] mt-1">Gallery</span>
                <input type="file" accept="image/*" multiple onChange={handleImageUpload} className="hidden" />
              </label>
              <label className="w-20 h-20 rounded-lg border-2 border-dashed border-purple-300 flex flex-col items-center justify-center text-purple-400 cursor-pointer hover:border-purple-500 hover:text-purple-600 bg-white">
                <Camera size={18} />
                <span className="text-[10px] mt-1">Camera</span>
                <input type="file" accept="image/*" capture="environment" onChange={handleImageUpload} className="hidden" />
              </label>
            </div>
          </div>
          <button
            onClick={() => printValues('radiology', radiologyEntries)}
            className="w-full mt-3 py-2 rounded-lg text-sm font-bold border border-purple-300 text-purple-700 bg-white hover:bg-purple-50"
          >
            🖨️ Print Radiology Values
          </button>
          <button
            onClick={() => finalize('radiology', radiologyEntries)}
            disabled={saving === 'radiology'}
            className="w-full mt-3 py-2 rounded-lg text-sm font-bold bg-purple-600 text-white hover:bg-purple-700 disabled:opacity-60"
          >
            {saving === 'radiology' ? 'Saving…' : 'Save & Finalize Radiology Report'}
          </button>
        </div>
      )}

      {diagEntries.length > 0 && (
        <div className="border-2 border-blue-200 rounded-lg p-3 bg-blue-50/40">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <h3 className="text-xs font-bold uppercase tracking-wider px-2 py-1 rounded inline-block bg-blue-100 text-blue-700">
              Diagnostic Lab (Pathology / Microbiology / Biochemistry)
            </h3>
            {analyzer.status === 'Connected' && analyzerEntries.length > 0 && (
              <button
                type="button"
                onClick={fillFromAnalyzer}
                className="flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
              >
                <Cpu size={12} /> Fill from analyzer
              </button>
            )}
          </div>
          <div className="space-y-3">
            {diagGroups.map((g) => (
              <div key={g.cat} className="space-y-2">
                {diagGroups.length > 1 && <p className="text-[11px] font-bold text-gray-500 uppercase">{g.cat}</p>}
                {g.entries.map((e) => renderTest(e, 'diaglab'))}
              </div>
            ))}
          </div>
          <button
            onClick={() => printValues('diaglab', diagEntries)}
            className="w-full mt-3 py-2 rounded-lg text-sm font-bold border border-blue-300 text-blue-700 bg-white hover:bg-blue-50"
          >
            🖨️ Print Diagnostic Lab Values
          </button>
          <button
            onClick={() => finalize('diaglab', diagEntries)}
            disabled={saving === 'diaglab'}
            className="w-full mt-3 py-2 rounded-lg text-sm font-bold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {saving === 'diaglab' ? 'Saving…' : 'Save & Finalize Report'}
          </button>
        </div>
      )}
    </div>
  );
}
