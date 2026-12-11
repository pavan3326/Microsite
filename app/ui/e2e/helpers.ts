import fs from 'node:fs';
import path from 'node:path';
import { expect, type Page } from '@playwright/test';

export const STUDIO_URL = (process.env['STUDIO_URL'] ?? 'http://127.0.0.1:5000').replace(/\/$/, '');
export const ROOM_URL = (process.env['ROOM_URL'] ?? 'http://127.0.0.1:4200').replace(/\/$/, '');

const CONSOLE_ROUTES: Readonly<Record<string, string>> = {
  C02: '/sales',
  C03: '/deal-studio',
  C04: '/presales',
  C05: '/deal-desk',
  C06: '/leadership',
  C07: '/sandbox',
  C08: '/knowledge',
  C09: '/enablement',
  C10: '/partner',
  C11: '/admin',
};

const DR_AREA_ROUTES: Readonly<Record<string, string>> = {
  'DR-ROOM-01': '/home',
  'DR-ROOM-02': '/home/dr-room-02',
  'DR-ROOM-03': '/home/dr-room-03',
  'DR-ROOM-04': '/fit/dr-room-04',
  'DR-ROOM-05': '/fit/dr-room-05',
  'DR-ROOM-06': '/fit/dr-room-06',
  'DR-ROOM-07': '/technical/dr-room-07',
  'DR-ROOM-08': '/technical/dr-room-08',
  'DR-ROOM-09': '/conversation/dr-room-09',
  'DR-ROOM-10': '/conversation/dr-room-10',
  'DR-ROOM-11': '/proposal/dr-room-11',
  'DR-ROOM-12': '/technical/dr-room-12',
  'DR-ROOM-13': '/technical/dr-room-13',
};

export interface StudioScreenEntry {
  readonly screenId: string;
  readonly console: string;
  readonly title: string;
  readonly route: string;
  readonly personas: readonly string[];
}

export interface RoomScreenEntry {
  readonly screenId: string;
  readonly route: string;
  readonly inviteToken: string;
  readonly persona: string;
}

/** Reads all 69 Deal Studio screens directly from policy.generated.ts so the suite never drifts. */
export function loadStudioScreens(): StudioScreenEntry[] {
  const file = path.resolve(__dirname, '../projects/studio/src/app/policy/policy.generated.ts');
  const src = fs.readFileSync(file, 'utf8');
  const match = src.match(/export const DS_SCREENS[^=]*=\s*(\[[\s\S]*?\n\]);/);
  if (!match) throw new Error('Could not parse DS_SCREENS from policy.generated.ts');
  const raw = JSON.parse(match[1]) as Array<{
    screenId: string;
    console: string;
    title: string;
    personas: Record<string, unknown>;
  }>;
  return raw
    .filter((s) => s.console !== 'C01' && s.console !== 'C00')
    .map((s) => {
      const base = CONSOLE_ROUTES[s.console] ?? '';
      return {
        screenId: s.screenId,
        console: s.console,
        title: s.title,
        route: `${base}/${s.screenId.toLowerCase()}`,
        personas: Object.keys(s.personas),
      };
    });
}

/** Greedy minimal persona-to-screens plan covering all 69 Deal Studio screens. */
export function buildStudioCoveragePlan(): Array<{ persona: string; screens: StudioScreenEntry[] }> {
  const screens = loadStudioScreens();
  const uncovered = new Set(screens.map((s) => s.screenId));
  const plan: Array<{ persona: string; screens: StudioScreenEntry[] }> = [];

  while (uncovered.size > 0) {
    const counts = new Map<string, number>();
    for (const s of screens) {
      if (!uncovered.has(s.screenId)) continue;
      for (const p of s.personas) counts.set(p, (counts.get(p) ?? 0) + 1);
    }
    const [bestPersona] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0] ?? [];
    if (!bestPersona) break;
    const assigned = screens.filter((s) => uncovered.has(s.screenId) && s.personas.includes(bestPersona));
    for (const s of assigned) uncovered.delete(s.screenId);
    plan.push({ persona: bestPersona, screens: assigned });
  }
  return plan;
}

/** All 13 Deal Room screens grouped by the two live demo invite tokens that cover them all. */
export function buildRoomCoveragePlan(): Array<{ persona: string; inviteToken: string; screens: RoomScreenEntry[] }> {
  const pbeScreens = ['DR-ROOM-01', 'DR-ROOM-02', 'DR-ROOM-03', 'DR-ROOM-04', 'DR-ROOM-05', 'DR-ROOM-06', 'DR-ROOM-09', 'DR-ROOM-10', 'DR-ROOM-12', 'DR-ROOM-13'];
  const pitScreens = ['DR-ROOM-07', 'DR-ROOM-08', 'DR-ROOM-11'];
  return [
    {
      persona: 'PBE',
      inviteToken: 'demo-invite-harriet',
      screens: pbeScreens.map((screenId) => ({ screenId, route: DR_AREA_ROUTES[screenId], inviteToken: 'demo-invite-harriet', persona: 'PBE' })),
    },
    {
      persona: 'PIT',
      inviteToken: 'demo-invite-priyanka',
      screens: pitScreens.map((screenId) => ({ screenId, route: DR_AREA_ROUTES[screenId], inviteToken: 'demo-invite-priyanka', persona: 'PIT' })),
    },
  ];
}

