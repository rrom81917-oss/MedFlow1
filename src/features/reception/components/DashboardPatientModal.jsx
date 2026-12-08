// features/reception/components/DashboardPatientModal.jsx
// Master Record editor (Dashboard only). Patients that already left the Reception Pt list
// (Nursing / Doctor / ...) are edited HERE: demographics, visit fields and status.
// Optimistic: UI updates first, Supabase confirms, failure rolls the row back.
import { useEffect, useState } from 'react';
import { useReception } from '../state/ReceptionProvider';
import { updatePatient } from '../../../services/supabase/patientRepo';
import { showToast } from '../../../shared/ui';

const STATUSES = ['Reception', 'Nursing', 'Doctor', 'Admission', 'IPD', 'Pharmacy', 'Review', 'Discharged'];
const fieldCls = 'w-full border rounded-lg px-3 py-2 text-sm bg-white outline-none focus:ring-2 focus:ring-indigo-400';
const labelCls = 'text-[11px] font-bold text-gray-500 uppercase block mb-1';

export function DashboardPatientModal() {
  const {
    dashboardPatient, dashboardStatusOverride, setDashboardPatient, setDashboardStatusOverride,
    setPatients, activeDepartmentNames, getDoctorListForDept,
  } = useReception();
  const [f, setF] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!dashboardPatient) return setF(null);
    setF({
      name: dashboardPatient.name || '', age: dashboardPatient.age || '', gender: dashboardPatient.gender || 'male',
      contact: dashboardPatient.contact || '', address: dashboardPatient.address || '', occupation: dashboardPatient.occupation || '',
      department: dashboardPatient.department || '', doctor: dashboardPatient.assignedDoctor || '', triage: dashboardPatient.triage || 'GREEN',
    });
  }, [dashboardPatient]);

  if (!dashboardPatient || !f) return null;
  const p = dashboardPatient;
  const set = (patch) => setF((prev) => ({ ...prev, ...patch }));
  const depts = activeDepartmentNames.includes(f.department) ? activeDepartmentNames : [f.department, ...activeDepartmentNames].filter(Boolean);
  const doctors = getDoctorListForDept(f.department).filter((d) => d.name);

  const save = async () => {
    if (saving) return;
    if (!f.name.trim()) return showToast('Name khali na hoy.');
    const age = /^\d+$/.test(String(f.age).trim()) ? `${String(f.age).trim()}y` : String(f.age).trim();
    const ui = {
      name: f.name.trim(), age, gender: f.gender, contact: f.contact, address: f.address, occupation: f.occupation,
      department: f.department, assignedDoctor: f.doctor, triage: f.triage, status: dashboardStatusOverride,
    };
    const db = {
      name: ui.name, age, gender: f.gender, contact: f.contact, address: f.address, occupation: f.occupation,
      department: f.department, assigned_doctor: f.doctor, triage: f.triage, status: dashboardStatusOverride,
    };
    setSaving(true);
    setPatients((prev) => prev.map((x) => (x.id === p.id ? { ...x, ...ui } : x))); // optimistic
    const { error } = await updatePatient(p.dbId, db);
    setSaving(false);
    if (error) {
      setPatients((prev) => prev.map((x) => (x.id === p.id ? p : x))); // rollback
      showToast(`Update na thayu: ${error.message}`);
      return;
    }
    setDashboardPatient(null);
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-start sm:items-center justify-center z-50 p-3 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-lg w-full p-5 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex justify-between items-start">
          <div>
            <h3 className="text-lg font-bold text-gray-900">Master Record</h3>
            <p className="text-xs text-gray-500">{p.uhid} • Visit: {p.visitType || 'OPD'} • Now: {p.status}</p>
          </div>
          <button onClick={() => setDashboardPatient(null)} className="text-gray-400 hover:text-gray-600 text-xl">&times;</button>
        </div>

        <div className="grid grid-cols-6 gap-3">
          <div className="col-span-6">
            <label className={labelCls}>Full Name</label>
            <input value={f.name} onChange={(e) => set({ name: e.target.value })} className={fieldCls} />
          </div>
          <div className="col-span-3">
            <label className={labelCls}>Age</label>
            <input value={f.age} onChange={(e) => set({ age: e.target.value })} className={fieldCls} />
          </div>
          <div className="col-span-3">
            <label className={labelCls}>Gender</label>
            <select value={f.gender} onChange={(e) => set({ gender: e.target.value })} className={fieldCls}>
              <option value="male">Male</option>
              <option value="female">Female</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div className="col-span-3">
            <label className={labelCls}>Mobile</label>
            <input value={f.contact} onChange={(e) => set({ contact: e.target.value })} className={fieldCls} />
          </div>
          <div className="col-span-3">
            <label className={labelCls}>Occupation</label>
            <input value={f.occupation} onChange={(e) => set({ occupation: e.target.value })} className={fieldCls} />
          </div>
          <div className="col-span-6">
            <label className={labelCls}>Address</label>
            <input value={f.address} onChange={(e) => set({ address: e.target.value })} className={fieldCls} />
          </div>
          <div className="col-span-3">
            <label className={labelCls}>Department</label>
            <select value={f.department} onChange={(e) => set({ department: e.target.value, doctor: '' })} className={fieldCls}>
              {depts.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
          <div className="col-span-3">
            <label className={labelCls}>Assigned Doctor</label>
            <select value={f.doctor} onChange={(e) => set({ doctor: e.target.value })} className={fieldCls}>
              {f.doctor && !doctors.some((d) => d.name === f.doctor) && <option value={f.doctor}>{f.doctor}</option>}
              <option value="">— Auto / none —</option>
              {doctors.map((d) => <option key={d.name} value={d.name}>{d.name}</option>)}
            </select>
          </div>
          <div className="col-span-3">
            <label className={labelCls}>Triage</label>
            <select value={f.triage} onChange={(e) => set({ triage: e.target.value })} className={fieldCls}>
              {['RED', 'YELLOW', 'GREEN'].map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div className="col-span-3">
            <label className={labelCls}>Status</label>
            <select value={dashboardStatusOverride} onChange={(e) => setDashboardStatusOverride(e.target.value)} className={fieldCls}>
              {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
        </div>

        <div className="text-xs space-y-0.5 bg-gray-50 rounded-lg p-3 text-gray-600">
          <p><b>Complaint:</b> {p.complaint || '-'}</p>
          <p><b>Diagnosis:</b> {(p.diagnoses || []).join(', ') || '-'}</p>
        </div>

        <div className="flex gap-2">
          <button onClick={() => setDashboardPatient(null)} className="flex-1 bg-white border text-gray-700 py-2.5 rounded-lg text-sm font-semibold">Cancel</button>
          <button onClick={save} disabled={saving} className="flex-1 bg-indigo-600 text-white py-2.5 rounded-lg text-sm font-bold hover:bg-indigo-700 disabled:opacity-50">
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  );
}
