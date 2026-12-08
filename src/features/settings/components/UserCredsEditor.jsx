// features/settings/components/UserCredsEditor.jsx
// Moved from App.jsx (refactor Phase 5).
import { Trash2, Plus } from 'lucide-react';

export function UserCredsEditor({ users = [], onChange }) {
  const update = (i, field, value) => onChange(users.map((u, idx) => (idx === i ? { ...u, [field]: value } : u)));
  const add = () => onChange([...users, { id: Date.now() + Math.random(), name: '', userId: '', passHash: '', draft: '' }]);
  const remove = (i) => onChange(users.filter((_, idx) => idx !== i));
  return (
    <div className="space-y-1.5">
      {users.length === 0 && <p className="text-[11px] text-gray-400 italic">Koi user nathi.</p>}
      {users.map((u, i) => (
        <div key={u.id || i} className="grid grid-cols-12 gap-1.5 items-center">
          <input
            type="text"
            placeholder="Name (desk ma dekhase)"
            value={u.name || ''}
            onChange={(e) => update(i, 'name', e.target.value)}
            className="col-span-4 border rounded-lg px-2 py-1.5 text-sm"
          />
          <input
            type="text"
            placeholder="User ID"
            value={u.userId || ''}
            onChange={(e) => update(i, 'userId', e.target.value)}
            className="col-span-3 border rounded-lg px-2 py-1.5 text-sm"
          />
          <input
            type="text"
            placeholder={u.passHash ? 'Set ✓ (navo lakho to badlay)' : 'Password'}
            value={u.draft || ''}
            onChange={(e) => update(i, 'draft', e.target.value)}
            className="col-span-4 border rounded-lg px-2 py-1.5 text-sm"
          />
          <button type="button" onClick={() => remove(i)} className="col-span-1 text-red-400 hover:text-red-600 flex justify-center">
            <Trash2 size={14} />
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={add}
        className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 flex items-center gap-1"
      >
        <Plus size={12} /> Add User
      </button>
    </div>
  );
}
