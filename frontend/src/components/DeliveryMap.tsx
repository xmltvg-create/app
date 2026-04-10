/**
 * DeliveryMap — react-map-gl (MapLibre fork) component
 *
 * Architecture:
 *  1. WebGL-only layers (no HTML <Marker>). Stops → GeoJSON FeatureCollection → <Layer type="circle">/<Layer type="symbol">.
 *  2. Uncontrolled camera — MapLibre owns its viewport. Programmatic moves via mapRef.flyTo/jumpTo.
 *     React state synced lazily on onMoveEnd only.
 *  3. Fixed stop IDs — feature.id === stop.id (string), never mutated.
 *  4. No multiplier badges on the map — x5 grouping lives only in UI stop cards.
 *  5. Route line — single stable <Source>/<Layer type="line">. Updates swap data, never remount.
 */

import React, { useRef, useCallback, useMemo, useEffect, useImperativeHandle, forwardRef } from 'react';
import { Platform } from 'react-native';

// react-map-gl + MapLibre
import Map, { Source, Layer, MapRef, ViewStateChangeEvent, MapLayerMouseEvent } from 'react-map-gl/maplibre';
import type { LayerProps } from 'react-map-gl/maplibre';
import type { MapLibreEvent } from 'maplibre-gl';

// Only import CSS on web (expo-router auto-strips this on native builds)
if (Platform.OS === 'web') {
  require('maplibre-gl/dist/maplibre-gl.css');
}

// ─── Types ────────────────────────────────────────────────────────────────────

export interface DeliveryStop {
  id: string;
  latitude: number;
  longitude: number;
  address?: string;
  name?: string;
  order: number;
  completed?: boolean;
}

export interface DriverLocation {
  latitude: number;
  longitude: number;
  heading: number;
}

export interface DeliveryMapRef {
  /** Smoothly fly camera to a location */
  flyTo: (center: [number, number], opts?: { zoom?: number; bearing?: number; pitch?: number; duration?: number }) => void;
  /** Instant jump (no animation) — use during high-frequency GPS updates */
  jumpTo: (center: [number, number], opts?: { bearing?: number; pitch?: number }) => void;
  /** Fit the camera to show the entire route bounding box */
  fitBounds: (bounds: [[number, number], [number, number]], padding?: number) => void;
  /** Get underlying MapLibre instance */
  getMap: () => maplibregl.Map | null;
}

interface DeliveryMapProps {
  /** Ordered delivery stops — IDs must be stable */
  stops: DeliveryStop[];
  /** GeoJSON LineString coordinates for the driving route [[lng,lat], ...] */
  routeCoordinates: number[][] | null;
  /** Driver's live GPS position (navigation mode) */
  driverLocation: DriverLocation | null;
  /** Traveled path coordinates [[lng,lat], ...] */
  traveledPath: number[][] | null;
  /** Map tile style URL */
  mapStyle?: string;
  /** Initial camera center [lng, lat] */
  initialCenter?: [number, number];
  /** Initial zoom */
  initialZoom?: number;
  /** When true, camera follows driver on every GPS tick */
  followDriver?: boolean;
  /** Callback when a stop marker is clicked */
  onStopClick?: (stopId: string) => void;
  /** Callback when map camera settles (lazy sync) */
  onCameraIdle?: (center: { lng: number; lat: number }, zoom: number) => void;
  /** Callback when map finishes loading */
  onMapReady?: () => void;
}

// ─── Map Styles ───────────────────────────────────────────────────────────────

const OPENFREEMAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty';

// ─── Layer Styles (static objects — never recreated) ──────────────────────────

const routeLineLayer: LayerProps = {
  id: 'route-line',
  type: 'line',
  paint: {
    'line-color': '#6366f1',
    'line-width': 5,
    'line-opacity': 0.85,
  },
  layout: {
    'line-join': 'round',
    'line-cap': 'round',
  },
};

const traveledLineLayer: LayerProps = {
  id: 'traveled-line',
  type: 'line',
  paint: {
    'line-color': '#22c55e',
    'line-width': 4,
    'line-opacity': 0.7,
  },
  layout: {
    'line-join': 'round',
    'line-cap': 'round',
  },
};

const stopCircleLayer: LayerProps = {
  id: 'stops-circle',
  type: 'circle',
  paint: {
    'circle-radius': [
      'case',
      ['==', ['get', 'completed'], true], 8,
      10,
    ],
    'circle-color': [
      'case',
      ['==', ['get', 'completed'], true], '#22c55e',
      '#6366f1',
    ],
    'circle-stroke-width': 2,
    'circle-stroke-color': '#ffffff',
  },
};

const stopLabelLayer: LayerProps = {
  id: 'stops-label',
  type: 'symbol',
  layout: {
    'text-field': ['to-string', ['get', 'order']],
    'text-size': 11,
    'text-font': ['Open Sans Bold'],
    'text-allow-overlap': true,
    'text-ignore-placement': true,
    'text-anchor': 'center',
  },
  paint: {
    'text-color': '#ffffff',
    'text-halo-color': 'rgba(0,0,0,0.5)',
    'text-halo-width': 1,
  },
};

