import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const raceActivity = {
  run_id: 990001,
  name: 'Fixture Half Marathon',
  distance: 21_100,
  moving_time: '2:00:00',
  elapsed_time: '2:04:00',
  start_time_utc_ms: Date.UTC(2026, 6, 20),
  workout_type: 1,
  start_date_local: '2026-07-20 08:00:00',
  start_time_local_ms: Date.UTC(2026, 6, 20, 8, 0, 0),
  month_key: '2026-07',
  year_key: '2026',
  location_country: '上海市, 中国',
  weather_temperature: 25.2,
  average_heartrate: 151,
  elevation_gain: 30,
  average_speed: 2.93,
};
const regularActivity = {
  ...raceActivity,
  run_id: 990002,
  name: 'Fixture Regular Run',
  distance: 10_000,
  workout_type: null,
  weather_temperature: undefined,
};
const recentActivity = {
  ...regularActivity,
  run_id: 990003,
  name: 'Fixture Recent Run',
  start_time_utc_ms: Date.UTC(2026, 7, 31, 0, 0),
  start_date_local: '2026-08-31 08:00:00',
  start_time_local_ms: Date.UTC(2026, 7, 31, 8, 0, 0),
  month_key: '2026-08',
  year_key: '2026',
};
const raceRoute = '_p~iF~ps|U_ulLnnqC_mqNvxq`@';

const revision = 'a'.repeat(64);
const useEventFixture = async (
  page: Page,
  activities: Array<Record<string, unknown>> = [raceActivity],
  snapshotRevision = revision
) => {
  const routes = activities.some(
    (activity) => activity.run_id === raceActivity.run_id
  )
    ? { [raceActivity.run_id]: raceRoute }
    : {};
  await page.route('**/data/activities.json', (route) =>
    route.fulfill({
      json: {
        activities,
        revision: snapshotRevision,
        checked_at: '2026-12-01T12:00:00Z',
        changed_at: '2026-12-01T12:00:00Z',
      },
    })
  );
  await page.route('**/data/routes/**', (route) =>
    route.fulfill({ json: routes })
  );
};

const routeCases = [
  { path: '/', navLabel: '首页', content: '#events' },
  { path: '/heatmap', navLabel: '热力图', content: '[data-heat-key]' },
  { path: '/events', navLabel: '赛事记录', content: '[data-event-id]' },
];

