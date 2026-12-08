// features/doctor/components/ReferralsBox.jsx
// The existing "Referrals / Consults" box, unchanged (same header, toggle, ReferralForm and ReferralList);
// it only moved out of the old left sidebar. The consultation window shows it next to the Diagnosis step.
import { useConsultation } from '../state/ConsultationProvider';
import { ReferralForm } from '../steps/ReferralForm';
import { ReferralList } from '../steps/ReferralList';

export function ReferralsBox() {
  const { setShowReferralForm, showReferralForm } = useConsultation();
  return (
    <div className="bg-white rounded-xl border shadow-sm p-4 flex-shrink-0 space-y-3" data-testid="referrals-box">
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-bold text-gray-500 uppercase tracking-wider">Referrals / Consults</h4>
        <button onClick={() => setShowReferralForm((prev) => !prev)} className="text-xs font-semibold text-indigo-600 hover:text-indigo-800">
          {showReferralForm ? 'Cancel' : '+ Refer to Dept'}
        </button>
      </div>

      <ReferralForm />

      <ReferralList />
    </div>
  );
}
