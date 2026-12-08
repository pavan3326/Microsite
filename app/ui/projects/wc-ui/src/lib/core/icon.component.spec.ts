import '@angular/compiler';
import { Component, signal } from '@angular/core';
import { TestBed, getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { LucideCircleCheck, LucideStar } from '@lucide/angular';
import { WcIcon, wcIconNodes } from './icon.component';

// Standalone runs (plain Vitest) need the test platform; under `ng test` it already exists.
try {
  getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
} catch {
  /* already initialised by the Angular unit-test builder */
}

@Component({
  imports: [WcIcon],
  template: `<wc-icon [icon]="icon()" size="sm" [filled]="filled()" [label]="label()" />`,
})
class Host {
  icon = signal<typeof LucideCircleCheck | typeof LucideStar>(LucideCircleCheck);
  filled = signal(false);
  label = signal('');
}

describe('WcIcon (CR-B01: renders icon node data, no dynamic registry)', () => {
  it('reads node data from an icon class', () => {
    expect(wcIconNodes(LucideCircleCheck).length).toBeGreaterThan(0);
    expect(wcIconNodes(LucideCircleCheck.icon)).toEqual(LucideCircleCheck.icon.node);
  });

  it('renders an aria-hidden SVG at the Symphony size and stroke', () => {
    const f = TestBed.createComponent(Host);
    f.detectChanges();
    const host = f.nativeElement.querySelector('wc-icon') as HTMLElement;
    const svg = host.querySelector('svg')!;
    expect(host.getAttribute('aria-hidden')).toBe('true');
    expect(host.style.getPropertyValue('--wc-icon-box')).toBe('20px');
    expect(svg.getAttribute('stroke-width')).toBe('1.5');
    expect(svg.getAttribute('fill')).toBe('none');
    expect(svg.children.length).toBe(LucideCircleCheck.icon.node.length);
  });

  it('swaps icons, fills and labels without leaving stale SVGs', () => {
    const f = TestBed.createComponent(Host);
    f.detectChanges();
    f.componentInstance.icon.set(LucideStar);
    f.componentInstance.filled.set(true);
    f.componentInstance.label.set('Favourite');
    f.detectChanges();
    const host = f.nativeElement.querySelector('wc-icon') as HTMLElement;
    expect(host.querySelectorAll('svg').length).toBe(1);
    expect(host.querySelector('svg')!.getAttribute('fill')).toBe('currentColor');
    expect(host.getAttribute('role')).toBe('img');
    expect(host.getAttribute('aria-label')).toBe('Favourite');
  });
});
