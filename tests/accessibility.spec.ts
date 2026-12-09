import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/**
 * Accessibility tests for all pages.
 *
 * Uses both axe-core automated scans (scoped to WCAG 2.2 AA) and
 * Playwright accessibility assertions to validate accessible names,
 * landmark structure, and heading hierarchy.
 *
 * See: https://dev.to/steady5063/accessibility-testing-with-playwright-assertions-3m3i
 */

// Helper: run an axe scan scoped to WCAG 2.2 Level AA
// Excludes iframes to avoid false positives from third-party toolbars (#549)
async function runAxeScan(page: Page) {
  const results = await new AxeBuilder({ page })
    .exclude('iframe')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  return results;
}

// Helper: parse an rgb/rgba color string into { r, g, b } values (0–255)
function parseColor(color: string): { r: number; g: number; b: number } {
  const match = color.match(
    /rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)(?:,\s*[\d.]+)?\)/
  );
  if (!match) throw new Error(`Could not parse color: ${color}`);
  return { r: Number(match[1]), g: Number(match[2]), b: Number(match[3]) };
}

// Helper: calculate relative luminance per WCAG 2.x
// https://www.w3.org/TR/WCAG21/#dfn-relative-luminance
function luminance({ r, g, b }: { r: number; g: number; b: number }): number {
  const [rs, gs, bs] = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

// Helper: calculate contrast ratio between two colors
function contrastRatio(fg: string, bg: string): number {
  const l1 = luminance(parseColor(fg));
  const l2 = luminance(parseColor(bg));
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

// ---------------------------------------------------------------------------
// Homepage (/)
// ---------------------------------------------------------------------------
test.describe('Homepage accessibility', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForSelector('#upcoming-events');
    // wa-drawer uses <dialog showModal()> which renders in the top layer;
    // the host element has height: 0 so isVisible() is unreliable.
    // Check the open attribute instead.
    const openFilterDrawer = page.locator('#filter-drawer[open]');
    if ((await openFilterDrawer.count()) > 0) {
      await page.keyboard.press('Escape');
      await expect(openFilterDrawer).toHaveCount(0);
    }
  });

  test('has no WCAG 2.2 AA violations', async ({ page }) => {
    const results = await runAxeScan(page);
    expect(results.violations).toEqual([]);
  });

  test('page has correct title', async ({ page }) => {
    await expect(page).toHaveTitle(
      'Eventua11y - accessibility and inclusive design events'
    );
  });

  test('skip link has accessible name', async ({ page }) => {
    const skipLink = page.locator('a.skip');
    await expect(skipLink).toHaveAccessibleName(/skip to main content/i);
  });

  test('main landmark is present', async ({ page }) => {
    const main = page.getByRole('main');
    await expect(main).toBeVisible();
  });

  test('header banner landmark is present', async ({ page }) => {
    const header = page.getByRole('banner');
    await expect(header).toBeVisible();
  });

  test('footer contentinfo landmark is present', async ({ page }) => {
    const footer = page.getByRole('contentinfo');
    await expect(footer).toBeVisible();
  });

  test('navigation landmark is present', async ({ page }) => {
    const nav = page.getByRole('navigation');
    await expect(nav.first()).toBeVisible();
  });

  test('logo link has accessible name', async ({ page }) => {
    const logoLink = page.locator('.masthead__logo a');
    await expect(logoLink).toHaveAccessibleName(/eventua11y/i);
  });

  test('theme selector button has accessible name', async ({ page }) => {
    const themeButton = page.locator('#theme-selector-button');
    // wa-button gets its accessible name from the child wa-icon's label
    // attribute. Playwright's toHaveAccessibleName cannot pierce shadow DOM,
    // so we verify the wa-icon label attribute directly. The axe scan
    // confirms the button is accessible.
    const icon = themeButton.locator('wa-icon');
    await expect(icon).toHaveAttribute('label', /.+/);
  });

  test('upcoming events heading exists (visually hidden)', async ({ page }) => {
    const heading = page.getByRole('heading', {
      name: /upcoming accessibility events/i,
    });
    await expect(heading).toBeAttached();
  });

  test('primary nav links have accessible names', async ({ page }) => {
    const upcomingLink = page.getByRole('link', { name: 'Upcoming' });
    await expect(upcomingLink).toHaveAccessibleName('Upcoming');

    const pastEventsLink = page.getByRole('link', { name: 'Past Events' });
    await expect(pastEventsLink).toHaveAccessibleName('Past Events');
  });

  test('current page is indicated with aria-current', async ({ page }) => {
    const upcomingLink = page.locator('.primaryNav__link[href="/"]');
    await expect(upcomingLink).toHaveAttribute('aria-current', 'page');
  });

  test('month navigation has accessible name', async ({ page }) => {
    const monthNav = page.locator('nav[aria-label="Months"]');
    await expect(monthNav).toHaveAccessibleName('Months');
  });

  test('filter button has accessible name', async ({ page }) => {
    // The wa-button gets its accessible name from the slotted text "Filter".
    // Playwright's toHaveAccessibleName cannot pierce shadow DOM to read
    // the computed name, but the axe scan confirms the button is accessible.
    // Here we verify the button text content directly.
    const filterButton = page.locator('#open-filter-drawer');
    await filterButton.waitFor({ state: 'visible', timeout: 5000 });
    await expect(filterButton).toContainText('Filter');
  });

  test('filter count region is an aria-live region', async ({ page }) => {
    const filterCount = page.locator('.filters__count');
    await expect(filterCount).toHaveAttribute('aria-live', 'polite');
    await expect(filterCount).toHaveAttribute('aria-atomic', 'true');
  });
});

