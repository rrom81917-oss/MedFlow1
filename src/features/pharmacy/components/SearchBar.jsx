// features/pharmacy/components/SearchBar.jsx
import { Search } from 'lucide-react';

export function SearchBar({ value, onChange, placeholder }) {
  return (
    <div className="bg-white p-3 rounded-xl border shadow-sm flex items-center gap-2">
      <Search size={16} className="text-gray-400 shrink-0" />
      <input type="text" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="w-full outline-none text-sm" />
    </div>
  );
}
