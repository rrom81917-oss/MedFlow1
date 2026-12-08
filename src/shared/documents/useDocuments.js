// shared/documents/useDocuments.js
// Moved from App.jsx (refactor Phase 5). Reads what it needs from the providers; returns the same functions App.jsx used to define inline.
import { esc } from '../print/escapeHtml';
import { getMedGivenStats } from '../../domain/patientAccess';
import html2pdf from 'html2pdf.js';
import { showToast } from '../ui';
import { useHospitalSettings } from '../../providers';

export function useDocuments() {
  const { hospitalInfo, getDeptInfo, getPatientDoctor } = useHospitalSettings();

  const getWatermarkHtml = () => {
    if (!hospitalInfo.backgroundImage) return '';
    return `
      <div style="
        position: fixed;
        top: 0; left: 0; right: 0; bottom: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        z-index: -1;
        pointer-events: none;
      ">
        <img src="${hospitalInfo.backgroundImage}" style="
          width: 55%;
          max-width: 400px;
          opacity: 0.08;
          object-fit: contain;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        " />
      </div>
    `;
  };

  const generateAndSharePDF = async (htmlContent, filename) => {
    const container = document.createElement('div');
    container.style.position = 'fixed';
    container.style.left = '-9999px';
    container.innerHTML = htmlContent;
    document.body.appendChild(container);

    const opt = {
      margin: 10,
      filename,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: { scale: 2 },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
    };

    try {
      const pdfBlob = await html2pdf().set(opt).from(container).outputPdf('blob');
      document.body.removeChild(container);
      const file = new File([pdfBlob], filename, { type: 'application/pdf' });

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: filename });
      } else {
        const url = URL.createObjectURL(pdfBlob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
        showToast(
          'PDF downloaded. Desktop browsers cannot share files to WhatsApp directly. Please attach it manually in WhatsApp Web/App.'
        );
      }
    } catch (err) {
      if (document.body.contains(container)) document.body.removeChild(container);
      console.error(err);
      showToast('Failed to generate PDF. Please try again.');
    }
  };

  // ===== DISCHARGE SUMMARY (print + PDF ek j source) =====
  const buildDischargeHtml = (patient, { forPdf = false } = {}) => {
    const esc = (s) =>
      String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    const di = getDeptInfo(patient.department);
    const doc =
      typeof getPatientDoctor === 'function'
        ? getPatientDoctor(patient)
        : { name: patient.ipdDoctorName || di.doctorName, sign: di.doctorSign, regNo: '' };
    const admissionStr = patient.admittedAt ? new Date(patient.admittedAt).toLocaleString('en-IN') : 'Not recorded';
    const dischargeStr = patient.dischargedAt ? new Date(patient.dischargedAt).toLocaleString('en-IN') : new Date().toLocaleString('en-IN');
    const takeHome = patient.dischargeMeds || [];
    const stats = getMedGivenStats(patient);

    const medRows = takeHome
      .map(
        (m, i) => `
      <tr>
        <td style="padding:6px;border-bottom:1px solid #ddd;">${i + 1}</td>
        <td style="padding:6px;border-bottom:1px solid #ddd;"><b>${esc(m.name)}</b></td>
        <td style="padding:6px;border-bottom:1px solid #ddd;">${esc(m.dosage)}</td>
        <td style="padding:6px;border-bottom:1px solid #ddd;">${esc(m.duration)}</td>
      </tr>`
      )
      .join('');

    return `
    <div style="font-family:Arial,sans-serif;font-size:13px;color:#111;position:relative;${forPdf ? 'width:700px;' : ''}">
      ${forPdf ? '' : getWatermarkHtml()}
      <div style="display:flex;align-items:center;justify-content:center;gap:20px;border-bottom:2px solid #333;padding-bottom:10px;margin-bottom:12px;">
        ${hospitalInfo.logoLeft ? `<img src="${hospitalInfo.logoLeft}" style="height:55px;object-fit:contain;" />` : ''}
        <div style="text-align:center;">
          <h2 style="margin:0;">${esc(hospitalInfo.name)}</h2>
          <p style="margin:2px 0;font-size:12px;">${esc(hospitalInfo.address)}</p>
          <p style="margin:2px 0;font-size:12px;">${esc(hospitalInfo.email)} &nbsp;|&nbsp; Contact: ${esc(hospitalInfo.contact)}</p>
        </div>
        ${hospitalInfo.logoRight ? `<img src="${hospitalInfo.logoRight}" style="height:55px;object-fit:contain;" />` : ''}
      </div>
      <h3 style="text-align:center;margin:4px 0 10px 0;letter-spacing:1px;">DISCHARGE SUMMARY</h3>

      <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:6px;">
        <tr>
          <td><b>Patient:</b> ${esc(patient.name)}</td>
          <td><b>Age/Sex:</b> ${esc(patient.age)} / ${esc(patient.gender)}</td>
          <td style="text-align:right;"><b>UHID:</b> ${esc(patient.uhid)}</td>
        </tr>
        <tr>
          <td><b>Dept:</b> ${esc(patient.ipdDepartment || patient.department)}${patient.ward ? ' • ' + esc(patient.ward) : ''}</td>
          <td colspan="2" style="text-align:right;"><b>Doctor:</b> ${esc(doc.name)}</td>
        </tr>
      </table>
      <p style="margin:2px 0;"><b>Admission:</b> ${esc(admissionStr)} &nbsp;|&nbsp; <b>Discharge:</b> ${esc(dischargeStr)}</p>
      <p style="margin:2px 0;"><b>Outcome:</b> ${esc(patient.dischargeOutcome || '-')}</p>
      ${patient.referredToHospital ? `<p style="margin:2px 0;"><b>Referred To:</b> ${esc(patient.referredToHospital)}${patient.referralReason ? ' — ' + esc(patient.referralReason) : ''}</p>` : ''}
      <p style="margin:2px 0;font-size:12px;color:#444;">${esc(patient.address || '')}${patient.contact ? ' &nbsp;|&nbsp; Contact: ' + esc(patient.contact) : ''}</p>
      <hr style="border:0;border-top:1px solid #bbb;margin:8px 0;"/>

      <div style="margin:6px 0;padding:6px 8px;background:#f3f4f6;border-left:4px solid #333;">
        <b>Final Diagnosis:</b> ${esc((patient.diagnoses || []).join(', ') || 'N/A')}
      </div>

      <div style="white-space:pre-wrap;line-height:1.6;margin-top:8px;">${esc(patient.dischargeSummary || 'Not generated')}</div>

      <h3 style="margin:14px 0 4px 0;">℞ Discharge Medications (Take-home)</h3>
      <table style="width:100%;border-collapse:collapse;">
        <thead><tr style="background:#eee;text-align:left;">
          <th style="padding:6px;width:30px;">#</th><th style="padding:6px;">Medicine</th><th style="padding:6px;">Dosage</th><th style="padding:6px;">Duration</th>
        </tr></thead>
        <tbody>${medRows || '<tr><td colspan="4" style="padding:8px;color:#777;">No medicines to continue after discharge.</td></tr>'}</tbody>
      </table>
      ${stats.total > 0 ? `<p style="font-size:11px;color:#666;margin:4px 0 0 0;">Given during hospital stay: ${stats.given} of ${stats.total} doses.</p>` : ''}

      <div style="display:flex;justify-content:flex-end;margin-top:36px;">
        <div style="text-align:center;min-width:200px;">
          ${doc.sign ? `<img src="${doc.sign}" style="height:50px;object-fit:contain;display:block;margin:0 auto;" />` : '<div style="height:50px;"></div>'}
          <div style="border-top:1px solid #333;padding-top:4px;font-weight:bold;">${esc(doc.name)}</div>
          ${doc.regNo ? `<div style="font-size:11px;">Reg. No.: ${esc(doc.regNo)}</div>` : ''}
        </div>
      </div>
      <p style="text-align:center;font-size:10px;color:#888;margin-top:14px;">${esc(hospitalInfo.name)} • Computer generated discharge summary</p>
    </div>`;
  };

  const printDischargeSummary = (patient) => {
    const w = window.open('', '_blank');
    w.document.write(`<html><head><title>Discharge Summary - ${patient.name}</title>
      <style>@page { size: A4; margin: 12mm; } body { margin:0; } img { max-width:100%; }</style></head>
      <body>${buildDischargeHtml(patient)}</body></html>`);
    w.document.close();
    setTimeout(() => w.print(), 400);
  };

  const shareDischargeSummaryAsPDF = (patient) => {
    generateAndSharePDF(
      buildDischargeHtml(patient, { forPdf: true }),
      `Discharge_Summary_${String(patient.uhid).replace(/[\/\\]/g, '-')}.pdf`
    );
  };

  const buildPrescriptionHtml = (patient, { forPdf = false } = {}) => {
    const doc = getPatientDoctor(patient);
    const v = patient.vitals;
    const symptomsStr = (patient.savedSymptoms || []).map((s) => s.name).join(', ');
    // manualHistory ma symptoms + duration already hoy che, etle duplicate na karvu
    const complaintStr = patient.savedManualHistory || symptomsStr || patient.complaint || '';
    const examStr =
      patient.savedExamValues && Object.keys(patient.savedExamValues).length
        ? Object.entries(patient.savedExamValues)
            .map(([k, val]) => `${esc(k)}: ${esc(val)}`)
            .join(' &nbsp;|&nbsp; ')
        : '';
    const labLines = (patient.labResults || '').split('; ').filter(Boolean).map(esc).join('<br/>');
    const advice = (patient.nonPharmManagement || []).filter((i) => i.type === 'Advice');
    const procs = (patient.nonPharmManagement || []).filter((i) => i.type === 'Procedure');
    const row = (label, value) => (value ? `<p style="margin:3px 0;"><b>${label}:</b> ${value}</p>` : '');

    const medsHtml = (patient.prescriptions || [])
      .map(
        (m, i) => `
      <tr>
        <td style="padding:6px;border-bottom:1px solid #ddd;">${i + 1}</td>
        <td style="padding:6px;border-bottom:1px solid #ddd;"><b>${esc(m.name)}</b></td>
        <td style="padding:6px;border-bottom:1px solid #ddd;">${esc(m.dosage)}</td>
        <td style="padding:6px;border-bottom:1px solid #ddd;">${esc(m.duration)}</td>
        <td style="padding:6px;border-bottom:1px solid #ddd;">${esc(m.note || '-')}</td>
      </tr>`
      )
      .join('');

    return `
    <div style="font-family:Arial,sans-serif;font-size:13px;color:#111;position:relative;${forPdf ? 'width:700px;' : ''}">
      ${forPdf ? '' : getWatermarkHtml()}
      <div style="display:flex;align-items:center;justify-content:center;gap:20px;border-bottom:2px solid #333;padding-bottom:10px;margin-bottom:12px;">
        ${hospitalInfo.logoLeft ? `<img src="${hospitalInfo.logoLeft}" style="height:55px;object-fit:contain;" />` : ''}
        <div style="text-align:center;">
          <h2 style="margin:0;">${esc(hospitalInfo.name)}</h2>
          <p style="margin:2px 0;font-size:12px;">${esc(hospitalInfo.address)}</p>
          <p style="margin:2px 0;font-size:12px;">${esc(hospitalInfo.email)} &nbsp;|&nbsp; Contact: ${esc(hospitalInfo.contact)}</p>
        </div>
        ${hospitalInfo.logoRight ? `<img src="${hospitalInfo.logoRight}" style="height:55px;object-fit:contain;" />` : ''}
      </div>

      <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:6px;">
        <tr>
          <td><b>Patient:</b> ${esc(patient.name)}</td>
          <td><b>Age/Sex:</b> ${esc(patient.age)} / ${esc(patient.gender)}</td>
          <td style="text-align:right;"><b>Date:</b> ${new Date().toLocaleDateString('en-GB')}</td>
        </tr>
        <tr>
          <td><b>UHID:</b> ${esc(patient.uhid)}</td>
          <td><b>Dept:</b> ${esc(patient.department)}${patient.visitType === 'Emergency' ? ' <b style="color:#b91c1c;">(EMERGENCY)</b>' : ' (OPD)'}</td>
          <td style="text-align:right;"><b>Doctor:</b> ${esc(doc.name)}</td>
        </tr>
      </table>
      <p style="margin:2px 0;font-size:12px;color:#444;">${esc(patient.address || '')}${patient.contact ? ' &nbsp;|&nbsp; Contact: ' + esc(patient.contact) : ''}${patient.insuranceId ? ' &nbsp;|&nbsp; Insurance ID: ' + esc(patient.insuranceId) : ''}${patient.occupation ? ' &nbsp;|&nbsp; Occupation: ' + esc(patient.occupation) : ''}</p>
      <hr style="border:0;border-top:1px solid #bbb;margin:8px 0;"/>

      ${v ? `<p style="margin:3px 0;"><b>Vitals:</b> BP ${esc(v.bp)} mmHg &nbsp;|&nbsp; Pulse ${esc(v.pulse)} bpm &nbsp;|&nbsp; Temp ${esc(v.temp)} °F &nbsp;|&nbsp; SpO2 ${esc(v.spo2)}%</p>` : ''}
      ${row('Chief Complaints / History', esc(complaintStr))}
      ${row('Previous History', esc(patient.savedPreviousHistory))}
      ${row('Family History', esc(patient.savedFamilyHistory))}
      ${row('Negative History', esc((patient.savedNegativeHistory || []).join(', ')))}
      ${row('Examination', examStr)}
      ${row('Investigations Advised', esc((patient.investigationsOrdered || []).join(', ')))}
      ${row('Lab / Report Results', labLines)}

      <div style="margin:10px 0 6px 0;padding:6px 8px;background:#f3f4f6;border-left:4px solid #333;">
        <b>Diagnosis:</b> ${esc((patient.diagnoses || []).join(', ') || 'N/A')}
      </div>

      <h3 style="margin:10px 0 4px 0;">℞ Prescription</h3>
      <table style="width:100%;border-collapse:collapse;">
        <thead><tr style="background:#eee;text-align:left;">
          <th style="padding:6px;width:30px;">#</th><th style="padding:6px;">Medicine</th><th style="padding:6px;">Dosage</th><th style="padding:6px;">Duration</th><th style="padding:6px;">Note</th>
        </tr></thead>
        <tbody>${medsHtml || '<tr><td colspan="5" style="padding:8px;color:#777;">No medicines prescribed.</td></tr>'}</tbody>
      </table>

      ${advice.length ? `<h4 style="margin:12px 0 4px 0;">Advice</h4><ul style="margin:0;padding-left:18px;">${advice.map((a) => `<li>${esc(a.text)}</li>`).join('')}</ul>` : ''}
      ${procs.length ? `<h4 style="margin:12px 0 4px 0;">Procedures</h4><ul style="margin:0;padding-left:18px;">${procs.map((a) => `<li>${esc(a.text)}</li>`).join('')}</ul>` : ''}
      ${patient.followUpAdvice ? `<h4 style="margin:12px 0 4px 0;">Follow-up</h4><p style="margin:0;">${esc(patient.followUpAdvice)}</p>` : ''}

      <div style="display:flex;justify-content:flex-end;margin-top:36px;">
        <div style="text-align:center;min-width:200px;">
          ${doc.sign ? `<img src="${doc.sign}" style="height:50px;object-fit:contain;display:block;margin:0 auto;" />` : '<div style="height:50px;"></div>'}
          <div style="border-top:1px solid #333;padding-top:4px;font-weight:bold;">${esc(doc.name)}</div>
          ${doc.regNo ? `<div style="font-size:11px;">Reg. No.: ${esc(doc.regNo)}</div>` : ''}
          <div style="font-size:11px;color:#555;">${esc(patient.ipdDepartment || patient.department || '')}</div>
        </div>
      </div>
      <p style="text-align:center;font-size:10px;color:#888;margin-top:14px;">${esc(hospitalInfo.name)} • Computer generated prescription</p>
    </div>`;
  };

  const printPrescription = (patient) => {
    const w = window.open('', '_blank');
    w.document.write(`<html><head><title>Prescription - ${esc(patient.name)}</title>
      <style>@page { size: A4; margin: 12mm; } body { margin:0; } img { max-width:100%; }</style></head>
      <body>${buildPrescriptionHtml(patient)}</body></html>`);
    w.document.close();
    setTimeout(() => w.print(), 400); // images load thava de
  };

  const sharePrescriptionPDF = (patient) => {
    generateAndSharePDF(
      buildPrescriptionHtml(patient, { forPdf: true }),
      `Prescription_${String(patient.uhid).replace(/[\/\\]/g, '-')}.pdf`
    );
  };

  return {
    getWatermarkHtml,
    buildPrescriptionHtml,
    buildDischargeHtml,
    generateAndSharePDF,
    printPrescription,
    sharePrescriptionPDF,
    printDischargeSummary,
    shareDischargeSummaryAsPDF,
  };
}
