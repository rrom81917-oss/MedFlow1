// features/settings/views/SettingsPage.jsx
// Extracted from App.jsx (refactor Phase 5: "settings" tab). State/handlers used only by this tab now live here.
import { useState } from 'react';
import { Trash2, Plus } from 'lucide-react';
import { DEPARTMENTS } from '../../../shared/constants/departments';
import { WEEKDAYS } from '../../../shared/constants/schedule';
import { showToast } from '../../../shared/ui';
import { StaffPinManager } from '../components/StaffPinManager';
import { useAuth, useHospitalSettings, usePatients } from '../../../providers';
import { computeWardStats, getActiveDepartmentNames } from '../../../domain/wards';

export function SettingsPage() {
  const { hospitalInfo, setHospitalInfo, updateHospitalInfo, saveHospitalSettings } = useHospitalSettings();
  const patients = usePatients();
  const { currentRole } = useAuth();

  const getWardStats = () => computeWardStats(hospitalInfo.wards, patients);
  const activeDepartmentNames = getActiveDepartmentNames(hospitalInfo.departments);

  // --- Ward Management Helpers ---
  const [newWardName, setNewWardName] = useState('');

  const [newWardCapacity, setNewWardCapacity] = useState('');

  const [newLabName, setNewLabName] = useState('');

  const [newLabCategory, setNewLabCategory] = useState('All');

  const addLab = () => {
    const name = newLabName.trim();
    if (!name) return;
    if ((hospitalInfo.labs || []).some((l) => l.name.toLowerCase() === name.toLowerCase())) {
      showToast('A lab with this name already exists.');
      return;
    }
    setHospitalInfo((prev) => ({ ...prev, labs: [...(prev.labs || []), { name, category: newLabCategory }] }));
    setNewLabName('');
    setNewLabCategory('All');
  };

  const removeLab = (name) => {
    setHospitalInfo((prev) => ({ ...prev, labs: (prev.labs || []).filter((l) => l.name !== name) }));
  };

  const addExternalLab = () =>
    setHospitalInfo((prev) => ({
      ...prev,
      externalLabs: [...(prev.externalLabs || []), { id: Date.now() + Math.random(), name: '', phone: '', category: 'All' }],
    }));

  const updateExternalLab = (id, field, value) =>
    setHospitalInfo((prev) => ({
      ...prev,
      externalLabs: (prev.externalLabs || []).map((l) => (l.id === id ? { ...l, [field]: value } : l)),
    }));

  const removeExternalLab = (id) =>
    setHospitalInfo((prev) => ({
      ...prev,
      externalLabs: (prev.externalLabs || []).filter((l) => l.id !== id),
    }));

  const addWard = () => {
    const name = newWardName.trim();
    const capacity = parseInt(newWardCapacity) || 0;
    if (!name || capacity <= 0) return;
    setHospitalInfo((prev) => ({ ...prev, wards: [...(prev.wards || []), { name, capacity }] }));
    setNewWardName('');
    setNewWardCapacity('');
  };

  const removeWard = (name) => {
    setHospitalInfo((prev) => ({ ...prev, wards: (prev.wards || []).filter((w) => w.name !== name) }));
  };

  // --- Multi-Doctor / Unit Management per Department ---
  const addDeptDoctor = (deptIdx) => {
    setHospitalInfo((prev) => {
      const depts = [...prev.departments];
      const dept = depts[deptIdx];
      const doctors =
        dept.doctors && dept.doctors.length > 0
          ? [...dept.doctors]
          : dept.doctorName
            ? [{ name: dept.doctorName, sign: dept.doctorSign, days: [] }]
            : [];
      doctors.push({ id: Date.now() + Math.random(), name: '', sign: '', dutySlots: [] });
      depts[deptIdx] = { ...dept, doctors };
      return { ...prev, departments: depts };
    });
  };

  const updateDeptDoctor = (deptIdx, docIdx, field, value) => {
    setHospitalInfo((prev) => {
      const depts = [...prev.departments];
      const dept = depts[deptIdx];
      const doctors =
        dept.doctors && dept.doctors.length > 0
          ? [...dept.doctors]
          : dept.doctorName
            ? [{ name: dept.doctorName, sign: dept.doctorSign, days: [] }]
            : [];
      doctors[docIdx] = { ...(doctors[docIdx] || {}), [field]: value };
      depts[deptIdx] = { ...dept, doctors };
      return { ...prev, departments: depts };
    });
  };

  const addDutySlot = (deptIdx, docIdx) => {
    setHospitalInfo((prev) => {
      const depts = [...prev.departments];
      const dept = depts[deptIdx];
      const doctors = [...(dept.doctors || [])];
      const doc = doctors[docIdx] || {};
      const slots = [...(doc.dutySlots || [])];
      slots.push({ id: Date.now() + Math.random(), day: 'Monday', type: 'OPD', start: '09:00', end: '13:00' });
      doctors[docIdx] = { ...doc, dutySlots: slots };
      depts[deptIdx] = { ...dept, doctors };
      return { ...prev, departments: depts };
    });
  };

  const updateDutySlot = (deptIdx, docIdx, slotId, field, value) => {
    setHospitalInfo((prev) => {
      const depts = [...prev.departments];
      const dept = depts[deptIdx];
      const doctors = [...(dept.doctors || [])];
      const doc = doctors[docIdx] || {};
      const slots = (doc.dutySlots || []).map((s) => (s.id === slotId ? { ...s, [field]: value } : s));
      doctors[docIdx] = { ...doc, dutySlots: slots };
      depts[deptIdx] = { ...dept, doctors };
      return { ...prev, departments: depts };
    });
  };

  const removeDutySlot = (deptIdx, docIdx, slotId) => {
    setHospitalInfo((prev) => {
      const depts = [...prev.departments];
      const dept = depts[deptIdx];
      const doctors = [...(dept.doctors || [])];
      const doc = doctors[docIdx] || {};
      const slots = (doc.dutySlots || []).filter((s) => s.id !== slotId);
      doctors[docIdx] = { ...doc, dutySlots: slots };
      depts[deptIdx] = { ...dept, doctors };
      return { ...prev, departments: depts };
    });
  };

  const removeDeptDoctor = (deptIdx, docIdx) => {
    setHospitalInfo((prev) => {
      const depts = [...prev.departments];
      const dept = depts[deptIdx];
      const doctors = (dept.doctors && dept.doctors.length > 0 ? dept.doctors : []).filter((_, i) => i !== docIdx);
      depts[deptIdx] = { ...dept, doctors };
      return { ...prev, departments: depts };
    });
  };

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <h2 className="text-xl font-bold text-gray-700">Hospital / Print Settings</h2>
      <div className="bg-white p-6 rounded-xl border shadow-sm space-y-4">
        <div>
          <label className="text-xs font-semibold text-gray-700 uppercase">Hospital Name</label>
          <input
            type="text"
            value={hospitalInfo.name}
            onChange={(e) => updateHospitalInfo('name', e.target.value)}
            className="w-full border rounded-lg p-2.5 text-sm mt-1"
          />
        </div>
        <div>
          <label className="text-xs font-semibold text-gray-700 uppercase">Address</label>
          <input
            type="text"
            value={hospitalInfo.address}
            onChange={(e) => updateHospitalInfo('address', e.target.value)}
            className="w-full border rounded-lg p-2.5 text-sm mt-1"
          />
        </div>
        <div>
          <label className="text-xs font-semibold text-gray-700 uppercase">Doctor Name</label>
          <input
            type="text"
            value={hospitalInfo.doctorName}
            onChange={(e) => updateHospitalInfo('doctorName', e.target.value)}
            className="w-full border rounded-lg p-2.5 text-sm mt-1"
          />
        </div>
        <div>
          <label className="text-xs font-semibold text-gray-700 uppercase">Contact Number</label>
          <input
            type="text"
            value={hospitalInfo.contact}
            onChange={(e) => updateHospitalInfo('contact', e.target.value)}
            className="w-full border rounded-lg p-2.5 text-sm mt-1"
          />
        </div>
        <div>
          <label className="text-xs font-semibold text-gray-700 uppercase">Email id</label>
          <input
            type="text"
            value={hospitalInfo.email}
            onChange={(e) => updateHospitalInfo('email', e.target.value)}
            className="w-full border rounded-lg p-2.5 text-sm mt-1"
          />
        </div>

        <div>
          <label className="text-xs font-semibold text-gray-600 block mb-1">Left Logo (prints on left of hospital name)</label>
          <input
            type="file"
            accept="image/*"
            onChange={(e) => {
              const file = e.target.files[0];
              if (file) {
                const reader = new FileReader();
                reader.onloadend = () => {
                  updateHospitalInfo('logoLeft', reader.result);
                };
                reader.readAsDataURL(file);
              }
            }}
            className="w-full border rounded-lg p-2 text-sm bg-white"
          />
          {hospitalInfo.logoLeft && (
            <div className="mt-2 flex items-center gap-3">
              <img src={hospitalInfo.logoLeft} alt="Left Logo Preview" className="h-14 border rounded p-1 bg-white object-contain" />
              <button
                type="button"
                onClick={() => updateHospitalInfo('logoLeft', '')}
                className="text-xs text-red-600 font-semibold hover:underline"
              >
                Remove Logo
              </button>
            </div>
          )}
        </div>

        <div>
          <label className="text-xs font-semibold text-gray-600 block mb-1">Right Logo (prints on right of hospital name)</label>
          <input
            type="file"
            accept="image/*"
            onChange={(e) => {
              const file = e.target.files[0];
              if (file) {
                const reader = new FileReader();
                reader.onloadend = () => {
                  updateHospitalInfo('logoRight', reader.result);
                };
                reader.readAsDataURL(file);
              }
            }}
            className="w-full border rounded-lg p-2 text-sm bg-white"
          />
          {hospitalInfo.logoRight && (
            <div className="mt-2 flex items-center gap-3">
              <img src={hospitalInfo.logoRight} alt="Right Logo Preview" className="h-14 border rounded p-1 bg-white object-contain" />
              <button
                type="button"
                onClick={() => updateHospitalInfo('logoRight', '')}
                className="text-xs text-red-600 font-semibold hover:underline"
              >
                Remove Logo
              </button>
            </div>
          )}
        </div>

        <div>
          <label className="text-xs font-semibold text-gray-600 block mb-1">
            Background Watermark Image (light image behind print content)
          </label>
          <input
            type="file"
            accept="image/*"
            onChange={(e) => {
              const file = e.target.files[0];
              if (file) {
                const reader = new FileReader();
                reader.onloadend = () => {
                  updateHospitalInfo('backgroundImage', reader.result);
                };
                reader.readAsDataURL(file);
              }
            }}
            className="w-full border rounded-lg p-2 text-sm bg-white"
          />
          {hospitalInfo.backgroundImage && (
            <div className="mt-2 flex items-center gap-3">
              <img
                src={hospitalInfo.backgroundImage}
                alt="Background Watermark Preview"
                className="h-14 border rounded p-1 bg-white object-contain"
              />
              <button
                type="button"
                onClick={() => updateHospitalInfo('backgroundImage', '')}
                className="text-xs text-red-600 font-semibold hover:underline"
              >
                Remove Background
              </button>
            </div>
          )}
        </div>

        <div>
          <label className="text-xs font-semibold text-gray-600 block mb-1">Doctor Digital Signature</label>
          <input
            type="file"
            accept="image/*"
            onChange={(e) => {
              const file = e.target.files[0];
              if (file) {
                const reader = new FileReader();
                reader.onloadend = () => {
                  updateHospitalInfo('doctorSign', reader.result);
                };
                reader.readAsDataURL(file);
              }
            }}
            className="w-full border rounded-lg p-2 text-sm bg-white"
          />
          {hospitalInfo.doctorSign && (
            <div className="mt-2 flex items-center gap-3">
              <img src={hospitalInfo.doctorSign} alt="Doctor Sign Preview" className="h-10 border rounded p-1 bg-white object-contain" />
              <button
                type="button"
                onClick={() => updateHospitalInfo('doctorSign', '')}
                className="text-xs text-red-600 font-semibold hover:underline"
              >
                Remove Sign
              </button>
            </div>
          )}
        </div>

        <div className="border-t pt-4">
          <div className="border-t pt-4">
            <label className="text-xs font-semibold text-gray-700 uppercase block mb-2">Ward Management</label>
            {(hospitalInfo.wards || []).length === 0 ? (
              <p className="text-sm text-gray-400 italic mb-2">No wards configured yet.</p>
            ) : (
              <ul className="divide-y border rounded-lg bg-gray-50 mb-3">
                {getWardStats().map((w) => (
                  <li key={w.name} className="flex items-center justify-between px-3 py-2">
                    <div>
                      <span className="font-medium text-gray-800">{w.name}</span>
                      <span className="text-xs text-gray-500 ml-2">Capacity: {w.capacity}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[10px] font-bold px-2 py-1 rounded-full ${w.available > 0 ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}
                      >
                        {w.occupied} / {w.capacity} occupied
                      </span>
                      <button onClick={() => removeWard(w.name)} className="text-red-400 hover:text-red-600 p-1">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Ward name (e.g., Male Ward)"
                value={newWardName}
                onChange={(e) => setNewWardName(e.target.value)}
                className="flex-1 border rounded-lg px-3 py-2 text-sm"
              />
              <input
                type="number"
                placeholder="Total beds"
                value={newWardCapacity}
                onChange={(e) => setNewWardCapacity(e.target.value)}
                className="w-32 border rounded-lg px-3 py-2 text-sm"
              />
              <button onClick={addWard} className="bg-gray-800 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-gray-900">
                + Add Ward
              </button>
            </div>
            <p className="text-xs text-gray-400 mt-2">
              Total Wards: {(hospitalInfo.wards || []).length} • Total Capacity:{' '}
              {(hospitalInfo.wards || []).reduce((s, w) => s + w.capacity, 0)} beds
            </p>
          </div>

          <div className="border-t pt-4">
            <div className="border-b pb-3 mb-3 space-y-2">
              <label className="text-xs font-semibold text-gray-700 uppercase block">Pharmacy Type</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => updateHospitalInfo('pharmacyType', 'GOVT')}
                  className={`px-3 py-2 rounded-lg text-sm font-bold border ${(hospitalInfo.pharmacyType || 'GOVT') === 'GOVT' ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-gray-600 border-gray-300'}`}
                >
                  Government (free, no billing)
                </button>
                <button
                  type="button"
                  onClick={() => updateHospitalInfo('pharmacyType', 'PRIVATE')}
                  className={`px-3 py-2 rounded-lg text-sm font-bold border ${hospitalInfo.pharmacyType === 'PRIVATE' ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-gray-600 border-gray-300'}`}
                >
                  Private (pharmacy billing)
                </button>
              </div>
              <label className="text-xs font-semibold text-gray-700 uppercase block pt-1">
                Indoor patient: not direct to review without clear billing
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => updateHospitalInfo('indoorBillRequired', true)}
                  className={`px-3 py-2 rounded-lg text-sm font-bold border ${hospitalInfo.indoorBillRequired !== false ? 'bg-green-600 text-white border-green-600' : 'bg-white text-gray-600 border-gray-300'}`}
                >
                  ✓ Yes
                </button>
                <button
                  type="button"
                  onClick={() => updateHospitalInfo('indoorBillRequired', false)}
                  className={`px-3 py-2 rounded-lg text-sm font-bold border ${hospitalInfo.indoorBillRequired === false ? 'bg-gray-700 text-white border-gray-700' : 'bg-white text-gray-600 border-gray-300'}`}
                >
                  No
                </button>
              </div>
            </div>
            <label className="text-xs font-semibold text-gray-700 uppercase block mb-2">Patient Assignment Mode</label>
            <div className="grid grid-cols-2 gap-2 mb-3">
              <button
                type="button"
                onClick={() => setHospitalInfo((prev) => ({ ...prev, assignmentMode: 'Automatic' }))}
                className={`px-3 py-2.5 rounded-lg text-sm font-bold border ${hospitalInfo.assignmentMode === 'Automatic' ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-gray-600 border-gray-300'}`}
              >
                Automatic (Duty-wise)
              </button>
              <button
                type="button"
                onClick={() => setHospitalInfo((prev) => ({ ...prev, assignmentMode: 'Selective' }))}
                className={`px-3 py-2.5 rounded-lg text-sm font-bold border ${hospitalInfo.assignmentMode === 'Selective' ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-gray-600 border-gray-300'}`}
              >
                Selective (Reception chooses Dr.)
              </button>
            </div>
            <label className="text-xs font-semibold text-gray-700 uppercase block mb-1">
              Odd-Even Load Balancing (same duty ma multiple Dr. hoy tyare)
            </label>
            <div className="grid grid-cols-2 gap-2 mb-2">
              <button
                type="button"
                onClick={() => setHospitalInfo((prev) => ({ ...prev, oddEvenEnabled: true }))}
                className={`px-3 py-2 rounded-lg text-sm font-bold border ${hospitalInfo.oddEvenEnabled ? 'bg-green-600 text-white border-green-600' : 'bg-white text-gray-600 border-gray-300'}`}
              >
                ✓ Yes
              </button>
              <button
                type="button"
                onClick={() => setHospitalInfo((prev) => ({ ...prev, oddEvenEnabled: false }))}
                className={`px-3 py-2 rounded-lg text-sm font-bold border ${!hospitalInfo.oddEvenEnabled ? 'bg-gray-700 text-white border-gray-700' : 'bg-white text-gray-600 border-gray-300'}`}
              >
                No
              </button>
            </div>
            <p className="text-[11px] text-gray-400 mb-4">
              Yes rakhta same day/time/duty ma multiple Doctor/Unit hoy to patients automatically vahenchayine assign thase (jenu load ochhu
              hoy tene pehla).
            </p>
          </div>

          <div className="border-t pt-4">
            <label className="text-xs font-semibold text-gray-700 uppercase block mb-2">Departments Available at This Hospital</label>

            <div className="space-y-2 max-h-96 overflow-y-auto">
              {(hospitalInfo.departments && hospitalInfo.departments.length
                ? hospitalInfo.departments
                : DEPARTMENTS.map((name) => ({ name, active: false, doctorName: '', doctorSign: '' }))
              ).map((dept, idx) => (
                <div key={dept.name} className="border rounded-lg p-3 bg-gray-50">
                  <div className="flex items-center justify-between mb-2">
                    <label className="flex items-center gap-2 font-medium text-sm text-gray-800">
                      <input
                        type="checkbox"
                        checked={dept.active}
                        onChange={(e) =>
                          setHospitalInfo((prev) => {
                            const depts =
                              prev.departments && prev.departments.length
                                ? [...prev.departments]
                                : DEPARTMENTS.map((name) => ({ name, active: false, doctorName: '', doctorSign: '' }));
                            depts[idx] = { ...depts[idx], active: e.target.checked };
                            return { ...prev, departments: depts };
                          })
                        }
                      />
                      {dept.name}
                    </label>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${dept.active ? 'bg-green-100 text-green-700' : 'bg-gray-200 text-gray-500'}`}
                    >
                      {dept.active ? 'Available' : 'Not Available'}
                    </span>
                  </div>
                  {dept.active && (
                    <div className="space-y-2">
                      {(dept.doctors && dept.doctors.length > 0
                        ? dept.doctors
                        : dept.doctorName
                          ? [{ name: dept.doctorName, sign: dept.doctorSign, days: [] }]
                          : []
                      ).map((doc, docIdx) => (
                        <div key={doc.id || docIdx} className="border rounded-lg p-2.5 bg-white space-y-2">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <input
                              type="text"
                              placeholder="Doctor / Unit Name (e.g., Dr. Kju - Unit 1)"
                              value={doc.name || ''}
                              onChange={(e) => updateDeptDoctor(idx, docIdx, 'name', e.target.value)}
                              className="border rounded-lg px-2 py-1.5 text-sm"
                            />
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => {
                                const file = e.target.files[0];
                                if (!file) return;
                                const reader = new FileReader();
                                reader.onloadend = () => updateDeptDoctor(idx, docIdx, 'sign', reader.result);
                                reader.readAsDataURL(file);
                              }}
                              className="border rounded-lg p-1.5 text-xs bg-white"
                            />
                            <input
                              type="text"
                              placeholder="Registration No. (e.g. G-12345)"
                              value={doc.regNo || ''}
                              onChange={(e) => updateDeptDoctor(idx, docIdx, 'regNo', e.target.value)}
                              className="border rounded-lg px-2 py-1.5 text-sm"
                            />

                            <input
                              type="number"
                              placeholder="OPD Consultation Fee ₹"
                              value={doc.opdFee || ''}
                              onChange={(e) => updateDeptDoctor(idx, docIdx, 'opdFee', e.target.value)}
                              className="border rounded-lg px-2 py-1.5 text-sm"
                            />
                            <input
                              type="number"
                              placeholder="Follow-up Fee ₹ (0 = free)"
                              value={doc.followUpFee ?? ''}
                              onChange={(e) => updateDeptDoctor(idx, docIdx, 'followUpFee', e.target.value)}
                              className="border rounded-lg px-2 py-1.5 text-sm"
                            />
                            <input
                              type="number"
                              placeholder="Emergency Fee ₹"
                              value={doc.emergencyFee || ''}
                              onChange={(e) => updateDeptDoctor(idx, docIdx, 'emergencyFee', e.target.value)}
                              className="border rounded-lg px-2 py-1.5 text-sm"
                            />
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-bold text-gray-400 uppercase">Duty Slots (day + time + OPD/Emergency)</span>
                            <button onClick={() => removeDeptDoctor(idx, docIdx)} className="text-red-400 hover:text-red-600 p-1">
                              <Trash2 size={13} />
                            </button>
                          </div>

                          {(doc.dutySlots || []).length === 0 ? (
                            <p className="text-[11px] text-gray-400 italic">
                              Koi slot nathi — aa doctor hammesha on-duty (OPD+Emergency, badha din) ganase.
                            </p>
                          ) : (
                            <div className="space-y-1.5">
                              {doc.dutySlots.map((slot) => (
                                <div key={slot.id} className="grid grid-cols-12 gap-1 items-center bg-gray-50 border rounded-lg p-1.5">
                                  <select
                                    value={slot.day}
                                    onChange={(e) => updateDutySlot(idx, docIdx, slot.id, 'day', e.target.value)}
                                    className="col-span-3 border rounded px-1 py-1 text-[11px]"
                                  >
                                    <option value="All">All Days</option>
                                    {WEEKDAYS.map((d) => (
                                      <option key={d} value={d}>
                                        {d.slice(0, 3)}
                                      </option>
                                    ))}
                                  </select>
                                  <input
                                    type="time"
                                    value={slot.start}
                                    onChange={(e) => updateDutySlot(idx, docIdx, slot.id, 'start', e.target.value)}
                                    className="col-span-3 border rounded px-1 py-1 text-[11px]"
                                  />
                                  <input
                                    type="time"
                                    value={slot.end}
                                    onChange={(e) => updateDutySlot(idx, docIdx, slot.id, 'end', e.target.value)}
                                    className="col-span-3 border rounded px-1 py-1 text-[11px]"
                                  />
                                  <select
                                    value={slot.type}
                                    onChange={(e) => updateDutySlot(idx, docIdx, slot.id, 'type', e.target.value)}
                                    className="col-span-2 border rounded px-1 py-1 text-[11px]"
                                  >
                                    <option value="OPD">OPD</option>
                                    <option value="Emergency">Emergency</option>
                                    <option value="Both">Both</option>
                                  </select>
                                  <button
                                    onClick={() => removeDutySlot(idx, docIdx, slot.id)}
                                    className="col-span-1 text-red-400 hover:text-red-600 text-center font-bold"
                                  >
                                    ×
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                          <button
                            onClick={() => addDutySlot(idx, docIdx)}
                            className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 flex items-center gap-1"
                          >
                            <Plus size={12} /> Add Duty Slot
                          </button>
                        </div>
                      ))}
                      <button
                        onClick={() => addDeptDoctor(idx)}
                        className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 flex items-center gap-1"
                      >
                        <Plus size={13} /> Add Doctor / Unit for {dept.name}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="border-t pt-4 space-y-3">
          <label className="text-xs font-semibold text-gray-700 uppercase block">Laboratory Setup (Separate / Common / External)</label>
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: 'SEPARATE', label: '1. Separate Labs', desc: 'Path / Biochem / Micro diff' },
              { id: 'COMMON', label: '2. Common Lab', desc: 'small hospital common one lab' },
              { id: 'EXTERNAL', label: '3. External Lab', desc: 'does not have in-house lab' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => updateHospitalInfo('labMode', m.id)}
                className={`p-2.5 rounded-lg border text-left ${
                  (hospitalInfo.labMode || 'SEPARATE') === m.id
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-gray-700 border-gray-300'
                }`}
              >
                <div className="text-xs font-bold">{m.label}</div>
                <div
                  className={`text-[10px] mt-0.5 ${(hospitalInfo.labMode || 'SEPARATE') === m.id ? 'text-indigo-100' : 'text-gray-400'}`}
                >
                  {m.desc}
                </div>
              </button>
            ))}
          </div>

          {hospitalInfo.labMode === 'EXTERNAL' && (
            <div className="grid grid-cols-2 gap-2 p-3 bg-amber-50 border border-amber-200 rounded-lg">
              <input
                type="text"
                placeholder="બહારની લેબનું નામ (e.g. Metropolis)"
                value={hospitalInfo.externalLabName || ''}
                onChange={(e) => updateHospitalInfo('externalLabName', e.target.value)}
                className="border rounded-lg px-3 py-2 text-sm bg-white"
              />
              <input
                type="text"
                placeholder="બહારની લેબનો મોબાઈલ નંબર"
                value={hospitalInfo.externalLabPhone || ''}
                onChange={(e) => updateHospitalInfo('externalLabPhone', e.target.value)}
                className="border rounded-lg px-3 py-2 text-sm bg-white"
              />
            </div>
          )}

          {hospitalInfo.labMode === 'EXTERNAL' && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg space-y-2">
              <p className="text-xs font-bold text-amber-800 uppercase">
                External Labs (EXTERNAL LAB SELECTED BY BILLING COUNTER AS PER PT CHOICE)
              </p>
              {(hospitalInfo.externalLabs || []).map((l) => (
                <div key={l.id} className="grid grid-cols-12 gap-1.5 items-center">
                  <input
                    type="text"
                    placeholder="Lab name"
                    value={l.name || ''}
                    onChange={(e) => updateExternalLab(l.id, 'name', e.target.value)}
                    className="col-span-4 border rounded-lg px-2 py-1.5 text-sm bg-white"
                  />
                  <input
                    type="text"
                    placeholder="Mobile"
                    value={l.phone || ''}
                    onChange={(e) => updateExternalLab(l.id, 'phone', e.target.value)}
                    className="col-span-3 border rounded-lg px-2 py-1.5 text-sm bg-white"
                  />
                  <select
                    value={l.category || 'All'}
                    onChange={(e) => updateExternalLab(l.id, 'category', e.target.value)}
                    className="col-span-4 border rounded-lg px-1 py-1.5 text-sm bg-white"
                  >
                    {[
                      'All',
                      'Common Lab',
                      'Radiology',
                      'Pathology',
                      'Microbiology',
                      'Biochemistry',
                      'Blood Bank',
                      'Blood Bank',
                      'Other',
                    ].map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => removeExternalLab(l.id)}
                    className="col-span-1 text-red-400 hover:text-red-600 flex justify-center"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={addExternalLab}
                className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 flex items-center gap-1"
              >
                <Plus size={12} /> Add External Lab
              </button>
            </div>
          )}

          <label className="text-xs font-semibold text-gray-700 uppercase block pt-2">Laboratories</label>
          {(hospitalInfo.labs || []).length === 0 ? (
            <p className="text-sm text-gray-400 italic mb-2">No labs added yet.</p>
          ) : (
            <div className="space-y-3 mb-3 max-h-80 overflow-y-auto pr-1">
              {(hospitalInfo.labs || []).map((l) => {
                return (
                  <div key={l.name} className="border rounded-lg p-3 bg-gray-50">
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-sm font-semibold text-gray-800">
                        {l.name} <span className="text-[10px] text-gray-400 font-normal">({l.category || 'All'})</span>
                      </p>
                      <button onClick={() => removeLab(l.name)} className="text-red-400 hover:text-red-600">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <div className="flex gap-2">
            <input
              type="text"
              placeholder="Lab name (e.g., Pathology Lab)"
              value={newLabName}
              onChange={(e) => setNewLabName(e.target.value)}
              className="flex-1 border rounded-lg px-3 py-2 text-sm"
            />
            <select
              value={newLabCategory}
              onChange={(e) => setNewLabCategory(e.target.value)}
              className="border rounded-lg px-2 py-2 text-sm bg-white"
            >
              {['All', 'Common Lab', 'Radiology', 'Pathology', 'Microbiology', 'Biochemistry', 'Blood Bank', 'Other'].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <button onClick={addLab} className="bg-gray-800 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-gray-900">
              + Add Lab
            </button>
          </div>
        </div>

        <div className="border-t pt-4">
          <StaffPinManager
            token={currentRole?.token}
            facilityId={currentRole?.hospitalId}
            options={{
              doctors: (hospitalInfo.departments || [])
                .flatMap((d) => (d.doctors || []).map((x) => x.name))
                .filter((n, i, arr) => n && arr.indexOf(n) === i),
              departments: activeDepartmentNames,
              wards: (hospitalInfo.wards || []).map((w) => w.name),
              labs: (hospitalInfo.labs || []).map((l) => l.name),
            }}
          />
        </div>

        <p className="text-xs text-gray-400">This information appears on all printed prescriptions and bills.</p>

        <button
          onClick={() => saveHospitalSettings(false)}
          className="w-full bg-indigo-600 text-white py-2.5 rounded-lg font-semibold hover:bg-indigo-700"
        >
          Save Settings
        </button>
      </div>
    </div>
  );
}
