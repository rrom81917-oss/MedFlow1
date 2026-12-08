// shared/ui/DepartmentPickerButton.jsx
// Extracted verbatim from App.jsx (refactor Phase 3).

import { useState } from 'react';
import { ChevronRight } from 'lucide-react';

export function DepartmentPickerButton({ selected, options, onSelect, placeholder = 'All' }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  return (
      <div className="relative inline-block">
        <button type="button" onClick={() => setOpen(o => !o)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold border bg-white text-gray-700 border-gray-300 hover:border-indigo-400 flex items-center gap-1">
          {selected || placeholder} <ChevronRight size={12} className={`transition-transform ${open ? 'rotate-90' : ''}`} />
        </button>
        {open && (
            <div className="absolute z-30 mt-1 w-64 bg-white border rounded-xl shadow-lg p-2">
              <input autoFocus value={q} onChange={e => setQ(e.target.value)}
                     placeholder="Search department..." className="w-full border rounded-lg px-2 py-1.5 text-sm mb-2" />
              <div className="max-h-56 overflow-y-auto space-y-1">
                <button onClick={() => { onSelect('All'); setOpen(false); setQ(''); }}
                        className="w-full text-left px-2 py-1.5 rounded-lg text-sm hover:bg-indigo-50">All</button>
                {options.filter(d => d.toLowerCase().includes(q.trim().toLowerCase())).map(d => (
                    <button key={d} onClick={() => { onSelect(d); setOpen(false); setQ(''); }}
                            className={`w-full text-left px-2 py-1.5 rounded-lg text-sm hover:bg-indigo-50 ${selected === d ? 'bg-indigo-100 font-semibold text-indigo-700' : ''}`}>
                      {d}
                    </button>
                ))}
              </div>
            </div>
        )}
      </div>
  );
}
