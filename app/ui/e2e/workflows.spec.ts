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

  test('propagates cross-module spine impacts across Opportunity (Sales), Workbench (Presales), and Proposal Builder (Commercial)', async ({ browser }) => {
    const secondaryProduct = `eMACH.ai Digital Engagement ${Date.now().toString().slice(-4)}`;

    // 1. Sales (SEL) signs in, opens OPP-2027-014 on Opportunity (DS-SEL-04), and adds a secondary product
    const salesContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const salesPage = await salesContext.newPage();
    const salesErrors = attachErrorTracker(salesPage);

    await signInStudio(salesPage, 'SEL', '/sales/ds-sel-04');
    await expect(salesPage.locator('[data-testid="DS-SEL-04"]')).toBeVisible();
    await salesPage.locator('[data-testid="DS-SEL-04"] button.ps-item', { hasText: 'OPP-2027-014' }).click();

    const salesBar = salesPage.locator('[data-testid="DS-SPINE-CONTEXT"]');
    await expect(salesBar).toBeVisible();
    await expect(salesBar.locator('[data-testid="DS-SPINE-ORG"]')).toContainText('Ashcombe & Hale Private Bank');

    // Expand connected context and clear any pre-existing open impacts so the test starts from a clean baseline
    await salesBar.locator('[data-testid="DS-SPINE-TOGGLE"]').click();
    await expect(salesBar.locator('[data-testid="DS-SPINE-DRAWER"]')).toBeVisible();
    const preExistingResolve = salesBar.locator('[data-testid="DS-SPINE-IMPACT-RESOLVE"]');
    for (let i = 0; i < 10 && (await preExistingResolve.count()) > 0; i++) {
      const resolveRes = salesPage.waitForResponse(
        (res) => res.request().method() === 'POST' && res.url().includes('/spine/opportunities/OPP-2027-014/impacts/') && res.ok(),
      );
      await preExistingResolve.first().click();
      await resolveRes;
    }
    await expect(salesBar.locator('[data-testid="DS-SPINE-IMPACTS"]')).toHaveCount(0);

    // Add a secondary product to raise an OpportunityProductChanged impact
    await salesBar.locator('[data-testid="DS-SPINE-PRODUCT-NAME"]').fill(secondaryProduct);
    await salesBar.locator('[data-testid="DS-SPINE-PRODUCT-ROLE"]').selectOption('SECONDARY');
    const addProductRes = salesPage.waitForResponse(
      (res) => res.request().method() === 'POST' && res.url().includes('/spine/opportunities/OPP-2027-014/products') && res.ok(),
    );
    await salesBar.locator('[data-testid="DS-SPINE-PRODUCT-ADD"]').click();
    await addProductRes;

    await expect(salesBar.locator('[data-testid="DS-SPINE-PRODUCT"]', { hasText: secondaryProduct })).toBeVisible();
    await expect(salesBar.locator('[data-testid="DS-SPINE-IMPACTS"]')).toContainText('1 open change impact(s)');
    expect(salesErrors.pageErrors).toEqual([]);
    expect(salesErrors.serverErrors).toEqual([]);
    await salesContext.close();

    // 2. Presales (FNL) opens Requirements Workbench (DS-BID-04) linked to OPP-2027-014 and sees the open impact banner
    const presalesContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const presalesPage = await presalesContext.newPage();
    const presalesErrors = attachErrorTracker(presalesPage);

    await signInStudio(presalesPage, 'FNL', '/presales/ds-bid-04?bid=BID-2027-001');
    await expect(presalesPage.locator('[data-testid="DS-BID-04"]')).toBeVisible();
    const wbBar = presalesPage.locator('[data-testid="DS-SPINE-CONTEXT"]');
    await expect(wbBar).toBeVisible();
    await expect(wbBar.locator('[data-testid="DS-SPINE-IMPACTS"]')).toContainText('1 open change impact(s)');
    await expect(wbBar.locator('[data-testid="DS-SPINE-IMPACT-BANNER"]')).toContainText(secondaryProduct);

    // 3. Commercial (COM) opens Proposal Builder (DS-DSK-02) for RM-AH-2027 and sees the same open impact banner
    const commercialContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const commercialPage = await commercialContext.newPage();
    const commercialErrors = attachErrorTracker(commercialPage);

    await signInStudio(commercialPage, 'COM', '/deal-desk/ds-dsk-02?room=RM-AH-2027');
    await expect(commercialPage.locator('[data-testid="DS-DSK-02"]')).toBeVisible();
    const propBar = commercialPage.locator('[data-testid="DS-SPINE-CONTEXT"]');
    await expect(propBar).toBeVisible();
    await expect(propBar.locator('[data-testid="DS-SPINE-IMPACTS"]')).toContainText('1 open change impact(s)');
    await expect(propBar.locator('[data-testid="DS-SPINE-IMPACT-BANNER"]')).toContainText(secondaryProduct);

    // 4. Presales expands the context drawer on Workbench, disputes a Knowledge Book fact, and resolves one impact
    await wbBar.locator('[data-testid="DS-SPINE-IMPACT-REVIEW-OPEN"]').click();
    await expect(wbBar.locator('[data-testid="DS-SPINE-DRAWER"]')).toBeVisible();

    const disputeBtn = wbBar.locator('[data-testid="DS-SPINE-FACT-DISPUTE"]');
    if ((await disputeBtn.count()) === 0) {
      const verifyRes = presalesPage.waitForResponse(
        (res) => res.request().method() === 'PATCH' && res.url().includes('/spine/opportunities/OPP-2027-014/facts/') && res.ok(),
      );
      await wbBar.locator('[data-testid="DS-SPINE-FACTS"]').getByRole('button', { name: 'Verify' }).first().click();
      await verifyRes;
    }

    const disputeRes = presalesPage.waitForResponse(
      (res) => res.request().method() === 'PATCH' && res.url().includes('/spine/opportunities/OPP-2027-014/facts/') && res.ok(),
    );
    await disputeBtn.first().click();
    await disputeRes;

    await expect(wbBar.locator('[data-testid="DS-SPINE-IMPACTS"]')).toContainText('2 open change impact(s)');
    await expect(wbBar.locator('[data-testid="DS-SPINE-IMPACTS-LIST"]')).toContainText('marked DISPUTED');

    // Resolve the first open impact from Workbench
    const wbResolveRes = presalesPage.waitForResponse(
      (res) => res.request().method() === 'POST' && res.url().includes('/spine/opportunities/OPP-2027-014/impacts/') && res.ok(),
    );
    await wbBar.locator('[data-testid="DS-SPINE-IMPACT-RESOLVE"]').first().click();
    await wbResolveRes;
    await expect(wbBar.locator('[data-testid="DS-SPINE-IMPACTS"]')).toContainText('1 open change impact(s)');

    // 5. Commercial reloads Proposal Builder, sees 1 remaining impact, and resolves it inline from the banner
    await commercialPage.reload({ waitUntil: 'domcontentloaded' });
    await waitForScreenReady(commercialPage, 'DS-DSK-02-after-wb-resolve');
    await expect(propBar.locator('[data-testid="DS-SPINE-IMPACTS"]')).toContainText('1 open change impact(s)');
    await expect(propBar.locator('[data-testid="DS-SPINE-IMPACT-BANNER"]')).toBeVisible();

    const propResolveRes = commercialPage.waitForResponse(
      (res) => res.request().method() === 'POST' && res.url().includes('/spine/opportunities/OPP-2027-014/impacts/') && res.ok(),
    );
    await propBar.locator('[data-testid="DS-SPINE-IMPACT-QUICK-RESOLVE"]').click();
    await propResolveRes;

    // Banner and open-impact pill clear on Proposal Builder
    await expect(propBar.locator('[data-testid="DS-SPINE-IMPACT-BANNER"]')).toHaveCount(0);
    await expect(propBar.locator('[data-testid="DS-SPINE-IMPACTS"]')).toHaveCount(0);
    expect(commercialErrors.pageErrors).toEqual([]);
    expect(commercialErrors.serverErrors).toEqual([]);
    await commercialContext.close();

    // 6. Presales reloads Workbench and confirms the open impact banner is cleared there as well
    await presalesPage.reload({ waitUntil: 'domcontentloaded' });
    await waitForScreenReady(presalesPage, 'DS-BID-04-cleared');
    await expect(wbBar).toBeVisible();
    await expect(wbBar.locator('[data-testid="DS-SPINE-IMPACT-BANNER"]')).toHaveCount(0);
    await expect(wbBar.locator('[data-testid="DS-SPINE-IMPACTS"]')).toHaveCount(0);

    expect(presalesErrors.pageErrors).toEqual([]);
    expect(presalesErrors.serverErrors).toEqual([]);
    await presalesContext.close();
  });

  test('manages guest link lifecycle in Room Access (DS-SEL-01): extend, reissue, expire, and remove block Deal Room entry', async ({ browser }) => {
    const suffix = Date.now().toString().slice(-5);
    const guestName = `Elena Vance ${suffix}`;
    const guestEmail = `elena.vance.${suffix}@ashcombe.example`;

    const toRoomUrl = (rawLink: string): string => {
      const parsed = new URL(rawLink, ROOM_URL);
      return `${ROOM_URL}${parsed.pathname}${parsed.search}`;
    };

    const verifyLinkEntersRoom = async (rawLink: string, label: string): Promise<void> => {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();
      const errors = attachErrorTracker(page);
      await page.goto(toRoomUrl(rawLink), { waitUntil: 'domcontentloaded' });
      await page.waitForURL(/\/home/, { timeout: 15_000 });
      await waitForScreenReady(page, label);
      await expect(page.locator('body')).toContainText('Ashcombe & Hale Private Bank');
      expect(errors.pageErrors).toEqual([]);
      expect(errors.serverErrors).toEqual([]);
      await ctx.close();
    };

    const verifyLinkBlocked = async (rawLink: string): Promise<void> => {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();
      const errors = attachErrorTracker(page);
      await page.goto(toRoomUrl(rawLink), { waitUntil: 'domcontentloaded' });
      await expect(page.locator('[data-testid="DR-INVITE__page"]')).toBeVisible();
      await expect(page.locator('[data-testid="DR-INVITE__heading"]')).toContainText('You need a new link');
      expect(page.url()).not.toContain('/home');
      expect(errors.pageErrors).toEqual([]);
      expect(errors.serverErrors).toEqual([]);
      await ctx.close();
    };

    // 1. Salesperson signs into Room Access (DS-SEL-01) for ROOM-1001 and invites a new guest
    const accessContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const accessPage = await accessContext.newPage();
    const accessErrors = attachErrorTracker(accessPage);

    await signInStudio(accessPage, 'SEL', '/sales/ds-sel-01?room=ROOM-1001');
    await expect(accessPage.locator('[data-testid="DS-SEL-01__guests"]')).toBeVisible();

    await accessPage.locator('[data-testid="DS-SEL-01__invite"]').click();
    await accessPage.locator('[data-testid="DS-SEL-01__inv-name"]').fill(guestName);
    await accessPage.locator('[data-testid="DS-SEL-01__inv-email"]').fill(guestEmail);
    await accessPage.locator('[data-testid="DS-SEL-01__inv-role"]').click();
    await accessPage.getByRole('option', { name: /Business evaluator/i }).click();
    await accessPage.locator('[data-testid="DS-SEL-01__inv-next"]').click();
    await expect(accessPage.locator('[data-testid="DS-SEL-01__inv-preview"]')).toBeVisible();
    await accessPage.locator('[data-testid="DS-SEL-01__inv-send"]').click();

    const issuedLinkInput = accessPage.locator('[data-testid="DS-SEL-01__link"]');
    await expect(issuedLinkInput).toBeVisible();
    const initialLink = await issuedLinkInput.inputValue();
    expect(initialLink).toContain('token=');
    await accessPage.locator('[data-testid="DS-SEL-01__link-done"]').click();

    const guestRow = accessPage.locator('[data-testid="DS-SEL-01__guests"] tr.wc-dt__row', { hasText: guestName });
    await expect(guestRow).toBeVisible();

    const openGuestAction = async (actionLabel: string): Promise<void> => {
      await guestRow.locator('button[aria-haspopup="menu"]').click();
      await accessPage.getByRole('menuitem', { name: actionLabel }).click();
    };

    // Verify initial link opens Deal Room
    await verifyLinkEntersRoom(initialLink, 'DR-ROOM-01-initial-link');

    // 2. Extend the guest's link and confirm the new expiry date is applied
    const beforeExtendRowText = await guestRow.innerText();
    await openGuestAction('Extend link');
    await expect(accessPage.locator('[data-testid="DS-SEL-01__days-date"]')).toBeVisible();
    await accessPage.getByRole('radio', { name: '30 days' }).click();
    const extendResPromise = accessPage.waitForResponse(
      (res) => res.request().method() === 'POST' && res.url().includes('/guests/') && res.url().includes('/extend') && res.ok(),
    );
    await accessPage.locator('[data-testid="DS-SEL-01__days-save"]').click();
    const extendRes = await extendResPromise;
    const extendedGuest = (await extendRes.json()) as { linkExpiresOn: string };
    expect(extendedGuest.linkExpiresOn).toBeTruthy();
    await expect(accessPage.locator('[data-testid="DS-SEL-01__days-save"]')).toHaveCount(0);
    await expect(guestRow).not.toHaveText(beforeExtendRowText);

    // 3. Reissue the guest's link; confirm the old link is blocked and the new link opens Deal Room
    await openGuestAction('Send a new link');
    await expect(accessPage.locator('[data-testid="DS-SEL-01__days-date"]')).toBeVisible();
    const reissueRes = accessPage.waitForResponse(
      (res) => res.request().method() === 'POST' && res.url().includes('/guests/') && res.url().includes('/reissue') && res.ok(),
    );
    await accessPage.locator('[data-testid="DS-SEL-01__days-save"]').click();
    await reissueRes;

    await expect(issuedLinkInput).toBeVisible();
    const reissuedLink = await issuedLinkInput.inputValue();
    expect(reissuedLink).toContain('token=');
    expect(reissuedLink).not.toBe(initialLink);
    await accessPage.locator('[data-testid="DS-SEL-01__link-done"]').click();

    await verifyLinkBlocked(initialLink);
    await verifyLinkEntersRoom(reissuedLink, 'DR-ROOM-01-reissued-link');

    // 4. Expire (end) the guest's link now and confirm the reissued link can no longer enter Deal Room
    await openGuestAction('End link now');
    const expireRes = accessPage.waitForResponse(
      (res) => res.request().method() === 'POST' && res.url().includes('/guests/') && res.url().includes('/expire') && res.ok(),
    );
    await accessPage.getByRole('button', { name: 'End link' }).click();
    await expireRes;
    await expect(guestRow).toContainText('Ended');

    await verifyLinkBlocked(reissuedLink);

    // 5. Remove the guest from the room and confirm status updates to Removed and link stays blocked
    await openGuestAction('Remove from room');
    const removeRes = accessPage.waitForResponse(
      (res) => res.request().method() === 'POST' && res.url().includes('/guests/') && res.url().includes('/actions/remove') && res.ok(),
    );
    await accessPage.getByRole('button', { name: 'Remove' }).click();
    await removeRes;
    await expect(guestRow).toContainText('Removed');

    await verifyLinkBlocked(reissuedLink);

    expect(accessErrors.pageErrors).toEqual([]);
    expect(accessErrors.serverErrors).toEqual([]);
    await accessContext.close();
  });

  test('answers a live guest question and ticks an Intellect-owned Mutual Action Plan step in Room Access (DS-SEL-01)', async ({ browser }) => {
    const suffix = Date.now().toString().slice(-5);
    const questionText = `Does UK hosting support customer-managed encryption keys (${suffix})?`;
    const answerText = `Yes, UK London hosting supports customer-managed HSM keys (${suffix}).`;

    // 1. Guest enters Deal Room and submits a new question on DR-ROOM-09
    const guestContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const guestPage = await guestContext.newPage();
    const guestErrors = attachErrorTracker(guestPage);

    await guestPage.goto(`${ROOM_URL}/invite?token=demo-invite-harriet`, { waitUntil: 'domcontentloaded' });
    await guestPage.waitForURL(/\/home/, { timeout: 15_000 });
    await waitForScreenReady(guestPage, 'DR-ROOM-01-harriet');

    await guestPage.goto(`${ROOM_URL}/conversation/dr-room-09`, { waitUntil: 'domcontentloaded' });
    await waitForScreenReady(guestPage, 'DR-ROOM-09');
    await expect(guestPage.locator('[data-testid="DR-ROOM-09__ask"]')).toBeVisible();

    await guestPage.locator('[data-testid="DR-ROOM-09__topic"]').getByRole('radio', { name: /Technical/i }).click();
    await guestPage.locator('[data-testid="DR-ROOM-09__text"]').fill(questionText);
    const askRes = guestPage.waitForResponse(
      (res) => res.request().method() === 'POST' && res.url().includes('/questions') && res.ok(),
    );
    await guestPage.locator('[data-testid="DR-ROOM-09__send"]').click();
    await askRes;

    const guestQuestionItem = guestPage.locator('[data-testid="DR-ROOM-09__list"] li.dr-qa__item', { hasText: questionText });
    await expect(guestQuestionItem).toBeVisible();
    await expect(guestQuestionItem).toHaveAttribute('data-status', 'waiting');

    // 2. Salesperson opens DS-SEL-01 Questions tab, answers the guest's question, and confirms it moves to Answered
    const studioContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const studioPage = await studioContext.newPage();
    const studioErrors = attachErrorTracker(studioPage);

    await signInStudio(studioPage, 'SEL', '/sales/ds-sel-01?room=ROOM-1001');
    await studioPage.getByRole('tab', { name: /Questions/i }).click();

    const waitingCard = studioPage.locator('li.ds-ra__q:not(.ds-ra__q--done)', { hasText: questionText });
    await expect(waitingCard).toBeVisible();
    await waitingCard.locator('textarea').fill(answerText);

    const answerRes = studioPage.waitForResponse(
      (res) => res.request().method() === 'POST' && res.url().includes('/questions/') && res.url().includes('/answer') && res.ok(),
    );
    await waitingCard.getByRole('button', { name: 'Send answer' }).click();
    await answerRes;

    const answeredCard = studioPage.locator('li.ds-ra__q--done', { hasText: questionText });
    await expect(answeredCard).toBeVisible();
    await expect(answeredCard).toContainText(answerText);

    // 3. Guest reloads DR-ROOM-09 and sees the published answer
    await guestPage.reload({ waitUntil: 'domcontentloaded' });
    await waitForScreenReady(guestPage, 'DR-ROOM-09-answered');
    const answeredGuestItem = guestPage.locator('[data-testid="DR-ROOM-09__list"] li.dr-qa__item', { hasText: questionText });
    await expect(answeredGuestItem).toHaveAttribute('data-status', 'answered');
    await expect(answeredGuestItem).toContainText(answerText);

    // 4. Salesperson switches to the Plan tab in DS-SEL-01 and ticks an Intellect-owned Mutual Action Plan step (S7)
    await studioPage.getByRole('tab', { name: /^Plan/i }).click();
    await expect(studioPage.locator('[data-testid="DS-SEL-01__plan"]')).toBeVisible();

    // Bank-owned open step cannot be ticked by Intellect
    const bankStep = studioPage.locator('[data-testid="DS-SEL-01__step-S4"]');
    await expect(bankStep).toContainText('The bank ticks this one.');
    await expect(studioPage.locator('[data-testid="DS-SEL-01__tick-S4"]')).toHaveCount(0);

    const intellectStep = studioPage.locator('[data-testid="DS-SEL-01__step-S7"]');
    const tickBtn = studioPage.locator('[data-testid="DS-SEL-01__tick-S7"]');
    await expect(intellectStep).toBeVisible();
    await expect(tickBtn).toBeVisible();

    // Ensure clean starting state in case S7 was left done from an earlier run
    if ((await tickBtn.innerText()).trim() === 'Reopen') {
      const resetRes = studioPage.waitForResponse(
        (res) => res.request().method() === 'POST' && res.url().includes('/plan/steps/S7/actions/reopen') && res.ok(),
      );
      await tickBtn.click();
      await resetRes;
      await expect(tickBtn).toContainText('Mark done');
    }

    // Tick S7 as done
    const markDoneRes = studioPage.waitForResponse(
      (res) => res.request().method() === 'POST' && res.url().includes('/plan/steps/S7/actions/complete') && res.ok(),
    );
    await tickBtn.click();
    await markDoneRes;
    await expect(intellectStep).toHaveClass(/is-done/);
    await expect(tickBtn).toContainText('Reopen');

    // 5. Guest opens Mutual Action Plan (DR-ROOM-10) and sees S7 marked Done
    await guestPage.goto(`${ROOM_URL}/conversation/dr-room-10`, { waitUntil: 'domcontentloaded' });
    await waitForScreenReady(guestPage, 'DR-ROOM-10');
    const guestStepS7 = guestPage.locator('[data-testid="DR-ROOM-10__step-S7"]');
    await expect(guestStepS7).toHaveClass(/is-done/);
    await expect(guestStepS7).toContainText('Done');

    // 6. Reopen S7 in DS-SEL-01 so the seeded plan returns to its original state
    const reopenRes = studioPage.waitForResponse(
      (res) => res.request().method() === 'POST' && res.url().includes('/plan/steps/S7/actions/reopen') && res.ok(),
    );
    await tickBtn.click();
    await reopenRes;
    await expect(intellectStep).not.toHaveClass(/is-done/);
    await expect(tickBtn).toContainText('Mark done');

    expect(studioErrors.pageErrors).toEqual([]);
    expect(studioErrors.serverErrors).toEqual([]);
    expect(guestErrors.pageErrors).toEqual([]);
    expect(guestErrors.serverErrors).toEqual([]);
    await studioContext.close();
    await guestContext.close();
  });
});
