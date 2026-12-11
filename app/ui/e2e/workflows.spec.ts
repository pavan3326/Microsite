import fs from 'node:fs';
import { expect, test } from '@playwright/test';
import { attachErrorTracker, ROOM_URL, signInStudio, STUDIO_URL, waitForScreenReady } from './helpers';

test.describe('End-to-end Deal Studio & Deal Room business flows', () => {
  test('creates a Deal Room in Studio, publishes it, invites a guest, and opens the live invite link in Deal Room', async ({ browser }) => {
    const sellerContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const sellerPage = await sellerContext.newPage();
    const sellerErrors = attachErrorTracker(sellerPage);
    const uniqueName = `Northbridge Private Bank ${Date.now().toString().slice(-4)}`;

    // 1. Salesperson signs in and opens Intake Wizard (DS-STU-01)
    await signInStudio(sellerPage, 'SEL', '/deal-studio/ds-stu-01');
    await expect(sellerPage.locator('[data-testid="DS-STU-01"]')).toBeVisible();

    const inputs = sellerPage.locator('[data-testid="DS-STU-01"] input.ps-input');
    await inputs.nth(0).fill(uniqueName);
    await inputs.nth(1).fill('https://northbridge.example');

    // Step 1 -> Step 2 -> Step 3 -> Generate
    await sellerPage.getByRole('button', { name: 'Continue' }).click();
    await sellerPage.getByRole('button', { name: 'Continue' }).click();
    await sellerPage.getByRole('button', { name: 'Generate microsite draft' }).click();

    // Lands on Studio Review (DS-STU-02) with ?room=<id>
    await sellerPage.waitForURL(/\/deal-studio\/ds-stu-02\?room=/, { timeout: 15_000 });
    await waitForScreenReady(sellerPage, 'DS-STU-02');
    const createdRoomId = new URL(sellerPage.url()).searchParams.get('room');
    expect(createdRoomId, 'Expected created room id in URL').toBeTruthy();

    // Resolve all attention guards on the newly created room
    const resolveButtons = sellerPage.getByRole('button', { name: 'Mark verified' });
    for (let i = 0; i < 10 && (await resolveButtons.count()) > 0; i++) {
      await resolveButtons.first().click();
      await sellerPage.waitForTimeout(250);
    }

    // Submit for approval
    const submitBtn = sellerPage.getByRole('button', { name: 'Submit for final approval' });
    await expect(submitBtn).toBeEnabled();
    await submitBtn.click();
    await expect(sellerPage.locator('[data-testid="DS-STU-02"]')).toContainText('In approval');
    expect(sellerErrors.pageErrors).toEqual([]);
    expect(sellerErrors.serverErrors).toEqual([]);
    await sellerContext.close();

    // 2. Final Approver (FAP) approves & publishes the room in an isolated context
    const approverContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const approverPage = await approverContext.newPage();
    const approverErrors = attachErrorTracker(approverPage);
    await signInStudio(approverPage, 'FAP', `/deal-studio/ds-stu-02?room=${createdRoomId}`);
    const approveBtn = approverPage.getByRole('button', { name: 'Approve & publish microsite' });
    await expect(approveBtn).toBeEnabled();
    await approveBtn.click();
    await expect(approverPage.locator('[data-testid="DS-STU-02"]')).toContainText('Published');
    expect(approverErrors.pageErrors).toEqual([]);
    expect(approverErrors.serverErrors).toEqual([]);
    await approverContext.close();

    // 3. Salesperson opens Room Access (DS-SEL-01) in an isolated context, selects the new room, and invites a guest via the side panel
    const accessContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const accessPage = await accessContext.newPage();
    const accessErrors = attachErrorTracker(accessPage);
    await signInStudio(accessPage, 'SEL', '/sales/ds-sel-01');
    const roomPicker = accessPage.locator('[data-testid="DS-SEL-01__room"]');
    if (await roomPicker.isVisible()) {
      await roomPicker.click();
      await accessPage.getByRole('option', { name: new RegExp(uniqueName) }).click();
    }

    const inviteBtn = accessPage.locator('[data-testid="DS-SEL-01__invite"]');
    await expect(inviteBtn).toBeVisible();
    await inviteBtn.click();

    await accessPage.locator('[data-testid="DS-SEL-01__inv-name"]').fill('Clara Bennett');
    await accessPage.locator('[data-testid="DS-SEL-01__inv-email"]').fill('clara.bennett@northbridge.example');
    await accessPage.locator('[data-testid="DS-SEL-01__inv-role"]').click();
    await accessPage.getByRole('option', { name: /Business evaluator/i }).click();

    await accessPage.locator('[data-testid="DS-SEL-01__inv-next"]').click();
    await expect(accessPage.locator('[data-testid="DS-SEL-01__inv-preview"]')).toBeVisible();
    await accessPage.locator('[data-testid="DS-SEL-01__inv-send"]').click();

    const issuedLinkInput = accessPage.locator('[data-testid="DS-SEL-01__link"]');
    await expect(issuedLinkInput).toBeVisible();
    const rawInviteLink = await issuedLinkInput.inputValue();
    expect(rawInviteLink, 'Issued-link dialog should return a live personal invite link').toContain('token=');
    const parsedInvite = new URL(rawInviteLink, ROOM_URL);
    const invitePathAndQuery = `${parsedInvite.pathname}${parsedInvite.search}`;
    await accessPage.locator('[data-testid="DS-SEL-01__link-done"]').click();
    expect(accessErrors.pageErrors).toEqual([]);
    expect(accessErrors.serverErrors).toEqual([]);
    await accessContext.close();

    // Open the live personal invite link in an isolated Deal Room browser context
    const guestContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const guestPage = await guestContext.newPage();
    const guestErrors = attachErrorTracker(guestPage);

    await guestPage.goto(`${ROOM_URL}${invitePathAndQuery}`, { waitUntil: 'domcontentloaded' });
    await guestPage.waitForURL(/\/home/, { timeout: 15_000 });
    await waitForScreenReady(guestPage, 'DR-ROOM-01-live-invite');
    expect(guestPage.url()).toContain('/home');
    await expect(guestPage.locator('body')).toContainText(uniqueName);
    expect(guestErrors.pageErrors).toEqual([]);
    expect(guestErrors.serverErrors).toEqual([]);
    await guestContext.close();

    // 4. Verify Leadership Pipeline (DS-LDR-01) reconciles live rooms and opportunities after publication in an isolated context
    const leadershipContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const leadershipPage = await leadershipContext.newPage();
    const leadershipErrors = attachErrorTracker(leadershipPage);
    await signInStudio(leadershipPage, 'BUH', '/leadership/ds-ldr-01');
    await expect(leadershipPage.locator('[data-testid="DS-LDR-01__reconciliation"]')).toBeVisible();
    expect(leadershipErrors.pageErrors).toEqual([]);
    expect(leadershipErrors.serverErrors).toEqual([]);
    await leadershipContext.close();
  });

  test('navigates unified RFP lifecycle from Workbench to Bid Cockpit and Submission with ?bid= preserved', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    const errors = attachErrorTracker(page);

    // 1. Bid Manager signs in on Home and sees role-first quick actions
    await signInStudio(page, 'BID', '/home');
    await expect(page.locator('[data-testid="DS-HOM-01__quick-actions"]')).toBeVisible();

    // 2. Open Requirements Workbench (DS-BID-04) and verify unified lifecycle bar
    await page.goto(`${STUDIO_URL}/presales/ds-bid-04?bid=BID-2027-001`, { waitUntil: 'domcontentloaded' });
    await waitForScreenReady(page, 'DS-BID-04');
    await expect(page.locator('[data-testid="ds-bid-lifecycle-bar"]')).toBeVisible();

    // 3. Jump to Bid Cockpit (DS-BID-08) via the lifecycle bar with ?bid= preserved
    await page.locator('[data-testid="blb-step-cockpit"]').click();
    await page.waitForURL(/\/presales\/ds-bid-08\?bid=BID-2027-001/, { timeout: 15_000 });
    await waitForScreenReady(page, 'DS-BID-08');
    await expect(page.locator('[data-testid="ds-bid-lifecycle-bar"]')).toBeVisible();

    // 4. Jump directly to Submission Check (DS-BID-11) via the lifecycle bar with ?bid= preserved
    await page.locator('[data-testid="blb-step-submission"]').click();
    await page.waitForURL(/\/presales\/ds-bid-11\?bid=BID-2027-001/, { timeout: 15_000 });
    await waitForScreenReady(page, 'DS-BID-11');
    await expect(page.locator('[data-testid="ds-bid-lifecycle-bar"]')).toBeVisible();

    expect(errors.pageErrors).toEqual([]);
    expect(errors.serverErrors).toEqual([]);
    await context.close();
  });

  test('maintains Price Book (DS-DSK-01) and builds & exports a Proposal (DS-DSK-02)', async ({ browser }) => {
    // 1. Commercial Owner (CMO) opens Price Book (DS-DSK-01) and saves rate card
    const cmoContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const cmoPage = await cmoContext.newPage();
    const cmoErrors = attachErrorTracker(cmoPage);

    await signInStudio(cmoPage, 'CMO', '/deal-desk/ds-dsk-01');
    await expect(cmoPage.getByRole('heading', { name: /Product-line rate cards/i })).toBeVisible();
    const savePriceBookBtn = cmoPage.getByRole('button', { name: 'Save price book' });
    await expect(savePriceBookBtn).toBeEnabled();
    await savePriceBookBtn.click();
    await expect(cmoPage.locator('.ps-notice')).toContainText('Price book saved');
    expect(cmoErrors.pageErrors).toEqual([]);
    expect(cmoErrors.serverErrors).toEqual([]);
    await cmoContext.close();

    // 2. Commercial / Deal Desk (COM) opens Proposal Builder (DS-DSK-02) in an isolated context
    const comContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const comPage = await comContext.newPage();
    const comErrors = attachErrorTracker(comPage);

    await signInStudio(comPage, 'COM', '/deal-desk/ds-dsk-02');
    await expect(comPage.locator('[data-testid="DS-DSK-02"]')).toBeVisible();

    // Build a new proposal from the room scope
    const createResPromise = comPage.waitForResponse(
      (res) => res.request().method() === 'POST' && res.url().includes('/commercial/proposals') && res.status() === 201,
    );
    await comPage.locator('[data-testid="DS-DSK-02"] button[variant="primary"]').first().click();
    const createRes = await createResPromise;
    expect(createRes.status()).toBe(201);
    await expect(comPage.locator('[data-testid="DS-DSK-02"]')).toContainText('Active price book');

    // Save updated proposal terms
    const discountInput = comPage.locator('[data-testid="DS-DSK-02"] input[type="number"]');
    await discountInput.fill('3');
    const saveTermsBtn = comPage.locator('[data-testid="DS-DSK-02"] aside button[variant="primary"]');
    await saveTermsBtn.click();
    await expect(comPage.locator('[data-testid="DS-DSK-02"] [role="status"]')).toBeVisible();

    // Export printable proposal and verify downloaded HTML artifact
    const downloadPromise = comPage.waitForEvent('download');
    await comPage.getByRole('button', { name: 'Export printable proposal' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/-proposal\.html$/);
    const filePath = await download.path();
    expect(filePath).toBeTruthy();
    const html = fs.readFileSync(filePath!, 'utf8');
    expect(html).toContain('Commercial Proposal');
    expect(html).toContain('Year-One Total');

    expect(comErrors.pageErrors).toEqual([]);
    expect(comErrors.serverErrors).toEqual([]);
    await comContext.close();
  });

  test('searches the Admin immutable audit trail and exports a JSON evidence pack (DS-ADM-10)', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    const errors = attachErrorTracker(page);

    await signInStudio(page, 'ADM', '/admin/ds-adm-10');
    await expect(page.getByRole('heading', { name: /Immutable audit trail/i })).toBeVisible();

    // Filter audit log and verify search refreshes cleanly
    await page.getByPlaceholder('Filter by actor, action, or entity...').fill('proposal');
    await page.getByRole('button', { name: 'Search audit log' }).click();
    await waitForScreenReady(page, 'DS-ADM-10-filtered');

    // Clear filter so full evidence pack is exported
    await page.getByPlaceholder('Filter by actor, action, or entity...').fill('');
    await page.getByRole('button', { name: 'Search audit log' }).click();
    await waitForScreenReady(page, 'DS-ADM-10-all');

    // Trigger JSON evidence pack download and validate its contents
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export evidence pack (JSON)' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^deal-studio-audit-evidence-\d{4}-\d{2}-\d{2}\.json$/);

    const filePath = await download.path();
    expect(filePath).toBeTruthy();
    const payload = JSON.parse(fs.readFileSync(filePath!, 'utf8')) as {
      exportedAt: string;
      count: number;
      entries: Array<{ id: string; action: string; actorLogin: string }>;
    };
    expect(payload.exportedAt).toBeTruthy();
    expect(payload.count).toBeGreaterThan(0);
    expect(payload.entries.length).toBe(payload.count);
    await expect(page.locator('.ps-notice')).toContainText(`Exported ${payload.count} immutable audit records`);

    expect(errors.pageErrors).toEqual([]);
    expect(errors.serverErrors).toEqual([]);
    await context.close();
  });
});
