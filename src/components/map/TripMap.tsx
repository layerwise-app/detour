import { useEffect, useRef, useState } from 'react';
import type { GeoJSONSource, Map as MapLibre, Marker } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { config } from '~/config';
import { mapStyle } from '~/lib/map-style';
import type { DayPlan } from '~/lib/trip/schedule';
import type { Idea } from '~/lib/trip/types';

export type TripMapProps = {
  plans: DayPlan[];
  ideas?: Idea[];
  selected?: string | null;
  onSelect?: (id: string) => void;
  /** Someone tapped an empty spot. */
  onPick?: (at: { lat: number; lng: number }) => void;
  picked?: { lat: number; lng: number } | null;
  label: string;
  /** Leaves page scrolling alone until the map is used on purpose. */
  calm?: boolean;
  numbers?: boolean;
};

const WALKS = ['walk', 'bike'];

function legs(plans: DayPlan[]) {
  return {
    type: 'FeatureCollection' as const,
    features: plans.flatMap((p) => p.items.flatMap((item, i) => {
      const prev = p.items[i - 1];
      if (!prev || !item.leg || item.leg.meters < 30 || item.leg.mode === 'flight') return [];
      return [{
        type: 'Feature' as const, properties: { mode: WALKS.includes(item.leg.mode) ? 'walk' : item.leg.mode === 'train' ? 'train' : 'ride' },
        geometry: { type: 'LineString' as const, coordinates: [[prev.stop.lng, prev.stop.lat], [item.stop.lng, item.stop.lat]] }
      }];
    }))
  };
}

