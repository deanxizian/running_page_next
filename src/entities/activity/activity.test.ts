import { describe, expect, it } from 'vitest';
import { WebMercatorViewport } from '@math.gl/web-mercator';
import type { Activity } from './model/types';
import { localStartFieldsFor } from './model/schema';
import { parseActivities } from './data/parseActivities';
import {
  attachActivityRoutes,
  parseActivityRoutes,
} from './data/activityRoutes';
import {
  buildActivitySnapshot,
  standardizeCountryName,
} from './data/buildActivitySnapshot';
import {
  latestStartedMonthKey,
  monthKeyFor,
  shiftMonthKey,
  sortDateFunc,
} from './lib/date';
import { formatDuration, formatPace } from './lib/format';
import { groupActivities } from './lib/group';
import { isRaceEventRun } from './lib/event';
import { locationForRun } from './lib/location';
import { geoJsonForRuns, getBoundsForRuns, pathForRun } from './lib/route';

const activity = (overrides: Partial<Activity> = {}): Activity => {
  const startDateLocal = overrides.start_date_local ?? '2026-05-01 08:00:00';
  const dateFields = localStartFieldsFor(startDateLocal);

  if (!dateFields) {
    throw new Error('Invalid test activity date.');
  }

  return {
    run_id: 1,
    name: 'Morning Run',
    distance: 10000,
    moving_time: '1:00:00',
    workout_type: null,
    start_date_local: startDateLocal,
    ...dateFields,
    location_country: '',
    average_heartrate: null,
    elevation_gain: 0,
    average_speed: 2.777,
    ...overrides,
  };
};

describe('activity date helpers', () => {
  it('sorts activities by local start time descending', () => {
    const older = activity({
      run_id: 1,
      start_date_local: '2026-04-01 08:00:00',
    });
    const newer = activity({
      run_id: 2,
      start_date_local: '2026-05-01 08:00:00',
    });

    expect([older, newer].sort(sortDateFunc)).toEqual([newer, older]);
  });

  it('builds and shifts month keys', () => {
    expect(monthKeyFor('2026-05-01 08:00:00')).toBe('2026-05');
    expect(shiftMonthKey('2026-01', -1)).toBe('2025-12');
    expect(shiftMonthKey('2026-12', 1)).toBe('2027-01');
  });

  it('uses the current month as the latest selectable month once it has started', () => {
    const today = new Date(2026, 4, 14);

    expect(latestStartedMonthKey('2026-10', today)).toBe('2026-05');
    expect(latestStartedMonthKey('2026-05', today)).toBe('2026-05');
    expect(latestStartedMonthKey('2026-04', today)).toBe('2026-05');
  });
});

describe('activity grouping and snapshot', () => {
  it('groups activities by date, month and year', () => {
    const runs = [
      activity({ run_id: 1, start_date_local: '2026-05-01 08:00:00' }),
      activity({ run_id: 2, start_date_local: '2026-05-01 19:00:00' }),
      activity({ run_id: 3, start_date_local: '2025-12-31 08:00:00' }),
    ];

    const groups = groupActivities(runs);

    expect(groups.byDate.get('2026-05-01')).toHaveLength(2);
    expect(groups.byMonth.get('2026-05')).toHaveLength(2);
    expect(groups.byYear.get('2025')).toHaveLength(1);
  });

  it('parses valid activity data and builds a sorted snapshot', () => {
    const older = activity({
      run_id: 1,
      start_date_local: '2025-12-31 08:00:00',
    });
    const newer = activity({
      run_id: 2,
      start_date_local: '2026-05-01 08:00:00',
    });

    const parsed = parseActivities([older, newer]);
    const snapshot = buildActivitySnapshot(parsed);

    expect(snapshot.years).toEqual(['2026', '2025']);
    expect(snapshot.latestRun?.run_id).toBe(2);
    expect(snapshot.latestMonth).toBe('2026-05');
    expect(snapshot.earliestMonth).toBe('2025-12');
  });

  it('rejects invalid activity data', () => {
    const { workout_type: _workoutType, ...withoutWorkoutType } = activity();

    expect(() => parseActivities([{ run_id: 1 }])).toThrow(
      'Invalid activity record at index 0.'
    );
    expect(() => parseActivities([withoutWorkoutType])).toThrow(
      'Invalid activity record at index 0.'
    );
    expect(() => parseActivities([activity({ workout_type: 1.5 })])).toThrow(
      'Invalid activity record at index 0.'
    );
    expect(() =>
      parseActivities([activity({ weather_temperature: Number.NaN })])
    ).toThrow('Invalid activity record at index 0.');
  });

  it('standardizes known country names', () => {
    expect(standardizeCountryName('美利坚合众国')).toBe('美国');
    expect(standardizeCountryName('United States')).toBe('美国');
    expect(standardizeCountryName('France')).toBe('法国');
  });

  it('extracts English country names from coarse public locations', () => {
    expect(
      locationForRun(
        activity({
          run_id: 500,
          location_country: 'Massachusetts, United States',
        })
      ).country
    ).toBe('United States');
  });
});

