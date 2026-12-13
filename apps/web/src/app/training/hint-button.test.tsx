import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { HintButton } from './hint-button';

function renderHint(available: boolean) {
  const onHint = vi.fn();
  render(<HintButton label="Hint" available={available} onHint={onHint} />);
  return { onHint, button: screen.getByRole('button', { name: 'Hint' }) };
}

describe('the Hint button (R-311)', () => {
  it('is a quiet text button: muted, no border or fill, a 44px target', () => {
    const { button } = renderHint(true);
    expect(button.className).toContain('text-fg-muted');
    expect(button.className).toContain('min-h-touch');
    expect(button.className).not.toMatch(/(^|\s)(bg-|border)/);
  });

  it('shows a lightbulb as decoration beside its label', () => {
    const { button } = renderHint(true);
    const icon = button.querySelector('svg');
    expect(icon?.getAttribute('aria-hidden')).toBe('true');
    expect(button.textContent).toBe('Hint');
  });

  it('asks for a hint when pressed', () => {
    const { button, onHint } = renderHint(true);
    fireEvent.click(button);
    expect(onHint).toHaveBeenCalledTimes(1);
    expect(button.getAttribute('aria-disabled')).toBe('false');
  });

  it('says it is unavailable once used, and stays focusable', () => {
    const { button } = renderHint(false);
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.hasAttribute('disabled')).toBe(false);
  });
});
