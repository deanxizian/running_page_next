import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Activity, IViewState } from '@/entities/activity/model/types';
import {
  emphasizePrimaryRuns,
  getBoundsForRuns,
  getIntroViewState,
} from '@/entities/activity/lib/route';

const useRunMapFocus = (mapRuns: Activity[], selectedRun: Activity | null) => {
  const selectedGeoData = useMemo(
    () => emphasizePrimaryRuns(mapRuns, selectedRun),
    [mapRuns, selectedRun]
  );
  const [mapReady, setMapReady] = useState(false);
  const [viewState, setMapViewState] = useState<IViewState>(() =>
    getIntroViewState(getBoundsForRuns(mapRuns))
  );
  const handleMapReady = useCallback(() => {
    setMapReady(true);
  }, []);

  useEffect(() => {
    if (mapReady) {
      setMapViewState(getBoundsForRuns(mapRuns));
    }
  }, [mapReady, mapRuns, setMapViewState]);

  return {
    selectedGeoData,
    viewState,
    setMapViewState,
    handleMapReady,
  };
};

export { useRunMapFocus };