const driverArrowLayer: LayerProps = {
  id: 'driver-arrow',
  type: 'fill',
  paint: {
    'fill-color': '#3b82f6',
    'fill-opacity': 1,
  },
};

const driverArrowOutlineLayer: LayerProps = {
  id: 'driver-arrow-outline',
  type: 'line',
  paint: {
    'line-color': '#ffffff',
    'line-width': 2,
  },
};

const driverPulseLayer: LayerProps = {
  id: 'driver-pulse',
  type: 'circle',
  paint: {
    'circle-radius': 24,
    'circle-color': 'rgba(59, 130, 246, 0.15)',
    'circle-stroke-width': 0,
  },
};

// ─── GeoJSON Builders (pure functions, stable references via useMemo) ─────────

function buildStopsGeoJSON(stops: DeliveryStop[]): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: stops
      .filter(s => s.latitude != null && s.longitude != null)
      .map(s => ({
        type: 'Feature' as const,
        id: s.id, // Fixed identifier — never changes
        geometry: {
          type: 'Point' as const,
          coordinates: [s.longitude, s.latitude],
        },
        properties: {
          stop_id: s.id,
          order: s.order,
          completed: s.completed ?? false,
          name: s.name ?? '',
          address: s.address ?? '',
        },
      })),
  };
}

function buildLineGeoJSON(coordinates: number[][] | null): GeoJSON.FeatureCollection {
  if (!coordinates || coordinates.length < 2) {
    return { type: 'FeatureCollection', features: [] };
  }
  return {
    type: 'FeatureCollection',
    features: [{
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'LineString',
        coordinates,
      },
    }],
  };
}

function buildDriverGeoJSON(loc: DriverLocation | null): GeoJSON.FeatureCollection {
  if (!loc) {
    return { type: 'FeatureCollection', features: [] };
  }
  // Build a triangle polygon oriented by heading
  const hdg = (loc.heading ?? 0) * Math.PI / 180;
  const lng = loc.longitude;
  const lat = loc.latitude;
  // Triangle size in degrees (~30m)
  const S = 0.0003;
  // Tip (forward), left-rear, right-rear
  const tip = [lng + Math.sin(hdg) * S, lat + Math.cos(hdg) * S];
  const left = [lng + Math.sin(hdg - 2.4) * S * 0.6, lat + Math.cos(hdg - 2.4) * S * 0.6];
  const right = [lng + Math.sin(hdg + 2.4) * S * 0.6, lat + Math.cos(hdg + 2.4) * S * 0.6];

  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { bearing: loc.heading },
        geometry: {
          type: 'Polygon',
          coordinates: [[tip, right, left, tip]],
        },
      },
    ],
  };
}

// ─── Component ────────────────────────────────────────────────────────────────