describe('activity formatting and event helpers', () => {
  it('formats duration and pace', () => {
    expect(formatDuration(3661)).toBe('1:01:01');
    expect(formatPace(4)).toBe('4\'10"');
  });

  it('identifies fallback races only when title and distance agree', () => {
    expect(
      isRaceEventRun(activity({ name: '上海半程马拉松', distance: 21_100 }))
    ).toBe(true);
    expect(
      isRaceEventRun(activity({ name: '上海半程马拉松', distance: 10_000 }))
    ).toBe(false);
    expect(
      isRaceEventRun(activity({ name: 'Easy Run', distance: 21_100 }))
    ).toBe(false);
  });
});

describe('activity route helpers', () => {
  it('attaches validated route data by activity id', () => {
    const routes = parseActivityRoutes({ 1: '_ibE_seK?_ibE' });
    const runWithoutRoute = activity({
      run_id: 2,
      summary_polyline: undefined,
    });
    const [run, unchangedRun] = attachActivityRoutes(
      [activity(), runWithoutRoute],
      routes
    );

    expect(run.summary_polyline).toBe('_ibE_seK?_ibE');
    expect(unchangedRun).toBe(runWithoutRoute);
    expect(() => parseActivityRoutes({ invalid: '' })).toThrow(
      'Invalid activity route for invalid.'
    );
  });

  it('returns the default map bounds when no route is available', () => {
    expect(getBoundsForRuns([activity()])).toEqual({
      longitude: 20,
      latitude: 20,
      zoom: 3,
    });
  });

  it.each([0.92, 1.04])(
    'scales projected home routes by %s around the same center',
    (scale) => {
      const runs = [activity({ summary_polyline: '_ibE_seK?_ibE' })];
      const base = getBoundsForRuns(runs);
      const adjusted = getBoundsForRuns(runs, { scale });
      expect(adjusted).toMatchObject({
        longitude: base.longitude,
        latitude: base.latitude,
      });
      expect(2 ** (adjusted.zoom! - base.zoom!)).toBeCloseTo(scale, 8);
      expect(getBoundsForRuns([], { scale })).toEqual(getBoundsForRuns([]));
    }
  );

  it.each(['_ibE_seK?_ibE', '_ibE_seK_ibE?'])(
    'keeps an inset on the limiting axis of a narrow map for %s',
    (polyline) => {
      const runs = [activity({ summary_polyline: polyline })];
      const size = { width: 286, height: 218 };
      const base = getBoundsForRuns(runs, { scale: 0.92 });
      const fit = (weight: number) =>
        getBoundsForRuns(runs, {
          scale: 0.92,
          narrowViewport: { ...size, weight },
        });
      const target = fit(1);
      const viewport = new WebMercatorViewport({ ...target, ...size });
      const margins = pathForRun(runs[0]).flatMap((point) => {
        const [x, y] = viewport.project(point);
        return [
          x / size.width,
          1 - x / size.width,
          y / size.height,
          1 - y / size.height,
        ];
      });
      expect(Math.min(...margins)).toBeCloseTo(0.125, 6);
      expect(target).toMatchObject({
        longitude: base.longitude,
        latitude: base.latitude,
      });
      expect(fit(0.5).zoom).toBeCloseTo((base.zoom! + target.zoom!) / 2, 8);
    }
  );

  it('uses finite zero coordinates for duplicate-point fallback routes', () => {
    const run = activity({
      run_id: 100,
      summary_polyline: '_ibE_seK??',
      location_country:
        "浙江省, 中国, {'latitude': 0.000000, 'longitude': 10.000000}",
    });

    expect(pathForRun(run)).toEqual([
      [10, 0],
      [10, 0],
    ]);
    expect(getBoundsForRuns([run]).zoom).toBeCloseTo(
      8.7 + Math.log2(1.0513152),
      6
    );
  });

  it('filters empty route geometries from run GeoJSON', () => {
    const runWithoutRoute = activity({
      run_id: 101,
      summary_polyline: '',
    });
    const runWithRoute = activity({
      run_id: 102,
      summary_polyline: '_ibE_seK?_ibE',
    });

    const data = geoJsonForRuns([runWithoutRoute, runWithRoute]);

    expect(data.features).toHaveLength(1);
    expect(data.features[0].properties?.runId).toBe(runWithRoute.run_id);
    expect(data.features[0].geometry.coordinates).toHaveLength(2);
  });
});
