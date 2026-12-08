// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

vi.mock('../../../services/ai', () => ({ transcribeToMedicalEnglish: vi.fn() }));
import { VoiceField, ScrollPicker, DepartmentPickerButton } from '..';

afterEach(cleanup);

describe('ScrollPicker', () => {
  it('shows empty text, lists options and reports selection', () => {
    const { rerender } = render(<ScrollPicker title="Ward" options={[]} selected="" onSelect={() => {}} />);
    expect(screen.getByText(/Settings ma haji koi add nathi/)).toBeTruthy();
    const onSelect = vi.fn();
    rerender(<ScrollPicker title="Ward" options={['A', 'B']} selected="A" onSelect={onSelect} />);
    fireEvent.click(screen.getByText('B'));
    expect(onSelect).toHaveBeenCalledWith('B');
  });
});

describe('DepartmentPickerButton', () => {
  it('opens, filters by search, selects and closes', () => {
    const onSelect = vi.fn();
    render(<DepartmentPickerButton selected="" options={['Medicine', 'Surgery', 'Paediatrics']} onSelect={onSelect} />);
    fireEvent.click(screen.getByRole('button', { name: /All/ }));
    fireEvent.change(screen.getByPlaceholderText('Search department...'), { target: { value: 'surg' } });
    expect(screen.queryByText('Medicine')).toBeNull();
    fireEvent.click(screen.getByText('Surgery'));
    expect(onSelect).toHaveBeenCalledWith('Surgery');
    expect(screen.queryByPlaceholderText('Search department...')).toBeNull();
  });
});

describe('VoiceField', () => {
  it('renders an input (and textarea via as=) and forwards onChange', () => {
    const onChange = vi.fn();
    const { container, rerender } = render(<VoiceField value="x" onChange={onChange} placeholder="p" />);
    const input = container.querySelector('input');
    expect(input).toBeTruthy();
    fireEvent.change(input, { target: { value: 'y' } });
    expect(onChange).toHaveBeenCalled();
    rerender(<VoiceField as="textarea" value="x" onChange={onChange} />);
    expect(container.querySelector('textarea')).toBeTruthy();
  });
});