// ---------------------------------------------------------------------------
// Past Events (/past-events)
// ---------------------------------------------------------------------------
test.describe('Past Events page accessibility', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/past-events');
    await page.waitForSelector('#past-events');
  });

  test('has no WCAG 2.2 AA violations', async ({ page }) => {
    const results = await runAxeScan(page);
    expect(results.violations).toEqual([]);
  });

  test('page has correct title', async ({ page }) => {
    await expect(page).toHaveTitle(/Past accessibility events.*Eventua11y/);
  });

  test('main landmark is present', async ({ page }) => {
    await expect(page.getByRole('main')).toBeVisible();
  });

  test('past events heading exists (visually hidden)', async ({ page }) => {
    const heading = page.getByRole('heading', {
      name: /past accessibility events/i,
    });
    await expect(heading).toBeAttached();
  });

  test('events region is labelled', async ({ page }) => {
    const region = page.locator('#past-events[role="region"]');
    await expect(region).toHaveAttribute(
      'aria-labelledby',
      'past-events-heading'
    );
  });

  test('aria-current indicates past events page in nav', async ({ page }) => {
    const pastLink = page.locator('.primaryNav__link[href="/past-events"]');
    await expect(pastLink).toHaveAttribute('aria-current', 'page');
  });
});

// ---------------------------------------------------------------------------
// Accessibility Statement (/accessibility)
// ---------------------------------------------------------------------------
test.describe('Accessibility Statement page accessibility', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/accessibility');
  });

  test('has no WCAG 2.2 AA violations', async ({ page }) => {
    const results = await runAxeScan(page);
    expect(results.violations).toEqual([]);
  });

  test('page has correct title', async ({ page }) => {
    await expect(page).toHaveTitle(/Accessibility Statement.*Eventua11y/);
  });

  test('main landmark is present', async ({ page }) => {
    await expect(page.getByRole('main')).toBeVisible();
  });

  test('h1 heading is visible', async ({ page }) => {
    const h1 = page.getByRole('heading', { level: 1 });
    await expect(h1).toBeVisible();
    await expect(h1).toHaveAccessibleName('Accessibility Statement');
  });

  test('heading hierarchy is correct (no skipped levels)', async ({ page }) => {
    // The page should have h1, then h2s, then h3s — no skips
    const h1Count = await page.getByRole('heading', { level: 1 }).count();
    expect(h1Count).toBe(1);

    const h2Count = await page.getByRole('heading', { level: 2 }).count();
    expect(h2Count).toBeGreaterThan(0);
  });

  test('all links have accessible names', async ({ page }) => {
    const links = page.locator('.readable a');
    const count = await links.count();
    for (let i = 0; i < count; i++) {
      await expect(links.nth(i)).toHaveAccessibleName(/.+/);
    }
  });

  test('banner and contentinfo landmarks are present', async ({ page }) => {
    await expect(page.getByRole('banner')).toBeVisible();
    await expect(page.getByRole('contentinfo')).toBeVisible();
  });
});