export function TripMap(props: TripMapProps) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibre | null>(null);
  const lib = useRef<typeof import('maplibre-gl') | null>(null);
  const markers = useRef<Marker[]>([]);
  const fitted = useRef(false);
  const latest = useRef(props);
  latest.current = props;
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [attempt, setAttempt] = useState(0);
  const { plans, ideas, selected, picked } = props;

  useEffect(() => {
    let gone = false;
    let m: MapLibre | null = null;
    const giveUp = setTimeout(() => !gone && setState((s) => (s === 'loading' ? 'failed' : s)), 15000);
    void (async () => {
      try {
        const [gl] = await Promise.all([import('maplibre-gl'), import('maplibre-gl/dist/maplibre-gl.css')]);
        if (gone || !box.current) return;
        lib.current = gl;
        gl.setWorkerUrl(workerUrl);
        fitted.current = false;
        const first = latest.current.plans.flatMap((p) => p.items).find((i) => i.leg?.mode !== 'flight')?.stop ?? latest.current.ideas?.[0];
        m = new gl.Map({
          container: box.current, style: mapStyle(), center: first ? [first.lng, first.lat] : [0, 30], zoom: first ? 11 : 1.5, cooperativeGestures: Boolean(latest.current.calm),
          attributionControl: { compact: false }, dragRotate: false, pitchWithRotate: false, fadeDuration: 0
        });
        m.touchZoomRotate.disableRotation();
        m.addControl(new gl.NavigationControl({ showCompass: false }), 'top-right');
        m.on('error', () => setState((s) => (s === 'loading' ? 'failed' : s)));
        m.on('load', () => {
          if (gone || !m) return;
          m.addSource('legs', { type: 'geojson', data: legs(latest.current.plans) });
          const { colors } = config;
          m.addLayer({ id: 'leg-ride', type: 'line', source: 'legs', filter: ['!=', ['get', 'mode'], 'walk'], layout: { 'line-cap': 'round' }, paint: { 'line-color': colors.route, 'line-width': 5 } });
          m.addLayer({ id: 'leg-train', type: 'line', source: 'legs', filter: ['==', ['get', 'mode'], 'train'], paint: { 'line-color': colors.paper, 'line-width': 2, 'line-dasharray': [4, 4] } });
          m.addLayer({ id: 'leg-walk', type: 'line', source: 'legs', filter: ['==', ['get', 'mode'], 'walk'], layout: { 'line-cap': 'round' }, paint: { 'line-color': colors.route, 'line-width': 5, 'line-dasharray': [0.1, 1.8] } });
          map.current = m;
          setState('ready');
        });
        m.on('click', (e) => latest.current.onPick?.({ lat: Number(e.lngLat.lat.toFixed(6)), lng: Number(e.lngLat.lng.toFixed(6)) }));
      } catch {
        if (!gone) setState('failed');
      }
    })();
    return () => {
      gone = true;
      clearTimeout(giveUp);
      map.current = null;
      m?.remove();
    };
  }, [attempt]);

  // Where the stops are, without the parts that change on every edit.
  const spots = plans.flatMap((p) => p.items.map((i) => `${i.stop.id}:${i.stop.lat},${i.stop.lng}`)).join('|');
  const ideaSpots = (ideas ?? []).map((i) => `${i.id}:${i.lat},${i.lng}`).join('|');
  const legMarks = plans.flatMap((p) => p.items.map((i) => i.leg?.mode ?? '')).join('');

  useEffect(() => {
    if (state !== 'ready' || !map.current) return;
    (map.current.getSource('legs') as GeoJSONSource | undefined)?.setData(legs(latest.current.plans));
  }, [state, spots, legMarks]);

  useEffect(() => {
    const m = map.current;
    const gl = lib.current;
    if (state !== 'ready' || !m || !gl) return;
    for (const marker of markers.current) marker.remove();
    markers.current = [];
    const add = (id: string, name: string, lng: number, lat: number, kind: string, text: string) => {
      const el = document.createElement(latest.current.onSelect ? 'button' : 'span');
      el.className = `pin pin-${kind}`;
      el.textContent = text;
      el.title = name;
      if (el instanceof HTMLButtonElement) {
        el.type = 'button';
        el.setAttribute('aria-label', name);
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          latest.current.onSelect?.(id);
        });
      }
      if (id === selected) el.dataset.selected = '';
      markers.current.push(new gl.Marker({ element: el }).setLngLat([lng, lat]).addTo(m));
    };
    for (const i of latest.current.ideas ?? []) add(i.id, `Idea: ${i.name}`, i.lng, i.lat, 'idea', '');
    const seen = new Set<string>();
    for (const p of latest.current.plans)
      p.items.forEach((item, n) => {
        const { stop } = item;
        const key = `${stop.lat.toFixed(4)},${stop.lng.toFixed(4)}`;
        if (props.numbers === false && seen.has(key)) return;
        seen.add(key);
        add(stop.id, stop.name, stop.lng, stop.lat, item.problem ? 'bad' : 'stop', props.numbers === false ? '' : String(n + 1));
      });
    if (picked) add('picked', 'New place', picked.lng, picked.lat, 'picked', '');
  }, [state, spots, ideaSpots, selected, picked, props.numbers]);

  useEffect(() => {
    const m = map.current;
    const gl = lib.current;
    if (state !== 'ready' || !m || !gl) return;
    const all = latest.current.plans.flatMap((p) => p.items.filter((i) => i.leg?.mode !== 'flight').map((i) => i.stop));
    const pts = all.length ? all : (latest.current.ideas ?? []);
    if (!pts.length) return;
    const bounds = new gl.LngLatBounds();
    for (const p of pts) bounds.extend([p.lng, p.lat]);
    const pad = Math.min(56, m.getContainer().clientWidth / 7);
    m.fitBounds(bounds, { padding: pad, maxZoom: 15, animate: fitted.current && !matchMedia('(prefers-reduced-motion: reduce)').matches, duration: 500 });
    fitted.current = true;
  }, [state, spots]);

  return (
    <section className='map' aria-label={props.label} data-picking={props.onPick ? '' : undefined}>
      <div ref={box} className='map-canvas' />
      {state === 'loading' && <p className='map-note' role='status'>Drawing the map…</p>}
      {state === 'failed' && (
        <div className='map-note' role='status'>
          <strong>The map did not load.</strong>
          <span>The strip and everything else still work.</span>
          <button type='button' className='btn' onClick={() => { setState('loading'); setAttempt((a) => a + 1); }}>Try the map again</button>
        </div>
      )}
    </section>
  );
}
