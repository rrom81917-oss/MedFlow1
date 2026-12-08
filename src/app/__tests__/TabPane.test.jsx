// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { useState } from 'react';
import { TabPane } from '../layout/TabPane';

afterEach(cleanup);
const Draft = () => { const [v, setV] = useState(''); return <input aria-label="draft" value={v} onChange={(e) => setV(e.target.value)} />; };

describe('TabPane', () => {
  it('does not mount an unvisited tab', () => {
    render(<TabPane id="lab" activeTab="doctor"><Draft /></TabPane>);
    expect(screen.queryByLabelText('draft')).toBeNull();
  });
  it('mounts on first visit with a layout-neutral wrapper (display: contents)', () => {
    render(<TabPane id="lab" activeTab="lab"><Draft /></TabPane>);
    expect(screen.getByLabelText('draft').parentElement.style.display).toBe('contents');
  });
  it('keeps the page (and its typed-in state) alive but hidden when you switch away and back', () => {
    const { rerender } = render(<TabPane id="lab" activeTab="lab"><Draft /></TabPane>);
    fireEvent.change(screen.getByLabelText('draft'), { target: { value: 'half typed' } });
    rerender(<TabPane id="lab" activeTab="doctor"><Draft /></TabPane>);
    const hidden = screen.getByLabelText('draft', { hidden: true });
    expect(hidden.parentElement.style.display).toBe('none');
    rerender(<TabPane id="lab" activeTab="lab"><Draft /></TabPane>);
    expect(screen.getByLabelText('draft').value).toBe('half typed');
  });
  it('opening the tab later (after other tabs) mounts it then', () => {
    const { rerender } = render(<TabPane id="lab" activeTab="doctor"><Draft /></TabPane>);
    rerender(<TabPane id="lab" activeTab="lab"><Draft /></TabPane>);
    expect(screen.getByLabelText('draft')).toBeTruthy();
  });
});