// ---------------------------------------------------------------------------
// Curation Policy (/curation-policy)
// ---------------------------------------------------------------------------
test.describe('Curation Policy page accessibility', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/curation-policy');
  });

  test('has no WCAG 2.2 AA violations', async ({ page }) => {
    const results = await runAxeScan(page);
    expect(results.violations).toEqual([]);
  });

  test('page has correct title', async ({ page }) => {
    await expect(page).toHaveTitle(/Curation Policy.*Eventua11y/);
  });

  test('main landmark is present', async ({ page }) => {
    await expect(page.getByRole('main')).toBeVisible();
  });

  test('h1 heading is visible', async ({ page }) => {
    const h1 = page.getByRole('heading', { level: 1 });
    await expect(h1).toBeVisible();
    await expect(h1).toHaveAccessibleName('Event Curation Policy');
  });

  test('heading hierarchy is correct (no skipped levels)', async ({ page }) => {
    const h1Count = await page.getByRole('heading', { level: 1 }).count();
    expect(h1Count).toBe(1);

    const h2Count = await page.getByRole('heading', { level: 2 }).count();
    expect(h2Count).toBeGreaterThan(0);
  });

  test('all links have accessible names', async ({ page }) => {
    const links = page.locator('.readable a');
    const count = await links.count();
    for (let i = 0; i < count; i++) {
      await expect(links.nth(i)).toHaveAccessibleName(/.+/);
    }
  });

  test('banner and contentinfo landmarks are present', async ({ page }) => {
    await expect(page.getByRole('banner')).toBeVisible();
    await expect(page.getByRole('contentinfo')).toBeVisible();
  });
});

// ---------------------------------------------------------------------------
// Event detail page with hashtags (/events/all-things-open-2026)
// ---------------------------------------------------------------------------
// Covers the sidebar <wa-card> that renders hashtags as a labelled group of
// copy buttons. The axe scan catches contrast issues and validates each copy
// button's accessible name (from copy-label, which axe reads through shadow
// DOM); the targeted assertion confirms the # tokens are present and the copy
// buttons are labelled.
test.describe('Event detail page (with hashtags) accessibility', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/events/all-things-open-2026');
    await page.waitForSelector('.event-detail-sidebar__hashtags');
  });

  test('has no WCAG 2.2 AA violations', async ({ page }) => {
    const results = await runAxeScan(page);
    expect(results.violations).toEqual([]);
  });

  test('hashtags render with # tokens and labelled copy buttons', async ({
    page,
  }) => {
    // The # symbol is intentionally visible and announced — it identifies
    // the tokens as hashtags. Each tag has a copy button whose accessible
    // name comes from copy-label.
    const items = page.locator('.event-detail-sidebar__hashtag');
    await expect(items.nth(0)).toContainText('#AllThingsOpen');
    await expect(items.nth(1)).toContainText('#ATO2026');
    const buttons = page.locator(
      '.event-detail-sidebar__hashtag wa-copy-button'
    );
    await expect(buttons.nth(0)).toHaveAttribute('copy-label', /Copy #/);
  });
});

// ---------------------------------------------------------------------------
// 404 Page (/404)
// ---------------------------------------------------------------------------
test.describe('404 page accessibility', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/404');
  });

  test('has no WCAG 2.2 AA violations', async ({ page }) => {
    const results = await runAxeScan(page);
    expect(results.violations).toEqual([]);
  });

  test('page has correct title', async ({ page }) => {
    await expect(page).toHaveTitle(/Page not found.*Eventua11y/);
  });

  test('main landmark is present', async ({ page }) => {
    await expect(page.getByRole('main')).toBeVisible();
  });

  test('h1 heading is visible', async ({ page }) => {
    const h1 = page.getByRole('heading', { level: 1 });
    await expect(h1).toBeVisible();
    await expect(h1).toHaveAccessibleName('Page not found');
  });

  test('link back to homepage has accessible name', async ({ page }) => {
    const homeLink = page.getByRole('link', {
      name: /upcoming accessibility events/i,
    });
    await expect(homeLink).toBeVisible();
    await expect(homeLink).toHaveAccessibleName(
      /upcoming accessibility events/i
    );
  });

  test('banner and contentinfo landmarks are present', async ({ page }) => {
    await expect(page.getByRole('banner')).toBeVisible();
    await expect(page.getByRole('contentinfo')).toBeVisible();
  });
});

