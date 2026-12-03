import { Component, lazy, Suspense } from 'react';
import type { RunMapProps } from './RunMap';
import { MapErrorOverlay } from './components/MapErrorOverlay';
import { DEFAULT_MAP_HEIGHT } from './lib/bounds';

const importRunMap = () => import('./RunMap');
const loadMap = () => lazy(importRunMap);
const InitialMap = loadMap();

export function preloadRunMap() {
  // A failed preload is handled by the boundary when the map mounts.
  void importRunMap().catch(() => undefined);
}

class LazyRunMap extends Component<RunMapProps> {
  state = { failed: false, Map: InitialMap };
  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    const { Map, failed } = this.state;
    const style = {
      position: 'relative' as const,
      width: '100%',
      height: this.props.height ?? DEFAULT_MAP_HEIGHT,
    };
    if (failed)
      return (
        <div style={style}>
          <MapErrorOverlay
            message="地图组件暂时无法加载。"
            onRetry={() => this.setState({ failed: false, Map: loadMap() })}
          />
        </div>
      );
    return (
      <Suspense fallback={<div aria-hidden="true" style={style} />}>
        <Map {...this.props} />
      </Suspense>
    );
  }
}
export default LazyRunMap;
