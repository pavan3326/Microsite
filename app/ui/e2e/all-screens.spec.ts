import { expect, test } from '@playwright/test';
import {
  attachErrorTracker,
  buildRoomCoveragePlan,
  buildStudioCoveragePlan,
  checkLayoutIntegrity,
  ROOM_URL,
  signInStudio,
  STUDIO_URL,
  waitForScreenReady,
} from './helpers';

const studioPlan = buildStudioCoveragePlan();
const roomPlan = buildRoomCoveragePlan();

function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

const studioChunks = studioPlan.flatMap((group) =>
  chunk(group.screens, 12).map((screens, idx, all) => ({
    persona: group.persona,
    label: all.length > 1 ? `${group.persona} part ${idx + 1}/${all.length}` : group.persona,
    screens,
  })),
);

test.describe('All 69 Deal Studio screens and 13 Deal Room screens — Desktop & 390px Mobile', () => {
  test('coverage matrix accounts for all 69 Deal Studio screens and 13 Deal Room screens', () => {
    expect(studioPlan.reduce((sum, p) => sum + p.screens.length, 0)).toBe(69);
    expect(roomPlan.reduce((sum, p) => sum + p.screens.length, 0)).toBe(13);
  });

  for (const group of studioChunks) {
    test(`Studio desktop + 390px mobile: ${group.label} (${group.screens.length} screens)`, async ({ browser }) => {
      const failures: string[] = [];
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await context.newPage();
      const errors = attachErrorTracker(page);
      try {
        await signInStudio(page, group.persona, '/home');
        for (const screen of group.screens) {
          errors.reset();
          try {
            await page.setViewportSize({ width: 1280, height: 800 });
            await page.goto(`${STUDIO_URL}${screen.route}`, { waitUntil: 'domcontentloaded' });
            await waitForScreenReady(page, `${group.persona}:${screen.screenId}`);
            if (errors.pageErrors.length) failures.push(`${screen.screenId} desktop pageErrors: ${errors.pageErrors.join(' | ')}`);
            if (errors.serverErrors.length) failures.push(`${screen.screenId} desktop 5xx: ${errors.serverErrors.join(' | ')}`);

            // Resize to 390px mobile viewport and verify no horizontal overflow or clipped controls
            await page.setViewportSize({ width: 390, height: 844 });
            await page.waitForTimeout(80);
            const issues = await checkLayoutIntegrity(page);
            if (issues.length) {
              failures.push(`${screen.screenId} @390px: ${issues.map((i) => `[${i.kind}] ${i.detail}`).join('; ')}`);
            }
            if (errors.pageErrors.length) failures.push(`${screen.screenId} @390px pageErrors: ${errors.pageErrors.join(' | ')}`);
          } catch (e) {
            failures.push(`${screen.screenId}: ${e instanceof Error ? e.message : String(e)}`);
          }
        }
      } finally {
        await context.close();
      }
      expect(failures, `Studio regressions (${group.label}):\n${failures.join('\n')}`).toEqual([]);
    });
  }

  for (const group of roomPlan) {
    test(`Deal Room desktop + 390px mobile: guest ${group.persona} (${group.screens.length} screens)`, async ({ browser }) => {
      const failures: string[] = [];
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await context.newPage();
      const errors = attachErrorTracker(page);
      try {
        await page.goto(`${ROOM_URL}/invite?token=${group.inviteToken}`, { waitUntil: 'domcontentloaded' });
        await page.waitForURL((u) => !u.pathname.startsWith('/invite'), { timeout: 15_000 });
        await waitForScreenReady(page, `${group.persona}:/home`);
        for (const screen of group.screens) {
          errors.reset();
          try {
            await page.setViewportSize({ width: 1280, height: 800 });
            await page.goto(`${ROOM_URL}${screen.route}`, { waitUntil: 'domcontentloaded' });
            await waitForScreenReady(page, `${group.persona}:${screen.screenId}`);
            if (errors.pageErrors.length) failures.push(`${screen.screenId} desktop pageErrors: ${errors.pageErrors.join(' | ')}`);
            if (errors.serverErrors.length) failures.push(`${screen.screenId} desktop 5xx: ${errors.serverErrors.join(' | ')}`);

            await page.setViewportSize({ width: 390, height: 844 });
            await page.waitForTimeout(80);
            const issues = await checkLayoutIntegrity(page);
            if (issues.length) {
              failures.push(`${screen.screenId} @390px: ${issues.map((i) => `[${i.kind}] ${i.detail}`).join('; ')}`);
            }
            if (errors.pageErrors.length) failures.push(`${screen.screenId} @390px pageErrors: ${errors.pageErrors.join(' | ')}`);
          } catch (e) {
            failures.push(`${screen.screenId}: ${e instanceof Error ? e.message : String(e)}`);
          }
        }
      } finally {
        await context.close();
      }
      expect(failures, `Deal Room regressions (${group.persona}):\n${failures.join('\n')}`).toEqual([]);
    });
  }
});
