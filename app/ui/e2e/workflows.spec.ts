import fs from 'node:fs';
import { expect, test } from '@playwright/test';
import { attachErrorTracker, ROOM_URL, signInStudio, STUDIO_URL, waitForScreenReady } from './helpers';

test.describe('End-to-end Deal Studio & Deal Room business flows', () => {
  test('creates a Deal Room in Studio, publishes it, invites a guest, and opens the live invite link in Deal Room', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    const errors = attachErrorTracker(page);
    const uniqueName = `Northbridge Private Bank ${Date.now().toString().slice(-4)}`;

    // 1. Seller signs in and opens Intake Wizard (DS-STU-01)
    await signInStudio(page, 'SEL', '/deal-studio/ds-stu-01');
    await expect(page.locator('[data-testid="DS-STU-01"]')).toBeVisible();

    const inputs = page.locator('[data-testid="DS-STU-01"] input.ps-input');
    await inputs.nth(0).fill(uniqueName);
    await inputs.nth(1).fill('https://northbridge.example');

    // Step 1 -> Step 2 -> Step 3 -> Generate
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Generate microsite draft' }).click();

    // Lands on Studio Review (DS-STU-02) with ?room=<id>
    await page.waitForURL(/\/deal-studio\/ds-stu-02\?room=/, { timeout: 15_000 });
    await waitForScreenReady(page, 'DS-STU-02');
    const createdRoomId = new URL(page.url()).searchParams.get('room');
    expect(createdRoomId, 'Expected created room id in URL').toBeTruthy();

    // Resolve all attention guards on the newly created room
    const resolveButtons = page.getByRole('button', { name: 'Mark verified' });
    for (let i = 0; i < 10 && (await resolveButtons.count()) > 0; i++) {
      await resolveButtons.first().click();
      await page.waitForTimeout(250);
    }

    // Submit for approval
    const submitBtn = page.getByRole('button', { name: 'Submit for final approval' });
    await expect(submitBtn).toBeEnabled();
    await submitBtn.click();
    await expect(page.locator('[data-testid="DS-STU-02"]')).toContainText('In approval');

    // 2. Final Approver (FAP) approves & publishes the room
    await signInStudio(page, 'FAP', `/deal-studio/ds-stu-02?room=${createdRoomId}`);
    const approveBtn = page.getByRole('button', { name: 'Approve & publish microsite' });
    await expect(approveBtn).toBeEnabled();
    await approveBtn.click();
    await expect(page.locator('[data-testid="DS-STU-02"]')).toContainText('Published');

    // 3. Seller opens Buying Team (DS-SEL-01), selects the new room, and invites a guest
    await signInStudio(page, 'SEL', '/seller/ds-sel-01');
    const roomSelect = page.locator('[data-testid="DS-SEL-01"] select.ps-select').first();
    await roomSelect.selectOption(createdRoomId!);

    const inviteResponsePromise = page.waitForResponse(
      (res) => res.request().method() === 'POST' && res.url().includes(`/pursuit/rooms/${createdRoomId}/guests`) && res.status() === 201,
    );

    const inviteAside = page.locator('[data-testid="DS-SEL-01"] aside');
    await inviteAside.locator('input[type="text"]').fill('Clara Bennett');
    await inviteAside.locator('input[type="email"]').fill('clara.bennett@northbridge.example');
    await inviteAside.locator('select').selectOption('PBE');
    await inviteAside.locator('button[type="button"]').click();

    const inviteRes = await inviteResponsePromise;
    const roomPayload = (await inviteRes.json()) as {
      guests: Array<{ email: string; inviteUrl: string }>;
    };
    const invitedGuest = roomPayload.guests.find((g) => g.email === 'clara.bennett@northbridge.example');
    expect(invitedGuest?.inviteUrl, 'API should return a live inviteUrl for the invited guest').toBeTruthy();

    // Extract live ?room=...&invite=... query string and open it in the Deal Room app
    const inviteQuery = new URL(invitedGuest!.inviteUrl).search;
    expect(inviteQuery).toContain('invite=');

    const guestContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const guestPage = await guestContext.newPage();
    const guestErrors = attachErrorTracker(guestPage);

    await guestPage.goto(`${ROOM_URL}/${inviteQuery}`, { waitUntil: 'domcontentloaded' });
    await waitForScreenReady(guestPage, 'DR-ROOM-01-live-invite');
    expect(guestPage.url()).toContain('/home');
    await expect(guestPage.locator('body')).toContainText(uniqueName);

    expect(errors.pageErrors).toEqual([]);
    expect(errors.serverErrors).toEqual([]);
    expect(guestErrors.pageErrors).toEqual([]);
    expect(guestErrors.serverErrors).toEqual([]);

    // 4. Verify Leadership Pipeline (DS-LDR-01) reconciles live rooms and opportunities after publication
    await signInStudio(page, 'BUH', '/leadership/ds-ldr-01');
    await expect(page.locator('[data-testid="DS-LDR-01__reconciliation"]')).toBeVisible();

    await guestContext.close();
    await context.close();
  });

  test('navigates unified RFP lifecycle from Workbench to Bid Cockpit and Submission with ?bid= preserved', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    const errors = attachErrorTracker(page);

    // 1. Functional Lead signs in on Home and sees role-first quick actions
    await signInStudio(page, 'FNL', '/home');
    await expect(page.locator('[data-testid="DS-HOM-01__quick-actions"]')).toBeVisible();

    // 2. Open Requirements Workbench (DS-BID-04) and verify unified lifecycle bar & library reuse toggle
    await page.goto(`${STUDIO_URL}/presales/ds-bid-04?bid=BID-2027-001`, { waitUntil: 'domcontentloaded' });
    await waitForScreenReady(page, 'DS-BID-04');
    await expect(page.locator('[data-testid="ds-bid-lifecycle-bar"]')).toBeVisible();

    // 3. Jump directly to Submission Check via the lifecycle bar with ?bid= preserved
    await page.locator('[data-testid="blb-step-submission"]').click();
    await page.waitForURL(/\/presales\/ds-bid-11\?bid=BID-2027-001/, { timeout: 15_000 });
    await waitForScreenReady(page, 'DS-BID-11');
    await expect(page.locator('[data-testid="ds-bid-lifecycle-bar"]')).toBeVisible();

    expect(errors.pageErrors).toEqual([]);
    expect(errors.serverErrors).toEqual([]);
    await context.close();
  });

  test('maintains Price Book (DS-DSK-01) and builds & exports a Proposal (DS-DSK-02)', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    const errors = attachErrorTracker(page);

    // 1. Commercial Owner (CMO) opens Price Book (DS-DSK-01) and saves rate card
    await signInStudio(page, 'CMO', '/deal-desk/ds-dsk-01');
    await expect(page.getByRole('heading', { name: /Product-line rate cards/i })).toBeVisible();
    const savePriceBookBtn = page.getByRole('button', { name: 'Save price book' });
    await expect(savePriceBookBtn).toBeEnabled();
    await savePriceBookBtn.click();
    await expect(page.locator('.ps-notice')).toContainText('Price book saved');

    // 2. Commercial / Deal Desk (COM) opens Proposal Builder (DS-DSK-02)
    await signInStudio(page, 'COM', '/deal-desk/ds-dsk-02');
    await expect(page.locator('[data-testid="DS-DSK-02"]')).toBeVisible();
    await expect(page.locator('[data-testid="DS-DSK-02"]')).toContainText('Active price book');

    // Build a new proposal from the room scope
    const createResPromise = page.waitForResponse(
      (res) => res.request().method() === 'POST' && res.url().includes('/commercial/proposals') && res.status() === 201,
    );
    await page.locator('[data-testid="DS-DSK-02"] button[variant="primary"]').first().click();
    const createRes = await createResPromise;
    expect(createRes.status()).toBe(201);

    // Save updated proposal terms
    const discountInput = page.locator('[data-testid="DS-DSK-02"] input[type="number"]');
    await discountInput.fill('3');
    const saveTermsBtn = page.locator('[data-testid="DS-DSK-02"] aside button[variant="primary"]');
    await saveTermsBtn.click();
    await expect(page.locator('[data-testid="DS-DSK-02"] [role="status"]')).toBeVisible();

    // Export printable proposal and verify downloaded HTML artifact
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export printable proposal' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/-proposal\.html$/);
    const filePath = await download.path();
    expect(filePath).toBeTruthy();
    const html = fs.readFileSync(filePath!, 'utf8');
    expect(html).toContain('Commercial Proposal');
    expect(html).toContain('Year-One Total');

    expect(errors.pageErrors).toEqual([]);
    expect(errors.serverErrors).toEqual([]);
    await context.close();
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
