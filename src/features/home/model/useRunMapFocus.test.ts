import { act, renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';
import {
  getBoundsForRuns,
  getIntroViewState,
  type HomeMapLayout,
} from '@/entities/activity/lib/route';
import type { Activity } from '@/entities/activity/model/types';
import { useRunMapFocus } from './useRunMapFocus';

const run: Activity = {
  run_id: 1,
  name: 'Test run',
  distance: 1000,
  moving_time: '0:05:00',
  workout_type: null,
  start_date_local: '2026-01-01 08:00:00',
  start_time_local_ms: Date.UTC(2026, 0, 1, 8),
  month_key: '2026-01',
  year_key: '2026',
  summary_polyline: '_ibE_seK?_ibE',
  elevation_gain: null,
  average_speed: 3.33,
};

const desktopLayout = { scale: 1.04 };
const mobileLayout = { scale: 0.92 };

it('zooms in once the map is ready and keeps the view while new routes load', () => {
  const { result, rerender } = renderHook(
    (runs: Activity[] | undefined) => useRunMapFocus(runs, null, desktopLayout),
    { initialProps: undefined as Activity[] | undefined }
  );
  expect(result.current.viewState).toBeUndefined();

  const runs = [run];
  const target = getBoundsForRuns(runs, desktopLayout);
  rerender(runs);
  expect(result.current.viewState).toMatchObject({
    longitude: target.longitude,
    latitude: target.latitude,
  });
  expect(result.current.viewState?.zoom).toBeLessThan(target.zoom!);
  act(() => result.current.handleMapReady());
  expect(result.current.viewState).toEqual(target);

  rerender(undefined);
  expect(result.current.viewState).toEqual(target);
  rerender([]);
  expect(result.current.viewState).toEqual(getBoundsForRuns([]));
});

it('uses the mobile scale from the first frame and refits when the layout changes', () => {
  const runs = [run];
  const mobile = getBoundsForRuns(runs, mobileLayout);
  const desktop = getBoundsForRuns(runs, desktopLayout);
  const { result, rerender } = renderHook(
    (layout: HomeMapLayout | undefined) => useRunMapFocus(runs, null, layout),
    { initialProps: undefined as HomeMapLayout | undefined }
  );

  expect(result.current.viewState).toBeUndefined();
  rerender(mobileLayout);
  expect(result.current.viewState).toEqual(getIntroViewState(mobile));
  act(() => result.current.handleMapReady());
  expect(result.current.viewState).toEqual(mobile);
  rerender(desktopLayout);
  expect(result.current.viewState).toEqual(desktop);
  rerender(mobileLayout);
  expect(result.current.viewState).toEqual(mobile);
});
