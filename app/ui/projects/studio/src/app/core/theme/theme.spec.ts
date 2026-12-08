import { TestBed } from '@angular/core/testing';
import { DsThemeService, themeOf } from './theme';

// 30-Nov-2026 UX fix 19: the colour theme is a saved preference on <html data-theme>; light is the default.
describe('colour theme', () => {
  it('reads a saved theme, light for anything unknown', () => {
    expect(themeOf('dark')).toBe('dark');
    expect(themeOf('system')).toBe('system');
    expect(themeOf('purple')).toBe('light');
    expect(themeOf(null)).toBe('light');
  });

  it('applies and saves the choice', () => {
    let saved: string | null = null;
    const svc = TestBed.inject(DsThemeService);
    svc.useStorage({ get: () => saved, set: (v) => (saved = v) });
    expect(document.documentElement.dataset['theme']).toBe('light');
    svc.setTheme('dark', false);
    expect(saved).toBe('dark');
    expect(svc.theme()).toBe('dark');
    expect(document.documentElement.dataset['theme']).toBe('dark');
    svc.setTheme('light', false);
  });
});
