import { test, expect } from '@playwright/test';

test('has application title', async ({ page }) => {
  // Go to the local dev server
  await page.goto('/');
  // Next.js metadata title renders "통합업무지원시스템"
  const title = await page.title();
  expect(title).toMatch(/통합업무지원시스템/);
});
