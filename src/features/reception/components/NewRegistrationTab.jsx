// features/reception/components/NewRegistrationTab.jsx
// "New Regi": manual registration -> patient lands in the Pt list (status Reception).
import { useEffect, useState } from 'react';
import { useReception } from '../state/ReceptionProvider';
import { RegistrationForm } from './RegistrationForm';

export function NewRegistrationTab({ mode, actions, prefill, onPrefillUsed }) {
  const { activeDepartmentNames } = useReception();
  const [form, setForm] = useState(() => actions.emptyForm());

  // Settings load after mount / desk mode switch: refresh the defaults, but only while the form is still untouched.
  useEffect(() => {
    setForm((f) => (f.name || f.age ? f : actions.emptyForm()));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDepartmentNames.join('|'), mode]);

  // ABHA arrival with an incomplete profile is handed over from the Online tab
  useEffect(() => {
    if (!prefill) return;
    setForm({ ...actions.emptyForm(), ...prefill });
    onPrefillUsed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill]);

  const submit = async (f, fee) => {
    const r = await actions.registerNew(f, fee);
    if (r.ok) setForm(actions.emptyForm());
  };

  return (
    <div className="bg-white rounded-xl border shadow-sm p-4 sm:p-6">
      <h3 className="text-base font-bold text-gray-800 mb-4">{mode === 'emergency' ? '🚨 New Emergency Registration' : 'New Registration'}</h3>
      <RegistrationForm
        value={form} onChange={setForm} mode={mode} onSubmit={submit} submitting={actions.submitting}
        submitLabel={mode === 'emergency' ? 'Register Emergency Patient → Pt list' : 'Register Patient → Pt list'}
      />
    </div>
  );
}
