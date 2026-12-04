import type { LayerSpecification } from 'maplibre-gl';

const softenBaseLayer = (layer: LayerSpecification): LayerSpecification => {
  const id = layer.id.toLowerCase();
  const isRoad = /road|bridge|tunnel|aeroway/.test(id);
  const isWater = id.includes('water');

  switch (layer.type) {
    case 'background':
      return {
        ...layer,
        paint: {
          ...layer.paint,
          'background-color': '#202124',
          'background-opacity': 1,
        },
      };
    case 'fill':
      return {
        ...layer,
        paint: {
          ...layer.paint,
          'fill-color': isWater ? '#22272c' : '#202124',
          'fill-opacity': isWater
            ? 0.46
            : id.includes('building')
              ? 0.16
              : 0.72,
        },
      };
    case 'line':
      return {
        ...layer,
        paint: {
          ...layer.paint,
          'line-color': isRoad ? '#626771' : isWater ? '#2f3941' : '#3b3d43',
          'line-opacity': isRoad
            ? 0.52
            : id.includes('boundary') && !isWater
              ? 0.26
              : 0.22,
        },
      };
    case 'symbol':
      return {
        ...layer,
        paint: {
          ...layer.paint,
          'text-color': isRoad
            ? '#9aa0a8'
            : /land|park|place/.test(id)
              ? '#858990'
              : '#747981',
          'text-halo-color': '#202124',
          'text-opacity': isRoad ? 0.5 : 0.42,
          'icon-opacity': 0.28,
        },
      };
    default:
      return layer;
  }
};

export { softenBaseLayer };