export interface PageErrorTracker {
  readonly pageErrors: string[];
  readonly serverErrors: string[];
  reset(): void;
}

export function attachErrorTracker(page: Page): PageErrorTracker {
  const pageErrors: string[] = [];
  const serverErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('response', (res) => {
    if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`);
  });
  return {
    pageErrors,
    serverErrors,
    reset() {
      pageErrors.length = 0;
      serverErrors.length = 0;
    },
  };
}

/** Waits for Angular content and skeletons to settle, then verifies the screen rendered without errors. */
export async function waitForScreenReady(page: Page, expectedId: string): Promise<void> {
  await page.waitForLoadState('domcontentloaded');
  await page.locator('main, [role="main"], .wc-shell__main, ds-login, dr-login').first().waitFor({ state: 'visible', timeout: 15_000 });
  // Wait for any loading skeletons to clear (best-effort up to 8s)
  const skeleton = page.locator('wc-skeleton');
  if (await skeleton.count()) {
    await skeleton.first().waitFor({ state: 'hidden', timeout: 8_000 }).catch(() => undefined);
  }
  await page.waitForTimeout(150);

  const url = page.url();
  expect(url, `${expectedId} redirected to /no-access`).not.toContain('/no-access');
  expect(url, `${expectedId} redirected to /login`).not.toContain('/login');

  const placeholderCount = await page.locator('ds-screen-placeholder, dr-screen-placeholder').count();
  expect(placeholderCount, `${expectedId} rendered a placeholder instead of a built screen`).toBe(0);

  const errorStateCount = await page.locator('wc-state[variant="error"]').count();
  expect(errorStateCount, `${expectedId} rendered an error state`).toBe(0);

  const bodyText = (await page.locator('body').innerText()).trim();
  expect(bodyText.length, `${expectedId} rendered empty page body`).toBeGreaterThan(20);
}

export interface LayoutIssue {
  readonly kind: 'overflow' | 'clipped-control';
  readonly detail: string;
}

/** Checks that the viewport has no horizontal overflow and no visible interactive controls clipped past the viewport edge. */
export async function checkLayoutIntegrity(page: Page): Promise<LayoutIssue[]> {
  return page.evaluate(() => {
    const issues: Array<{ kind: 'overflow' | 'clipped-control'; detail: string }> = [];
    const vw = window.innerWidth;
    const docOverflow = document.documentElement.scrollWidth - vw;
    if (docOverflow > 2) {
      // Identify widest offending elements for actionable diagnostics
      const offenders: string[] = [];
      for (const el of Array.from(document.querySelectorAll<HTMLElement>('body *'))) {
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        const style = window.getComputedStyle(el);
        if (style.visibility === 'hidden' || style.display === 'none') continue;
        if (rect.right > vw + 2) {
          // Skip elements intentionally inside a horizontal scroll container
          let scrolledParent = false;
          let p = el.parentElement;
          while (p && p !== document.body) {
            const ps = window.getComputedStyle(p);
            if ((ps.overflowX === 'auto' || ps.overflowX === 'scroll') && p.getBoundingClientRect().right <= vw + 2) {
              scrolledParent = true;
              break;
            }
            p = p.parentElement;
          }
          if (!scrolledParent) {
            offenders.push(`${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''}(right=${Math.round(rect.right)})`);
            if (offenders.length >= 5) break;
          }
        }
      }
      issues.push({
        kind: 'overflow',
        detail: `document scrollWidth ${document.documentElement.scrollWidth}px > viewport ${vw}px (offenders: ${offenders.join(', ') || 'root'})`,
      });
    }

    const controls = Array.from(document.querySelectorAll<HTMLElement>('button, a[href], input:not([type="hidden"]), select, textarea'));
    for (const el of controls) {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) continue;
      // Ignore off-screen skip links or collapsed nav drawers translated off-screen
      if (rect.right <= 0 || rect.left >= vw) continue;
      // Skip controls inside a valid horizontal scroll container (e.g. responsive table wrapper)
      let inScrollBox = false;
      let parent = el.parentElement;
      while (parent && parent !== document.body) {
        const ps = window.getComputedStyle(parent);
        if ((ps.overflowX === 'auto' || ps.overflowX === 'scroll') && parent.getBoundingClientRect().right <= vw + 2) {
          inScrollBox = true;
          break;
        }
        parent = parent.parentElement;
      }
      if (inScrollBox) continue;

      if (rect.right > vw + 2) {
        const label = (el.innerText || el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.tagName).trim().slice(0, 40);
        issues.push({
          kind: 'clipped-control',
          detail: `${el.tagName.toLowerCase()} "${label}" right=${Math.round(rect.right)}px > viewport ${vw}px`,
        });
        if (issues.length >= 6) break;
      }
    }
    return issues;
  });
}

/** Signs into Deal Studio as a persona via ?demoUser= and waits for the shell to load. */
export async function signInStudio(page: Page, personaCode: string, targetRoute = '/home'): Promise<void> {
  const sep = targetRoute.includes('?') ? '&' : '?';
  await page.goto(`${STUDIO_URL}${targetRoute}${sep}demoUser=${personaCode.toLowerCase()}`, { waitUntil: 'domcontentloaded' });
  await waitForScreenReady(page, `${personaCode}:${targetRoute}`);
}
