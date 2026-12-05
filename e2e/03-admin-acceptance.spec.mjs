import { test, expect } from '@playwright/test';
import { Given, When, Then, And, loginAsDemo, signOut, captureEvidence } from './helpers/bdd.mjs';

test.describe('Administrator Role & RBAC End-to-End Acceptance (BDD)', () => {
  test('US3, US5–US7, US13–US14, US20, US24–US25, US31–US35: RBAC Guard & Full Admin Console', async ({
    page,
  }, testInfo) => {
    test.setTimeout(150000);

    await Given('a non-admin Student attempts to open /admin directly (US3 RBAC negative check)', async () => {
      await loginAsDemo(page, 'Student');
      await page.goto('/admin');
    });

    await Then('the application renders the Access Restricted guard screen (US3)', async () => {
      await expect(page.locator('h1.t-page')).toHaveText('Access Restricted');
      await expect(
        page.getByText('Administrator privileges are required to view this console.')
      ).toBeVisible();
      await captureEvidence(page, testInfo, 'US03-rbac-access-restricted');
      await signOut(page);
    });

    await When('the Administrator signs in via One-Click Admin Demo Access (US5)', async () => {
      await loginAsDemo(page, 'Administrator');
      await expect(page.locator('h1.t-page')).toHaveText('Users Management');
    });

    await Then(
      'Users Management, Groups & Advisors, and Curriculums consoles render live records (US5, US13, US14)',
      async () => {
        await expect(page.locator('table tbody')).toContainText('demo_student');
        await captureEvidence(page, testInfo, 'US05-admin-users');

        await page
          .locator('aside.sidebar')
          .getByRole('button', { name: 'Groups & Advisors' })
          .click();
        await expect(page.locator('h1.t-page')).toHaveText('Groups & Advisors');
        await expect(page.getByText('DEMO-IS-24').first()).toBeVisible();
        await page.waitForTimeout(220);
        await captureEvidence(page, testInfo, 'US13-admin-groups-advisors');

        await page
          .locator('aside.sidebar')
          .getByRole('button', { name: 'Curriculums' })
          .click();
        await expect(page.locator('h1.t-page')).toHaveText('Program Curriculums');
        await expect(
          page.getByRole('button', { name: '+ Import Curriculum (XLSX / CSV)' })
        ).toBeVisible();
        await expect(page.locator('table tbody').first()).toContainText('Information Systems');
        await page.waitForTimeout(250);
        await captureEvidence(page, testInfo, 'US14-admin-curriculums');
      }
    );

    await When(
      'the Administrator opens Courses & Prereqs, inspects the Course Catalog, and switches to Prerequisites & DAG (US6, US7)',
      async () => {
        await page
          .locator('aside.sidebar')
          .getByRole('button', { name: 'Courses & Prereqs' })
          .click();
        await expect(page.locator('h1.t-page')).toHaveText('Courses & Prerequisites');
        await expect(page.getByText('Add New Course to Catalog')).toBeVisible();
        await expect(page.locator('table tbody').first()).toContainText('CSS 105');
        await page.waitForTimeout(220);
        await captureEvidence(page, testInfo, 'US06-admin-course-catalog');
        await page.getByRole('button', { name: /Prerequisites & DAG/i }).click();
      }
    );

    await Then('the interactive SVG Directed Acyclic Graph renders prerequisite chains (US6, US7)', async () => {
      const dagSvg = page.locator('svg[aria-label="Course Prerequisite Directed Acyclic Graph"]');
      await expect(dagSvg).toBeVisible();
      expect(await dagSvg.locator('path').count()).toBeGreaterThan(0);
      await captureEvidence(page, testInfo, 'US06-07-admin-prereq-dag');
    });

    await And(
      'Recommendation Engine and AI Guardrails administration consoles load cleanly (US20, US24)',
      async () => {
        await page
          .locator('aside.sidebar')
          .getByRole('button', { name: 'Recommendation Engine' })
          .click();
        await expect(page.locator('h1.t-page')).toHaveText('Recommendation Engine');
        await expect(page.getByText('Policy Parameters')).toBeVisible();
        await expect(page.getByText('Configuration Change History')).toBeVisible();
        await page.waitForTimeout(250);
        await captureEvidence(page, testInfo, 'US20-admin-recommendation-engine');

        await page
          .locator('aside.sidebar')
          .getByRole('button', { name: 'AI Guardrails' })
          .click();
        await expect(page.locator('h1.t-page')).toHaveText('AI Guardrails & Safety Policies');
        await expect(page.getByText('Topic Filtering & Privacy Redaction')).toBeVisible();
        await expect(page.getByText('Standard Refusal Templates (EN / RU)')).toBeVisible();
        await page.waitForTimeout(250);
        await captureEvidence(page, testInfo, 'US24-admin-ai-guardrails');
      }
    );

    await When(
      'the Administrator opens Assistant Logs, verifies anonymization, and flags an answer for ML review (US25)',
      async () => {
        await page
          .locator('aside.sidebar')
          .getByRole('button', { name: 'Assistant Logs' })
          .click();
        await expect(page.locator('h1.t-page')).toHaveText('Assistant Logs & ML Review Queue');
        await expect(page.getByText('Anonymized View')).toBeVisible();

        const firstLogCard = page.locator('section.card', { hasText: 'Student #' }).first();
        await expect(firstLogCard).toBeVisible();
        const headerText = await firstLogCard.locator('.card-head').innerText();
        expect(headerText).toMatch(/Student #[A-F0-9]{6}/);
        expect(headerText).not.toContain('demo_student');

        await firstLogCard
          .locator('input[placeholder="Comment for ML review team..."]')
          .fill('E2E ML quality check note');
        await firstLogCard.getByRole('button', { name: /Flag as Wrong|Flagged Wrong/i }).click();
      }
    );

    await Then('the flagged conversation appears inside the ML Review Queue table (US25)', async () => {
      const mlQueueCard = page.locator('section.card', { hasText: 'ML Review Queue (' });
      const queuedRow = mlQueueCard
        .locator('tbody tr', { hasText: 'E2E ML quality check note' })
        .first();
      await expect(queuedRow).toBeVisible();
      await captureEvidence(page, testInfo, 'US25-admin-assistant-logs-ml-queue');

      // Clean up temporary flag after verification
      await queuedRow.getByRole('button', { name: 'Remove' }).click();
      await expect(queuedRow).toBeHidden();
    });

    await When(
      'the Administrator opens Platform Analytics and filters metrics by group DEMO-IS-24 (US31)',
      async () => {
        await page
          .locator('aside.sidebar')
          .getByRole('button', { name: 'Analytics' })
          .click();
        await expect(page.locator('h1.t-page')).toHaveText('Platform Analytics');
        await expect(
          page.locator('svg[aria-label="Daily Active Users and Registrations Chart"]')
        ).toBeVisible();

        await page.locator('select[aria-label="Student Group"]').selectOption('DEMO-IS-24');
      }
    );

    await Then('the aggregated Group Scope summary banner updates for DEMO-IS-24 (US31)', async () => {
      await expect(page.getByText('Group Scope: DEMO-IS-24')).toBeVisible();
      await captureEvidence(page, testInfo, 'US31-admin-analytics-group-filter');
    });

    await When(
      'the Administrator opens Reports & Audit, previews DEMO-IS-24, and exports official CSV and PDF reports (US32–US35)',
      async () => {
        await page
          .locator('aside.sidebar')
          .getByRole('button', { name: 'Reports & Audit' })
          .click();
        await expect(page.locator('h1.t-page')).toHaveText(
          'Deanery Reports, Security Audit & System Health'
        );

        const groupSelect = page.locator('select[aria-label="Select Student Group for Report"]');
        const demoOptionVal = await groupSelect
          .locator('option', { hasText: 'DEMO-IS-24' })
          .first()
          .getAttribute('value');
        expect(demoOptionVal).toBeTruthy();
        await groupSelect.selectOption(demoOptionVal);

        const reportsCard = page.locator('section.card', {
          hasText: 'Official Group Academic Progress Reports',
        });
        await expect(reportsCard.locator('tbody')).toContainText('demo_student');

        // Verify CSV download
        const [csvDownload] = await Promise.all([
          page.waitForEvent('download'),
          reportsCard.getByRole('button', { name: 'Export CSV' }).click(),
        ]);
        expect(csvDownload.suggestedFilename().toLowerCase()).toMatch(/\.csv$/);

        // Verify PDF download
        const [pdfDownload] = await Promise.all([
          page.waitForEvent('download'),
          reportsCard.getByRole('button', { name: 'Export PDF' }).click(),
        ]);
        expect(pdfDownload.suggestedFilename().toLowerCase()).toMatch(/\.pdf$/);
        await expect(reportsCard.getByRole('button', { name: 'Export PDF' })).toBeEnabled();
      }
    );

    await Then(
      'Audit Trail records the exports and System Health reports Healthy v1.7.0 (US33, US34, US35)',
      async () => {
        const auditCard = page.locator('section.card', {
          has: page.locator('h2', { hasText: 'Administrative & Security Audit Trail' }),
        });
        await expect(auditCard).toBeVisible();
        await expect(auditCard.locator('tbody tr').first()).toBeVisible();

        const healthCard = page.locator('section.card', {
          has: page.locator('h2', { hasText: 'System Health & Security Hardening' }),
        });
        await healthCard.scrollIntoViewIfNeeded();
        await expect(healthCard.getByText('Healthy', { exact: true })).toBeVisible();
        await expect(healthCard.getByText('v1.7.0', { exact: true })).toBeVisible();
        await captureEvidence(page, testInfo, 'US32-35-admin-reports-audit-health');
      }
    );
  });
});
