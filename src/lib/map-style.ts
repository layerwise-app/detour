import type { StyleSpecification } from 'maplibre-gl';
import { config } from '~/config';

/**
 * The same inks as the strips, laid over OpenStreetMap data. No glyph server:
 * MapLibre draws labels with the page's own typeface.
 */
export function mapStyle(): StyleSpecification {
  const { colors: c } = config;
  const font = ['Archivo Variable'];
  const name: ['coalesce', ...unknown[]] = ['coalesce', ['get', 'name:latin'], ['get', 'name']];
  const width = (...stops: number[]) => ['interpolate', ['exponential', 1.5], ['zoom'], ...stops];
  const halo = { 'text-halo-color': c.paper, 'text-halo-width': 1.6 };
  return {
    version: 8,
    sources: { osm: { type: 'vector', url: config.map.tiles, attribution: config.map.credit } },
    layers: [
      { id: 'paper', type: 'background', paint: { 'background-color': c.paper } },
      { id: 'woods', type: 'fill', source: 'osm', 'source-layer': 'landcover', filter: ['in', ['get', 'class'], ['literal', ['wood', 'grass']]], paint: { 'fill-color': c.woods, 'fill-opacity': 0.75 } },
      { id: 'ice', type: 'fill', source: 'osm', 'source-layer': 'landcover', filter: ['==', ['get', 'class'], 'ice'], paint: { 'fill-color': '#e3f1f2' } },
      { id: 'park', type: 'fill', source: 'osm', 'source-layer': 'landuse', filter: ['in', ['get', 'class'], ['literal', ['cemetery', 'pitch', 'stadium']]], paint: { 'fill-color': c.woods } },
      { id: 'water', type: 'fill', source: 'osm', 'source-layer': 'water', paint: { 'fill-color': c.waterLight } },
      { id: 'shore', type: 'line', source: 'osm', 'source-layer': 'water', paint: { 'line-color': c.water, 'line-width': width(6, 0.5, 14, 1.4) } },
      { id: 'river', type: 'line', source: 'osm', 'source-layer': 'waterway', paint: { 'line-color': c.water, 'line-width': width(8, 0.6, 14, 2) } },
      { id: 'buildings', type: 'fill', source: 'osm', 'source-layer': 'building', minzoom: 14, paint: { 'fill-color': '#ffe9a8', 'fill-outline-color': '#e6bd52' } },
      { id: 'paths', type: 'line', source: 'osm', 'source-layer': 'transportation', minzoom: 14, filter: ['in', ['get', 'class'], ['literal', ['path', 'track']]], paint: { 'line-color': '#8a8a8a', 'line-width': 1, 'line-dasharray': [2, 2] } },
      { id: 'streets-edge', type: 'line', source: 'osm', 'source-layer': 'transportation', minzoom: 12, filter: ['in', ['get', 'class'], ['literal', ['minor', 'service', 'tertiary', 'secondary']]], paint: { 'line-color': '#b5b5b5', 'line-width': width(12, 0.8, 16, 9) } },
      { id: 'streets', type: 'line', source: 'osm', 'source-layer': 'transportation', minzoom: 13, filter: ['in', ['get', 'class'], ['literal', ['minor', 'service', 'tertiary', 'secondary']]], paint: { 'line-color': c.paper, 'line-width': width(13, 0.6, 16, 7) } },
      { id: 'roads-edge', type: 'line', source: 'osm', 'source-layer': 'transportation', filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary']]], paint: { 'line-color': c.ink, 'line-width': width(6, 0.7, 12, 3.2, 16, 11) } },
      { id: 'roads', type: 'line', source: 'osm', 'source-layer': 'transportation', minzoom: 9, filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary']]], paint: { 'line-color': c.paper, 'line-width': width(9, 0.6, 12, 1.8, 16, 8.5) } },
      { id: 'rail', type: 'line', source: 'osm', 'source-layer': 'transportation', filter: ['==', ['get', 'class'], 'rail'], paint: { 'line-color': c.ink, 'line-width': width(6, 0.8, 14, 2.5) } },
      { id: 'rail-ties', type: 'line', source: 'osm', 'source-layer': 'transportation', minzoom: 9, filter: ['==', ['get', 'class'], 'rail'], paint: { 'line-color': c.paper, 'line-width': width(9, 0.6, 14, 1.4), 'line-dasharray': [4, 4] } },
      { id: 'borders', type: 'line', source: 'osm', 'source-layer': 'boundary', filter: ['==', ['get', 'admin_level'], 2], paint: { 'line-color': c.ink, 'line-width': 1.4, 'line-dasharray': [5, 2, 1, 2] } },
      { id: 'water-names', type: 'symbol', source: 'osm', 'source-layer': 'water_name', layout: { 'text-field': name as never, 'text-font': font, 'text-size': 13, 'text-max-width': 6 }, paint: { 'text-color': c.water, 'text-halo-color': c.waterLight, 'text-halo-width': 1 } },
      { id: 'river-names', type: 'symbol', source: 'osm', 'source-layer': 'waterway', minzoom: 11, layout: { 'symbol-placement': 'line', 'text-field': name as never, 'text-font': font, 'text-size': 12 }, paint: { 'text-color': c.water, ...halo } },
      { id: 'street-names', type: 'symbol', source: 'osm', 'source-layer': 'transportation_name', minzoom: 14, layout: { 'symbol-placement': 'line', 'text-field': name as never, 'text-font': font, 'text-size': 11.5 }, paint: { 'text-color': c.inkSoft, ...halo } },
      { id: 'towns', type: 'circle', source: 'osm', 'source-layer': 'place', maxzoom: 11, filter: ['in', ['get', 'class'], ['literal', ['city', 'town']]], paint: { 'circle-color': c.town, 'circle-stroke-color': c.ink, 'circle-stroke-width': 1, 'circle-radius': ['match', ['get', 'class'], 'city', 5, 3] } },
      { id: 'place-names', type: 'symbol', source: 'osm', 'source-layer': 'place', filter: ['in', ['get', 'class'], ['literal', ['city', 'town', 'village', 'suburb', 'neighbourhood']]], layout: { 'text-field': name as never, 'text-font': font, 'text-size': ['interpolate', ['linear'], ['zoom'], 5, ['match', ['get', 'class'], 'city', 14, 11], 13, ['match', ['get', 'class'], 'city', 20, 'town', 16, 13]] as never, 'text-variable-anchor': ['left', 'right', 'top', 'bottom'], 'text-radial-offset': 0.6, 'text-max-width': 7 }, paint: { 'text-color': c.ink, ...halo } }
    ] as StyleSpecification['layers']
  };
}
