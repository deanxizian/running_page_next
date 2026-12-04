import RunMap, { preloadRunMap } from '@/shared/map/LazyRunMap';
import { MAP_PANEL_HEIGHT } from '@/shared/lib/dashboard';
import type { HomeMapViewModel } from '../../model/types';
import { useHomeMapLayout } from '../../model/useHomeMapLayout';
import { useRunMapFocus } from '../../model/useRunMapFocus';
import styles from '@/shared/ui/dashboard.module.css';

preloadRunMap();

const HomeMapPanel = ({
  id,
  vm,
  countries,
  provinces,
}: {
  id?: string;
  vm: HomeMapViewModel;
  countries: string[];
  provinces: string[];
}) => {
  const { panelRef, layout } = useHomeMapLayout();
  const focus = useRunMapFocus(vm.runs, vm.selectedRun, layout);
  return (
    <section
      ref={panelRef}
      id={id}
      className={`${styles.panel} ${styles.mapPanel}`}
    >
      {vm.routeError && (
        <div role="status">
          跑步路线暂时无法加载。{' '}
          <button type="button" onClick={vm.retryRoutes}>
            重试路线
          </button>
        </div>
      )}
      {focus.viewState && (
        <RunMap
          viewState={focus.viewState}
          geoData={focus.selectedGeoData}
          countries={countries}
          provinces={provinces}
          setViewState={focus.setMapViewState}
          height={MAP_PANEL_HEIGHT}
          onReady={focus.handleMapReady}
        />
      )}
    </section>
  );
};

export default HomeMapPanel;
