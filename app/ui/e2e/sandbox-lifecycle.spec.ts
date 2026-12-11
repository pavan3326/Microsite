import { expect, test, type Browser, type Page } from '@playwright/test';
import { attachErrorTracker, signInStudio } from './helpers';

async function createSandboxRequest(
  browser: Browser,
  opts: { entityName: string; days?: number; notes?: string },
): Promise<string> {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const errors = attachErrorTracker(page);
  try {
    await signInStudio(page, 'SEL', '/sales/ds-sel-07');
    const root = page.locator('[data-testid="DS-SEL-07"]');
    await expect(root).toBeVisible();

    if (opts.days !== undefined) {
      await root.locator('input[type="number"]').fill(String(opts.days));
    }
    const textareas = root.locator('textarea');
    await textareas.nth(0).fill(opts.entityName);
    if (opts.notes) {
      await textareas.nth(1).fill(opts.notes);
    }

    const createResponsePromise = page.waitForResponse(
      (res) => res.url().includes('/api/ds/v1/sandbox/requests') && res.request().method() === 'POST',
    );
    await root.getByRole('button', { name: 'Submit request' }).click();
    const createResponse = await createResponsePromise;
    expect(createResponse.status()).toBe(201);

    await expect(root).toContainText('Sandbox request saved.');
    const recordedBanner = root.locator('.cm-note', { hasText: 'Request recorded:' });
    await expect(recordedBanner).toBeVisible();
    const bannerText = await recordedBanner.innerText();
    const idMatch = bannerText.match(/Request recorded:\s*(SBX-[A-Za-z0-9-]+)/);
    expect(idMatch, `Expected SBX id in banner text: ${bannerText}`).toBeTruthy();
    const createdId = idMatch![1];

    expect(errors.pageErrors).toEqual([]);
    expect(errors.serverErrors).toEqual([]);
    return createdId;
  } finally {
    await ctx.close();
  }
}

async function selectRequestInOperations(page: Page, requestId: string): Promise<void> {
  const root = page.locator('[data-testid="DS-SBX-02"]');
  const itemButton = root.locator('button.cm-item', { hasText: requestId });
  await expect(itemButton).toBeVisible();
  await itemButton.click();
  await expect(root.locator('aside.cm-card')).toContainText(requestId);
}

