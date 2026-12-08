// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, act } from '@testing-library/react';

const h = vi.hoisted(() => ({
  fetchSettingsRow: vi.fn(), upsertSettingsRow: vi.fn(),
  listActivePatients: vi.fn(), updatePatient: vi.fn(),
  listInventory: vi.fn(), insertInventoryItem: vi.fn(), updateInventoryItem: vi.fn(),
  bridgeFetch: vi.fn(),
}));
vi.mock('../../../services/supabase/settingsRepo', () => ({ fetchSettingsRow: h.fetchSettingsRow, upsertSettingsRow: h.upsertSettingsRow }));
vi.mock('../../../services/supabase/patientRepo', () => ({
  listActivePatients: h.listActivePatients, subscribeToPatients: vi.fn(() => () => {}), updatePatient: h.updatePatient,
}));
vi.mock('../../../services/supabase/inventoryRepo', () => ({
  listInventory: h.listInventory, subscribeToInventory: vi.fn(() => () => {}),
  insertInventoryItem: h.insertInventoryItem, updateInventoryItem: h.updateInventoryItem,
  insertInventoryRows: vi.fn(), deleteInventoryItem: vi.fn(),
}));
vi.mock('../../../services/supabase/mappers/patientMapper', () => ({ mapDbPatientToUi: (r) => r }));
vi.mock('../../../lib/bridgeApi', () => ({ bridgeFetch: h.bridgeFetch }));
vi.mock('../../../components/GmsclStockBadge', () => ({ default: () => null, GmsclAlertPanel: () => null }));

import { Providers } from '../../../app/Providers';
import { useAuth } from '../../../providers';
import { PharmacyPage } from '..';
import { getPharmacyCounts, guessQty } from '../../../domain/pharmacyQueue';

const patient = (over = {}) => ({
  id: 'p1', dbId: 'db1', uhid: 'CHCD/2026/004001', name: 'Ramesh', age: '40y', gender: 'male', status: 'Pharmacy', department: 'Medicine',
  prescriptions: [{ id: 'm1', name: 'Paracetamol 500mg', dosage: '1-0-1', duration: '5 days' }], ...over,
});
const ipd = (over = {}) => patient({
  id: 'i1', dbId: 'dbi1', name: 'Ward Pt', status: 'IPD', ward: 'Male Ward', bedNo: '12', admittedAt: 1, prescriptions: [],
  ipdDrugRequests: [{ id: 'r1', name: 'Inj Ceftriaxone 1g', drugName: 'Ceftriaxone', status: 'Pending', priority: 'Routine' }], ...over,
});
let auth;
const Probe = () => { auth = useAuth(); return null; };
const mount = async ({ patients = [], inventory = [], pharmacyType = 'GOVT' } = {}) => {
  h.listActivePatients.mockResolvedValue({ data: patients, error: null });
  h.listInventory.mockResolvedValue({ data: inventory });
  h.fetchSettingsRow.mockResolvedValue({ data: { name: 'CHC', role_passwords: { __labConfig: { pharmacyType } } } });
  render(<Providers><Probe /><PharmacyPage /></Providers>);
  act(() => auth.setCurrentRole({ role: 'pharmacy', hospitalId: 'H1', userName: 'Pharm', tabs: ['pharmacy'] }));
  await waitFor(() => expect(h.listInventory).toHaveBeenCalled());
};
const goto = (name) => fireEvent.click(screen.getByRole('tab', { name: new RegExp(name) }));

