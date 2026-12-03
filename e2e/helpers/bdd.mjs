import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';

const SCREENSHOTS_DIR = path.resolve('e2e/screenshots');

/**
 * Lightweight Gherkin-style BDD step wrappers built on native Playwright `test.step`.
 * Produces a structured Given / When / Then / And tree inside the HTML acceptance report.
 */
export async function Given(title, fn) {
  return test.step(`Given ${title}`, fn);
}

export async function When(title, fn) {
  return test.step(`When ${title}`, fn);
}

export async function Then(title, fn) {
  return test.step(`Then ${title}`, fn);
}

export async function And(title, fn) {
  return test.step(`And ${title}`, fn);
}

/**
 * Captures a clean PNG acceptance screenshot to `e2e/screenshots/<name>.png`
 * and attaches it directly to the Playwright HTML report for PMIS Section 7 documentation.
 */
export async function captureEvidence(page, testInfo, name, { fullPage = true } = {}) {
  fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
  const safeName = String(name || 'evidence')
    .replace(/[^a-z0-9_-]+/gi, '-')
    .replace(/^-+|-+$/g, '');
  const outPath = path.join(SCREENSHOTS_DIR, `${safeName}.png`);
  await page.screenshot({ path: outPath, fullPage });
  await testInfo.attach(safeName, {
    path: outPath,
    contentType: 'image/png',
  });
  return outPath;
}

/**
 * Authenticates via One-Click Reviewer Demo Login on the login screen.
 * @param {import('@playwright/test').Page} page
 * @param {'Student' | 'Advisor' | 'Administrator'} role
 */
export async function loginAsDemo(page, role) {
  await page.context().clearCookies();
  await page.goto('/');
  const demoBtn = page.getByTestId(`demo-login-${role.toLowerCase()}`);
  await expect(demoBtn).toBeVisible();
  await demoBtn.click();
  await expect(page.locator('aside.sidebar')).toBeVisible({ timeout: 25000 });
}

/**
 * Signs out cleanly via the sidebar Sign Out button and verifies return to the Login screen.
 */
export async function signOut(page) {
  const signOutBtn = page.getByRole('button', { name: 'Sign out' });
  await expect(signOutBtn).toBeVisible();
  await signOutBtn.click();
  await expect(page.getByTestId('demo-login-student')).toBeVisible({ timeout: 15000 });
}
