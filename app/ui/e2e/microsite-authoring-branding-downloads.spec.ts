import fs from 'node:fs';
import { expect, test } from '@playwright/test';
import { attachErrorTracker, checkLayoutIntegrity, ROOM_URL, signInStudio, waitForScreenReady } from './helpers';

test.describe('Microsite authoring, custom branding, NDA-gated downloads, and live telemetry', () => {
  test('authors sections/brand/NDA file in Studio, verifies branded Deal Room & download, and confirms Prospect Intelligence telemetry', async ({ browser }) => {
    const suffix = Date.now().toString().slice(-4);
    const uniqueName = `Veridian Wealth Group ${suffix}`;
    const customPrimary = '#243B4A';
    const customAccent = '#2E7D6F';
    const customMonogram = 'VWG';
    const docFileName = 'Veridian_Security_Pack.txt';
    const docTitle = 'ISO 27001 Security Architecture';
    const docContent = `Veridian Wealth Group ${suffix} — ISO 27001 Architecture & Security Pack v2`;

    // -------------------------------------------------------------------------
    // 1. Signed-in Studio (SEL): create draft microsite via Intake Wizard
    // -------------------------------------------------------------------------
    const sellerContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const sellerPage = await sellerContext.newPage();
    const sellerErrors = attachErrorTracker(sellerPage);

    await signInStudio(sellerPage, 'SEL', '/deal-studio/ds-stu-01');
    await expect(sellerPage.locator('[data-testid="DS-STU-01"]')).toBeVisible();

    const intakeInputs = sellerPage.locator('[data-testid="DS-STU-01"] input.ps-input');
    await intakeInputs.nth(0).fill(uniqueName);
    await intakeInputs.nth(1).fill('https://veridian.example');

    await sellerPage.getByRole('button', { name: 'Continue' }).click();
    await sellerPage.getByRole('button', { name: 'Continue' }).click();
    await sellerPage.getByRole('button', { name: 'Generate microsite draft' }).click();

    await sellerPage.waitForURL(/\/deal-studio\/ds-stu-02\?room=/, { timeout: 15_000 });
    await waitForScreenReady(sellerPage, 'DS-STU-02');
    const createdRoomId = new URL(sellerPage.url()).searchParams.get('room');
    expect(createdRoomId, 'Expected created room id in URL').toBeTruthy();

    // -------------------------------------------------------------------------
    // 2. Signed-in Studio (SEL): edit brand colours/monogram, reorder sections,
    //    upload an NDA-gated file, resolve guards, and submit for approval
    // -------------------------------------------------------------------------
    const composer = sellerPage.locator('[data-testid="DS-STU-02__composer"]');
    await expect(composer).toBeVisible();

    // Update brand colours, monogram, and welcome note
    const primaryInput = composer.locator('label.ps-field', { hasText: 'Primary brand colour' }).locator('input.ps-input');
    const accentInput = composer.locator('label.ps-field', { hasText: 'Accent colour' }).locator('input.ps-input');
    const monogramInput = composer.locator('label.ps-field', { hasText: 'Brand monogram' }).locator('input.ps-input');
    const noteInput = composer.locator('label.ps-field', { hasText: 'Executive welcome note' }).locator('textarea');

    await primaryInput.fill(customPrimary);
    await accentInput.fill(customAccent);
    await monogramInput.fill(customMonogram);
    await noteInput.fill(`Tailored wealth advisory briefing for ${uniqueName}.`);

    // Reorder sections: move "Security & hosting" (index 3) to top (index 0)
    const sectionList = sellerPage.locator('[data-testid="DS-STU-02__section-list"]');
    for (let step = 0; step < 3; step++) {
      const securityCard = sectionList.locator('.ps-item', { hasText: 'Security & hosting' }).first();
      await securityCard.locator('button[title="Move section up"]').click();
    }

    const firstSectionHeading = sectionList.locator('.ps-item').first().locator('strong.ps-h3');
    await expect(firstSectionHeading).toHaveText('Security & hosting');

    // Confirm live Studio preview reflects custom monogram and reordered PIT sections
    const preview = sellerPage.locator('[data-testid="DS-STU-02__preview"]');
    await expect(preview.locator('.ps-monogram')).toHaveText(customMonogram);
    await preview.locator('.ps-chips button', { hasText: /IT|security/i }).click();
    await expect(preview.locator('.ps-preview-card__body .ps-list .ps-item strong.ps-h3').first()).toHaveText('Security & hosting');

    // Save section & brand authoring changes
    const savePromise = sellerPage.waitForResponse(
      (res) => res.request().method() === 'PUT' && res.url().includes(`/pursuit/rooms/${createdRoomId}`) && res.status() === 200,
    );
    await composer.getByRole('button', { name: 'Save changes' }).click();
    await savePromise;
    await expect(composer.getByRole('button', { name: 'Save changes' })).toBeDisabled();

    // Upload a real NDA-gated security file via the file picker
    const docsCard = sellerPage.locator('[data-testid="DS-STU-02__documents"]');
    await expect(docsCard).toBeVisible();
    await docsCard.locator('input[type="file"]').setInputFiles({
      name: docFileName,
      mimeType: 'text/plain',
      buffer: Buffer.from(docContent, 'utf8'),
    });
    await expect(docsCard).toContainText(`Selected: ${docFileName}`);

    await docsCard.locator('label.ps-field', { hasText: 'Document title' }).locator('input.ps-input').fill(docTitle);
    await docsCard.locator('label.ps-field', { hasText: 'Category' }).locator('select.ps-select').selectOption('security');
    await docsCard.locator('label.ps-field', { hasText: 'Summary' }).locator('input.ps-input').fill('Confidential cloud architecture and penetration test summary.');
    const ndaCheckbox = docsCard.locator('input[type="checkbox"]');
    if (!(await ndaCheckbox.isChecked())) {
      await ndaCheckbox.check();
    }

    const uploadPromise = sellerPage.waitForResponse(
      (res) => res.request().method() === 'POST' && res.url().includes(`/pursuit/rooms/${createdRoomId}/documents`) && res.status() === 201,
    );
    const uploadBtn = docsCard.getByRole('button', { name: 'Upload to microsite' });
    await expect(uploadBtn).toBeEnabled();
    await uploadBtn.click();
    await uploadPromise;

    await expect(docsCard).toContainText(docTitle);
    await expect(docsCard).toContainText(docFileName);
    await expect(docsCard).toContainText('NDA gated');
    await expect(docsCard).toContainText('1 file(s)');

    // Resolve any attention guards and submit for final approval
    const resolveButtons = sellerPage.getByRole('button', { name: 'Mark verified' });
    for (let i = 0; i < 10 && (await resolveButtons.count()) > 0; i++) {
      await resolveButtons.first().click();
      await sellerPage.waitForTimeout(250);
    }

    const submitBtn = sellerPage.getByRole('button', { name: 'Submit for final approval' });
    await expect(submitBtn).toBeEnabled();
    await submitBtn.click();
    await expect(sellerPage.locator('[data-testid="DS-STU-02"]')).toContainText('In approval');

    // -------------------------------------------------------------------------
    // 3. Signed-in Studio (FAP, fresh context): approve & publish microsite
    // -------------------------------------------------------------------------
    const approverContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const approverPage = await approverContext.newPage();
    const approverErrors = attachErrorTracker(approverPage);

    await signInStudio(approverPage, 'FAP', `/deal-studio/ds-stu-02?room=${createdRoomId}`);
    const approveBtn = approverPage.getByRole('button', { name: 'Approve & publish microsite' });
    await expect(approveBtn).toBeEnabled();
    await approveBtn.click();
    await expect(approverPage.locator('[data-testid="DS-STU-02"]')).toContainText('Published');
    await approverContext.close();

    // -------------------------------------------------------------------------
    // 4. Signed-in Studio (SEL): invite a PIT guest via DS-SEL-01 and capture
    //    the live personal invite link from the issued-link dialog
    // -------------------------------------------------------------------------
    await signInStudio(sellerPage, 'SEL', '/sales/ds-sel-01');
    const roomPicker = sellerPage.locator('[data-testid="DS-SEL-01__room"]');
    if (await roomPicker.isVisible()) {
      await roomPicker.click();
      await sellerPage.getByRole('option', { name: new RegExp(uniqueName) }).click();
    }
    const inviteBtn = sellerPage.locator('[data-testid="DS-SEL-01__invite"]');
    await expect(inviteBtn).toBeVisible();
    await inviteBtn.click();

    await sellerPage.locator('[data-testid="DS-SEL-01__inv-name"]').fill('Claire Hughes');
    await sellerPage.locator('[data-testid="DS-SEL-01__inv-email"]').fill('claire.hughes@veridian.example');
    await sellerPage.locator('[data-testid="DS-SEL-01__inv-role"]').click();
    await sellerPage.getByRole('option', { name: /IT|security/i }).click();

    await sellerPage.locator('[data-testid="DS-SEL-01__inv-next"]').click();
    await expect(sellerPage.locator('[data-testid="DS-SEL-01__inv-preview"]')).toBeVisible();
    await sellerPage.locator('[data-testid="DS-SEL-01__inv-send"]').click();

    const issuedLinkInput = sellerPage.locator('[data-testid="DS-SEL-01__link"]');
    await expect(issuedLinkInput).toBeVisible();
    const rawInviteLink = await issuedLinkInput.inputValue();
    expect(rawInviteLink, 'Expected live personal invite link').toContain('token=');
    const parsedInvite = new URL(rawInviteLink, ROOM_URL);
    const invitePathAndQuery = `${parsedInvite.pathname}${parsedInvite.search}`;
    await sellerPage.locator('[data-testid="DS-SEL-01__link-done"]').click();

    // -------------------------------------------------------------------------
    // 5. Signed-in Deal Room (PIT guest): verify custom brand tokens, monogram,
    //    authored section order, NDA gating, and real byte-exact download
    // -------------------------------------------------------------------------
    const guestContext = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
    const guestPage = await guestContext.newPage();
    const guestErrors = attachErrorTracker(guestPage);

    await guestPage.goto(`${ROOM_URL}${invitePathAndQuery}`, { waitUntil: 'domcontentloaded' });
    await guestPage.waitForURL(/\/home/, { timeout: 15_000 });
    await waitForScreenReady(guestPage, 'DR-ROOM-01-branded-invite');
    expect(guestPage.url()).toContain('/home');

    // Verify custom brand banner & monogram
    const brandBanner = guestPage.locator('[data-testid="DR-ROOM-01__brand-banner"]');
    await expect(brandBanner).toBeVisible();
    await expect(brandBanner).toContainText(customMonogram);
    await expect(brandBanner).toContainText(uniqueName);

    // Verify dynamic CSS brand tokens written by DsThemeService.applyRoomBrand
    const appliedBrandTokens = await guestPage.evaluate(() => {
      const root = document.documentElement;
      return {
        drPrimary: root.style.getPropertyValue('--dr-brand-primary').trim().toUpperCase(),
        drAccent: root.style.getPropertyValue('--dr-brand-accent').trim().toUpperCase(),
        wcPrimary: root.style.getPropertyValue('--wc-color-brand-primary').trim().toUpperCase(),
        wcAccent: root.style.getPropertyValue('--wc-color-brand-accent').trim().toUpperCase(),
        monogram: root.dataset['roomMonogram'] ?? '',
      };
    });
    expect(appliedBrandTokens).toEqual({
      drPrimary: customPrimary.toUpperCase(),
      drAccent: customAccent.toUpperCase(),
      wcPrimary: customPrimary.toUpperCase(),
      wcAccent: customAccent.toUpperCase(),
      monogram: customMonogram,
    });

    // Verify authored sections render in exact reordered sequence for PIT (and hide non-PIT sections)
    const authoredSections = guestPage.locator('[data-testid="DR-ROOM-01__authored-sections"]');
    await expect(authoredSections).toBeVisible();
    const renderedTitles = (await authoredSections.locator('article p.dr-eyebrow').allInnerTexts()).map((t) => t.trim());
    expect(renderedTitles).toEqual(['Security & hosting', 'Executive overview', 'Capability scope']);
    await expect(authoredSections).not.toContainText('How it works');
    await expect(authoredSections).not.toContainText('Commercial & delivery plan');

    // Confirm no horizontal overflow or clipped controls on branded Deal Room home
    const homeLayoutIssues = await checkLayoutIntegrity(guestPage);
    expect(homeLayoutIssues, `Layout issues on DR-ROOM-01: ${JSON.stringify(homeLayoutIssues)}`).toEqual([]);

    // Open Documents & Mutual NDA (DR-ROOM-08)
    await guestPage.locator('[data-testid="DR-ROOM-01__page-DR-ROOM-08"]').click();
    await guestPage.waitForURL(/\/technical\/dr-room-08/, { timeout: 15_000 });
    await waitForScreenReady(guestPage, 'DR-ROOM-08');

    const docRow = guestPage.locator('.dr-doc-row', { hasText: docTitle });
    await expect(docRow).toBeVisible();
    const downloadBtn = docRow.getByRole('button', { name: /Download/i });
    await expect(downloadBtn).toBeDisabled();

    // Sign mutual NDA as Claire Hughes -> unlocks the download button
    const ndaCard = guestPage.locator('.dr-nda-card');
    await ndaCard.locator('input.dr-input').fill('Claire Hughes');
    await ndaCard.locator('button[variant="primary"]').click();
    await expect(ndaCard.locator('wc-banner')).toBeVisible();
    await expect(downloadBtn).toBeEnabled();

    // Trigger real browser download and confirm filename + exact file content
    const downloadPromise = guestPage.waitForEvent('download');
    await downloadBtn.click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe(docFileName);
    const downloadedPath = await download.path();
    expect(downloadedPath).toBeTruthy();
    const downloadedBody = fs.readFileSync(downloadedPath!, 'utf8');
    expect(downloadedBody).toBe(docContent);
    await expect(docRow).toContainText('1');

    await guestContext.close();

    // -------------------------------------------------------------------------
    // 6. Signed-in Studio (SEL): Prospect Intelligence confirms live page views
    //    and document download appear in telemetry
    // -------------------------------------------------------------------------
    await signInStudio(sellerPage, 'SEL', `/sales/ds-sel-09?opportunityRef=${createdRoomId}`);

    const intelligence = sellerPage.locator('[data-testid="DS-SEL-09__intelligence"]');
    await expect(intelligence).toBeVisible();
    await expect(intelligence.locator('#eng-prospect-name')).toHaveText(uniqueName);
    await expect(intelligence.locator('[data-testid="DS-SEL-09__telemetry-status"]')).toBeVisible();

    // Live activity feed must include both page views and the downloaded file
    const eventList = intelligence.locator('.eng-event-list');
    await expect(eventList).toBeVisible();
    await expect(eventList).toContainText('Claire Hughes');
    await expect(eventList).toContainText('Executive overview');
    await expect(eventList).toContainText('Documents');
    await expect(eventList).toContainText(docTitle);

    // Filter to Downloads and confirm the download event is recorded as kind=download
    await intelligence.locator('.eng-event-filters button').nth(3).click();
    await expect(eventList).toContainText(docTitle);
    await expect(eventList).toContainText('Claire Hughes');

    // Confirm live engagement score and section visit meters reflect the real visit
    const scoreText = await intelligence.locator('.eng-score-panel strong').innerText();
    const numericScore = Number.parseInt(scoreText, 10);
    expect(numericScore, `Expected live engagement score > 0, got "${scoreText}"`).toBeGreaterThan(0);
    await expect(intelligence.locator('.eng-visit-row', { hasText: 'Executive overview' }).locator('strong')).not.toHaveText('0');
    await expect(intelligence.locator('.eng-visit-row', { hasText: 'Documents' }).locator('strong')).not.toHaveText('0');

    // Confirm the newly invited Deal Room guest appears in the Buying Committee panel with role, status, and visit timestamp
    const buyingCommittee = intelligence.locator('[data-testid="DS-SEL-09__buying-committee"]');
    await expect(buyingCommittee).toBeVisible();
    await expect(buyingCommittee.locator('.eng-count')).toHaveText('1');
    const claireRow = buyingCommittee.locator('.eng-committee li', { hasText: 'Claire Hughes' });
    await expect(claireRow).toBeVisible();
    await expect(claireRow).toContainText('IT and security');
    await expect(claireRow.locator('.eng-status')).toContainText('Access active');
    await expect(claireRow.locator('time')).toBeVisible();

    // Zero runtime or server errors across all contexts
    expect(sellerErrors.pageErrors).toEqual([]);
    expect(sellerErrors.serverErrors).toEqual([]);
    expect(approverErrors.pageErrors).toEqual([]);
    expect(approverErrors.serverErrors).toEqual([]);
    expect(guestErrors.pageErrors).toEqual([]);
    expect(guestErrors.serverErrors).toEqual([]);

    await sellerContext.close();
  });
});
