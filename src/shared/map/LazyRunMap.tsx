import { Component } from 'react';
import type { RunMapProps } from './RunMap';
import { MapErrorOverlay } from './components/MapErrorOverlay';
import { DEFAULT_MAP_HEIGHT } from './lib/bounds';

type MapRenderer = typeof import('./RunMap').default;
type LazyMapProps = Omit<RunMapProps, 'viewState'> & {
  viewState: RunMapProps['viewState'] | undefined;
};
type LazyMapState = { Map?: MapRenderer; failed: boolean };

let cachedMap: MapRenderer | undefined;
let mapImport: Promise<MapRenderer> | undefined;

function loadRunMap() {
  mapImport ??= import('./RunMap').then(
    ({ default: Map }) => {
      cachedMap = Map;
      return Map;
    },
    (error: unknown) => {
      mapImport = undefined;
      throw error;
    }
  );
  return mapImport;
}

export function preloadRunMap() {
  // A mounted map handles import failures and offers a retry.
  void loadRunMap().catch(() => undefined);
}

class LazyRunMap extends Component<LazyMapProps, LazyMapState> {
  state: LazyMapState = { Map: cachedMap, failed: false };
  private mounted = false;

  componentDidMount() {
    this.mounted = true;
    if (!this.state.Map) this.load();
  }

  componentWillUnmount() {
    this.mounted = false;
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  private load = () => {
    void loadRunMap().then(
      (Map) => {
        if (this.mounted) this.setState({ Map });
      },
      () => {
        if (this.mounted) this.setState({ failed: true });
      }
    );
  };

  private retry = () => {
    this.setState({ failed: false, Map: undefined }, this.load);
  };

  render() {
    const { Map, failed } = this.state;
    const { viewState } = this.props;
    if (!failed && Map && viewState) {
      return <Map {...this.props} viewState={viewState} />;
    }

    return (
      <div
        aria-hidden={failed ? undefined : true}
        style={{
          position: 'relative',
          width: '100%',
          height: this.props.height ?? DEFAULT_MAP_HEIGHT,
        }}
      >
        {failed && (
          <MapErrorOverlay
            message="地图组件暂时无法加载。"
            onRetry={this.retry}
          />
        )}
      </div>
    );
  }
}

export default LazyRunMap;
