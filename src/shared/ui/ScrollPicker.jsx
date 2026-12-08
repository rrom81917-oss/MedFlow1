// shared/ui/ScrollPicker.jsx
// Extracted verbatim from App.jsx (refactor Phase 3).

import { Check } from 'lucide-react';

export function ScrollPicker({ title, options, selected, onSelect, emptyText = 'Settings ma haji koi add nathi.' }) {
  return (
      <div className="border-t pt-3">
        <p className="text-xs font-semibold text-gray-500 uppercase mb-2">{title}</p>
        {options.length === 0 ? (
            <p className="text-xs text-gray-400 italic">{emptyText}</p>
        ) : (
            <div className="max-h-36 overflow-y-auto border rounded-lg divide-y">
              {options.map(o => (
                  <button key={o} type="button" onClick={() => onSelect(o)}
                          className={`w-full flex items-center gap-2 px-3 py-2 text-left text-sm hover:bg-indigo-50 ${selected === o ? 'bg-indigo-50 font-semibold text-indigo-700' : 'text-gray-700'}`}>
                    <span className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${selected === o ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-gray-300'}`}>
                      {selected === o && <Check size={12}/>}
                    </span>
                    {o}
                  </button>
              ))}
            </div>
        )}
      </div>
  );
}
