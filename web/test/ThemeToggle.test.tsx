import { render, screen, fireEvent, cleanup } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeToggle } from '../src/ThemeToggle';
import { startTheme } from '../src/theme';

const mockDevice = (dark: boolean) => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: dark, addEventListener: vi.fn() }) as unknown as typeof window.matchMedia;
};

describe('ThemeToggle', () => {
  beforeEach(() => { localStorage.clear(); delete document.documentElement.dataset.theme; });
  afterEach(cleanup);

  it('follows the device on Auto', () => {
    mockDevice(true);
    startTheme();
    expect(document.documentElement.dataset.theme).toBe('dark');
    render(<ThemeToggle />);
    expect(screen.getByRole('button', { name: 'Auto' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('switches to Light and remembers it', () => {
    mockDevice(true);
    startTheme();
    render(<ThemeToggle />);
    fireEvent.click(screen.getByRole('button', { name: 'Light' }));
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(localStorage.getItem('tribunal-theme')).toBe('light');
    expect(screen.getByRole('button', { name: 'Light' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('uses a saved Dark choice on a light device, and Auto clears it', () => {
    mockDevice(false);
    localStorage.setItem('tribunal-theme', 'dark');
    startTheme();
    expect(document.documentElement.dataset.theme).toBe('dark');
    render(<ThemeToggle />);
    fireEvent.click(screen.getByRole('button', { name: 'Auto' }));
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(localStorage.getItem('tribunal-theme')).toBeNull();
  });
});
