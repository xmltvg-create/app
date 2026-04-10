import { useMemo, MutableRefObject } from "react";
import { Stop, ClusterInfo } from "../store/stopsStore";
import { NavigationData, NavigationLeg } from "../types/route";
import { getSuburbColor } from "../utils/route";

interface NavigationMapParams {
  currentLocation: { latitude: number; longitude: number; heading?: number } | null;
  currentLeg: NavigationLeg | undefined;
  currentLegIndex: number;
  navigationData: NavigationData | null;
  stops: Stop[];
  routeGeometry: any;
  initialLocationRef: MutableRefObject<{ latitude: number; longitude: number; heading?: number } | null>;
  mapStyle: "streets" | "satellite" | "hybrid";
  nightMode: boolean;
  liveRoute: any;
  traveledPath: any[];
  clusters?: ClusterInfo[];
  routeLineMode?: "full" | "leg" | "remaining";
}

export function useNavigationMapHtml({
  currentLocation, currentLeg, currentLegIndex, navigationData,
  stops, routeGeometry, initialLocationRef, mapStyle, nightMode, liveRoute, traveledPath,
  clusters, routeLineMode = 'full'
}: NavigationMapParams): string {
  return useMemo(() => {
    
    if (currentLocation && !initialLocationRef.current) {
      initialLocationRef.current = currentLocation;
    }
    const initLoc = initialLocationRef.current || currentLocation || { latitude: -26.78, longitude: 153.12, heading: 0 };
    
    const allStopsMarkers = navigationData?.stops.map((stop, index) => ({
      stopId: stop.id,
      lng: stop.longitude,
      lat: stop.latitude,
      label: stop.order != null ? (stop.order + 1).toString() : (index + 1).toString(),
      name: stop.name || stop.address,
      address: stop.address || '',
      suburb: stop.suburb || '',
      suburbColor: getSuburbColor(stop.suburb),
      completed: stop.completed ? 1 : 0,
      isCurrent: !stop.completed && index === currentLegIndex ? 1 : 0,
    })) || stops.map((stop, index) => ({
      stopId: stop.id,
      lng: stop.longitude,
      lat: stop.latitude,
      label: stop.order != null ? (stop.order + 1).toString() : (index + 1).toString(),
      name: stop.name || stop.address,
      address: stop.address || '',
      suburb: stop.suburb || '',
      suburbColor: getSuburbColor(stop.suburb),
      completed: stop.completed ? 1 : 0,
      isCurrent: !stop.completed && index === currentLegIndex ? 1 : 0,
    }));
    
    // Build GeoJSON FeatureCollection for stops
    const stopsGeoJSON = JSON.stringify({
      type: 'FeatureCollection',
      features: allStopsMarkers.map((m) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [m.lng, m.lat] },
        properties: {
          stopId: m.stopId,
          label: m.label,
          name: m.name,
          address: m.address,
          completed: m.completed,
          isCurrent: m.isCurrent,
        }
      }))
    });
    
    const currentLocJson = JSON.stringify(initLoc);
    const fullRouteJson = 'null';
    const overviewRouteGeometry = navigationData?.geometry || routeGeometry || null;
    const overviewRouteJson = overviewRouteGeometry ? JSON.stringify(overviewRouteGeometry) : 'null';
    const liveRouteJson = liveRoute?.geometry ? JSON.stringify(liveRoute.geometry) : 'null';
    const traveledPathJson = JSON.stringify(traveledPath);
    const bearing = initLoc.heading || 0;
    const routeLineModeJs = routeLineMode;
    
    // Build cluster GeoJSON FeatureCollection for zone overlays
    const clusterGeoJSON = clusters && clusters.length > 0 ? JSON.stringify({
      type: 'FeatureCollection',
      features: clusters.map((c) => ({
        type: 'Feature',
        geometry: { type: 'Polygon', coordinates: [c.polygon] },
        properties: {
          id: c.id,
          visit_order: c.visit_order,
          stop_count: c.stop_count,
          label: c.label,
          fill_color: c.fill_color,
          border_color: c.border_color,
          centroid_lng: c.centroid.longitude,
          centroid_lat: c.centroid.latitude,
        }
      }))
    }) : 'null';
    const clusterLabelsGeoJSON = clusters && clusters.length > 0 ? JSON.stringify({
      type: 'FeatureCollection',
      features: clusters.map((c) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [c.centroid.longitude, c.centroid.latitude] },
        properties: {
          label: c.label,
          stop_count: c.stop_count,
          border_color: c.border_color,
        }
      }))
    }) : 'null';
    
    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <script src="https://unpkg.com/maplibre-gl@5.7.1/dist/maplibre-gl.js"></script>
  <link href="https://unpkg.com/maplibre-gl@5.7.1/dist/maplibre-gl.css" rel="stylesheet">
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { width: 100%; height: 100vh; overflow: hidden; }
    #map { width: 100%; height: 100%; will-change: transform; transform: translateZ(0); }
    .maplibregl-ctrl-top-right, .maplibregl-ctrl-bottom-left, .maplibregl-ctrl-bottom-right { display: none !important; }
    .maplibregl-canvas { will-change: transform; }
    .maplibregl-popup-content { background: rgba(15,23,42,0.92); color: #e2e8f0; border-radius: 10px; padding: 12px 16px; font-family: -apple-system, BlinkMacSystemFont, sans-serif; font-size: 13px; line-height: 1.5; box-shadow: 0 4px 20px rgba(0,0,0,0.3); border: 1px solid rgba(99,102,241,0.3); max-width: 280px; }
    .maplibregl-popup-anchor-bottom .maplibregl-popup-tip { border-top-color: rgba(15,23,42,0.92); }
    .maplibregl-popup-anchor-top .maplibregl-popup-tip { border-bottom-color: rgba(15,23,42,0.92); }
    .maplibregl-popup-anchor-left .maplibregl-popup-tip { border-right-color: rgba(15,23,42,0.92); }
    .maplibregl-popup-anchor-right .maplibregl-popup-tip { border-left-color: rgba(15,23,42,0.92); }
    .maplibregl-popup-close-button { color: #94a3b8; font-size: 18px; padding: 4px 8px; }
    .parcel-popup-title { font-weight: 700; font-size: 14px; color: #f1f5f9; margin-bottom: 4px; }
    .parcel-popup-addr { color: #93c5fd; font-size: 12px; }
    .parcel-popup-coords { color: #64748b; font-size: 11px; margin-top: 6px; }
    .parcel-popup-loading { font-style: italic; }
    #gps-debug {
      position: fixed; top: 8px; left: 8px; z-index: 9999;
      background: rgba(0,0,0,0.75); color: #4ade80; font: 11px/1.4 monospace;
      padding: 6px 10px; border-radius: 6px; pointer-events: none;
      max-width: 220px; backdrop-filter: blur(4px);
    }
    #gps-debug.hidden { display: none; }
  </style>
</head>
<body>
  <div id="map"></div>
  <div id="gps-debug">GPS: waiting...</div>
  <script>
    maplibregl.setRTLTextPlugin('https://unpkg.com/@mapbox/mapbox-gl-rtl-text@0.2.3/mapbox-gl-rtl-text.min.js', null, true);
    
    var currentLoc = ${currentLocJson};
    var stopsGeoJSON = ${stopsGeoJSON};
    var fullRoute = ${fullRouteJson};
    var overviewRoute = ${overviewRouteJson};
    var liveRoute = ${liveRouteJson};
    var traveledPath = ${traveledPathJson};
    var clusterGeoJSON = ${clusterGeoJSON};
    var clusterLabelsGeoJSON = ${clusterLabelsGeoJSON};
    var routeLineMode = '${routeLineModeJs}';
    var currentLegIdx = ${currentLegIndex};
    
    // ── Debug telemetry ──
    var _dbgCount = 0;
    var _dbgJumpCount = 0;
    var _dbgEl = document.getElementById('gps-debug');
    function _dbgUpdate(lat, lng, hdg) {
      if (_dbgEl) {
        _dbgEl.textContent =
          'GPS #' + _dbgCount +
          ' | Jump #' + _dbgJumpCount +
          '\\nPos: ' + lat.toFixed(5) + ', ' + lng.toFixed(5) +
          '\\nHdg: ' + (hdg||0).toFixed(0) +
          ' | OV: ' + (isOverviewMode ? 'Y' : 'N');
      }
    }
    
    var SATELLITE_STYLE = {
      version: 8,
      sources: {
        'esri-satellite': {
          type: 'raster',
          tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
          tileSize: 256,
          maxzoom: 19,
          attribution: 'Esri, Maxar, Earthstar Geographics'
        }
      },
      layers: [{ id: 'satellite-tiles', type: 'raster', source: 'esri-satellite' }],
      glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf'
    };
    
    var mapStyles = {
      streets: 'https://tiles.openfreemap.org/styles/liberty',
      satellite: SATELLITE_STYLE,
      hybrid: SATELLITE_STYLE
    };
    
    var map = new maplibregl.Map({
      container: 'map',
      style: mapStyles['${mapStyle}'],
      center: [currentLoc.longitude, currentLoc.latitude],
      zoom: 17,
      pitch: 60,
      bearing: ${bearing},
      antialias: true,
      maxPitch: 75,
      fadeDuration: 0,
      renderWorldCopies: false,
      trackResize: false
    });
    
    // ── Minimal camera state ──
    var LOOK_AHEAD = 0.0004;
    var isProgrammaticMove = 0;
    var isUserInteracting = false;
    var userInteractionTimeout = null;
    var isOverviewMode = false;
    var _mapLoaded = false;
    
    // Queue for GPS updates arriving before map.on('load')
    var _pendingGps = null;

    // Recenter camera — called from React Native
    function forcePanTo(lng, lat, bearing) {
      isOverviewMode = false;
      isUserInteracting = false;
      clearTimeout(userInteractionTimeout);
      if (_mapLoaded) {
        map.jumpTo({ center: [lng, lat], bearing: bearing, pitch: 65 });
      }
    }
    window.forcePanTo = forcePanTo;

    // Track user interactions via raw touch/mouse events on the canvas.
    var canvas = map.getCanvas();
    canvas.addEventListener('touchstart', function() {
      isUserInteracting = true;
      clearTimeout(userInteractionTimeout);
    }, { passive: true });
    canvas.addEventListener('touchend', function() {
      userInteractionTimeout = setTimeout(function() { isUserInteracting = false; }, 1500);
    }, { passive: true });
    canvas.addEventListener('mousedown', function() {
      isUserInteracting = true;
      clearTimeout(userInteractionTimeout);
    });
    canvas.addEventListener('mouseup', function() {
      userInteractionTimeout = setTimeout(function() { isUserInteracting = false; }, 1500);
    });
    
    // ── updateDriverLocation — available IMMEDIATELY (before map load) ──
    // If map hasn't loaded yet, we queue the latest GPS and replay it on load.
    window.updateDriverLocation = function(lat, lng, heading) {
      _dbgCount++;
      
      if (!_mapLoaded) {
        _pendingGps = { lat: lat, lng: lng, heading: heading };
        _dbgUpdate(lat, lng, heading);
        return;
      }
      
      _applyGps(lat, lng, heading);
    };
    
    function _applyGps(lat, lng, heading) {
      // Update driver marker
      var driverSrc = map.getSource('driver');
      if (driverSrc) {
        driverSrc.setData({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [lng, lat] },
          properties: { bearing: heading }
        });
      }
      var ringSrc = map.getSource('driver-ring');
      if (ringSrc) {
        ringSrc.setData({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [lng, lat] },
          properties: {}
        });
      }

      // Move camera to follow driver (unless in overview or user is interacting)
      if (!isOverviewMode && !isUserInteracting) {
        var cLng = lng + Math.sin(heading * Math.PI / 180) * LOOK_AHEAD;
        var cLat = lat + Math.cos(heading * Math.PI / 180) * LOOK_AHEAD;
        map.jumpTo({ center: [cLng, cLat], bearing: heading, pitch: 65 });
        _dbgJumpCount++;
      }
      
      _dbgUpdate(lat, lng, heading);
      
      // Send confirmation back to RN
      window.safePostMessage({ type: 'GPS_ACK', count: _dbgCount });
    };
    
    // 3D buildings and parcels on style load
    map.on('style.load', function() {
      // Find the first vector tile source from the style
      var sources = map.getStyle().sources;
      var vectorSourceId = null;
      for (var key in sources) {
        if (sources[key].type === 'vector') { vectorSourceId = key; break; }
      }

      var layers = map.getStyle().layers;
      var labelLayerId = null;
      if (layers) {
        var labelLayer = layers.find(function(layer) {
          return layer.type === 'symbol' && layer.layout && layer.layout['text-field'];
        });
        if (labelLayer) labelLayerId = labelLayer.id;
      }
      
      if (vectorSourceId) {
        try {
          map.addLayer({
            id: '3d-buildings',
            source: vectorSourceId,
            'source-layer': 'building',
            type: 'fill-extrusion',
            minzoom: 15,
            paint: {
              'fill-extrusion-color': '#1e293b',
              'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 5],
              'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
              'fill-extrusion-opacity': 0.7
            }
          }, labelLayerId);

          map.addLayer({
            id: 'parcel-fill',
            type: 'fill',
            source: vectorSourceId,
            'source-layer': 'building',
            paint: {
              'fill-color': '#6366f1',
              'fill-opacity': 0.15
            }
          }, labelLayerId);
          
          map.addLayer({
            id: 'parcel-outline',
            type: 'line',
            source: vectorSourceId,
            'source-layer': 'building',
            paint: {
              'line-color': '#4f46e5',
              'line-width': 1.5,
              'line-opacity': 0.7
            }
          }, labelLayerId);
        } catch(parcelErr) {
          console.error('Building/Parcel layer error:', parcelErr);
        }
      }
    });
    
    map.on('load', function() {
      // --- Create driver arrow icon via Canvas (GPU-rendered) ---
      var arrowSize = 64;
      var arrowCanvas = document.createElement('canvas');
      arrowCanvas.width = arrowSize;
      arrowCanvas.height = arrowSize;
      var actx = arrowCanvas.getContext('2d');
      // Glow
      actx.beginPath();
      actx.arc(arrowSize/2, arrowSize/2, arrowSize/2 - 2, 0, Math.PI * 2);
      actx.fillStyle = 'rgba(37, 99, 235, 0.2)';
      actx.fill();
      // Arrow body
      actx.beginPath();
      actx.moveTo(arrowSize/2, 6);
      actx.lineTo(arrowSize/2 + 16, arrowSize/2 + 10);
      actx.lineTo(arrowSize/2, arrowSize/2 - 2);
      actx.lineTo(arrowSize/2 - 16, arrowSize/2 + 10);
      actx.closePath();
      actx.fillStyle = '#2563eb';
      actx.fill();
      actx.strokeStyle = '#fff';
      actx.lineWidth = 2;
      actx.stroke();
      // Center dot
      actx.beginPath();
      actx.arc(arrowSize/2, arrowSize/2 - 2, 5, 0, Math.PI * 2);
      actx.fillStyle = '#fff';
      actx.fill();
      
      map.addImage('driver-arrow', { width: arrowSize, height: arrowSize, data: actx.getImageData(0, 0, arrowSize, arrowSize).data });
      
      // --- Driver source (single point, updated every frame) ---
      map.addSource('driver', {
        type: 'geojson',
        data: {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [currentLoc.longitude, currentLoc.latitude] },
          properties: { bearing: ${bearing} }
        }
      });
      
      map.addLayer({
        id: 'driver-symbol',
        type: 'symbol',
        source: 'driver',
        layout: {
          'icon-image': 'driver-arrow',
          'icon-size': 0.75,
          'icon-rotate': ['get', 'bearing'],
          'icon-rotation-alignment': 'map',
          'icon-pitch-alignment': 'map',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true
        }
      });

      // --- Pulsing accuracy ring (CSS animated circle behind driver) ---
      map.addSource('driver-ring', {
        type: 'geojson',
        data: {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [currentLoc.longitude, currentLoc.latitude] },
          properties: {}
        }
      });
      map.addLayer({
        id: 'driver-ring-outer',
        type: 'circle',
        source: 'driver-ring',
        paint: {
          'circle-radius': 28,
          'circle-color': 'rgba(37, 99, 235, 0.08)',
          'circle-stroke-width': 1.5,
          'circle-stroke-color': 'rgba(37, 99, 235, 0.25)',
          'circle-pitch-alignment': 'map'
        }
      }, 'driver-symbol'); // insert below driver symbol

      // Animate ring pulse via JS timer
      var ringPhase = 0;
      setInterval(function() {
        ringPhase += 0.05;
        var pulse = 24 + Math.sin(ringPhase) * 8; // oscillates 16-32px
        var opacity = 0.12 + Math.sin(ringPhase) * 0.06;
        map.setPaintProperty('driver-ring-outer', 'circle-radius', pulse);
        map.setPaintProperty('driver-ring-outer', 'circle-color', 'rgba(37, 99, 235, ' + opacity + ')');
      }, 50);
      
      // --- Traveled path ---
      map.addSource('traveled-path', {
        type: 'geojson',
        data: { type: 'Feature', geometry: { type: 'LineString', coordinates: [] } }
      });
      map.addLayer({
        id: 'traveled-path-line',
        type: 'line',
        source: 'traveled-path',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#6b7280', 'line-width': 6, 'line-opacity': 0.8, 'line-dasharray': [0.5, 1.5] }
      });
      
      // --- Full route (dimmed) ---
      if (fullRoute && fullRoute.coordinates) {
        map.addSource('full-route', {
          type: 'geojson',
          data: { type: 'Feature', geometry: fullRoute }
        });
        map.addLayer({
          id: 'full-route-line',
          type: 'line',
          source: 'full-route',
          layout: { 'line-join': 'round', 'line-cap': 'round', 'visibility': routeLineMode === 'leg' ? 'none' : 'visible' },
          paint: { 'line-color': '#475569', 'line-width': 5, 'line-opacity': 0.4 }
        });
      }

      // --- Remaining route (from current stop to end, shown in 'remaining' mode) ---
      var remainingCoords = [];
      if (routeLineMode === 'remaining' && overviewRoute && overviewRoute.coordinates && stopsGeoJSON.features) {
        // Approximate: find the coord closest to the current leg's destination stop,
        // then show all coords from that point forward.
        var allCoords = overviewRoute.coordinates;
        var currentStopIdx = Math.min(currentLegIdx, stopsGeoJSON.features.length - 1);
        var targetStop = stopsGeoJSON.features[currentStopIdx];
        if (targetStop) {
          var targetLng = targetStop.geometry.coordinates[0];
          var targetLat = targetStop.geometry.coordinates[1];
          var bestIdx = 0;
          var bestDist = Infinity;
          for (var ci = 0; ci < allCoords.length; ci++) {
            var dx = allCoords[ci][0] - targetLng;
            var dy = allCoords[ci][1] - targetLat;
            var d = dx*dx + dy*dy;
            if (d < bestDist) { bestDist = d; bestIdx = ci; }
          }
          remainingCoords = allCoords.slice(Math.max(0, bestIdx - 1));
        }
      }
      map.addSource('remaining-route', {
        type: 'geojson',
        data: { type: 'Feature', geometry: { type: 'LineString', coordinates: remainingCoords } }
      });
      map.addLayer({
        id: 'remaining-route-line',
        type: 'line',
        source: 'remaining-route',
        layout: { 'line-join': 'round', 'line-cap': 'round', 'visibility': routeLineMode === 'remaining' ? 'visible' : 'none' },
        paint: { 'line-color': '#6366f1', 'line-width': 5, 'line-opacity': 0.7 }
      });
      
      // --- Live route (bright blue) ---
      map.addSource('live-route', {
        type: 'geojson',
        data: liveRoute && liveRoute.coordinates 
          ? { type: 'Feature', geometry: liveRoute }
          : { type: 'Feature', geometry: { type: 'LineString', coordinates: [] } }
      });
      map.addLayer({
        id: 'live-route-glow', type: 'line', source: 'live-route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#3b82f6', 'line-width': 16, 'line-opacity': 0.25 }
      });
      map.addLayer({
        id: 'live-route-border', type: 'line', source: 'live-route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#1e40af', 'line-width': 10 }
      });
      map.addLayer({
        id: 'live-route-line', type: 'line', source: 'live-route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#60a5fa', 'line-width': 6 }
      });
      
      // --- Cluster zone overlays ---
      if (clusterGeoJSON && clusterGeoJSON !== 'null') {
        map.addSource('cluster-zones', {
          type: 'geojson',
          data: clusterGeoJSON
        });
        // Fill layer — semi-transparent colored polygons
        map.addLayer({
          id: 'cluster-zone-fill',
          type: 'fill',
          source: 'cluster-zones',
          paint: {
            'fill-color': ['get', 'fill_color'],
            'fill-opacity': 1
          }
        });
        // Border layer — solid colored outlines
        map.addLayer({
          id: 'cluster-zone-border',
          type: 'line',
          source: 'cluster-zones',
          paint: {
            'line-color': ['get', 'border_color'],
            'line-width': 2,
            'line-dasharray': [3, 2]
          }
        });
        // Label layer — zone number at centroid
        map.addSource('cluster-labels', {
          type: 'geojson',
          data: clusterLabelsGeoJSON
        });
        map.addLayer({
          id: 'cluster-zone-labels',
          type: 'symbol',
          source: 'cluster-labels',
          layout: {
            'text-field': ['concat', ['get', 'label'], '\\n', ['to-string', ['get', 'stop_count']], ' stops'],
            'text-size': 11,
            'text-font': ['Noto Sans Regular'],
            'text-anchor': 'center',
            'text-allow-overlap': false,
            'text-ignore-placement': false,
            'text-padding': 4
          },
          paint: {
            'text-color': ['get', 'border_color'],
            'text-halo-color': 'rgba(255,255,255,0.9)',
            'text-halo-width': 1.5
          }
        });
      }
      
      // --- Stop markers (vector layers, GPU-rendered) ---
      map.addSource('nav-stops', {
        type: 'geojson',
        data: stopsGeoJSON
      });
      
      // Stop outer circle — data-driven: red for active, green for current, grey for completed
      map.addLayer({
        id: 'nav-stop-circles',
        type: 'circle',
        source: 'nav-stops',
        paint: {
          'circle-color': [
            'case',
            ['==', ['get', 'isCurrent'], 1], '#16a34a',
            ['==', ['get', 'completed'], 1], '#9ca3af',
            '#e53e3e'
          ],
          'circle-radius': [
            'case',
            ['==', ['get', 'isCurrent'], 1], 16,
            14
          ],
          'circle-stroke-width': 3,
          'circle-stroke-color': '#ffffff',
          'circle-opacity': [
            'case',
            ['==', ['get', 'completed'], 1], 0.4,
            1
          ]
        }
      });
      
      // Inner white circle
      map.addLayer({
        id: 'nav-stop-inner',
        type: 'circle',
        source: 'nav-stops',
        paint: {
          'circle-color': '#ffffff',
          'circle-radius': [
            'case',
            ['==', ['get', 'isCurrent'], 1], 10,
            9
          ],
          'circle-opacity': [
            'case',
            ['==', ['get', 'completed'], 1], 0.4,
            1
          ]
        }
      });
      
      // Stop number labels
      map.addLayer({
        id: 'nav-stop-labels',
        type: 'symbol',
        source: 'nav-stops',
        layout: {
          'text-field': ['get', 'label'],
          'text-font': ['Noto Sans Bold'],
          'text-size': ['case', ['==', ['get', 'isCurrent'], 1], 13, 11],
          'text-allow-overlap': true,
          'text-ignore-placement': true
        },
        paint: {
          'text-color': [
            'case',
            ['==', ['get', 'isCurrent'], 1], '#16a34a',
            ['==', ['get', 'completed'], 1], '#9ca3af',
            '#e53e3e'
          ],
          'text-opacity': [
            'case',
            ['==', ['get', 'completed'], 1], 0.4,
            1
          ]
        }
      });
      
      // Click on stop markers
      map.on('click', 'nav-stop-circles', function(e) {
        var props = e.features[0].properties;
        var coords = e.features[0].geometry.coordinates.slice();
        
        isUserInteracting = false;
        clearTimeout(userInteractionTimeout);
        
        // Guard flyTo so its async events don't trigger interaction flags
        isProgrammaticMove++;
        map.flyTo({
          center: coords,
          zoom: Math.max(map.getZoom(), 16),
          pitch: 45,
          essential: true,
          duration: 1000,
          easing: function(t) { return t * (2 - t); }
        });
        // flyTo is async; clear guard after animation completes
        map.once('moveend', function() { isProgrammaticMove--; });
        
        userInteractionTimeout = setTimeout(function() { isUserInteracting = false; }, 8000);
        
        window.safePostMessage({ 
          type: 'MARKER_CLICKED', 
          stopId: props.stopId, 
          stopIndex: parseInt(props.label) - 1
        });
      });
      
      // --- Parcel Highlight Source & Interaction ---
      map.addSource('parcel-highlight', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      });
      map.addLayer({
        id: 'parcel-highlight-fill',
        type: 'fill',
        source: 'parcel-highlight',
        paint: { 'fill-color': '#3b82f6', 'fill-opacity': 0.3 }
      });
      map.addLayer({
        id: 'parcel-highlight-outline',
        type: 'line',
        source: 'parcel-highlight',
        paint: { 'line-color': '#2563eb', 'line-width': 2.5, 'line-opacity': 0.9 }
      });
      
      var currentParcelPopup = null;
      
      // Hover: highlight parcel on mousemove (desktop only, no-op on touch)
      map.on('mousemove', 'parcel-fill', function(e) {
        if (!e.features || !e.features.length) return;
        map.getCanvas().style.cursor = 'pointer';
        var src = map.getSource('parcel-highlight');
        if (src) src.setData({ type: 'FeatureCollection', features: [e.features[0]] });
      });
      map.on('mouseleave', 'parcel-fill', function() {
        map.getCanvas().style.cursor = '';
        if (!currentParcelPopup) {
          var src = map.getSource('parcel-highlight');
          if (src) src.setData({ type: 'FeatureCollection', features: [] });
        }
      });
      
      // Click: show popup with reverse-geocoded address
      map.on('click', 'parcel-fill', function(e) {
        var stopFeatures = map.queryRenderedFeatures(e.point, { layers: ['nav-stop-circles'] });
        if (stopFeatures.length > 0) return;
        if (!e.features || !e.features.length) return;
        var feature = e.features[0];
        var coords = e.lngLat;
        
        var src = map.getSource('parcel-highlight');
        if (src) src.setData({ type: 'FeatureCollection', features: [feature] });
        
        if (currentParcelPopup) currentParcelPopup.remove();
        
        var props = feature.properties || {};
        var typeLabel = props.type ? props.type.charAt(0).toUpperCase() + props.type.slice(1) : 'Property';
        var heightInfo = props.height ? ' &middot; ' + Math.round(props.height) + 'm' : '';
        
        var popupHtml = '<div>' +
          '<div class="parcel-popup-title">' + typeLabel + heightInfo + '</div>' +
          '<div class="parcel-popup-addr parcel-popup-loading">Loading address...</div>' +
          '<div class="parcel-popup-coords">' + coords.lat.toFixed(6) + ', ' + coords.lng.toFixed(6) + '</div>' +
          '</div>';
        
        currentParcelPopup = new maplibregl.Popup({ closeOnClick: true, offset: [0, -5], maxWidth: '280px' })
          .setLngLat([coords.lng, coords.lat])
          .setHTML(popupHtml)
          .addTo(map);
        
        currentParcelPopup.on('close', function() {
          var s = map.getSource('parcel-highlight');
          if (s) s.setData({ type: 'FeatureCollection', features: [] });
          currentParcelPopup = null;
        });
        
        fetch('https://nominatim.openstreetmap.org/reverse?format=json&lat=' + coords.lat + '&lon=' + coords.lng + '&zoom=18&addressdetails=1')
          .then(function(r) { return r.json(); })
          .then(function(data) {
            if (data.display_name && currentParcelPopup) {
              var addr = data.display_name;
              var el = currentParcelPopup.getElement();
              if (el) {
                var addrEl = el.querySelector('.parcel-popup-addr');
                if (addrEl) { addrEl.textContent = addr; addrEl.classList.remove('parcel-popup-loading'); }
              }
              window.safePostMessage({ type: 'PARCEL_CLICKED', lat: coords.lat, lng: coords.lng, address: addr });
            }
          })
          .catch(function() {
            if (currentParcelPopup) {
              var el = currentParcelPopup.getElement();
              if (el) {
                var addrEl = el.querySelector('.parcel-popup-addr');
                if (addrEl) { addrEl.textContent = coords.lat.toFixed(6) + ', ' + coords.lng.toFixed(6); addrEl.classList.remove('parcel-popup-loading'); }
              }
            }
          });
      });
      
      // Toggle parcel visibility (callable from React Native via injectJS)
      window.toggleParcelBoundaries = function(visible) {
        var v = visible ? 'visible' : 'none';
        ['parcel-fill', 'parcel-outline', 'parcel-highlight-fill', 'parcel-highlight-outline'].forEach(function(id) {
          if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', v);
        });
      };
      
      // --- Route snapping helper ---
      // Projects a point onto the nearest segment of the live-route polyline
      var _routeCoords = null; // cached from updateLiveRoute
      var _overviewRouteCoords = overviewRoute && overviewRoute.coordinates ? overviewRoute.coordinates : null;
      function snapToLiveRoute(lng, lat) {
        if (!_routeCoords || _routeCoords.length < 2) return { lng: lng, lat: lat };
        var minD = Infinity, sLng = lng, sLat = lat;
        for (var i = 0; i < _routeCoords.length - 1; i++) {
          var ax = _routeCoords[i][0], ay = _routeCoords[i][1];
          var bx = _routeCoords[i+1][0], by = _routeCoords[i+1][1];
          var dx = bx - ax, dy = by - ay;
          var lenSq = dx*dx + dy*dy;
          if (lenSq === 0) continue;
          var t = Math.max(0, Math.min(1, ((lng-ax)*dx + (lat-ay)*dy) / lenSq));
          var px = ax + t*dx, py = ay + t*dy;
          var d = (lng-px)*(lng-px) + (lat-py)*(lat-py);
          if (d < minD) { minD = d; sLng = px; sLat = py; }
        }
        // Don't snap if too far (~100m)
        if (Math.sqrt(minD) > 0.001) return { lng: lng, lat: lat };
        return { lng: sLng, lat: sLat };
      }

      function getOverviewCoordinates() {
        if (_overviewRouteCoords && _overviewRouteCoords.length > 0) {
          return _overviewRouteCoords;
        }
        if (overviewRoute && overviewRoute.coordinates && overviewRoute.coordinates.length > 0) {
          return overviewRoute.coordinates;
        }
        if (_routeCoords && _routeCoords.length > 0) {
          return _routeCoords;
        }
        return [];
      }

      window.showRouteOverview = function() {
        if (!map) return;
        var coords = getOverviewCoordinates();
        if (!coords || coords.length === 0) return;

        // Persistent overview mode — stays until user taps recenter
        isOverviewMode = true;
        isUserInteracting = true;
        clearTimeout(userInteractionTimeout);

        if (coords.length === 1) {
          map.easeTo({
            center: coords[0],
            zoom: Math.max(map.getZoom(), 16),
            duration: 700,
            essential: true
          });
          return;
        }

        var bounds = new maplibregl.LngLatBounds(coords[0], coords[0]);
        for (var i = 1; i < coords.length; i++) {
          bounds.extend(coords[i]);
        }

        map.fitBounds(bounds, {
          padding: 50,
          duration: 900,
          essential: true
        });
      };

      // Exit overview and resume driver-following mode
      window.exitOverviewMode = function() {
        isOverviewMode = false;
        isUserInteracting = false;
        clearTimeout(userInteractionTimeout);
      };

      // ── Mark map as loaded, replay any queued GPS ──
      _mapLoaded = true;
      if (_pendingGps) {
        _applyGps(_pendingGps.lat, _pendingGps.lng, _pendingGps.heading);
        _pendingGps = null;
      }
      
      window.updateLiveRoute = function(geometry) {
        if (!geometry || !geometry.coordinates || !map) return;
        _routeCoords = geometry.coordinates; // cache for snapping
        if (!_overviewRouteCoords || _overviewRouteCoords.length === 0) {
          _overviewRouteCoords = geometry.coordinates;
        }
        var source = map.getSource('live-route');
        if (!source) return;
        source.setData({ type: 'Feature', geometry: geometry });
      };
      
      window.updateTraveledPath = function(path) {
        if (!map || !map.getSource('traveled-path') || !path) return;
        var coords = path.map(function(p) { return [p.lng, p.lat]; });
        map.getSource('traveled-path').setData({
          type: 'Feature',
          geometry: { type: 'LineString', coordinates: coords }
        });
      };
      
      // ── resetNavigationForNextLeg ──
      // Equivalent of mapboxNavigation.setRoutes() + NavigationCamera.requestFollowing().
      // Called when the RouteProgressObserver detects arrival at a waypoint.
      //
      // @param stopsGeoJSON   - Updated FeatureCollection (reached stop marked completed, next = isCurrent)
      // @param routeGeometry  - Fresh full-route geometry from GPS → remaining stops (or null to keep existing)
      // @param liveGeometry   - Fresh live-route geometry to next immediate stop (or null)
      // @param cameraTarget   - { lng, lat, bearing } for the camera reset
      window.resetNavigationForNextLeg = function(stopsGeoJSON, routeGeometry, liveGeometry, cameraTarget) {
        // Exit overview mode when navigating to next leg
        isOverviewMode = false;
        
        // 1. Update stops source (mark completed / highlight next)
        var stopsSource = map.getSource('nav-stops');
        if (stopsSource && stopsGeoJSON) {
          stopsSource.setData(stopsGeoJSON);
        }
        
        // 2. Update full route if new geometry provided
        if (routeGeometry && routeGeometry.coordinates) {
          _overviewRouteCoords = routeGeometry.coordinates;
          var fullRouteSource = map.getSource('full-route');
          if (fullRouteSource) {
            fullRouteSource.setData({ type: 'Feature', geometry: routeGeometry });
          }
        }
        
        // 3. Update live route to next stop
        if (liveGeometry && liveGeometry.coordinates) {
          var liveRouteSource = map.getSource('live-route');
          if (liveRouteSource) {
            liveRouteSource.setData({ type: 'Feature', geometry: liveGeometry });
          }
        }
        
        // 4. Reset NavigationCamera to Following
        if (cameraTarget) {
          isUserInteracting = false;
          isOverviewMode = false;
          clearTimeout(userInteractionTimeout);
        }
      };
      
      // Signal MAP_READY
      if (window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'MAP_READY' }));
      }
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'MAP_READY' }, '*');
      }
    });
    
    // Safe postMessage wrapper
    window.safePostMessage = function(message) {
      try {
        var msgStr = typeof message === 'string' ? message : JSON.stringify(message);
        if (window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === 'function') {
          window.ReactNativeWebView.postMessage(msgStr);
        } else if (window.parent && window.parent !== window) {
          window.parent.postMessage(typeof message === 'string' ? JSON.parse(message) : message, '*');
        }
      } catch(e) {}
    };
    
    // EXEC_JS listener
    window.addEventListener('message', function(event) {
      if (event.data && event.data.type === 'EXEC_JS' && event.data.script) {
        try { eval(event.data.script); } catch(e) { console.error('EXEC_JS error:', e); }
      }
    });
  </script>
</body>
</html>
    `;
  }, [navigationData, routeGeometry, mapStyle, nightMode, clusters, routeLineMode]);
}
