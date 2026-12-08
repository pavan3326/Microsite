import { Component, effect, inject, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { injectHasQueryParam, injectQueryParam, injectRouteParam } from './route-params';

@Component({ selector: 'wc-spec-params-host', template: '' })
class ParamsHost {
  /** The routed child's own parameter (this host is created outside the outlet, so the route is passed in). */
  readonly id = injectRouteParam('id', inject(Router).routerState.root.firstChild!);
  readonly asAt = injectQueryParam('asAt');
  readonly sorted = injectHasQueryParam('sort');
  /** How often something keyed on `id` and `asAt` (a record's load) would run. */
  loads = 0;
  constructor() {
    effect(() => {
      this.id();
      this.asAt();
      this.loads++;
    });
  }
}

/** 13 Oct 2026 ("the whole screen refreshes when a row is selected"): one parameter, one signal. */
describe('injectQueryParam / injectRouteParam', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection(), provideRouter([{ path: 'r/:id', component: ParamsHost }])] }));

  it('a signal changes only when its own parameter changes: sel, dq and panel never wake what reads asAt', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/r/IA-BGE?asAt=2026-10-05');
    const f = TestBed.createComponent(ParamsHost);
    await f.whenStable();
    const c = f.componentInstance;
    expect([c.id(), c.asAt(), c.sorted(), c.loads]).toEqual(['IA-BGE', '2026-10-05', false, 1]);
    for (const url of ['/r/IA-BGE?asAt=2026-10-05&sel=INFY', '/r/IA-BGE?asAt=2026-10-05&sel=TCS&dq=ka', '/r/IA-BGE?asAt=2026-10-05&panel=help&sort=name']) {
      await router.navigateByUrl(url);
      await f.whenStable();
    }
    expect(c.loads).toBe(1);
    expect(c.sorted()).toBe(true);
    await router.navigateByUrl('/r/IA-BGE?asAt=2026-10-01&sel=TCS');
    await f.whenStable();
    expect([c.asAt(), c.loads]).toEqual(['2026-10-01', 2]);
  });
});
