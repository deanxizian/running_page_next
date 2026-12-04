import type { StyleSpecification } from 'maplibre-gl';
import { softenBaseLayer } from '../map/layers/baseLayerStyle';
import mapcnDarkStyle from './mapcn-dark-style.json';

type MapLayer = StyleSpecification['layers'][number];
type SymbolLayer = Extract<MapLayer, { type: 'symbol' }>;
type TextField = NonNullable<NonNullable<SymbolLayer['layout']>['text-field']>;

const CHINESE_LABEL_TEXT_FIELD = [
  'coalesce',
  ['get', 'name:zh-Hans'],
  ['get', 'name:zh'],
  ['get', 'name'],
  ['get', 'name_en'],
] as TextField;

const usesNameLabel = (textField: unknown) =>
  JSON.stringify(textField)?.includes('{name') ?? false;

const localizeMapLabel = (layer: MapLayer): MapLayer => {
  if (layer.type !== 'symbol' || !usesNameLabel(layer.layout?.['text-field'])) {
    return layer;
  }

  return {
    ...layer,
    layout: {
      ...layer.layout,
      'text-field': CHINESE_LABEL_TEXT_FIELD,
    },
  };
};

const baseStyle = mapcnDarkStyle as StyleSpecification;
const MAPCN_STYLE = {
  ...baseStyle,
  layers: baseStyle.layers.map((layer) =>
    localizeMapLabel(softenBaseLayer(layer))
  ),
};
const getMapcnStyle = () => MAPCN_STYLE;

export { getMapcnStyle };
