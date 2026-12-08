// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, act, fireEvent, cleanup } from '@testing-library/react';
import { ToastProvider, useToast } from '..';
import { showToast } from '../../shared/ui/toast';

afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('ToastProvider', () => {
  it('shows a toast from the global showToast(), auto-dismisses after 4s', () => {
    vi.useFakeTimers();
    render(<ToastProvider><div>app</div></ToastProvider>);
    act(() => showToast('Saved'));
    expect(screen.getByRole('status').textContent).toBe('Saved');
    act(() => vi.advanceTimersByTime(3999));
    expect(screen.queryByRole('status')).toBeTruthy();
    act(() => vi.advanceTimersByTime(2));
    expect(screen.queryByRole('status')).toBeNull();
  });
  it('replaces the message and restarts the timer; click dismisses', () => {
    vi.useFakeTimers();
    render(<ToastProvider><div /></ToastProvider>);
    act(() => showToast('one'));
    act(() => vi.advanceTimersByTime(3000));
    act(() => showToast('two'));
    act(() => vi.advanceTimersByTime(3000));
    expect(screen.getByRole('status').textContent).toBe('two');
    fireEvent.click(screen.getByRole('status'));
    expect(screen.queryByRole('status')).toBeNull();
  });
  it('useToast returns a working showToast', () => {
    function Btn() { const toast = useToast(); return <button onClick={() => toast(42)}>go</button>; }
    render(<ToastProvider><Btn /></ToastProvider>);
    fireEvent.click(screen.getByText('go'));
    expect(screen.getByRole('status').textContent).toBe('42');
  });
});
