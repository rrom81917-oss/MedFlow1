// app/layout/SidebarItem.jsx
// Hoisted out of MedFlowApp (it used to be re-created on every render, remounting the buttons).
// Pure presentational: all state comes in through props.
export function SidebarItem({ icon: Icon, label, id, step, activeTab, collapsed, onSelect, badge = null }) {
  return (
      <button onClick={() => onSelect(id)} title={label}
              className={`w-full flex items-center ${collapsed ? 'justify-center px-0 py-3' : 'px-4 py-3'} text-sm font-medium transition-colors ${activeTab === id ? 'bg-blue-600 text-white' : 'text-gray-300 hover:bg-slate-700 hover:text-white'}`}>
        {!collapsed && (
            <div
                className={`w-6 h-6 rounded flex items-center justify-center mr-3 text-xs ${activeTab === id ? 'bg-blue-500' : 'bg-slate-700'}`}>{step}</div>
        )}
        <Icon size={16} className={collapsed ? '' : 'mr-2'}/>
        {!collapsed && label}
        {!collapsed && badge}
      </button>
  );
}
