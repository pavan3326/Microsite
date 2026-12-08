import { Component, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { WcSessionService } from '../session/session.service';
import { WcSessionState } from '../session/session.models';
import { WcCanDirective } from './can.directive';
import { requireCapability } from './capability.guard';
import { WcEntitlementService } from './entitlement.service';

function session(capabilities: string[]): WcSessionState {
  return {
    user: { id: 'U1', name: 'Meera Iyer', firstName: 'Meera', initials: 'MI', officeId: 'O', officeName: 'Mumbai' },
    roles: ['Adviser', 'Paraplanner'],
    activeRole: 'Adviser',
    capabilities,
    businessDate: '2026-09-29',
    valuationAsAt: '2026-09-26',
    adviserScope: ['U1'],
  };
}

@Component({
  selector: 'wc-spec-can-host',
  imports: [WcCanDirective],
  template: `
    <button *wcCan="'create.lead'" id="lead">New lead</button>
    <button *wcCan="'records.edit'; else note" id="edit">Edit</button>
    <ng-template #note let-reason><p id="note">{{ reason }}</p></ng-template>
  `,
})
class Host {}

@Component({ selector: 'wc-spec-blank', template: '' })
class Blank {}

describe('entitlement', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([
          { path: 'no-access', component: Blank },
          { path: 'supervision', component: Blank, canActivate: [requireCapability('adviceWork.supervision')] },
        ]),
      ],
    }),
  );

  it('checks capabilities from the session and explains denials', () => {
    TestBed.inject(WcSessionService).set(session(['area.today']));
    const e = TestBed.inject(WcEntitlementService);
    expect(e.can('area.today')).toBe(true);
    expect(e.check('adviceWork.supervision')).toEqual({ allowed: false, reason: 'Supervision is available to supervisors.' });
  });

  it('*wcCan hides denied content and renders the else note with the reason', async () => {
    const s = TestBed.inject(WcSessionService);
    s.set(session(['create.lead']));
    const f = TestBed.createComponent(Host);
    await f.whenStable();
    const el: HTMLElement = f.nativeElement;
    expect(el.querySelector('#lead')).not.toBeNull();
    expect(el.querySelector('#edit')).toBeNull();
    expect(el.querySelector('#note')?.textContent).toContain('read only');

    s.set(session(['records.edit']));
    await f.whenStable();
    expect(el.querySelector('#lead')).toBeNull();
    expect(el.querySelector('#edit')).not.toBeNull();
  });

  it('the route guard redirects to /no-access with the requested URL', async () => {
    TestBed.inject(WcSessionService).set(session([]));
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/supervision');
    expect(router.url).toBe('/no-access?from=%2Fsupervision');
  });
});