beforeEach(() => {
  h.updatePatient.mockResolvedValue({ error: null });
  h.updateInventoryItem.mockResolvedValue({ error: null });
  h.upsertSettingsRow.mockResolvedValue({ error: null });
  h.bridgeFetch.mockResolvedValue({});
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('Pharmacy desk', () => {
  it('OPD tab lists the dispense queue and searches by UHID / name / doctor; emergency prescriptions go to Urgent', async () => {
    await mount({ patients: [patient(), patient({ id: 'p2', dbId: 'db2', name: 'Other', uhid: 'U9', status: 'Nursing' }), patient({ id: 'p3', dbId: 'db3', name: 'Trauma', uhid: 'U3', visitType: 'Emergency' })] });
    await screen.findByText('Ramesh');
    expect(screen.queryByText('Other')).toBeNull();
    expect(screen.queryByText('Trauma')).toBeNull();
    fireEvent.change(screen.getByPlaceholderText(/UHID, patient name or doctor/), { target: { value: '004001' } });
    expect(screen.getByText('Ramesh')).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText(/UHID, patient name or doctor/), { target: { value: 'zzz' } });
    expect(screen.queryByText('Ramesh')).toBeNull();
    goto('Urgent');
    expect(await screen.findByText('Trauma')).toBeTruthy();
    expect(screen.getByText(/Dispense Now & Send to MO Review/)).toBeTruthy();
  });

  it('dispense: saves the status first, deducts via the GMSCL bridge, and the patient leaves the queue', async () => {
    await mount({ patients: [patient()], inventory: [{ id: 7, name: 'Paracetamol 500mg', batch_no: 'B9', stock: 100, price: 10, price_per: 10 }] });
    fireEvent.click(await screen.findByText(/Dispense & Send to MO Review/));
    await waitFor(() => expect(h.updatePatient).toHaveBeenCalledWith('db1', { status: 'Review' }));
    await waitFor(() => expect(h.bridgeFetch).toHaveBeenCalledWith('/gmscl/dispense', expect.objectContaining({
      method: 'POST', facilityId: 'H1', body: expect.objectContaining({ medicineId: '7', batchNo: 'B9', patientId: 'db1' }),
    })));
    await waitFor(() => expect(screen.queryByText('Ramesh')).toBeNull());
  });

  it('a failed save rolls the dispense back: patient stays queued and stock is not touched', async () => {
    h.updatePatient.mockResolvedValue({ error: { message: 'offline' } });
    await mount({ patients: [patient()], inventory: [{ id: 7, name: 'Paracetamol 500mg', stock: 100 }] });
    fireEvent.click(await screen.findByText(/Dispense & Send to MO Review/));
    await waitFor(() => expect(h.updatePatient).toHaveBeenCalled());
    expect(await screen.findByText(/Could not save dispense/)).toBeTruthy();
    expect(screen.getByText('Ramesh')).toBeTruthy();
    expect(h.bridgeFetch).not.toHaveBeenCalled();
  });

  it('IPD tab shows ward / bed, marks a routine request Sent and persists it; urgent requests live in Urgent', async () => {
    await mount({ patients: [ipd(), ipd({ id: 'i2', dbId: 'dbi2', name: 'Stat Pt', ward: 'Female Ward', bedNo: '3', ipdDrugRequests: [{ id: 'r2', name: 'Inj Adrenaline', status: 'Pending', priority: 'Urgent' }] })] });
    goto('IPD');
    await screen.findByText('Ward Pt');
    expect(screen.getByText(/Ward: Male Ward • Bed: 12/)).toBeTruthy();
    expect(screen.queryByText('Stat Pt')).toBeNull();
    fireEvent.click(screen.getByText('Mark as Sent'));
    await waitFor(() => expect(h.updatePatient).toHaveBeenCalledTimes(1));
    const [dbId, patch] = h.updatePatient.mock.calls[0];
    expect(dbId).toBe('dbi1');
    expect(patch.ipd_drug_requests[0].status).toBe('Sent');
    goto('Urgent');
    expect(await screen.findByText('Stat Pt')).toBeTruthy();
    expect(screen.getByText('Dispense Now')).toBeTruthy();
  });

  it('Inventory: shows the item count and quick stock +1 is saved (debounced)', async () => {
    await mount({ inventory: [{ id: 1, name: 'Para', stock: 5 }, { id: 2, name: 'Amox', stock: 3 }] });
    goto('Inventory');
    await screen.findByText('(2 items)');
    fireEvent.click(screen.getByLabelText('Increase Para'));
    expect(screen.getByLabelText('Stock of Para').value).toBe('6');
    await waitFor(() => expect(h.updateInventoryItem).toHaveBeenCalledWith(1, { stock: 6 }));
  });

  it('Drug Add: blank name is rejected; a valid drug is inserted for this hospital with its GMSCL code and listed', async () => {
    h.insertInventoryItem.mockResolvedValue({ data: { id: 9, name: 'Cetrizine', stock: 20, batch_no: 'B1' }, error: null });
    await mount();
    goto('Inventory');
    fireEvent.click(await screen.findByText('+ Drug Add'));
    fireEvent.click(screen.getByText('+ Add Medicine'));
    expect(await screen.findByText('Please enter a medicine name.')).toBeTruthy();
    expect(h.insertInventoryItem).not.toHaveBeenCalled();
    fireEvent.change(screen.getByPlaceholderText('Drug name'), { target: { value: 'Cetrizine' } });
    fireEvent.change(screen.getByPlaceholderText('Batch No.'), { target: { value: 'B1' } });
    fireEvent.change(screen.getByPlaceholderText('Available qty'), { target: { value: '20' } });
    fireEvent.change(screen.getByPlaceholderText('Price ₹ (e.g. 40)'), { target: { value: '40' } });
    fireEvent.change(screen.getByPlaceholderText('Per qty (e.g. 10)'), { target: { value: '10' } });
    fireEvent.change(screen.getByPlaceholderText('GMSCL code'), { target: { value: 'G-101' } });
    fireEvent.click(screen.getByText('+ Add Medicine'));
    await waitFor(() => expect(h.insertInventoryItem).toHaveBeenCalledTimes(1));
    expect(h.insertInventoryItem.mock.calls[0][0]).toMatchObject({ hospital_id: 'H1', name: 'Cetrizine', batch_no: 'B1', stock: 20, price: 40, price_per: 10, gmscl_drug_code: 'G-101' });
    await screen.findByText('(1 items)');
    await waitFor(() => expect(screen.queryByPlaceholderText('Drug name')).toBeNull()); // modal closed
  });

  it('Drug Add: a failed insert removes the optimistic row and keeps the form open', async () => {
    h.insertInventoryItem.mockResolvedValue({ data: null, error: { message: 'denied' } });
    await mount();
    goto('Inventory');
    fireEvent.click(await screen.findByText('+ Drug Add'));
    fireEvent.change(screen.getByPlaceholderText('Drug name'), { target: { value: 'Cetrizine' } });
    fireEvent.click(screen.getByText('+ Add Medicine'));
    expect(await screen.findByText(/Could not add medicine: denied/)).toBeTruthy();
    expect(screen.getByText('(0 items)')).toBeTruthy();
    expect(screen.getByPlaceholderText('Drug name').value).toBe('Cetrizine');
  });

  it('Drug Add blocks a duplicate name + batch', async () => {
    await mount({ inventory: [{ id: 1, name: 'Cetrizine', batch_no: 'B1', stock: 5 }] });
    goto('Inventory');
    fireEvent.click(await screen.findByText('+ Drug Add'));
    fireEvent.change(screen.getByPlaceholderText('Drug name'), { target: { value: 'cetrizine' } });
    fireEvent.change(screen.getByPlaceholderText('Batch No.'), { target: { value: 'b1' } });
    fireEvent.click(screen.getByText('+ Add Medicine'));
    expect(await screen.findByText(/already exists/)).toBeTruthy();
    expect(h.insertInventoryItem).not.toHaveBeenCalled();
  });
});

describe('pharmacy helpers', () => {
  it('counts unique pending patients per queue', () => {
    const c = getPharmacyCounts([patient(), ipd(), ipd({ id: 'i2', ipdDrugRequests: [{ id: 'x', status: 'Pending', priority: 'Urgent' }] }), patient({ id: 'e', visitType: 'Emergency' })]);
    expect(c).toMatchObject({ opd: 1, ipd: 1, urgent: 2, pending: 4 });
  });
  it('guesses dispense qty from dosage x duration', () => {
    expect(guessQty({ dosage: '1-0-1', duration: '5 days' })).toBe(10);
    expect(guessQty({ dosage: 'tds', duration: '3 days' })).toBe(9);
  });
});
