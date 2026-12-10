import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { saveAxeResults } from './axe-report';

/**
 * E2E tests for individual event detail pages (/events/[slug]).
 *
 * These tests require at least one event in the test dataset to have a slug.
 * Currently the following test slugs exist:
 *   - interact-london
 *   - agile-testing-days-2024
 *   - wearedevelopers-accessibility-ai-day
 */

// Helper: run an axe scan scoped to WCAG 2.2 Level AA
async function runAxeScan(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  saveAxeResults(results);
  return results;
}

// Use a known slug from the test dataset
const TEST_SLUG = 'interact-london';
const TEST_EVENT_TITLE = 'Interact London';

test.describe('Event detail page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(`/events/${TEST_SLUG}`);
  });

  test('has correct page title', async ({ page }) => {
    await expect(page).toHaveTitle(new RegExp(TEST_EVENT_TITLE));
    await expect(page).toHaveTitle(/Eventua11y/);
  });

  test('displays event title as h1', async ({ page }) => {
    const h1 = page.getByRole('heading', { level: 1 });
    await expect(h1).toBeVisible();
    await expect(h1).toHaveText(TEST_EVENT_TITLE);
  });

  test('has no WCAG 2.2 AA violations', async ({ page }) => {
    const results = await runAxeScan(page);
    expect(results.violations).toEqual([]);
  });

  test('main landmark is present', async ({ page }) => {
    const main = page.getByRole('main');
    await expect(main).toBeVisible();
  });

  test('header banner landmark is present', async ({ page }) => {
    const banner = page.getByRole('banner');
    await expect(banner).toBeVisible();
  });

  test('footer contentinfo landmark is present', async ({ page }) => {
    const footer = page.getByRole('contentinfo');
    await expect(footer).toBeVisible();
  });

  test('page contains JSON-LD structured data', async ({ page }) => {
    const jsonLd = page.locator('script[type="application/ld+json"]');
    await expect(jsonLd).toBeAttached();
    const content = await jsonLd.innerHTML();
    const data = JSON.parse(content);
    expect(data['@type']).toBe('Event');
    expect(data.name).toBe(TEST_EVENT_TITLE);
  });

  test('og:type meta tag is set to event', async ({ page }) => {
    const ogType = page.locator('meta[property="og:type"]');
    await expect(ogType).toHaveAttribute('content', 'event');
  });

  test('og:title includes event name', async ({ page }) => {
    const ogTitle = page.locator('meta[property="og:title"]');
    const content = await ogTitle.getAttribute('content');
    expect(content).toContain(TEST_EVENT_TITLE);
  });

  test('meta description is set', async ({ page }) => {
    const metaDesc = page.locator('meta[name="description"]');
    const content = await metaDesc.getAttribute('content');
    expect(content).toBeTruthy();
    expect(content!.length).toBeGreaterThan(0);
  });

  test('html element has lang attribute', async ({ page }) => {
    await expect(page.locator('html')).toHaveAttribute(
      'lang',
      'en-GB-oxendict'
    );
  });
});

// Slug stable in both production and test datasets; hashtags: ["AllThingsOpen", "ATO2026"]
const ALL_THINGS_OPEN_SLUG = 'all-things-open-2026';

test('shows the year on event and session dates', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2020-01-01T00:00:00Z'));
  await page.goto(`/events/${ALL_THINGS_OPEN_SLUG}`);

  const eventDates = page.locator('.event-detail__header .event__dateRange');
  const childStart = page
    .locator('.event-detail__children .event__dateRange > time')
    .first();
  await expect(eventDates).toContainText(/\b2026\b/);
  await expect(childStart).toContainText(/\b2026\b/);
});

test.describe('Event detail page - sidebar hashtags', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(`/events/${ALL_THINGS_OPEN_SLUG}`);
  });

  test('sidebar hashtags list is present', async ({ page }) => {
    const hashtags = page.locator('.event-detail-sidebar__hashtags');
    await expect(hashtags).toBeVisible();
  });

  test('hashtags group has a "Hashtags" heading', async ({ page }) => {
    await expect(page.getByRole('heading', { name: 'Hashtags' })).toBeVisible();
  });

  test('each hashtag renders as a list item with the # prefix', async ({
    page,
  }) => {
    // These values come from Sanity editorial content and could change if the
    // event record is updated.
    const items = page.locator('.event-detail-sidebar__hashtag');
    await expect(items).toHaveCount(2);
    await expect(items.nth(0)).toContainText('#AllThingsOpen');
    await expect(items.nth(1)).toContainText('#ATO2026');
  });

  test('each hashtag has a copy button that copies the tag with its #', async ({
    page,
  }) => {
    const buttons = page.locator(
      '.event-detail-sidebar__hashtag wa-copy-button'
    );
    await expect(buttons).toHaveCount(2);
    // The copied value includes the leading # so it is paste-ready, and
    // copy-label supplies the button's accessible name.
    await expect(buttons.nth(0)).toHaveAttribute('value', '#AllThingsOpen');
    await expect(buttons.nth(0)).toHaveAttribute(
      'copy-label',
      'Copy #AllThingsOpen'
    );
  });

  test('hashtags group is the last section inside the sidebar card', async ({
    page,
  }) => {
    // Inspect the light-DOM children of the card's content wrapper. A CSS
    // '> *:last-child' locator would pierce the wa-card shadow DOM and also
    // match its internal <footer part="footer">, so use evaluate instead.
    const lastChildClass = await page.evaluate(() => {
      const content = document.querySelector('.event-detail-sidebar__content');
      const children = content ? Array.from(content.children) : [];
      return children.at(-1)?.className ?? '';
    });
    expect(lastChildClass).toContain('event-detail-sidebar__hashtags-group');
  });
});

test.describe('Event detail page - 404 handling', () => {
  test('non-existent slug returns the 404 page without redirecting', async ({
    page,
  }) => {
    const path = '/events/this-event-does-not-exist-12345';
    const response = await page.goto(path);
    expect(response?.status()).toBe(404);
    expect(new URL(page.url()).pathname).toBe(path);
    await expect(
      page.getByRole('heading', { name: 'Page not found', level: 1 })
    ).toBeVisible();
  });
});
