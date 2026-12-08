// features/ipd/hooks/useCasePaper.js
// Prints the IPD case paper (day-wise vitals, I/O, medication administration times, nursing notes, lab results).
import { useHospitalSettings } from '../../../providers';
import { useDocuments } from '../../../shared/documents/useDocuments';
import { esc } from '../../../shared/print/escapeHtml';
import { medSlots, slotInfo } from '../../../domain/ipdNursing';
import { showToast } from '../../../shared/ui';

export function useCasePaper() {
  const { hospitalInfo } = useHospitalSettings();
  const { getWatermarkHtml } = useDocuments();

  return (patient) => {
    const daysHtml = (patient.dailyOrders || [])
      .map((day) => {
        const vitals = (day.vitalsLog || []).length
          ? day.vitalsLog.map((v) => `${esc(v.time)}: BP ${esc(v.bp || '-')}, Pulse ${esc(v.pulse || '-')}, Temp ${esc(v.temp || '-')}, SpO2 ${esc(v.spo2 || '-')}${v.rbs ? `, RBS ${esc(v.rbs)}` : ''}`).join('<br/>')
          : 'Not recorded';
        const io = (day.ioLog || []).reduce((a, e) => ({ ...a, [e.type]: (a[e.type] || 0) + (Number(e.ml) || 0) }), {});
        const meds = (day.meds || [])
          .map((m) => {
            const given = medSlots(m).map((s) => `${slotInfo(s.slot).label}: ${s.given ? `given${s.admin?.time ? ' ' + esc(s.admin.time) : ''}${s.admin?.by ? ' by ' + esc(s.admin.by) : ''}` : 'not given'}`).join(' | ');
            return `${esc(m.name)} (${esc(m.dosage)}, ${esc(m.duration)}) — ${given}`;
          })
          .join('<br/>');
        return `
    <div style="margin-bottom:16px;">
      <h4 style="background:#f3f4f6; padding:6px 10px; margin:0 0 6px 0;">${esc(day.label)}${day.date ? ` (${esc(day.date)})` : ''}</h4>
      <p style="font-size:13px;"><b>Vitals:</b><br/>${vitals}</p>
      <p style="font-size:13px;"><b>Intake / Output:</b> ${(day.ioLog || []).length ? `Intake ${io.intake || 0} ml, Output ${io.output || 0} ml` : 'Not recorded'}</p>
      <p style="font-size:13px;"><b>Medications:</b><br/>${meds || 'None'}</p>
      <p style="font-size:13px;"><b>Advice:</b> ${esc((day.advice || []).map((a) => a.text).join('; ') || 'None')}</p>
      <p style="font-size:13px;"><b>Procedures:</b> ${esc((day.procedures || []).map((pr) => `${pr.text}${pr.outcome ? ` (${pr.outcome})` : ''}`).join('; ') || 'None')}</p>
    </div>`;
      })
      .join('');
    const notes = (patient.wardNotes?.shiftNotes || [])
      .map((n) => `<p style="font-size:13px; margin:2px 0;"><b>${esc(n.shift)}</b> (${esc(new Date(n.at).toLocaleString('en-IN'))}, ${esc(n.by)}): ${esc(n.text)}</p>`)
      .join('');

    const w = window.open('', '_blank');
    if (!w) {
      showToast('please allow popups for this site');
      return;
    }
    w.document.write(`
      <html><head><title>IPD Case Paper - ${esc(patient.name)}</title></head>
      <body style="font-family: Arial, sans-serif; padding: 30px; position: relative;">
      ${getWatermarkHtml()}
      <div style="display:flex; align-items:center; justify-content:center; gap:20px; border-bottom:2px solid #333; padding-bottom:10px; margin-bottom:20px;">
        ${hospitalInfo.logoLeft ? `<img src="${esc(hospitalInfo.logoLeft)}" style="height:55px; object-fit:contain;" />` : ''}
        <div style="text-align:center;"><h2 style="margin:0;">${esc(hospitalInfo.name)}</h2><p style="margin:2px 0; font-size:13px;">${esc(hospitalInfo.address)}</p></div>
        ${hospitalInfo.logoRight ? `<img src="${esc(hospitalInfo.logoRight)}" style="height:55px; object-fit:contain;" />` : ''}
      </div>
      <p><b>Patient:</b> ${esc(patient.name)} | <b>UHID:</b> ${esc(patient.uhid)} | <b>Age/Sex:</b> ${esc(patient.age)}/${esc(patient.gender)} | <b>Ward/Bed:</b> ${esc(patient.ward)} / ${esc(patient.bedNo)}</p>
      <p><b>Diagnosis:</b> ${esc((patient.diagnoses || []).join(', '))}</p>
      <p><b>Lab Results:</b> ${esc(patient.labResults || 'Pending / None')}</p>
      <hr/><h3>IPD Day-wise Orders</h3>
      ${daysHtml || '<p>No day-wise orders recorded.</p>'}
      ${notes ? `<hr/><h3>Nursing Shift Notes</h3>${notes}` : ''}
      <br/><p style="text-align:right;">Doctor's Signature: ___________________</p>
    </body></html>`);
    w.document.close();
    w.print();
  };
}