test.describe('app smoke', () => {
  test.beforeEach(async ({ page }) => {
    await useEventFixture(page);
  });
  for (const { path, navLabel, content } of routeCases) {
    test(`${path} renders`, async ({ page }) => {
      await page.goto(path);

      await expect(
        page.getByRole('link', { name: /Running Page/ })
      ).toBeVisible();
      await expect(page.getByRole('link', { name: navLabel })).toBeVisible();
      await expect(page.locator(content).first()).toBeVisible();
      await expect(page.locator('footer')).toHaveText(
        /^© \d{4} Running Page\. All kilometers counted\.$/
      );
    });
  }

  test('unknown routes render the not-found page', async ({ page }) => {
    await page.goto('/missing-page');

    await expect(page.getByRole('heading', { name: '404' })).toBeVisible();
  });

  test('keeps the first load quiet and shows the home modules when data arrives', async ({
    page,
  }) => {
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let reads = 0;
    await page.route('**/data/activities.json', async (route) => {
      reads++;
      await held;
      await route.fallback();
    });
    const manifestRequest = page.waitForRequest('**/data/activities.json');
    try {
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      await manifestRequest;
      await expect(page.getByRole('navigation')).toBeVisible();
      await expect(page.getByRole('main')).toHaveAttribute('aria-busy', 'true');
      await expect(
        page.getByText('正在加载公开活动', { exact: false })
      ).toHaveCount(0);
      await expect(page.locator('footer')).not.toBeInViewport();
      await expect(
        page.getByRole('cell', { name: raceActivity.name })
      ).toHaveCount(0);
    } finally {
      release();
    }
    await expect(
      page.getByText('Total Distance', { exact: true })
    ).toBeVisible();
    await expect(page.locator('#events')).toBeVisible();
    await expect(page.locator('#activity-log')).toBeVisible();
    await expect(page.locator('#map-panel')).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Next month' })
    ).toBeVisible();
    await expect(
      page.getByText('Monthly Distance', { exact: true })
    ).toBeVisible();
    await expect(page.getByRole('main')).not.toHaveAttribute(
      'aria-busy',
      'true'
    );
    expect(reads).toBe(1);
  });

  test('recovers from a failed first manifest request using the retry button', async ({
    page,
  }) => {
    await page.route(
      '**/data/activities.json',
      (route) => route.fulfill({ status: 503 }),
      { times: 1 }
    );
    await page.goto('/');
    await expect(page.getByText('公开活动暂时无法加载。')).toBeVisible();
    await page.getByRole('button', { name: '重试', exact: true }).click();
    await expect(
      page.getByRole('cell', { name: raceActivity.name })
    ).toBeVisible();
  });

  test('shows hours when the latest run was less than one day ago', async ({
    page,
  }) => {
    await page.clock.setFixedTime(new Date('2026-08-31T10:30:00Z'));
    await useEventFixture(page, [recentActivity]);

    await page.goto('/');

    await expect(
      page.getByText('last run 10 hours ago', { exact: true })
    ).toBeVisible();
  });

  test('MapCN is the only map renderer', async ({ page }) => {
    const pageErrors: Error[] = [];
    const mapMetadataRequests: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error));
    page.on('request', (request) => {
      if (
        request.url().includes('dark-matter-gl-style/style.json') ||
        request.url().endsWith('/tiles.json')
      ) {
        mapMetadataRequests.push(request.url());
      }
    });

    await page.goto('/');

    await expect(page.locator('.maplibregl-map').first()).toBeVisible();
    await expect(page.locator('.maplibregl-ctrl-attrib')).toBeHidden();
    await expect(page.locator('.mapboxgl-map')).toHaveCount(0);
    expect(mapMetadataRequests).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('preloads the home map and waits for routes before mounting it', async ({
    page,
  }) => {
    let releaseRoutes!: () => void;
    const holdRoutes = new Promise<void>((resolve) => {
      releaseRoutes = resolve;
    });
    await page.route('**/data/routes/*/2026.json', async (route) => {
      await holdRoutes;
      await route.fallback();
    });
    const renderer = page.waitForResponse((response) =>
      response.url().includes('/src/shared/map/RunMap.tsx')
    );
    const shard = page.waitForRequest('**/data/routes/*/2026.json');
    const panel = page.locator('#map-panel');
    try {
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      await Promise.all([renderer, shard]);
      await expect(panel).toBeVisible();
      await expect(panel.locator('canvas')).toHaveCount(0);
    } finally {
      releaseRoutes();
    }
    await expect(panel.locator('canvas')).toBeVisible();
  });

  test('shows the full mobile Event title and truncates long Activity Log names', async ({
    page,
  }) => {
    const name = '城市滨河公园半程马拉松';
    await page.setViewportSize({ width: 390, height: 844 });
    await useEventFixture(page, [{ ...raceActivity, name }]);
    await page.goto('/');
    await page.getByText(name, { exact: true }).first().waitFor();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));

    const eventTitle = page.locator('#events').getByText(name, { exact: true });
    const fitsOnOneLine = await eventTitle.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return (
        element.scrollWidth <= element.clientWidth &&
        range.getClientRects().length === 1
      );
    });
    expect(fitsOnOneLine).toBe(true);

    const logName = page.getByRole('cell', { name, exact: true });
    await expect(logName).toHaveCSS('white-space', 'nowrap');
    await expect(logName).toHaveCSS('text-overflow', 'ellipsis');
    expect(
      await logName.evaluate((cell) => cell.scrollWidth > cell.clientWidth)
    ).toBe(true);
  });

  test('reuses the map canvas when navigating away and back', async ({
    page,
  }) => {
    await page.goto('/');

    const canvas = page.locator('.maplibregl-canvas');
    await expect(canvas).toBeVisible();
    await expect(page.locator('[class*="mapBaseShieldHidden"]')).toBeAttached();
    const initialCanvas = await canvas.elementHandle();
    expect(initialCanvas).not.toBeNull();

    await page.getByRole('link', { name: '热力图' }).click();
    await expect(page).toHaveURL(/\/heatmap$/);
    await page.getByRole('link', { name: '首页' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(canvas).toBeVisible();
    await expect(page.locator('[class*="mapBaseShieldHidden"]')).toBeAttached();

    const reusedCanvas = await canvas.evaluate(
      (currentCanvas, previousCanvas) => currentCanvas === previousCanvas,
      initialCanvas
    );
    expect(reusedCanvas).toBe(true);
  });

  test('loads the event renderer on open and waits for the race route before drawing', async ({
    page,
  }) => {
    let releaseRoutes!: () => void;
    const holdRoutes = new Promise<void>((resolve) => {
      releaseRoutes = resolve;
    });
    await page.route('**/data/routes/*/events.json', async (route) => {
      await holdRoutes;
      await route.fallback();
    });
    let rendererRequested = false;
    const rendererPath = '/src/shared/map/RunMap.tsx';
    page.on('request', (request) => {
      if (request.url().includes(rendererPath)) rendererRequested = true;
    });
    await page.goto('/events');
    const card = page.locator('[data-event-id]').first();
    const dialog = page.getByRole('dialog');
    try {
      await expect(card).toBeVisible();
      expect(rendererRequested).toBe(false);
      const renderer = page.waitForResponse((response) =>
        response.url().includes(rendererPath)
      );
      await card.click();
      await renderer;
      await expect(dialog.getByText('Distance:')).toBeVisible();
      await dialog.evaluate(async (element) => {
        await Promise.all(
          element.getAnimations().map((animation) => animation.finished)
        );
      });
      await expect(dialog.locator('canvas')).toHaveCount(0);
    } finally {
      releaseRoutes();
    }
    await expect(dialog.locator('canvas')).toBeVisible();
  });

  test('can retry the race route from the open details', async ({ page }) => {
    let fail = true;
    await page.route('**/data/routes/*/events.json', (route) =>
      fail ? route.fulfill({ status: 503 }) : route.fallback()
    );
    await page.goto('/events');
    await page.locator('[data-event-id]').first().click();
    const dialog = page.getByRole('dialog');
    const retry = dialog.getByRole('button', { name: '重试路线' });
    await expect(retry).toBeVisible();
    await expect(dialog.locator('canvas')).toHaveCount(0);
    fail = false;
    await retry.click();
    await expect(retry).toBeHidden();
    await expect(dialog.locator('canvas')).toBeVisible();
  });

  test('keeps the dashboard usable when a route shard fails and retries it locally', async ({
    page,
  }) => {
    let fail = true;
    await page.route('**/data/routes/*/2026.json', (route) =>
      fail ? route.abort() : route.fulfill({ json: {} })
    );
    await page.goto('/');
    await expect(page.getByText(raceActivity.name).first()).toBeVisible();
    const retry = page.getByRole('button', { name: '重试路线' });
    await expect(retry).toBeVisible();
    fail = false;
    await retry.click();
    await expect(retry).toBeHidden();
    await expect(page.locator('#map-panel canvas')).toBeVisible();
  });
  test('recovers withdrawn activities and routes after a new publication', async ({
    page,
  }) => {
    await page.goto('/heatmap');
    await expect(page.locator('[data-heat-key]').first()).toBeVisible();

    const nextRevision = 'b'.repeat(64);
    const newRace = {
      ...raceActivity,
      run_id: 990004,
      name: 'New public race',
    };
    await useEventFixture(page, [newRace], nextRevision);
    await page.route(`**/data/routes/${revision}/events.json`, (route) =>
      route.fulfill({ status: 404 })
    );

    await page.getByRole('link', { name: '赛事记录' }).click();
    const retry = page.getByRole('button', { name: '重试路线' });
    await expect(retry).toBeVisible();
    const currentRoutes = page.waitForResponse(
      `**/data/routes/${nextRevision}/events.json`
    );
    await retry.click();
    await currentRoutes;
    await expect(page.getByText(newRace.name, { exact: true })).toBeVisible();
    await expect(
      page.getByText(raceActivity.name, { exact: true })
    ).toHaveCount(0);
    await expect(retry).toBeHidden();
  });

  test('allows keyboard navigation across heatmap dates', async ({ page }) => {
    await page.goto('/heatmap');
    const first = page.locator('[data-heat-key][tabindex="0"]').first();
    await first.focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('[data-heat-key]:focus')).toHaveAttribute(
      'data-heat-key',
      '2026-01-08'
    );
    await expect(page.locator('[data-heat-key][tabindex="0"]')).toHaveCount(1);
  });
  test('events modal opens and closes with Escape', async ({ page }) => {
    await useEventFixture(page);
    await page.goto('/events');

    const firstEvent = page.locator('[data-event-id]').first();
    await expect(firstEvent).toBeVisible();
    await expect(firstEvent.locator('small')).toHaveText(
      raceActivity.elapsed_time
    );
    await firstEvent.focus();
    await firstEvent.press('Enter');

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toBeFocused();
    await expect(dialog.locator('dt')).toHaveCount(6);
    await expect(dialog.getByText('Time:', { exact: true })).toBeVisible();
    await expect(dialog.getByText(raceActivity.elapsed_time)).toBeVisible();
    await expect(dialog.getByText('×', { exact: true })).toHaveCount(0);
    await expect(dialog.getByText('Temperature:')).toBeVisible();
    await expect(dialog.getByText('Elevation:')).toBeVisible();
    await expect(dialog.getByText('Avg. HR:')).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(dialog).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(firstEvent).toBeFocused();
  });

  test('events page supports datasets without races', async ({ page }) => {
    await useEventFixture(page, [regularActivity]);

    await page.goto('/events');

    await expect(page.locator('[data-event-id]')).toHaveCount(0);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('event modal remains usable in a short viewport', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 360 });
    await useEventFixture(page);
    await page.goto('/events');
    await page.locator('[data-event-id]').first().click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const dimensions = await dialog.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return {
        top: rect.top,
        bottom: rect.bottom,
        clientHeight: element.clientHeight,
        scrollHeight: element.scrollHeight,
      };
    });

    expect(dimensions.top).toBeGreaterThanOrEqual(0);
    expect(dimensions.bottom).toBeLessThanOrEqual(360);
    expect(dimensions.scrollHeight).toBeGreaterThan(dimensions.clientHeight);
  });

  test('only route-owning pages request the full activity route bundle', async ({
    page,
  }) => {
    const routeRequests: string[] = [];
    page.on('request', (request) => {
      if (/\/data\/routes\/[^/]+\/\d{4}\.json/.test(request.url())) {
        routeRequests.push(request.url());
      }
    });

    await useEventFixture(page);
    await page.goto('/events');
    await expect(page.locator('[data-event-id]').first()).toBeVisible();
    expect(routeRequests).toEqual([]);

    await page.goto('/heatmap');
    await expect(page.locator('[data-heat-key]').first()).toBeVisible();
    expect(routeRequests).toEqual([]);

    await page.goto('/');
    await expect.poll(() => routeRequests.length).toBeGreaterThan(0);
  });
});
