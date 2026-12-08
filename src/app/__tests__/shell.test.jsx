// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { SidebarItem } from '../layout/SidebarItem';

afterEach(cleanup);
const Icon = (p) => <svg data-testid="icon" {...p} />;

describe('SidebarItem', () => {
  it('shows step + label when expanded, highlights active, calls onSelect(id)', () => {
    const onSelect = vi.fn();
    render(<SidebarItem icon={Icon} label="Reception" id="reception" step="1" activeTab="reception" collapsed={false} onSelect={onSelect} />);
    const btn = screen.getByRole('button', { name: /Reception/ });
    expect(btn.className).toContain('bg-blue-600');
    expect(screen.getByText('1')).toBeTruthy();
    fireEvent.click(btn);
    expect(onSelect).toHaveBeenCalledWith('reception');
  });
  it('collapsed hides step + label but keeps the title tooltip', () => {
    render(<SidebarItem icon={Icon} label="Lab" id="lab" step="4" activeTab="doctor" collapsed onSelect={() => {}} />);
    expect(screen.queryByText('4')).toBeNull();
    expect(screen.queryByText('Lab')).toBeNull();
    expect(screen.getByTitle('Lab').className).not.toContain('bg-blue-600');
  });
});
