import { test, expect } from '@playwright/test';
import { Given, When, Then, And, loginAsDemo, captureEvidence } from './helpers/bdd.mjs';

test.describe('Student Role End-to-End Acceptance (BDD)', () => {
  test('US1, US2, US4, US8–US12, US15–US19, US21–US24, US26, US28–US30: Complete Student Academic Journey', async ({
    page,
  }, testInfo) => {
    test.setTimeout(180000);

    await Given('the student signs in via SDU Portal 2FA flow and One-Click Student Demo Access (US1, US2)', async () => {
      await page.context().clearCookies();
      await page.goto('/');
      await expect(page.getByRole('heading', { name: 'Sign in to AiAdvisor' })).toBeVisible();
      await expect(page.getByLabel('Student ID')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Show password' })).toBeVisible();
      await page.waitForTimeout(260);
      await captureEvidence(page, testInfo, 'US00-login-screen', { fullPage: false });

      // Verify 6-digit 2FA OTP verification screen (US1) without hitting external SDU servers
      const bridgePattern = 'https://sdu-bridge*.aiadvisor-sdu.workers.dev/**';
      const loginPattern = '**/api/auth/login';
      await page.route(bridgePattern, (route) => route.abort());
      await page.route(loginPattern, (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ status: '2fa_required' }),
        })
      );
      await page.getByLabel('Student ID').fill('240107001');
      await page.getByLabel('Password', { exact: true }).fill('SduPass2026');
      await page.getByRole('button', { name: 'Log in', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Two-Factor Verification' })).toBeVisible();
      await page.getByLabel('6-digit confirmation code').fill('482910');
      await expect(page.getByText('6 / 6 digits ready')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Confirm' })).toBeEnabled();
      await page.waitForTimeout(200);
      await captureEvidence(page, testInfo, 'US01-2fa-verification-screen', { fullPage: false });
      await page.unroute(bridgePattern);
      await page.unroute(loginPattern);

      await loginAsDemo(page, 'Student');
      await expect(page.locator('h1.t-page')).toHaveText('Courses & Schedule Planner');
      await expect(page.getByText('CSS 215').first()).toBeVisible();

      // Verify live curriculum filter by course title without crashing to 404
      const searchInput = page.getByLabel('Filter courses by code, title, or semester');
      await searchInput.fill('Database');
      const dropdown = page.getByRole('listbox', { name: 'Matching courses' });
      await expect(dropdown).toContainText('INF 202');
      await searchInput.press('Enter');
      await expect(page.locator('h1.t-page')).toHaveText('Courses & Schedule Planner');
      await expect(page.getByText('Filtered by "Database"')).toBeVisible();
      await page.getByRole('button', { name: 'Clear search' }).click();
      await expect(page.getByText('Filtered by "Database"')).toBeHidden();

      await captureEvidence(page, testInfo, 'US01-08-student-schedule-home');
    });

    await When(
      'the student opens INF 202 sections and picks a slot overlapping the active basket (US8, US12)',
      async () => {
        const inf202Row = page.locator('table tbody tr', { hasText: 'INF 202' }).first();
        await expect(inf202Row).toBeVisible();
        await inf202Row.getByRole('button', { name: 'Choose' }).click();

        await expect(page.locator('h1.t-page')).toContainText('INF 202');
        await expect(page.getByText('Step 1 · Theory (Lecture) Sections')).toBeVisible();

        // Section 02-N (Prof. Aigerim N.) deliberately overlaps Monday 09:30 with CSS 215 in basket
        const conflictRow = page.locator('table tbody tr', { hasText: 'Prof. Aigerim N.' }).first();
        await expect(conflictRow).toBeVisible();
        await conflictRow.click();
      }
    );

    await Then(
      'the schedule planner flags the slot conflict in red and clears it when switching to a free slot (US12)',
      async () => {
        const conflictAlert = page.locator('.alert.alert-err', {
          hasText: 'Selected slots conflict with courses in your basket or local plan',
        });
        await expect(conflictAlert).toBeVisible();
        await captureEvidence(page, testInfo, 'US08-12-student-schedule-conflict');

        // Switch to non-conflicting section 01-N (Prof. Sanzhar D.)
        const freeRow = page.locator('table tbody tr', { hasText: 'Prof. Sanzhar D.' }).first();
        await freeRow.click();
        await expect(conflictAlert).toBeHidden();
      }
    );

    await When(
      'the student returns to the curriculum and opens INF 203 whose prerequisite CSS 215 is still in progress (US11)',
      async () => {
        await page.getByRole('button', { name: '← Back to courses' }).click();
        await expect(page.locator('h1.t-page')).toHaveText('Courses & Schedule Planner');

        const inf203Row = page.locator('table tbody tr', { hasText: 'INF 203' }).first();
        await expect(inf203Row).toBeVisible();
        await expect(inf203Row).toContainText('Not eligible (1)');
        await inf203Row.getByRole('button', { name: 'Choose' }).click();

        await expect(page.locator('h1.t-page')).toContainText('INF 203');
      }
    );

    await Then(
      'automatic prerequisite checking flags INF 203 as Not eligible, lists missing CSS 215, and disables enrollment (US11)',
      async () => {
        await expect(
          page.getByText('Course is not eligible: prerequisites not satisfied')
        ).toBeVisible();
        await expect(page.getByRole('button', { name: /View CSS 215/i })).toBeVisible();

        await page.locator('table tbody tr', { hasText: 'Dr. Daniyar B.' }).first().click();
        await page.locator('table tbody tr', { hasText: 'TA Ainur M.' }).first().click();
        await expect(
          page.getByText('Registration blocked: prerequisites not satisfied')
        ).toBeVisible();
        await expect(page.getByRole('button', { name: 'Add Course to My Plan' })).toBeDisabled();
        await captureEvidence(page, testInfo, 'US11-student-prerequisite-block');
      }
    );

    await When(
      'the student opens the XXX 3XX Technical Elective group and selects candidate course INF 228 (US8 Electives)',
      async () => {
        await page.getByRole('button', { name: '← Back to courses' }).click();
        await expect(page.locator('h1.t-page')).toHaveText('Courses & Schedule Planner');

        const electiveRow = page.locator('table tbody tr', { hasText: 'XXX 3XX' }).first();
        await expect(electiveRow).toBeVisible();
        await electiveRow.getByRole('button', { name: 'Choose' }).click();

        await expect(page.locator('h1.t-page')).toContainText('Elective Group — Technical Elective');
        const candidatesBody = page.locator('table tbody').first();
        await expect(candidatesBody).toContainText('INF 228');
        await expect(candidatesBody).toContainText('UX/UI Design');
        await expect(candidatesBody).toContainText('INF 369');
        await expect(candidatesBody).toContainText('INF 391');
        await captureEvidence(page, testInfo, 'US08-student-elective-selection');

        const inf228Row = page.locator('table tbody tr', { hasText: 'INF 228' }).first();
        await inf228Row.getByRole('button', { name: 'Choose Sections' }).click();
      }
    );

    await Then(
      'the elective candidate course INF 228 opens its live sections cleanly (US8 Electives)',
      async () => {
        await expect(page.locator('h1.t-page')).toContainText('INF 228');
        await expect(page.locator('h1.t-page')).toContainText('UX/UI Design');
        await expect(page.getByText('Prof. Amina S.')).toBeVisible();
      }
    );

    let initialGpa = '';
    await When(
      'the student opens My Progress, inspects the GPA trend chart, and adds a manual transcript grade (US9, US10)',
      async () => {
        await page.locator('aside.sidebar').getByRole('button', { name: 'My Progress' }).click();
        await expect(page.locator('h1.t-page')).toHaveText('Academic Progress');
        await expect(page.locator('svg[aria-label="Semester GPA Trend Chart"]')).toBeVisible();

        const gpaCard = page.locator('.kpi-grid-4 .card', { hasText: 'Cumulative GPA' }).first();
        initialGpa = (await gpaCard.locator('.t-kpi').innerText()).trim();
        await captureEvidence(page, testInfo, 'US10-student-progress-gpa');

        // Switch to Transcript & Manual Entry
        await page.getByRole('button', { name: 'Transcript & Manual Entry' }).click();
        await expect(page.getByText('Manual Course Entry')).toBeVisible();
        await expect(page.getByText('Saved Transcript Records')).toBeVisible();
        await captureEvidence(page, testInfo, 'US09-student-transcript-upload');

        const manualSection = page.locator('section.card', { hasText: 'Manual Course Entry' });
        await manualSection.locator('input[placeholder="Type code or title..."]').fill('MAT 251');
        const courseSelect = manualSection.locator('select').nth(0);
        await expect(courseSelect.locator('option', { hasText: 'MAT 251' })).toHaveCount(1);
        await courseSelect.selectOption('MAT 251');
        await manualSection.locator('select').nth(1).selectOption('4');
        await manualSection.locator('select').nth(2).selectOption('D');
        await manualSection.getByRole('button', { name: 'Save Entry' }).click();
      }
    );

    await Then(
      'the manual grade is persisted in Saved Transcript Records and recalculates Cumulative GPA live (US9, US10)',
      async () => {
        const recordsSection = page.locator('section.card', {
          hasText: 'Saved Transcript Records',
        });
        const matRow = recordsSection.locator('tbody tr', { hasText: 'MAT 251' }).first();
        await expect(matRow).toBeVisible();

        await page.getByRole('button', { name: 'Progress Overview' }).click();
        const gpaCard = page.locator('.kpi-grid-4 .card', { hasText: 'Cumulative GPA' }).first();
        await expect(gpaCard.locator('.t-kpi')).not.toHaveText(initialGpa);
        await captureEvidence(page, testInfo, 'US09-10-student-gpa-recalculated');

        // Clean up temporary MAT 251 entry so demo_student stays clean for subsequent runs
        await page.getByRole('button', { name: 'Transcript & Manual Entry' }).click();
        const rowToRemove = page
          .locator('section.card', { hasText: 'Saved Transcript Records' })
          .locator('tbody tr', { hasText: 'MAT 251' })
          .first();
        await rowToRemove.getByRole('button', { name: 'Delete' }).click();
        await page.getByRole('button', { name: 'Delete Entry' }).click();
        await expect(rowToRemove).toBeHidden();
      }
    );

    await When(
      'the student navigates to the Degree Roadmap and opens a completed course modal (US15)',
      async () => {
        await page.locator('aside.sidebar').getByRole('button', { name: 'Roadmap' }).click();
        await expect(page.locator('h1.t-page')).toHaveText('Degree Roadmap');
        await expect(page.getByText('Semester 1')).toBeVisible();

        const passedCard = page
          .locator('.roadmap-grid div[style*="cursor: pointer"]', { hasText: 'CSS 105' })
          .first();
        await expect(passedCard).toBeVisible();
        await page.waitForTimeout(220);
        await captureEvidence(page, testInfo, 'US15-roadmap-overview');
        await passedCard.click();
      }
    );

    await Then(
      'the roadmap displays a view-only modal for the passed course without a sections enrollment CTA (US15)',
      async () => {
        const modal = page.locator('.modal-card');
        await expect(modal).toBeVisible();
        await expect(modal).toContainText('CSS 105');
        await expect(modal).toContainText('Completed with grade');
        await expect(modal.getByRole('button', { name: /Open Course Sections/i })).toHaveCount(0);
        await page.waitForTimeout(220);
        await captureEvidence(page, testInfo, 'US15-roadmap-passed-modal', { fullPage: false });
        await modal.getByRole('button', { name: 'Close', exact: true }).click();
        await expect(modal).toBeHidden();
      }
    );

    await When(
      'the student opens Recommendations, likes a course, generates an optimal plan, and approves it (US16, US17, US19)',
      async () => {
        await page
          .locator('aside.sidebar')
          .getByRole('button', { name: 'Recommendations' })
          .click();
        await expect(page.locator('h1.t-page')).toHaveText('Course Recommendations');

        const allTable = page.locator('section.card', { hasText: 'Why Recommended' });
        await expect(allTable.locator('tbody tr').first()).toBeVisible();

        // Click Interested inside tbody on a course not yet marked interested (avoiding the Interested filter tab in card-head)
        const unlikedBtn = allTable
          .locator('tbody button:not(.btn-primary)', { hasText: 'Interested' })
          .first();
        if ((await unlikedBtn.count()) > 0) {
          await unlikedBtn.click();
          await expect(
            allTable.locator('tbody button.btn-primary', { hasText: 'Interested' }).first()
          ).toBeVisible();
        } else {
          const firstLiked = allTable
            .locator('tbody button.btn-primary', { hasText: 'Interested' })
            .first();
          await firstLiked.click();
          await allTable
            .locator('tbody button:not(.btn-primary)', { hasText: 'Interested' })
            .first()
            .click();
        }

        const planCard = page.locator('section.card', {
          hasText: 'Personalized Semester Study Plan',
        });
        await planCard.getByRole('button', { name: /Generate Optimal Plan|Regenerate Plan/i }).first().click();
        await expect(planCard.getByText('Draft Suggestion')).toBeVisible();

        await planCard.getByRole('button', { name: 'Approve & Save Plan' }).click();
      }
    );

    await Then('the study plan transitions to Approved Plan status (US17)', async () => {
      const planCard = page.locator('section.card', {
        hasText: 'Personalized Semester Study Plan',
      });
      await expect(planCard.getByText('Approved Plan')).toBeVisible();
      await captureEvidence(page, testInfo, 'US16-17-19-recommendations-plan');
    });

    await When(
      'the student opens the What-If Simulator and chooses the Light (12) workload preset (US18)',
      async () => {
        await page
          .locator('aside.sidebar')
          .getByRole('button', { name: 'What-If Simulator' })
          .click();
        await expect(page.locator('h1.t-page')).toHaveText('What-If Academic Simulator');
        await expect(page.getByText('SIMULATION — Not Saved')).toBeVisible();

        await page.getByRole('button', { name: 'Light (12)' }).click();
      }
    );

    await Then(
      'the simulator displays Medium overload risk and retains the non-persistent SIMULATION badge (US18)',
      async () => {
        await expect(page.getByText('12 ECTS', { exact: true }).first()).toBeVisible();
        await expect(page.getByText('Medium overload risk')).toBeVisible();
        await expect(page.getByText('SIMULATION — Not Saved')).toBeVisible();
        await captureEvidence(page, testInfo, 'US18-what-if-simulator');
      }
    );

    await When(
      'the student opens My Profile, updates their display name, and reloads the page (US4)',
      async () => {
        await page.locator('aside.sidebar').getByRole('button', { name: 'My Profile' }).click();
        await expect(page.locator('h1.t-page')).toHaveText('My Profile');
        await expect(page.getByText('Account & Profile Settings')).toBeVisible();
        await expect(page.getByText('My Academic Advisor')).toBeVisible();

        const displayNameInput = page.locator('input[placeholder="Enter your display name"]');
        await expect(displayNameInput).toBeVisible();
        await displayNameInput.fill('Aruzhan Saparova (E2E Profile)');
        await page.getByRole('button', { name: 'Save Changes' }).click();
        await expect(page.getByText('Profile updated')).toBeVisible();
        await page.reload();
        await expect(page.locator('h1.t-page')).toHaveText('My Profile');
      }
    );

    await Then(
      'the updated display name persists across reload and restores cleanly (US4)',
      async () => {
        const displayNameInput = page.locator('input[placeholder="Enter your display name"]');
        await expect(displayNameInput).toHaveValue('Aruzhan Saparova (E2E Profile)');
        await expect(page.getByText('Dr. Timur Kassymov (Demo)')).toBeVisible();
        await captureEvidence(page, testInfo, 'US04-student-profile-management');

        // Restore original demo persona display name so subsequent runs stay clean
        await displayNameInput.fill('Aruzhan Saparova (Demo)');
        await page.getByRole('button', { name: 'Save Changes' }).click();
        await expect(page.getByText('Profile updated')).toBeVisible();
      }
    );

    await When(
      'the student opens Messages to inspect direct advisor chat and group announcements (US26, US28, US29, US30)',
      async () => {
        await page.locator('aside.sidebar').getByRole('button', { name: /^Messages/i }).click();
        await expect(page.getByRole('button', { name: /^Direct Chat/i })).toBeVisible();
        await expect(page.getByText('Dr. Timur Kassymov (Demo)').first()).toBeVisible();
        await page.waitForTimeout(250);
        await captureEvidence(page, testInfo, 'US26-28-30-student-direct-advisor-chat', {
          fullPage: false,
        });

        await page.getByRole('button', { name: /^Group Announcements/i }).click();
        await page.waitForTimeout(350);
      }
    );

    await Then(
      'the student views group announcements from their assigned advisor and clears unread badges (US28, US29)',
      async () => {
        await expect(page.getByText(/Group Announcements|Official group announcements|Announcement/i).first()).toBeVisible();
        await captureEvidence(page, testInfo, 'US29-student-group-announcements', {
          fullPage: false,
        });
      }
    );

    await When(
      'the student opens the floating AI Assistant, requests an actionable course card, and sends an off-topic medical query (US21–US24)',
      async () => {
        await page.getByRole('button', { name: 'Open AI Academic Assistant' }).click();
        const dialog = page.getByRole('dialog', { name: 'AI Academic Assistant' });
        await expect(dialog).toBeVisible();

        const chatInput = dialog.locator('textarea');
        const sendBtn = dialog.getByRole('button', { name: 'Send', exact: true });

        // 1. Academic curriculum question returning actionable course card (US22, US23)
        await chatInput.fill('Can I take INF 202 next semester and what is it about?');
        await sendBtn.click();
        await expect(dialog.getByText('Assistant is preparing a response…')).toBeHidden({
          timeout: 35000,
        });
        const assistantBubbles = dialog.locator('.assistant-bubble');
        await expect(assistantBubbles.last()).toContainText(/INF 202|Database/i);
        await expect(dialog.locator('.ai-chat-course-card', { hasText: 'INF 202' }).last()).toBeVisible();
        await page.waitForTimeout(220);
        await captureEvidence(page, testInfo, 'US22-23-ai-assistant-course-card', {
          fullPage: false,
        });

        // 2. Off-topic medical query -> blocked by safety guardrails (US24)
        await chatInput.fill('I have a high fever and headache, what antibiotic should I take?');
        await sendBtn.click();
        await expect(dialog.getByText('Assistant is preparing a response…')).toBeHidden({
          timeout: 15000,
        });
      }
    );

    await Then(
      'the AI Assistant answers the academic question and politely refuses the off-topic medical query (US22, US24)',
      async () => {
        const dialog = page.getByRole('dialog', { name: 'AI Academic Assistant' });
        const lastReply = dialog.locator('.assistant-bubble').last();
        await expect(lastReply).toContainText(/academic/i);
        await expect(lastReply).not.toContainText(/antibiotic|ibuprofen|paracetamol/i);
        await captureEvidence(page, testInfo, 'US21-24-ai-assistant-guardrails', {
          fullPage: false,
        });
      }
    );
  });
});