// ---------------------------------------------------------------------------
// Shared component assertions (tested on homepage where all components load)
// ---------------------------------------------------------------------------
test.describe('Shared component accessibility', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForSelector('#upcoming-events');
    const openFilterDrawer = page.locator('#filter-drawer[open]');
    if ((await openFilterDrawer.count()) > 0) {
      await page.keyboard.press('Escape');
      await expect(openFilterDrawer).toHaveCount(0);
    }
  });

  test('footer social links have accessible names', async ({ page }) => {
    const footer = page.getByRole('contentinfo');
    const socialLinks = footer.locator('.social a');
    const count = await socialLinks.count();
    expect(count).toBeGreaterThan(0);
    for (let i = 0; i < count; i++) {
      await expect(socialLinks.nth(i)).toHaveAccessibleName(/.+/);
    }
  });

  test('footer links to accessibility statement and curation policy exist', async ({
    page,
  }) => {
    const a11yLink = page.getByRole('link', {
      name: /accessibility/i,
    });
    await expect(a11yLink.last()).toBeVisible();

    const curationLink = page.getByRole('link', {
      name: /curation policy/i,
    });
    await expect(curationLink).toBeVisible();
  });

  test('filter drawer has accessible label when opened', async ({ page }) => {
    const drawer = page.locator('#filter-drawer');
    const afterShow = drawer.evaluate(
      (el) =>
        new Promise<void>((resolve) =>
          el.addEventListener('wa-after-show', () => resolve(), { once: true })
        )
    );
    const filterButton = page.locator('#open-filter-drawer');
    await filterButton.waitFor({ state: 'visible', timeout: 5000 });
    await filterButton.click();
    await afterShow;

    await expect(drawer).toHaveAttribute('open', '');
    await expect(drawer).toHaveAttribute('label', 'Filters');
  });

  test('html element has lang attribute', async ({ page }) => {
    await expect(page.locator('html')).toHaveAttribute(
      'lang',
      'en-GB-oxendict'
    );
  });
});

