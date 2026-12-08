// shared/ui/CredentialSlip.jsx - one-time credential slip (Temporary User ID + 6-digit PIN) with one-click Copy / Share.
import { useState } from 'react';
import { buildWhatsappLink } from '../utils/whatsapp';

export const buildCredentialText = ({ facilityName, hospitalCode, userId, pin, roleLabel }) =>
  [
    'MedFlow AI - Login Credentials',
    facilityName ? `Facility: ${facilityName}` : null,
    `Hospital ID: ${hospitalCode || '-'}`,
    roleLabel ? `Role: ${roleLabel}` : null,
    `Temporary User ID: ${userId}`,
    `Temporary PIN: ${pin}`,
    '',
    'First login: open MedFlow AI > enter Hospital ID > Continue > "First-Time User? Set Your Password" >',
    'enter the Temporary User ID + PIN, then choose your permanent User ID and password.',
  ]
    .filter((x) => x !== null)
    .join('\n');

export function CredentialSlip({ title = 'Credentials ready', slip, onClose }) {
  const [copied, setCopied] = useState(false);
  const text = buildCredentialText(slip);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Copy:', text);
    }
  };
  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: 'MedFlow AI credentials', text });
        return;
      } catch (e) {
        if (e?.name === 'AbortError') return;
      }
    }
    window.open(buildWhatsappLink('', text), '_blank', 'noopener');
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[70] p-4">
      <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-3">
        <h3 className="text-lg font-bold text-green-700">✓ {title}</h3>
        <pre className="bg-gray-50 border rounded-lg p-3 text-sm whitespace-pre-wrap">{text}</pre>
        <p className="text-[11px] text-red-600 font-semibold">Copy or share this PIN now. It is not shown again (use "Reset PIN" to get a new one).</p>
        <div className="flex gap-2">
          <button type="button" onClick={copy} className="flex-1 bg-indigo-600 text-white rounded-lg py-2.5 text-sm font-bold">
            {copied ? '✓ Copied' : 'Copy'}
          </button>
          <button type="button" onClick={share} className="flex-1 bg-green-600 text-white rounded-lg py-2.5 text-sm font-bold">Share</button>
          <button type="button" onClick={onClose} className="flex-1 border rounded-lg py-2.5 text-sm font-semibold text-gray-600">Close</button>
        </div>
      </div>
    </div>
  );
}
