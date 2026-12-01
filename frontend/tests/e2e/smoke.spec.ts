import { expect, test } from '@playwright/test';

const ROUTES = [
  '/',
  '/overview',
  '/live',
  '/twin',
  '/forecast',
  '/scheduler',
  '/optimization',
  '/simulation',
  '/renewables',
  '/analytics',
  '/copilot',
  '/settings',
];

const VIEWPORTS = [
  { width: 1920, height: 1080 },
  { width: 1440, height: 900 },
  { width: 1280, height: 720 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 },
  { width: 360, height: 780 },
];

test('loads every route without console/page errors, runs scenarios, and checks responsive viewports', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors.push(`console.error: ${msg.text()}`);
    }
  });

  // 1. Landing -> verify LITHO x GRIDMIND hero + zero horizontal overflow -> Enter Control Room
  await page.goto('/');
  await expect(page.locator('#litho-loader')).toBeHidden({ timeout: 8000 });
  await expect(page.locator('#main-title')).toBeVisible({ timeout: 10000 });
  const landingOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 2
  );
  expect(landingOverflow, 'Horizontal overflow on /').toBe(false);
  await page.locator('#craft').scrollIntoViewIfNeeded();
  await page.locator('#modes').scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  await expect(page.getByText('CHOOSE SITE TOPOLOGY')).toBeVisible();
  await page.getByRole('button', { name: /Launch Control Room/i }).click();
  await expect(page).toHaveURL(/\/overview/);
  await expect(page.getByText('SIMULATED', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('LIVE', { exact: true }).first()).toBeVisible({ timeout: 10000 });

  // 2. Navigate every route and verify zero horizontal overflow
  for (const route of ROUTES.slice(1)) {
    await page.goto(route);
    await expect(page.locator('#main-content')).toBeVisible();
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2
    );
    expect(hasOverflow, `Horizontal overflow on ${route}`).toBe(false);
  }

  // 3. Simulation Lab: trigger Tier 1 & Tier 2 scenarios & reset
  await page.goto('/simulation');
  await page.getByRole('button', { name: /Sudden Arrivals/i }).click();
  await expect(page.getByText('ACTIVE: sudden_arrivals')).toBeVisible();

  await page.getByRole('button', { name: /Capacity Reduced 30%/i }).click();
  await expect(page.getByText('ACTIVE: capacity_reduction')).toBeVisible();

  await page.getByRole('button', { name: /Charger Failure/i }).click();
  await expect(page.getByText('ACTIVE: charger_failure')).toBeVisible();

  await page.getByRole('button', { name: /Grid Outage/i }).click();
  await expect(page.getByText('ACTIVE: grid_outage')).toBeVisible();

  await page.getByRole('button', { name: /Reset Seed State/i }).click();
  await expect(page.getByText('ACTIVE: normal')).toBeVisible();

  // 4. Copilot query: "Why did EV-14 get delayed?"
  await page.goto('/copilot');
  await page.getByRole('button', { name: 'Why did EV-14 get delayed?' }).click();
  await expect(page.getByText(/bay/i)).toBeVisible();

  // 5. Responsive check across all 6 required viewports
  for (const vp of VIEWPORTS) {
    await page.setViewportSize(vp);
    await page.goto('/overview');
    await expect(page.locator('#main-content')).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2
    );
    expect(overflow, `Horizontal overflow at ${vp.width}x${vp.height}`).toBe(false);
  }

  expect(errors, `Browser errors detected: ${errors.join('\n')}`).toEqual([]);
});
