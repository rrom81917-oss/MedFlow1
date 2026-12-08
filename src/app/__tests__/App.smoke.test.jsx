// @vitest-environment jsdom
// Smoke: the whole refactored app mounts (logged out) without runtime errors and the toast layer works.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, act, cleanup } from '@testing-library/react';

vi.mock('../../lib/supabaseClient', () => ({ supabase: { from: () => ({}), channel: () => ({}), auth: {} } }));
vi.mock('../../lib/bridgeApi', () => ({ bridgeFetch: vi.fn() }));
vi.mock('html2pdf.js', () => ({ default: () => ({}) }));
for (const c of ['AbhaRegistrationWidget', 'TechoAlertBanner', 'SyncStatusIndicator']) {
  vi.doMock(`../../components/${c}`, () => ({ default: () => null }));
}
vi.mock('../../components/GmsclStockBadge', () => ({ default: () => null, GmsclAlertPanel: () => null }));

import App from '../../App';
import { showToast } from '../../shared/ui/toast';

afterEach(() => { cleanup(); localStorage.clear(); });

describe('App smoke', () => {
  it('mounts logged-out and shows a toast on the login screen', () => {
    const { container } = render(<App />);
    expect(container.textContent.length).toBeGreaterThan(0);
    act(() => showToast('hello'));
    expect(screen.getByRole('status').textContent).toBe('hello');
  });
});
