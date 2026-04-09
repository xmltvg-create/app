import { useMemo, useRef } from "react";
import { Stop, ClusterInfo } from "../store/stopsStore";
import { OptimizationHub } from "../types/route";
import { getSuburbColor } from "../utils/route";

interface PlanningMapParams {
  stops: Stop[];
  routeGeometry: any;
  currentLocation: { latitude: number; longitude: number; heading?: number } | null;
  optimizationHubs: OptimizationHub[];
  clusters?: ClusterInfo[];
}

export function usePlanningMapHtml({
  stops, routeGeometry, currentLocation, optimizationHubs, clusters
}: PlanningMapParams): string {
  // Capture location ONCE in a ref — prevents map reload on every GPS update.
  const initialLocationRef = useRef<{ latitude: number; longitude: number; heading?: number } | null>(null);
  if (currentLocation && !initialLocationRef.current) {
    initialLocationRef.current = currentLocation;
  }

  return useMemo(() => {
    const validStops = stops.filter(s => 
      typeof s.longitude === 'number' && 
      typeof s.latitude === 'number' &&
      !isNaN(s.longitude) && 
      !isNaN(s.latitude)
    );
    
    const center = validStops.length > 0
      ? [validStops[0].longitude, validStops[0].latitude]
      : initialLocationRef.current
        ? [initialLocationRef.current.longitude, initialLocationRef.current.latitude]
        : [153.09, -26.78];
    
    // Build GeoJSON FeatureCollection for stops
    const stopsGeoJSON = JSON.stringify({
      type: 'FeatureCollection',
      features: validStops.map((stop, index) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [stop.longitude, stop.latitude] },
        properties: {
          label: (index + 1).toString(),
          name: stop.name || stop.address,
          suburb: stop.suburb || '',
          suburbColor: getSuburbColor(stop.suburb),
          completed: stop.completed ? 1 : 0,
          stopId: stop.id,
          stopIndex: index,
        }
      }))
    });
    
    // Build GeoJSON for hubs
    const hubsGeoJSON = JSON.stringify({
      type: 'FeatureCollection',
      features: optimizationHubs.map((hub) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [hub.longitude, hub.latitude] },
        properties: { order: hub.order, id: hub.id }
      }))
    });
    
    const routeJson = routeGeometry ? JSON.stringify(routeGeometry) : 'null';
    const currentLocJson = initialLocationRef.current ? JSON.stringify(initialLocationRef.current) : 'null';
    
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
  <script>
    (function() {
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
    })();
  </script>
  <script src="https://unpkg.com/maplibre-gl@5.7.1/dist/maplibre-gl.js"></script>
  <link href="https://unpkg.com/maplibre-gl@5.7.1/dist/maplibre-gl.css" rel="stylesheet">
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { width: 100%; height: 100vh; }
    #map { width: 100%; height: 100%; }
    .maplibregl-popup-content { background: rgba(15,23,42,0.92); color: #e2e8f0; border-radius: 10px; padding: 12px 16px; font-family: -apple-system, system-ui, sans-serif; font-size: 13px; line-height: 1.5; box-shadow: 0 4px 20px rgba(0,0,0,0.3); border: 1px solid rgba(99,102,241,0.3); max-width: 280px; }
    .maplibregl-popup-anchor-bottom .maplibregl-popup-tip { border-top-color: rgba(15,23,42,0.92); }
    .maplibregl-popup-anchor-top .maplibregl-popup-tip { border-bottom-color: rgba(15,23,42,0.92); }
    .maplibregl-popup-close-button { color: #94a3b8; font-size: 18px; padding: 4px 8px; }
    .parcel-popup-title { font-weight: 700; font-size: 14px; color: #f1f5f9; margin-bottom: 4px; }
    .parcel-popup-addr { color: #93c5fd; font-size: 12px; }
    .parcel-popup-coords { color: #64748b; font-size: 11px; margin-top: 6px; }
    .parcel-popup-loading { font-style: italic; }
    /* Lasso Drawing Canvas */
    #draw-canvas {
      display: none;
      position: absolute;
      top: 0; left: 0; width: 100%; height: 100%;
      pointer-events: none;
      z-index: 1000;
      -webkit-touch-callout: none;
      -webkit-user-select: none;
      user-select: none;
    }
    #draw-canvas.drawing {
      display: block;
      pointer-events: auto !important;
      cursor: crosshair;
      touch-action: none !important;
    }
    #map.drawing-active {
      pointer-events: none !important;
      touch-action: none !important;
    }
    .refine-indicator {
      position: absolute; top: 10px; left: 50%; transform: translateX(-50%);
      background: linear-gradient(135deg, #8b5cf6, #6d28d9);
      color: white; padding: 8px 16px; border-radius: 20px;
      font-size: 13px; font-weight: 600;
      box-shadow: 0 2px 10px rgba(139,92,246,0.4);
      z-index: 1001; display: none;
    }
    .refine-indicator.active { display: block; }
  </style>
</head>
<body>
  <div id="map"></div>
  <canvas id="draw-canvas"></canvas>
  <div id="refine-indicator" class="refine-indicator">Draw around stops to create sections</div>
  <script>
    const map = new maplibregl.Map({
      container: 'map',
      style: 'https://tiles.openfreemap.org/styles/liberty',
      center: [${center[0]}, ${center[1]}],
      zoom: 11,
      fadeDuration: 0,
      antialias: true
    });
    
    const stopsGeoJSON = ${stopsGeoJSON};
    const hubsGeoJSON = ${hubsGeoJSON};
    const routeGeometry = ${routeJson};
    const currentLoc = ${currentLocJson};
    var clusterGeoJSON = ${clusterGeoJSON};
    var clusterLabelsGeoJSON = ${clusterLabelsGeoJSON};
    
    // ========== VECTOR LAYERS (GPU-RENDERED) ==========
    map.on('load', function() {
      // Find vector tile source from style
      var sources = map.getStyle().sources;
      var vectorSourceId = null;
      for (var key in sources) {
        if (sources[key].type === 'vector') { vectorSourceId = key; break; }
      }
      
      if (vectorSourceId) {
        try {
          map.addLayer({
            id: 'parcel-fill',
            type: 'fill',
            source: vectorSourceId,
            'source-layer': 'building',
            paint: {
              'fill-color': '#6366f1',
              'fill-opacity': 0.15
            }
          });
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
          });
        } catch(e) { console.error('Parcel layer error:', e); }
      }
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
      
      // --- Current location (blue dot via circle layer) ---
      if (currentLoc) {
        map.addSource('current-location', {
          type: 'geojson',
          data: {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [parseFloat(currentLoc.longitude), parseFloat(currentLoc.latitude)] }
          }
        });
        map.addLayer({
          id: 'current-loc-glow',
          type: 'circle',
          source: 'current-location',
          paint: {
            'circle-radius': 12,
            'circle-color': 'rgba(59,130,246,0.25)',
            'circle-blur': 0.5
          }
        });
        map.addLayer({
          id: 'current-loc-dot',
          type: 'circle',
          source: 'current-location',
          paint: {
            'circle-radius': 7,
            'circle-color': '#3b82f6',
            'circle-stroke-width': 2.5,
            'circle-stroke-color': '#fff'
          }
        });
      }
      
      // --- Cluster zone overlays (before route/stops so they sit underneath) ---
      try {
        if (window.parent && window.parent !== window) {
          window.parent.postMessage({ type: 'CLUSTER_DEBUG', clusterPresent: !!clusterGeoJSON, featureCount: clusterGeoJSON ? (clusterGeoJSON.features || []).length : 0 }, '*');
        }
      } catch(e) {}
      if (clusterGeoJSON) {
        try {
          map.addSource('cluster-zones', {
            type: 'geojson',
            data: clusterGeoJSON
          });
          map.addLayer({
            id: 'cluster-zone-fill',
            type: 'fill',
            source: 'cluster-zones',
            paint: {
              'fill-color': ['get', 'fill_color'],
              'fill-opacity': 0.35
            }
          });
          map.addLayer({
            id: 'cluster-zone-border',
            type: 'line',
            source: 'cluster-zones',
            paint: {
              'line-color': ['get', 'border_color'],
              'line-width': 3,
              'line-dasharray': [3, 2]
            }
          });
          try {
            if (window.parent && window.parent !== window) {
              window.parent.postMessage({ type: 'CLUSTER_DEBUG', status: 'layers_added' }, '*');
            }
          } catch(e) {}
        } catch(err) {
          try {
            if (window.parent && window.parent !== window) {
              window.parent.postMessage({ type: 'CLUSTER_DEBUG', error: err.message || String(err) }, '*');
            }
          } catch(e) {}
        }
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
            'text-size': 12,
            'text-font': ['DIN Pro Medium', 'Arial Unicode MS Bold'],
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
      
      // --- Route line (already vector) ---
      if (routeGeometry && routeGeometry.coordinates) {
        map.addSource('route', {
          type: 'geojson',
          data: { type: 'Feature', geometry: routeGeometry }
        });
        map.addLayer({
          id: 'route-bg',
          type: 'line',
          source: 'route',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: { 'line-color': '#1e40af', 'line-width': 8 }
        });
        map.addLayer({
          id: 'route',
          type: 'line',
          source: 'route',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: { 'line-color': '#3b82f6', 'line-width': 5 }
        });
      }
      
      // --- Stops source with NATIVE CLUSTERING ---
      map.addSource('stops', {
        type: 'geojson',
        data: stopsGeoJSON,
        cluster: true,
        clusterMaxZoom: 14,
        clusterRadius: 50
      });
      
      // Cluster circles — data-driven size & color via Mapbox expressions
      map.addLayer({
        id: 'clusters',
        type: 'circle',
        source: 'stops',
        filter: ['has', 'point_count'],
        paint: {
          'circle-color': [
            'step', ['get', 'point_count'],
            '#3b82f6',  // < 10: blue
            10, '#2563eb', // 10-49: darker blue
            50, '#1d4ed8'  // 50+: deepest blue
          ],
          'circle-radius': [
            'step', ['get', 'point_count'],
            18,     // < 10
            10, 22, // 10-49
            50, 28  // 50+
          ],
          'circle-stroke-width': 3,
          'circle-stroke-color': '#fff'
        }
      });
      
      // Cluster count labels
      map.addLayer({
        id: 'cluster-count',
        type: 'symbol',
        source: 'stops',
        filter: ['has', 'point_count'],
        layout: {
          'text-field': '{point_count_abbreviated}',
          'text-font': ['DIN Pro Bold', 'Arial Unicode MS Bold'],
          'text-size': 13,
          'text-allow-overlap': true
        },
        paint: { 'text-color': '#ffffff' }
      });
      
      // --- Individual stop markers (unclustered) ---
      // Outer pin circle with data-driven color: grey if completed, red if active
      map.addLayer({
        id: 'unclustered-point',
        type: 'circle',
        source: 'stops',
        filter: ['!', ['has', 'point_count']],
        paint: {
          'circle-color': [
            'case',
            ['==', ['get', 'completed'], 1], '#9ca3af',
            '#e53e3e'
          ],
          'circle-radius': 14,
          'circle-stroke-width': 3,
          'circle-stroke-color': '#ffffff',
          'circle-opacity': [
            'case',
            ['==', ['get', 'completed'], 1], 0.5,
            1
          ]
        }
      });
      
      // Inner white circle (label background)
      map.addLayer({
        id: 'unclustered-inner',
        type: 'circle',
        source: 'stops',
        filter: ['!', ['has', 'point_count']],
        paint: {
          'circle-color': '#ffffff',
          'circle-radius': 9,
          'circle-opacity': [
            'case',
            ['==', ['get', 'completed'], 1], 0.5,
            1
          ]
        }
      });
      
      // Stop number labels — rendered by GPU via symbol layer
      map.addLayer({
        id: 'unclustered-label',
        type: 'symbol',
        source: 'stops',
        filter: ['!', ['has', 'point_count']],
        layout: {
          'text-field': ['get', 'label'],
          'text-font': ['DIN Pro Bold', 'Arial Unicode MS Bold'],
          'text-size': 11,
          'text-allow-overlap': true,
          'text-ignore-placement': true
        },
        paint: {
          'text-color': [
            'case',
            ['==', ['get', 'completed'], 1], '#9ca3af',
            '#e53e3e'
          ],
          'text-opacity': [
            'case',
            ['==', ['get', 'completed'], 1], 0.5,
            1
          ]
        }
      });
      
      // --- Hub markers ---
      map.addSource('hubs', {
        type: 'geojson',
        data: hubsGeoJSON
      });
      
      map.addLayer({
        id: 'hub-circles',
        type: 'circle',
        source: 'hubs',
        paint: {
          'circle-color': '#ef4444',
          'circle-radius': 12,
          'circle-stroke-width': 2,
          'circle-stroke-color': '#fff'
        }
      });
      
      map.addLayer({
        id: 'hub-labels',
        type: 'symbol',
        source: 'hubs',
        layout: {
          'text-field': ['to-string', ['get', 'order']],
          'text-font': ['DIN Pro Bold', 'Arial Unicode MS Bold'],
          'text-size': 11,
          'text-allow-overlap': true,
          'text-ignore-placement': true
        },
        paint: { 'text-color': '#ffffff' }
      });
      
      // --- Click handlers on layers (replaces DOM onclick) ---
      
      // Click on cluster → zoom into it
      map.on('click', 'clusters', function(e) {
        var features = map.queryRenderedFeatures(e.point, { layers: ['clusters'] });
        var clusterId = features[0].properties.cluster_id;
        map.getSource('stops').getClusterExpansionZoom(clusterId, function(err, zoom) {
          if (err) return;
          map.flyTo({
            center: features[0].geometry.coordinates,
            zoom: zoom,
            essential: true,
            duration: 800,
            easing: function(t) { return t * (2 - t); }
          });
        });
      });
      
      // Click on individual stop → fly to + notify React Native
      map.on('click', 'unclustered-point', function(e) {
        var coords = e.features[0].geometry.coordinates.slice();
        var props = e.features[0].properties;
        
        map.flyTo({
          center: coords,
          zoom: Math.max(map.getZoom(), 15),
          essential: true,
          duration: 1200,
          curve: 1.42,
          easing: function(t) { return t * (2 - t); }
        });
        
        window.safePostMessage({ 
          type: 'MARKER_CLICKED', 
          stopId: props.stopId, 
          stopIndex: props.stopIndex 
        });
      });
      
      // Cursor changes for interactivity feedback
      map.on('mouseenter', 'clusters', function() { map.getCanvas().style.cursor = 'pointer'; });
      map.on('mouseleave', 'clusters', function() { map.getCanvas().style.cursor = ''; });
      map.on('mouseenter', 'unclustered-point', function() { map.getCanvas().style.cursor = 'pointer'; });
      map.on('mouseleave', 'unclustered-point', function() { map.getCanvas().style.cursor = ''; });
      
      // --- Parcel hover & click interactions ---
      var currentParcelPopup = null;
      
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
      
      map.on('click', 'parcel-fill', function(e) {
        var stopFeatures = map.queryRenderedFeatures(e.point, { layers: ['unclustered-point'] });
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
        
        var popupHtml = '<div class="parcel-popup">' +
          '<div class="parcel-popup-title">' + typeLabel + heightInfo + '</div>' +
          '<div class="parcel-popup-addr parcel-popup-loading">Loading address...</div>' +
          '<div class="parcel-popup-coords">' + coords.lat.toFixed(6) + ', ' + coords.lng.toFixed(6) + '</div>' +
          '</div>';
        
        currentParcelPopup = new maplibregl.Popup({ closeOnClick: true, offset: [0, -5], maxWidth: '280px', className: 'parcel-popup-container' })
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
      
      // Fit bounds
      if (stopsGeoJSON.features.length > 0) {
        var bounds = new maplibregl.LngLatBounds();
        stopsGeoJSON.features.forEach(function(f) {
          bounds.extend(f.geometry.coordinates);
        });
        if (currentLoc) {
          bounds.extend([parseFloat(currentLoc.longitude), parseFloat(currentLoc.latitude)]);
        }
        map.fitBounds(bounds, { 
          padding: { top: 80, bottom: 80, left: 80, right: 80 },
          maxZoom: 16,
          duration: 1500,
          essential: true,
          easing: function(t) { return t * (2 - t); }
        });
      }
    });
    
    // ========== LONG-PRESS FOR ADDING HUBS ==========
    var longPressTimer = null;
    var longPressCoords = null;
    
    function sendHubAdded(lng, lat) {
      window.safePostMessage({ type: 'HUB_ADDED', longitude: lng, latitude: lat });
    }
    
    map.on('touchstart', function(e) {
      if (e.originalEvent.touches.length === 1) {
        longPressCoords = e.lngLat;
        longPressTimer = setTimeout(function() {
          if (longPressCoords) {
            sendHubAdded(longPressCoords.lng, longPressCoords.lat);
            longPressCoords = null;
          }
        }, 500);
      }
    });
    
    map.on('touchmove', function() {
      if (longPressTimer) { clearTimeout(longPressTimer); longPressTimer = null; longPressCoords = null; }
    });
    
    map.on('touchend', function() {
      if (longPressTimer) { clearTimeout(longPressTimer); longPressTimer = null; longPressCoords = null; }
    });
    
    map.on('contextmenu', function(e) {
      e.preventDefault();
      sendHubAdded(e.lngLat.lng, e.lngLat.lat);
    });
    
    // EXEC_JS listener for web/iframe mode
    window.addEventListener('message', function(e) {
      if (e.data && e.data.type === 'EXEC_JS' && e.data.script) {
        try { eval(e.data.script); } catch(err) { console.error('Exec error:', err); }
      }
    });
    
    // ========== LASSO DRAWING SYSTEM ==========
    var canvas = document.getElementById('draw-canvas');
    var ctx = canvas.getContext('2d');
    var indicator = document.getElementById('refine-indicator');
    var isDrawingMode = false;
    var isCurrentlyDrawing = false;
    var drawPath = [];
    
    function resizeCanvas() {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    }
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);
    
    function screenToLngLat(x, y) {
      var rect = document.getElementById('map').getBoundingClientRect();
      var point = map.unproject([x - rect.left, y - rect.top]);
      return { lng: point.lng, lat: point.lat };
    }
    
    function drawLasso() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (drawPath.length < 2) return;
      ctx.beginPath();
      ctx.moveTo(drawPath[0].x, drawPath[0].y);
      for (var i = 1; i < drawPath.length; i++) {
        ctx.lineTo(drawPath[i].x, drawPath[i].y);
      }
      ctx.closePath();
      ctx.fillStyle = 'rgba(139, 92, 246, 0.2)';
      ctx.fill();
      ctx.strokeStyle = '#8b5cf6';
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    
    function handleDrawStart(e) {
      if (!isDrawingMode) return;
      e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
      isCurrentlyDrawing = true;
      drawPath = [];
      var point = e.touches ? e.touches[0] : e;
      drawPath.push({ x: point.clientX, y: point.clientY });
      return false;
    }
    
    function handleDrawMove(e) {
      if (!isDrawingMode || !isCurrentlyDrawing) return;
      e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
      var point = e.touches ? e.touches[0] : e;
      drawPath.push({ x: point.clientX, y: point.clientY });
      drawLasso();
      return false;
    }
    
    function handleDrawEnd(e) {
      if (!isDrawingMode || !isCurrentlyDrawing) return;
      e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
      isCurrentlyDrawing = false;
      if (drawPath.length > 10) {
        var polygon = drawPath.map(function(p) { return screenToLngLat(p.x, p.y); });
        window.safePostMessage({ type: 'LASSO_COMPLETE', polygon: polygon });
      }
      setTimeout(function() {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        drawPath = [];
      }, 300);
      return false;
    }
    
    function globalTouchHandler(e) {
      if (e.target !== canvas) e.preventDefault();
    }
    
    canvas.addEventListener('touchstart', handleDrawStart, { passive: false, capture: true });
    canvas.addEventListener('touchmove', handleDrawMove, { passive: false, capture: true });
    canvas.addEventListener('touchend', handleDrawEnd, { passive: false, capture: true });
    canvas.addEventListener('mousedown', handleDrawStart, { capture: true });
    canvas.addEventListener('mousemove', handleDrawMove, { capture: true });
    canvas.addEventListener('mouseup', handleDrawEnd, { capture: true });
    
    window.setDrawingMode = function(enabled) {
      isDrawingMode = enabled;
      canvas.classList.toggle('drawing', enabled);
      indicator.classList.toggle('active', enabled);
      var mapContainer = document.getElementById('map');
      if (enabled) {
        map.dragPan.disable(); map.scrollZoom.disable(); map.doubleClickZoom.disable();
        map.touchZoomRotate.disable(); map.boxZoom.disable(); map.keyboard.disable(); map.touchPitch.disable();
        mapContainer.classList.add('drawing-active');
        mapContainer.style.pointerEvents = 'none';
        mapContainer.style.touchAction = 'none';
        canvas.style.display = 'block'; canvas.style.zIndex = '9999'; canvas.style.pointerEvents = 'auto';
        document.addEventListener('touchstart', globalTouchHandler, { passive: false, capture: true });
        document.addEventListener('touchmove', globalTouchHandler, { passive: false, capture: true });
      } else {
        map.dragPan.enable(); map.scrollZoom.enable(); map.doubleClickZoom.enable();
        map.touchZoomRotate.enable(); map.boxZoom.enable(); map.keyboard.enable(); map.touchPitch.enable();
        mapContainer.classList.remove('drawing-active');
        mapContainer.style.pointerEvents = '';
        mapContainer.style.touchAction = '';
        canvas.style.display = 'none'; canvas.style.zIndex = '1000'; canvas.style.pointerEvents = 'none';
        document.removeEventListener('touchstart', globalTouchHandler, { capture: true });
        document.removeEventListener('touchmove', globalTouchHandler, { capture: true });
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        drawPath = [];
      }
    };
    
    // Render sections on map
    window.renderSections = function(sections) {
      var existingLayers = map.getStyle().layers.filter(function(l) { return l.id.startsWith('section-'); });
      existingLayers.forEach(function(l) { map.removeLayer(l.id); });
      var existingSources = Object.keys(map.getStyle().sources).filter(function(s) { return s.startsWith('section-'); });
      existingSources.forEach(function(s) { map.removeSource(s); });
      
      sections.forEach(function(section) {
        if (section.polygon && section.polygon.length > 2) {
          var coords = section.polygon.map(function(p) { return [p.lng, p.lat]; });
          coords.push(coords[0]);
          map.addSource('section-' + section.id, {
            type: 'geojson',
            data: { type: 'Feature', geometry: { type: 'Polygon', coordinates: [coords] } }
          });
          map.addLayer({
            id: 'section-fill-' + section.id, type: 'fill', source: 'section-' + section.id,
            paint: { 'fill-color': section.color, 'fill-opacity': 0.25 }
          });
          map.addLayer({
            id: 'section-line-' + section.id, type: 'line', source: 'section-' + section.id,
            paint: { 'line-color': section.color, 'line-width': 3 }
          });
        }
      });
    };
    
    window.renderDrawingPath = function(coords) {
      if (map.getLayer('drawing-fill')) map.removeLayer('drawing-fill');
      if (map.getLayer('drawing-line')) map.removeLayer('drawing-line');
      if (map.getSource('drawing')) map.removeSource('drawing');
      if (!coords || coords.length < 2) return;
      var closedCoords = coords.concat([coords[0]]);
      map.addSource('drawing', {
        type: 'geojson',
        data: { type: 'Feature', geometry: { type: 'Polygon', coordinates: [closedCoords] } }
      });
      map.addLayer({
        id: 'drawing-fill', type: 'fill', source: 'drawing',
        paint: { 'fill-color': '#ec4899', 'fill-opacity': 0.3 }
      });
      map.addLayer({
        id: 'drawing-line', type: 'line', source: 'drawing',
        paint: { 'line-color': '#ec4899', 'line-width': 3 }
      });
    };
    
    window.clearDrawingPath = function() {
      if (map.getLayer('drawing-fill')) map.removeLayer('drawing-fill');
      if (map.getLayer('drawing-line')) map.removeLayer('drawing-line');
      if (map.getSource('drawing')) map.removeSource('drawing');
    };
    
    // Update location via JS injection (no reload)
    window.updateLocation = function(lat, lng) {
      if (map.getSource('current-location')) {
        map.getSource('current-location').setData({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [lng, lat] }
        });
      }
    };
    
    // Update hubs via JS injection
    window.updateHubs = function(hubs) {
      if (map.getSource('hubs')) {
        map.getSource('hubs').setData({
          type: 'FeatureCollection',
          features: hubs.map(function(h) {
            return {
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [h.lng, h.lat] },
              properties: { order: h.order, id: h.id }
            };
          })
        });
      }
    };
    
    // Signal MAP_READY
    map.on('load', function() {
      if (window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'MAP_READY' }));
      }
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'MAP_READY' }, '*');
      }
    });
  </script>
</body>
</html>
    `;
  }, [stops, routeGeometry, optimizationHubs, clusters]);
}