test.describe('Sandbox request, Day-0 readiness, and stale-edit handling (live relational API)', () => {
  test('completes full lifecycle from DS-SEL-07 request through DS-SBX-02 Day-0 readiness to DS-SBX-03 extend, expire, and reclaim', async ({ browser }) => {
    const tag = Date.now().toString().slice(-5);
    const requestId = await createSandboxRequest(browser, {
      entityName: `Ashcombe E2E Primary ${tag}\nAshcombe E2E Trustees ${tag}`,
      days: 20,
      notes: `End-to-end sandbox verification ${tag}`,
    });

    const opsCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const opsPage = await opsCtx.newPage();
    const opsErrors = attachErrorTracker(opsPage);

    try {
      // 1. DS-SBX-02: Claim request and complete all 5 Day-0 readiness checks
      await signInStudio(opsPage, 'OPS', '/sandbox/ds-sbx-02');
      const opsRoot = opsPage.locator('[data-testid="DS-SBX-02"]');
      await expect(opsRoot).toBeVisible();
      await selectRequestInOperations(opsPage, requestId);

      const detail = opsRoot.locator('aside.cm-card');
      await expect(detail).toContainText(`${requestId} · v1`);
      await expect(detail).toContainText('requested');
      await expect(detail).toContainText('Shared workspace for 2 legal entities.');

      await detail.getByRole('button', { name: 'Claim request' }).click();
      await expect(detail).toContainText(`${requestId} · v2`);
      await expect(detail).toContainText('in-progress');
      await expect(opsRoot).toContainText('Internal lifecycle updated.');

      const checks = detail.locator('.cm-check');
      await expect(checks).toHaveCount(5);

      for (let i = 0; i < 5; i++) {
        const checkRespPromise = opsPage.waitForResponse(
          (res) =>
            res.url().includes(`/api/ds/v1/sandbox/requests/${encodeURIComponent(requestId)}/actions/day0-check`) &&
            res.request().method() === 'POST',
        );
        await checks.nth(i).getByRole('button', { name: 'Pass' }).click();
        const checkResp = await checkRespPromise;
        expect(checkResp.status()).toBe(200);

        if (i < 4) {
          await expect(detail).toContainText('awaiting-readiness');
        }
      }

      await expect(detail).toContainText(`${requestId} · v7`);
      await expect(detail).toContainText('ready');
      await expect(detail).toContainText('All readiness controls are recorded.');

      // 2. DS-SBX-03: Extend, then expire, then reclaim, and confirm persistence across reload
      await signInStudio(opsPage, 'OPS', '/sandbox/ds-sbx-03');
      const lifeRoot = opsPage.locator('[data-testid="DS-SBX-03"]');
      await expect(lifeRoot).toBeVisible();

      const row = lifeRoot.locator('tbody tr', { hasText: requestId });
      await expect(row).toBeVisible();
      await expect(row).toContainText('ready');
      await expect(row).toContainText('shared');
      const initialCostText = await row.locator('td').nth(4).innerText();

      await row.getByRole('button', { name: 'Select to extend' }).click();
      await expect(lifeRoot).toContainText(`Extend ${requestId} by a limited number of days.`);
      await lifeRoot.locator('input[type="number"]').fill('15');

      const extendRespPromise = opsPage.waitForResponse(
        (res) =>
          res.url().includes(`/api/ds/v1/sandbox/requests/${encodeURIComponent(requestId)}/actions/extend`) &&
          res.request().method() === 'POST',
      );
      await lifeRoot.getByRole('button', { name: 'Apply extension' }).click();
      const extendResp = await extendRespPromise;
      expect(extendResp.status()).toBe(200);
      await expect(lifeRoot).toContainText('Sandbox lifetime updated.');
      const extendedCostText = await row.locator('td').nth(4).innerText();
      expect(extendedCostText).not.toBe(initialCostText);

      // Expire the workspace
      const expireRespPromise = opsPage.waitForResponse(
        (res) =>
          res.url().includes(`/api/ds/v1/sandbox/requests/${encodeURIComponent(requestId)}/actions/expire`) &&
          res.request().method() === 'POST',
      );
      await row.getByRole('button', { name: 'Expire' }).click();
      const expireResp = await expireRespPromise;
      expect(expireResp.status()).toBe(200);
      await expect(row).toContainText('expired');

      // Reclaim the expired workspace
      const reclaimRespPromise = opsPage.waitForResponse(
        (res) =>
          res.url().includes(`/api/ds/v1/sandbox/requests/${encodeURIComponent(requestId)}/actions/reclaim`) &&
          res.request().method() === 'POST',
      );
      await row.getByRole('button', { name: 'Reclaim' }).click();
      const reclaimResp = await reclaimRespPromise;
      expect(reclaimResp.status()).toBe(200);
      await expect(row).toContainText('reclaimed');

      // Reload to verify relational persistence
      await opsPage.reload({ waitUntil: 'domcontentloaded' });
      const persistedRow = opsPage.locator('[data-testid="DS-SBX-03"] tbody tr', { hasText: requestId });
      await expect(persistedRow).toBeVisible();
      await expect(persistedRow).toContainText('reclaimed');

      expect(opsErrors.pageErrors).toEqual([]);
      expect(opsErrors.serverErrors).toEqual([]);
    } finally {
      await opsCtx.close();
    }
  });

  test('surfaces a clear 412 conflict prompt on stale If-Match edits without overwriting newer state on DS-SBX-02 and DS-SBX-03', async ({ browser }) => {
    const tag = Date.now().toString().slice(-5);
    const requestId = await createSandboxRequest(browser, {
      entityName: `Ashcombe Stale Conflict ${tag}`,
      days: 30,
    });

    const ctx1 = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page1 = await ctx1.newPage();
    const page2 = await ctx2.newPage();
    const errors1 = attachErrorTracker(page1);
    const errors2 = attachErrorTracker(page2);

    try {
      // Both OPS sessions load DS-SBX-02 at v1
      await signInStudio(page1, 'OPS', '/sandbox/ds-sbx-02');
      await signInStudio(page2, 'OPS', '/sandbox/ds-sbx-02');
      await selectRequestInOperations(page1, requestId);
      await selectRequestInOperations(page2, requestId);

      // Session 1 claims the request -> v2 (in-progress)
      await page1.locator('[data-testid="DS-SBX-02"] aside.cm-card').getByRole('button', { name: 'Claim request' }).click();
      await expect(page1.locator('[data-testid="DS-SBX-02"] aside.cm-card')).toContainText(`${requestId} · v2`);
      await expect(page1.locator('[data-testid="DS-SBX-02"] aside.cm-card')).toContainText('in-progress');

      // Session 2 attempts to claim with stale If-Match "1" -> 412 Precondition Failed
      const staleOpsRespPromise = page2.waitForResponse(
        (res) =>
          res.url().includes(`/api/ds/v1/sandbox/requests/${encodeURIComponent(requestId)}/actions/claim`) &&
          res.request().method() === 'POST',
      );
      await page2.locator('[data-testid="DS-SBX-02"] aside.cm-card').getByRole('button', { name: 'Claim request' }).click();
      const staleOpsResp = await staleOpsRespPromise;
      expect(staleOpsResp.status()).toBe(412);

      const opsConflictBanner = page2.locator('[data-testid="DS-SBX-02__conflict"]');
      await expect(opsConflictBanner).toBeVisible();
      await expect(opsConflictBanner).toContainText('Version conflict');
      await expect(opsConflictBanner).toContainText('Refresh this record before saving.');

      // Clicking Reload latest clears conflict, preserves selection, and shows v2 in-progress
      await opsConflictBanner.getByRole('button', { name: 'Reload latest' }).click();
      await expect(opsConflictBanner).toBeHidden();
      await expect(page2.locator('[data-testid="DS-SBX-02"] aside.cm-card')).toContainText(`${requestId} · v2`);
      await expect(page2.locator('[data-testid="DS-SBX-02"] aside.cm-card')).toContainText('in-progress');

      // Advance to awaiting-readiness (v3) so DS-SBX-03 extend/expire actions are enabled
      await page1.locator('[data-testid="DS-SBX-02"] aside.cm-card .cm-check').first().getByRole('button', { name: 'Pass' }).click();
      await expect(page1.locator('[data-testid="DS-SBX-02"] aside.cm-card')).toContainText(`${requestId} · v3`);
      await expect(page1.locator('[data-testid="DS-SBX-02"] aside.cm-card')).toContainText('awaiting-readiness');

      // Both OPS sessions load DS-SBX-03 at v3
      await signInStudio(page1, 'OPS', '/sandbox/ds-sbx-03');
      await signInStudio(page2, 'OPS', '/sandbox/ds-sbx-03');

      const row1 = page1.locator('[data-testid="DS-SBX-03"] tbody tr', { hasText: requestId });
      const row2 = page2.locator('[data-testid="DS-SBX-03"] tbody tr', { hasText: requestId });
      await expect(row1).toContainText('awaiting-readiness');
      await expect(row2).toContainText('awaiting-readiness');

      // Session 1 expires the workspace -> v4 (expired)
      await row1.getByRole('button', { name: 'Expire' }).click();
      await expect(row1).toContainText('expired');

      // Session 2 tries to extend using stale v3 -> 412 Precondition Failed, does NOT overwrite expired state
      await row2.getByRole('button', { name: 'Select to extend' }).click();
      const staleLifeRespPromise = page2.waitForResponse(
        (res) =>
          res.url().includes(`/api/ds/v1/sandbox/requests/${encodeURIComponent(requestId)}/actions/extend`) &&
          res.request().method() === 'POST',
      );
      await page2.locator('[data-testid="DS-SBX-03"]').getByRole('button', { name: 'Apply extension' }).click();
      const staleLifeResp = await staleLifeRespPromise;
      expect(staleLifeResp.status()).toBe(412);

      const lifeConflictBanner = page2.locator('[data-testid="DS-SBX-03__conflict"]');
      await expect(lifeConflictBanner).toBeVisible();
      await expect(lifeConflictBanner).toContainText('Version conflict');
      await expect(lifeConflictBanner).toContainText('Refresh this record before saving.');

      // Reload latest in session 2 confirms newer expired state is intact
      await lifeConflictBanner.getByRole('button', { name: 'Reload latest' }).click();
      await expect(lifeConflictBanner).toBeHidden();
      await expect(page2.locator('[data-testid="DS-SBX-03"] tbody tr', { hasText: requestId })).toContainText('expired');

      expect(errors1.pageErrors).toEqual([]);
      expect(errors1.serverErrors).toEqual([]);
      expect(errors2.pageErrors).toEqual([]);
      expect(errors2.serverErrors).toEqual([]);
    } finally {
      await ctx1.close();
      await ctx2.close();
    }
  });

  test('manages multiple sandbox requests independently without cross-record version collisions', async ({ browser }) => {
    const tag = Date.now().toString().slice(-5);
    const requestA = await createSandboxRequest(browser, {
      entityName: `Ashcombe Independent A ${tag}`,
      days: 25,
    });
    const requestB = await createSandboxRequest(browser, {
      entityName: `Ashcombe Independent B ${tag}`,
      days: 30,
    });

    const ctxA = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const ctxB = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();
    const errorsA = attachErrorTracker(pageA);
    const errorsB = attachErrorTracker(pageB);

    try {
      // Both sessions load DS-SBX-02 before either mutates anything
      await signInStudio(pageA, 'OPS', '/sandbox/ds-sbx-02');
      await signInStudio(pageB, 'OPS', '/sandbox/ds-sbx-02');

      await selectRequestInOperations(pageA, requestA);
      await selectRequestInOperations(pageB, requestB);

      const detailA = pageA.locator('[data-testid="DS-SBX-02"] aside.cm-card');
      const detailB = pageB.locator('[data-testid="DS-SBX-02"] aside.cm-card');

      // Session A advances requestA (v1 -> v2 -> v3)
      await detailA.getByRole('button', { name: 'Claim request' }).click();
      await expect(detailA).toContainText(`${requestA} · v2`);
      await detailA.locator('.cm-check').nth(0).getByRole('button', { name: 'Pass' }).click();
      await expect(detailA).toContainText(`${requestA} · v3`);
      await expect(detailA).toContainText('awaiting-readiness');

      // Session B (without reloading!) advances requestB (v1 -> v2 -> v3 failed -> v4 in-progress)
      const claimBRespPromise = pageB.waitForResponse(
        (res) =>
          res.url().includes(`/api/ds/v1/sandbox/requests/${encodeURIComponent(requestB)}/actions/claim`) &&
          res.request().method() === 'POST',
      );
      await detailB.getByRole('button', { name: 'Claim request' }).click();
      expect((await claimBRespPromise).status()).toBe(200);
      await expect(detailB).toContainText(`${requestB} · v2`);

      await detailB.locator('input.cm-control').fill('Synthetic data pack pending review');
      await detailB.getByRole('button', { name: 'Record failure' }).click();
      await expect(detailB).toContainText(`${requestB} · v3`);
      await expect(detailB).toContainText('failed');

      await detailB.getByRole('button', { name: 'Retry internal setup' }).click();
      await expect(detailB).toContainText(`${requestB} · v4`);
      await expect(detailB).toContainText('in-progress');

      // Session A (without reloading after Session B's edits!) continues updating requestA (v3 -> v4) with no 412 collision
      const checkA2RespPromise = pageA.waitForResponse(
        (res) =>
          res.url().includes(`/api/ds/v1/sandbox/requests/${encodeURIComponent(requestA)}/actions/day0-check`) &&
          res.request().method() === 'POST',
      );
      await detailA.locator('.cm-check').nth(1).getByRole('button', { name: 'Pass' }).click();
      expect((await checkA2RespPromise).status()).toBe(200);
      await expect(detailA).toContainText(`${requestA} · v4`);
      await expect(pageA.locator('[data-testid="DS-SBX-02__conflict"]')).toHaveCount(0);
      await expect(pageB.locator('[data-testid="DS-SBX-02__conflict"]')).toHaveCount(0);

      // Verify both independent states persisted cleanly after reload
      await pageA.reload({ waitUntil: 'domcontentloaded' });
      await selectRequestInOperations(pageA, requestA);
      await expect(pageA.locator('[data-testid="DS-SBX-02"] aside.cm-card')).toContainText(`${requestA} · v4`);
      await expect(pageA.locator('[data-testid="DS-SBX-02"] aside.cm-card')).toContainText('awaiting-readiness');

      await selectRequestInOperations(pageA, requestB);
      await expect(pageA.locator('[data-testid="DS-SBX-02"] aside.cm-card')).toContainText(`${requestB} · v4`);
      await expect(pageA.locator('[data-testid="DS-SBX-02"] aside.cm-card')).toContainText('in-progress');

      expect(errorsA.pageErrors).toEqual([]);
      expect(errorsA.serverErrors).toEqual([]);
      expect(errorsB.pageErrors).toEqual([]);
      expect(errorsB.serverErrors).toEqual([]);
    } finally {
      await ctxA.close();
      await ctxB.close();
    }
  });
});