const DeliveryMapInner = forwardRef<DeliveryMapRef, DeliveryMapProps>(function DeliveryMap(
  {
    stops,
    routeCoordinates,
    driverLocation,
    traveledPath,
    mapStyle,
    initialCenter,
    initialZoom = 13,
    followDriver = false,
    onStopClick,
    onCameraIdle,
    onMapReady,
  },
  ref,
) {
  const mapRef = useRef<MapRef>(null);
  const isUserInteracting = useRef(false);
  const interactionTimer = useRef<ReturnType<typeof setTimeout>>();

  // ── Imperative handle ──────────────────────────────────────────────────────

  useImperativeHandle(ref, () => ({
    flyTo: (center, opts = {}) => {
      mapRef.current?.flyTo({
        center,
        zoom: opts.zoom,
        bearing: opts.bearing ?? 0,
        pitch: opts.pitch ?? 0,
        duration: opts.duration ?? 1000,
      });
    },
    jumpTo: (center, opts = {}) => {
      mapRef.current?.jumpTo({
        center,
        bearing: opts.bearing ?? 0,
        pitch: opts.pitch ?? 0,
      });
    },
    fitBounds: (bounds, padding = 60) => {
      mapRef.current?.fitBounds(bounds, { padding, duration: 500 });
    },
    getMap: () => mapRef.current?.getMap() ?? null,
  }));

  // ── Driver follow — direct map manipulation via ref, no React state ────────

  useEffect(() => {
    if (!followDriver || !driverLocation || isUserInteracting.current) return;
    const LOOK_AHEAD = 0.0004;
    const hdg = driverLocation.heading ?? 0;
    const lng = driverLocation.longitude + Math.sin(hdg * Math.PI / 180) * LOOK_AHEAD;
    const lat = driverLocation.latitude + Math.cos(hdg * Math.PI / 180) * LOOK_AHEAD;

    mapRef.current?.jumpTo({
      center: [lng, lat],
      bearing: hdg,
      pitch: 65,
    });
  }, [driverLocation, followDriver]);

  // ── User interaction tracking (touch = pause follow) ───────────────────────

  const handleMoveStart = useCallback((evt: ViewStateChangeEvent) => {
    // originalEvent is present only for user-initiated moves
    if ((evt as any).originalEvent) {
      isUserInteracting.current = true;
      clearTimeout(interactionTimer.current);
    }
  }, []);

  const handleMoveEnd = useCallback((evt: ViewStateChangeEvent) => {
    // Resume follow after 3s of idle
    if (isUserInteracting.current) {
      interactionTimer.current = setTimeout(() => {
        isUserInteracting.current = false;
      }, 3000);
    }
    // Lazy camera sync
    const center = evt.viewState;
    onCameraIdle?.({ lng: center.longitude, lat: center.latitude }, center.zoom);
  }, [onCameraIdle]);

  // ── Stop click handler ─────────────────────────────────────────────────────

  const handleClick = useCallback((evt: MapLayerMouseEvent) => {
    const feature = evt.features?.[0];
    if (feature && feature.properties?.stop_id) {
      onStopClick?.(feature.properties.stop_id);
    }
  }, [onStopClick]);

  // ── Memoized GeoJSON — only recomputes when underlying data changes ────────

  const stopsGeoJSON = useMemo(() => buildStopsGeoJSON(stops), [stops]);
  const routeGeoJSON = useMemo(() => buildLineGeoJSON(routeCoordinates), [routeCoordinates]);
  const traveledGeoJSON = useMemo(() => buildLineGeoJSON(traveledPath), [traveledPath]);
  const driverGeoJSON = useMemo(() => buildDriverGeoJSON(driverLocation), [driverLocation]);

  // ── Initial camera — only used on mount, MapLibre owns state after that ────

  const initialViewState = useMemo(() => ({
    longitude: initialCenter?.[0] ?? stops[0]?.longitude ?? 153.13,
    latitude: initialCenter?.[1] ?? stops[0]?.latitude ?? -26.73,
    zoom: initialZoom,
    pitch: 0,
    bearing: 0,
  }), []); // intentionally empty — only read on mount

  const handleLoad = useCallback((evt: MapLibreEvent) => {
    // Register triangle icon using the react-map-gl ref
    const map = mapRef.current?.getMap();
    if (map && !map.hasImage('driver-triangle')) {
      const size = 48;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        // White border triangle
        ctx.beginPath();
        ctx.moveTo(size / 2, 2);
        ctx.lineTo(size - 4, size - 4);
        ctx.lineTo(4, size - 4);
        ctx.closePath();
        ctx.fillStyle = '#ffffff';
        ctx.fill();

        // Blue filled triangle
        ctx.beginPath();
        ctx.moveTo(size / 2, 7);
        ctx.lineTo(size - 9, size - 8);
        ctx.lineTo(9, size - 8);
        ctx.closePath();
        ctx.fillStyle = '#3b82f6';
        ctx.fill();

        const imageData = ctx.getImageData(0, 0, size, size);
        map.addImage('driver-triangle', {
          width: size,
          height: size,
          data: new Uint8Array(imageData.data.buffer),
        });
        console.log('[DeliveryMap] driver-triangle image registered');
      }
    }
    onMapReady?.();
  }, [onMapReady]);

  // ── Cursor style on hoverable layers ───────────────────────────────────────

  const interactiveLayerIds = useMemo(() => ['stops-circle', 'stops-label'], []);

  return (
    <Map
      ref={mapRef}
      initialViewState={initialViewState}
      mapStyle={mapStyle || OPENFREEMAP_STYLE}
      style={{ width: '100%', height: '100%' }}
      onMoveStart={handleMoveStart}
      onMoveEnd={handleMoveEnd}
      onClick={handleClick}
      onLoad={handleLoad}
      interactiveLayerIds={interactiveLayerIds}
      cursor="auto"
      attributionControl={false}
      reuseMaps
    >
      {/* Route driving line — stable source, only data prop swaps */}
      <Source id="route" type="geojson" data={routeGeoJSON}>
        <Layer {...routeLineLayer} />
      </Source>

      {/* Traveled path overlay */}
      <Source id="traveled" type="geojson" data={traveledGeoJSON}>
        <Layer {...traveledLineLayer} />
      </Source>

      {/* Delivery stops — single FeatureCollection, WebGL-rendered */}
      <Source id="stops" type="geojson" data={stopsGeoJSON}>
        <Layer {...stopCircleLayer} />
        <Layer {...stopLabelLayer} />
      </Source>

      {/* Driver location puck — triangle arrow rotated by heading */}
      <Source id="driver" type="geojson" data={driverGeoJSON}>
        <Layer {...driverPulseLayer} />
        <Layer {...driverArrowLayer} />
      </Source>
    </Map>
  );
});

export const DeliveryMap = React.memo(DeliveryMapInner);
export default DeliveryMap;