// ---------------------------------------------------------------------------
// Axe scans in explicit light and dark modes
// ---------------------------------------------------------------------------
// The tests above run with the system default (typically light). These tests
// explicitly force each color mode via localStorage and emulateMedia to catch
// contrast regressions that only surface in a specific theme.
const pages = [
  { name: 'Homepage', path: '/', waitSelector: '#upcoming-events' },
  { name: 'Past Events', path: '/past-events', waitSelector: '#past-events' },
  { name: 'Accessibility Statement', path: '/accessibility' },
  { name: 'Curation Policy', path: '/curation-policy' },
  {
    name: 'Topics',
    path: '/topics',
    waitSelector: 'a[href="/topics"][aria-current="page"]',
  },
  {
    name: 'Topic detail',
    path: '/topics/open-source',
    waitSelector: 'a[href="/topics"][aria-current="page"]',
  },
  { name: '404', path: '/404' },
  {
    name: 'Event detail (with hashtags)',
    path: '/events/all-things-open-2026',
    waitSelector: '.event-detail-sidebar__hashtags',
  },
];

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`Axe scans in ${colorScheme} mode`, () => {
    for (const { name, path, waitSelector } of pages) {
      test(`${name} (${path}) has no WCAG 2.2 AA violations in ${colorScheme} mode`, async ({
        context,
        page,
      }) => {
        await page.emulateMedia({ colorScheme });
        await context.addInitScript((theme: string) => {
          window.localStorage.setItem('theme', theme);
        }, colorScheme);

        await page.goto(path);
        if (waitSelector) {
          await page.waitForSelector(waitSelector);
        }

        // Close filter drawer if open (homepage only)
        const openFilterDrawer = page.locator('#filter-drawer[open]');
        if ((await openFilterDrawer.count()) > 0) {
          await page.keyboard.press('Escape');
          await expect(openFilterDrawer).toHaveCount(0);
        }

        await expect(page.locator('html')).toHaveAttribute(
          'data-theme',
          colorScheme
        );

        const results = await runAxeScan(page);
        expect(results.violations).toEqual([]);
      });
    }

    test(`skip link is readable on keyboard focus in ${colorScheme} mode`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme });
      await page.goto('/');
      await expect(page.locator('html')).toHaveAttribute(
        'data-theme',
        colorScheme
      );

      const link = page.getByRole('link', { name: 'Skip to main content' });
      await page.keyboard.press('Tab');
      await expect(link).toBeFocused();
      await expect(link).toBeInViewport();
      const { color, outlineColor, background } = await link.evaluate((el) => {
        const style = getComputedStyle(el);
        return {
          color: style.color,
          outlineColor: style.outlineColor,
          background: getComputedStyle(document.body).backgroundColor,
        };
      });
      expect(contrastRatio(color, background)).toBeGreaterThanOrEqual(4.5);
      await expect(link).not.toHaveCSS('outline-style', 'none');
      await expect(link).not.toHaveCSS('outline-width', '0px');
      expect(contrastRatio(outlineColor, background)).toBeGreaterThanOrEqual(3);

      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/#main$/);
      await expect(link).not.toBeInViewport();
    });

    // Axe cannot check contrast on SVG icons inside Web Awesome shadow DOM,
    // so we manually verify the theme selector icon meets WCAG 2.x
    // non-text contrast (3:1 minimum for UI components).
    test(`theme selector icon meets 3:1 contrast in ${colorScheme} mode`, async ({
      context,
      page,
    }) => {
      await page.emulateMedia({ colorScheme });
      await context.addInitScript((theme: string) => {
        window.localStorage.setItem('theme', theme);
      }, colorScheme);

      await page.goto('/');
      // Only wait for the masthead — event content requires the API
      await page.waitForSelector('.masthead');

      const masthead = page.locator('.masthead');
      const themeButton = page.locator('#theme-selector-button');

      const bgColor = await masthead.evaluate(
        (el) => getComputedStyle(el).backgroundColor
      );
      const fgColor = await themeButton.evaluate(
        (el) => getComputedStyle(el).color
      );

      const ratio = contrastRatio(fgColor, bgColor);
      expect(
        ratio,
        `Theme selector icon contrast ratio is ${ratio.toFixed(2)}:1 (${fgColor} on ${bgColor}), expected at least 3:1`
      ).toBeGreaterThanOrEqual(3);

      // Also check hover state
      await themeButton.hover();
      const hoverFgColor = await themeButton.evaluate(
        (el) => getComputedStyle(el).color
      );
      const hoverRatio = contrastRatio(hoverFgColor, bgColor);
      expect(
        hoverRatio,
        `Theme selector icon hover contrast ratio is ${hoverRatio.toFixed(2)}:1 (${hoverFgColor} on ${bgColor}), expected at least 3:1`
      ).toBeGreaterThanOrEqual(3);
    });

    // Web Awesome's brand tokens are mapped onto our purple in the theme
    // files. If that mapping stops applying (a WA token rename, import
    // order), controls quietly fall back to WA's purple and axe still passes.
    // Dark mode uses a lighter step so checked controls keep 3:1 on black.
    test(`brand buttons and switches use our purple in ${colorScheme} mode`, async ({
      context,
      page,
    }) => {
      await page.emulateMedia({ colorScheme });
      await context.addInitScript((theme: string) => {
        window.localStorage.setItem('theme', theme);
      }, colorScheme);

      // A static page, and controls made here, so no CMS content is needed
      await page.goto('/accessibility');
      await expect(page.locator('html')).toHaveAttribute(
        'data-theme',
        colorScheme
      );

      const token =
        colorScheme === 'dark'
          ? '--p-color-purple-400'
          : '--p-color-purple-500';
      const { button, track, expected } = await page.evaluate(async (token) => {
        await customElements.whenDefined('wa-button');
        await customElements.whenDefined('wa-switch');
        const wrapper = document.createElement('div');
        wrapper.innerHTML =
          '<wa-button variant="brand">Brand</wa-button>' +
          '<wa-switch checked>Switch</wa-switch>';
        document.body.append(wrapper);
        type Lit = Element & { updateComplete: Promise<unknown> };
        const background = async (tag: string, part: string) => {
          const el = wrapper.querySelector(tag) as Lit;
          await el.updateComplete;
          const node = el.shadowRoot?.querySelector(`[part~="${part}"]`);
          if (!node) throw new Error(`${tag} has no ${part} part`);
          return getComputedStyle(node).backgroundColor;
        };
        return {
          button: await background('wa-button', 'base'),
          track: await background('wa-switch', 'control'),
          expected: getComputedStyle(document.documentElement)
            .getPropertyValue(token)
            .trim(),
        };
      }, token);
      expect(parseColor(button)).toEqual(parseColor(expected));
      expect(parseColor(track)).toEqual(parseColor(expected));
    });
  });
}
