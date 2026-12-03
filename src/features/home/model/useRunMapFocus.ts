import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Activity, IViewState } from '@/entities/activity/model/types';
import {
  emphasizePrimaryRuns,
  getBoundsForRuns,
  getIntroViewState,
} from '@/entities/activity/lib/route';

const useRunMapFocus = (
  mapRuns: Activity[] | undefined,
  selectedRun: Activity | null
) => {
  const selectedGeoData = useMemo(
    () => emphasizePrimaryRuns(mapRuns ?? [], selectedRun),
    [mapRuns, selectedRun]
  );
  const target = useMemo(() => mapRuns && getBoundsForRuns(mapRuns), [mapRuns]);
  const intro = useMemo(() => target && getIntroViewState(target), [target]);
  const [mapReady, setMapReady] = useState(false);
  const [viewState, setMapViewState] = useState<IViewState>();
  const handleMapReady = useCallback(() => {
    setMapReady(true);
  }, []);

  useEffect(() => {
    if (mapReady && target) {
      setMapViewState(target);
    }
  }, [mapReady, target]);

  return {
    selectedGeoData,
    viewState: viewState ?? intro,
    setMapViewState,
    handleMapReady,
  };
};

export { useRunMapFocus };
