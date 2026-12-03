import { test, expect } from '@playwright/test';
import { Given, When, Then, loginAsDemo, captureEvidence } from './helpers/bdd.mjs';

test.describe('Academic Advisor Role End-to-End Acceptance (BDD)', () => {
  test('US26–US30: Office Hours, Advisor Inbox Snapshot, Direct Reply & Group Announcement', async ({
    page,
  }, testInfo) => {
    test.setTimeout(90000);
    const uniqueSuffix = Date.now().toString().slice(-5);
    const replyText = `E2E Advisor Reply #${uniqueSuffix}: Your Semester 4 retake plan for MAT 138 is approved.`;
    const announcementText = `E2E Group Announcement #${uniqueSuffix}: Registration confirmation closes Friday at 18:00.`;

    await Given('the academic advisor signs in via One-Click Advisor Demo Access', async () => {
      await loginAsDemo(page, 'Advisor');
      await expect(page.locator('aside.sidebar')).toContainText('Advisor Inbox');
    });

    await When(
      'the advisor opens Profile & Office Hours and saves consultation availability (US30)',
      async () => {
        await page
          .locator('aside.sidebar')
          .getByRole('button', { name: 'Profile & Office Hours' })
          .click();
        await expect(page.locator('h1.t-page')).toHaveText('My Profile');
        await expect(page.getByText('Advisor Office Hours & Availability')).toBeVisible();

        const officeCard = page.locator('section.card', {
          hasText: 'Advisor Office Hours & Availability',
        });
        await officeCard
          .locator('input[placeholder*="Mon, Wed"]')
          .fill('Mon, Wed 14:00–16:00 (Room F-302)');
        await officeCard
          .locator('input[placeholder*="Usually replies"]')
          .fill('Usually replies within 2 hours on weekdays');
        await officeCard.getByRole('button', { name: 'Save Availability' }).click();
      }
    );

    await Then('the updated office hours are saved and confirmed (US30)', async () => {
      await expect(page.getByText('Office hours and availability saved')).toBeVisible();
      await captureEvidence(page, testInfo, 'US30-advisor-office-hours');
    });

    await When(
      'the advisor opens Advisor Inbox, reviews the student academic snapshot, and replies in 1-to-1 chat (US26, US27)',
      async () => {
        await page
          .locator('aside.sidebar')
          .getByRole('button', { name: /Advisor Inbox/i })
          .click();
        await expect(page.getByRole('button', { name: 'Student Conversations' })).toBeVisible();

        const studentBtn = page.locator('aside.msg-sidebar button', { hasText: 'demo_student' }).first();
        await expect(studentBtn).toBeVisible();
        await studentBtn.click();

        const mainPane = page.locator('section.msg-main');
        await expect(mainPane.getByText('Read-Only Snapshot')).toBeVisible();
        await expect(mainPane.getByText(/GPA:/)).toBeVisible();
        await expect(mainPane.getByText(/Current Load:/)).toBeVisible();

        const replyBox = mainPane.locator('textarea[placeholder^="Reply to"]');
        await replyBox.fill(replyText);
        await mainPane.getByRole('button', { name: 'Send', exact: true }).click();
      }
    );

    await Then('the advisor reply appears immediately inside the 1-to-1 thread (US26, US27)', async () => {
      const mainPane = page.locator('section.msg-main');
      await expect(mainPane.locator('.msg-stream')).toContainText(replyText);
      await captureEvidence(page, testInfo, 'US26-27-advisor-inbox-snapshot');
    });

    await When(
      'the advisor switches to Group Announcements and publishes a broadcast to DEMO-IS-24 (US28, US29)',
      async () => {
        await page.getByRole('button', { name: 'Group Announcements (Broadcast)' }).click();
        await expect(page.getByText('Publish Group Announcement')).toBeVisible();

        const publishCard = page.locator('section.card', {
          hasText: 'Publish Group Announcement',
        });
        const groupSelect = publishCard.locator('select');
        const demoOptVal = await groupSelect
          .locator('option', { hasText: 'DEMO-IS-24' })
          .first()
          .getAttribute('value');
        if (demoOptVal) {
          await groupSelect.selectOption(demoOptVal);
        }

        await publishCard
          .locator('textarea[placeholder*="Write an official announcement"]')
          .fill(announcementText);
        await publishCard.getByRole('button', { name: 'Publish Announcement' }).click();
      }
    );

    await Then(
      'the broadcast appears in Sent Announcements with a positive student delivery counter (US28, US29)',
      async () => {
        const sentCard = page.locator('section.card', { hasText: 'Sent Announcements' });
        const publishedArticle = sentCard.locator('article', { hasText: announcementText }).first();
        await expect(publishedArticle).toBeVisible();
        await expect(publishedArticle).toContainText(/Delivered:\s*[1-9]\d*/);
        await expect(publishedArticle).toContainText(/Read:\s*\d+\s*\/\s*[1-9]\d*/);
        await captureEvidence(page, testInfo, 'US28-29-advisor-announcement-broadcast');
      }
    );
  });
});
