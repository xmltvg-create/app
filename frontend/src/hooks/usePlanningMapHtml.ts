import { useMemo } from "react";
import { Stop } from "../store/stopsStore";
import { OptimizationHub } from "../types/route";
import { getSuburbColor } from "../utils/route";

interface PlanningMapParams {
  mapboxToken: string;
  stops: Stop[];
  routeGeometry: any;
  currentLocation: { latitude: number; longitude: number; heading?: number } | null;
  optimizationHubs: OptimizationHub[];
}

export function usePlanningMapHtml({
  mapboxToken, stops, routeGeometry, currentLocation, optimizationHubs
}: PlanningMapParams): string {
  return useMemo(() => {
    if (!mapboxToken) return '';
    
    // Validate and extract coordinates - ensure all stops have valid coords
    const validStops = stops.filter(s => 
      typeof s.longitude === 'number' && 
      typeof s.latitude === 'number' &&
      !isNaN(s.longitude) && 
      !isNaN(s.latitude)
    );
    
    const center = validStops.length > 0
      ? [validStops[0].longitude, validStops[0].latitude]
      : currentLocation 
        ? [currentLocation.longitude, currentLocation.latitude]
        : [153.09, -26.78]; // Default to Aroona area
    
    const markersJson = JSON.stringify(validStops.map((stop, index) => ({
      lng: stop.longitude,
      lat: stop.latitude,
      label: (index + 1).toString(),
      name: stop.name || stop.address,
      suburb: stop.suburb || null,
      suburbColor: getSuburbColor(stop.suburb),
      completed: stop.completed,
      stopId: stop._id || stop.id,
      stopIndex: index,
    })));
    
    const hubsJson = JSON.stringify(optimizationHubs.map((hub, index) => ({
      lng: hub.longitude,
      lat: hub.latitude,
      order: hub.order,
      id: hub.id,
    })));
    
    const routeJson = routeGeometry ? JSON.stringify(routeGeometry) : 'null';
    const currentLocJson = currentLocation ? JSON.stringify(currentLocation) : 'null';
    
    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <script>
    // Safe postMessage wrapper for Android WebView compatibility
    (function() {
      window.safePostMessage = function(message) {
        try {
          var msgStr = typeof message === 'string' ? message : JSON.stringify(message);
          if (window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === 'function') {
            window.ReactNativeWebView.postMessage(msgStr);
          } else if (window.parent && window.parent !== window) {
            window.parent.postMessage(typeof message === 'string' ? JSON.parse(message) : message, '*');
          } else {
            console.log('No postMessage target available');
          }
        } catch(e) {
          console.log('safePostMessage error:', e);
        }
      };
    })();
  </script>
  <script src="https://api.mapbox.com/mapbox-gl-js/v3.0.1/mapbox-gl.js"></script>
  <link href="https://api.mapbox.com/mapbox-gl-js/v3.0.1/mapbox-gl.css" rel="stylesheet">
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { width: 100%; height: 100vh; }
    #map { width: 100%; height: 100%; }
    .current-loc {
      width: 16px;
      height: 16px;
      background: #3b82f6;
      border: 3px solid white;
      border-radius: 50%;
      box-shadow: 0 0 10px rgba(59,130,246,0.5);
    }
    .marker {
      cursor: pointer;
      transition: opacity 0.3s ease;
    }
    .marker svg {
      filter: drop-shadow(0 2px 3px rgba(0,0,0,0.35));
      display: block;
    }
    .marker-completed { opacity: 0.4 !important; }
    .hub-marker {
      width: 30px;
      height: 40px;
      position: relative;
      cursor: pointer;
    }
    .hub-marker::before {
      content: '';
      position: absolute;
      top: 0;
      left: 50%;
      transform: translateX(-50%);
      width: 24px;
      height: 24px;
      background: linear-gradient(135deg, #ef4444, #dc2626);
      border-radius: 50% 50% 50% 0;
      transform: translateX(-50%) rotate(-45deg);
      box-shadow: 0 3px 10px rgba(239,68,68,0.5);
      border: 2px solid white;
    }
    .hub-marker::after {
      content: attr(data-order);
      position: absolute;
      top: 3px;
      left: 50%;
      transform: translateX(-50%);
      color: white;
      font-weight: bold;
      font-size: 11px;
      z-index: 1;
    }
    .hub-marker-shadow {
      position: absolute;
      bottom: -2px;
      left: 50%;
      transform: translateX(-50%);
      width: 10px;
      height: 4px;
      background: rgba(0,0,0,0.2);
      border-radius: 50%;
    }
    /* Lasso Drawing Canvas */
    #draw-canvas {
      position: absolute;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
      z-index: 1000;
      touch-action: none !important;
      -webkit-touch-callout: none;
      -webkit-user-select: none;
      user-select: none;
    }
    #draw-canvas.drawing {
      pointer-events: auto !important;
      cursor: crosshair;
      touch-action: none !important;
      -webkit-touch-callout: none;
      -webkit-user-select: none;
      user-select: none;
      /* Block ALL default touch behavior */
      -ms-touch-action: none !important;
    }
    /* When drawing, disable map touch completely */
    #map.drawing-active {
      pointer-events: none !important;
      touch-action: none !important;
    }
    /* Refine Mode Indicator */
    .refine-indicator {
      position: absolute;
      top: 10px;
      left: 50%;
      transform: translateX(-50%);
      background: linear-gradient(135deg, #8b5cf6, #6d28d9);
      color: white;
      padding: 8px 16px;
      border-radius: 20px;
      font-size: 13px;
      font-weight: 600;
      box-shadow: 0 2px 10px rgba(139,92,246,0.4);
      z-index: 1001;
      display: none;
    }
    .refine-indicator.active {
      display: block;
    }
    /* Section badge on markers */
    .section-badge {
      position: absolute;
      top: -8px;
      right: -8px;
      width: 20px;
      height: 20px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      color: white;
      font-size: 10px;
      font-weight: bold;
      border: 2px solid white;
      box-shadow: 0 1px 4px rgba(0,0,0,0.3);
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <canvas id="draw-canvas"></canvas>
  <div id="refine-indicator" class="refine-indicator">✏️ Draw around stops to create sections</div>
  <script>
    mapboxgl.accessToken = '${mapboxToken}';
    
    const map = new mapboxgl.Map({
      container: 'map',
      style: 'mapbox://styles/mapbox/streets-v12',
      center: [${center[0]}, ${center[1]}],
      zoom: 11,
      fadeDuration: 0,
      antialias: true
    });
    
    const markers = ${markersJson};
    const routeGeometry = ${routeJson};
    const currentLoc = ${currentLocJson};
    
    if (currentLoc) {
      const locEl = document.createElement('div');
      locEl.className = 'current-loc';
      new mapboxgl.Marker(locEl)
        .setLngLat([currentLoc.longitude, currentLoc.latitude])
        .addTo(map);
    }
    
    // Markers rendered as DOM elements with SVG icons
    markers.forEach(function(m, i) {
      var el = document.createElement('div');
      el.className = 'marker' + (m.completed ? ' marker-completed' : '');
      el.innerHTML = '<svg width="28" height="36" viewBox="0 0 28 36" xmlns="http://www.w3.org/2000/svg">' +
        '<path d="M14,0 C21.73,0 28,6.27 28,14 C28,24.5 14,36 14,36 C14,36 0,24.5 0,14 C0,6.27 6.27,0 14,0 Z" fill="#e53e3e"/>' +
        '<circle cx="14" cy="13" r="9" fill="white"/>' +
        '<text x="14" y="17" text-anchor="middle" font-size="11" font-weight="700" fill="#e53e3e">' + m.label + '</text>' +
        '</svg>';
      el.style.cursor = 'pointer';
      el.onclick = function() {
        window.safePostMessage({ 
          type: 'MARKER_CLICKED', 
          stopId: m.stopId, 
          stopIndex: m.stopIndex 
        });
      };
      new mapboxgl.Marker({ element: el, anchor: 'bottom' }).setLngLat([m.lng, m.lat]).addTo(map);
    });
    
    // Render optimization hubs (red pins)
    const hubs = ${hubsJson};
    const hubMarkers = [];
    hubs.forEach((hub) => {
      const el = document.createElement('div');
      el.className = 'hub-marker';
      el.setAttribute('data-order', hub.order.toString());
      const shadow = document.createElement('div');
      shadow.className = 'hub-marker-shadow';
      el.appendChild(shadow);
      const marker = new mapboxgl.Marker({ element: el, anchor: 'bottom' }).setLngLat([hub.lng, hub.lat]).addTo(map);
      hubMarkers.push({ marker, id: hub.id });
    });
    
    // Long-press detection for adding hubs
    let longPressTimer = null;
    let longPressCoords = null;
    const LONG_PRESS_DURATION = 500; // ms
    
    function sendHubAdded(lng, lat) {
      window.safePostMessage({ type: 'HUB_ADDED', longitude: lng, latitude: lat });
    }
    
    // Use map's built-in touch/mouse events for better coordinate accuracy
    map.on('touchstart', (e) => {
      if (e.originalEvent.touches.length === 1) {
        longPressCoords = e.lngLat;
        longPressTimer = setTimeout(() => {
          if (longPressCoords) {
            sendHubAdded(longPressCoords.lng, longPressCoords.lat);
            longPressCoords = null;
          }
        }, LONG_PRESS_DURATION);
      }
    });
    
    map.on('touchmove', () => {
      if (longPressTimer) {
        clearTimeout(longPressTimer);
        longPressTimer = null;
        longPressCoords = null;
      }
    });
    
    map.on('touchend', () => {
      if (longPressTimer) {
        clearTimeout(longPressTimer);
        longPressTimer = null;
        longPressCoords = null;
      }
    });
    
    // Context menu for desktop (right-click)
    map.on('contextmenu', (e) => {
      e.preventDefault();
      sendHubAdded(e.lngLat.lng, e.lngLat.lat);
    });
    
    // Listen for JS execution from React Native (for hub updates)
    window.addEventListener('message', (e) => {
      if (e.data?.type === 'EXEC_JS' && e.data.script) {
        try { eval(e.data.script); } catch(err) { console.error('Exec error:', err); }
      }
    });
    
    map.on('load', () => {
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
      
      // ========== GPU-ACCELERATED MARKERS (GeoJSON Symbol Layer) ==========
      // Replaces 100+ DOM marker elements with a single WebGL-rendered layer
      var pinSvg = '<svg width="56" height="72" viewBox="0 0 28 36" xmlns="http://www.w3.org/2000/svg">' +
        '<path d="M14,0 C21.73,0 28,6.27 28,14 C28,24.5 14,36 14,36 C14,36 0,24.5 0,14 C0,6.27 6.27,0 14,0 Z" fill="#e53e3e"/>' +
        '<circle cx="14" cy="13" r="9" fill="white"/>' +
        '</svg>';
      var pinImg = new Image(56, 72);
      pinImg.onload = function() {
        map.addImage('pin-red', pinImg, { pixelRatio: 2 });
        
        map.addSource('stops', {
          type: 'geojson',
          data: {
            type: 'FeatureCollection',
            features: markers.map(function(m) {
              return {
                type: 'Feature',
                geometry: { type: 'Point', coordinates: [m.lng, m.lat] },
                properties: {
                  label: m.label,
                  stopId: m.stopId,
                  stopIndex: m.stopIndex,
                  completed: m.completed ? 1 : 0
                }
              };
            })
          }
        });
        
        map.addLayer({
          id: 'stops-icons',
          type: 'symbol',
          source: 'stops',
          layout: {
            'icon-image': 'pin-red',
            'icon-size': 1,
            'icon-anchor': 'bottom',
            'icon-allow-overlap': true,
            'text-allow-overlap': true,
            'text-field': ['get', 'label'],
            'text-size': 11,
            'text-font': ['DIN Pro Bold', 'Arial Unicode MS Bold'],
            'text-offset': [0, -2.1],
            'text-anchor': 'center'
          },
          paint: {
            'text-color': '#e53e3e',
            'icon-opacity': ['case', ['==', ['get', 'completed'], 1], 0.4, 1],
            'text-opacity': ['case', ['==', ['get', 'completed'], 1], 0.4, 1]
          }
        });
        
        // Click handler for stop markers
        map.on('click', 'stops-icons', function(e) {
          if (e.features && e.features[0]) {
            var props = e.features[0].properties;
            window.safePostMessage({
              type: 'MARKER_CLICKED',
              stopId: props.stopId,
              stopIndex: props.stopIndex
            });
          }
        });
        map.on('mouseenter', 'stops-icons', function() { map.getCanvas().style.cursor = 'pointer'; });
        map.on('mouseleave', 'stops-icons', function() { map.getCanvas().style.cursor = ''; });
      };
      pinImg.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(pinSvg);
      
      if (markers.length > 0) {
        const bounds = new mapboxgl.LngLatBounds();
        markers.forEach(m => bounds.extend([m.lng, m.lat]));
        if (currentLoc) bounds.extend([currentLoc.longitude, currentLoc.latitude]);
        map.fitBounds(bounds, { 
          padding: 60,
          duration: 1000,
          easing: function(t) { return t * (2 - t); }
        });
      }
    });
    
    // ========== LASSO DRAWING SYSTEM ==========
    const canvas = document.getElementById('draw-canvas');
    const ctx = canvas.getContext('2d');
    const indicator = document.getElementById('refine-indicator');
    let isDrawingMode = false;
    let isCurrentlyDrawing = false;
    let drawPath = [];
    
    // Resize canvas to match window
    function resizeCanvas() {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    }
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);
    
    // Convert screen coordinates to map lng/lat
    function screenToLngLat(x, y) {
      const rect = document.getElementById('map').getBoundingClientRect();
      const point = map.unproject([x - rect.left, y - rect.top]);
      return { lng: point.lng, lat: point.lat };
    }
    
    // Draw the current lasso path
    function drawLasso() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (drawPath.length < 2) return;
      
      ctx.beginPath();
      ctx.moveTo(drawPath[0].x, drawPath[0].y);
      for (let i = 1; i < drawPath.length; i++) {
        ctx.lineTo(drawPath[i].x, drawPath[i].y);
      }
      ctx.closePath();
      
      // Fill with semi-transparent purple
      ctx.fillStyle = 'rgba(139, 92, 246, 0.2)';
      ctx.fill();
      
      // Stroke with purple
      ctx.strokeStyle = '#8b5cf6';
      ctx.lineWidth = 3;
      ctx.lineDashOffset = 0;
      ctx.setLineDash([8, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    
    // Handle touch/mouse events for drawing
    function handleDrawStart(e) {
      console.log('[Lasso] Draw start, isDrawingMode:', isDrawingMode);
      if (!isDrawingMode) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      isCurrentlyDrawing = true;
      drawPath = [];
      const point = e.touches ? e.touches[0] : e;
      drawPath.push({ x: point.clientX, y: point.clientY });
      console.log('[Lasso] Started at:', point.clientX, point.clientY);
      return false;
    }
    
    function handleDrawMove(e) {
      if (!isDrawingMode || !isCurrentlyDrawing) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      const point = e.touches ? e.touches[0] : e;
      drawPath.push({ x: point.clientX, y: point.clientY });
      drawLasso();
      return false;
    }
    
    function handleDrawEnd(e) {
      console.log('[Lasso] Draw end, points:', drawPath.length);
      if (!isDrawingMode || !isCurrentlyDrawing) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      isCurrentlyDrawing = false;
      
      if (drawPath.length > 10) {
        // Convert screen coordinates to map coordinates
        const polygon = drawPath.map(p => screenToLngLat(p.x, p.y));
        console.log('[Lasso] Sending polygon with', polygon.length, 'points');
        
        // Send to React Native
        window.safePostMessage({
          type: 'LASSO_COMPLETE',
          polygon: polygon
        });
      } else {
        console.log('[Lasso] Not enough points:', drawPath.length);
      }
      
      // Clear the canvas after a short delay
      setTimeout(() => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        drawPath = [];
      }, 300);
      return false;
    }
    
    // Global touch handler to block default browser actions during drawing
    // Note: Only preventDefault, NOT stopPropagation - canvas needs to receive the events
    function globalTouchHandler(e) {
      if (isDrawingMode && e.target !== canvas) {
        e.preventDefault();
        return false;
      }
    }
    
    // Add event listeners to canvas with highest priority capture
    canvas.addEventListener('touchstart', handleDrawStart, { passive: false, capture: true });
    canvas.addEventListener('touchmove', handleDrawMove, { passive: false, capture: true });
    canvas.addEventListener('touchend', handleDrawEnd, { passive: false, capture: true });
    canvas.addEventListener('mousedown', handleDrawStart, { capture: true });
    canvas.addEventListener('mousemove', handleDrawMove, { capture: true });
    canvas.addEventListener('mouseup', handleDrawEnd, { capture: true });
    
    // Add global handlers to document to catch any leaking events during draw mode
    document.addEventListener('touchstart', globalTouchHandler, { passive: false, capture: true });
    document.addEventListener('touchmove', globalTouchHandler, { passive: false, capture: true });
    
    // Enable/disable drawing mode from React Native
    window.setDrawingMode = function(enabled) {
      console.log('[Lasso] setDrawingMode called:', enabled);
      isDrawingMode = enabled;
      canvas.classList.toggle('drawing', enabled);
      indicator.classList.toggle('active', enabled);
      
      // Get the map container
      const mapContainer = document.getElementById('map');
      
      // Also disable map interactions when drawing
      if (enabled) {
        // Disable ALL map interactions
        map.dragPan.disable();
        map.scrollZoom.disable();
        map.doubleClickZoom.disable();
        map.touchZoomRotate.disable();
        map.boxZoom.disable();
        map.keyboard.disable();
        map.touchPitch.disable();
        
        // Add drawing-active class to block map touch via CSS
        mapContainer.classList.add('drawing-active');
        
        // Block touch events on map container
        mapContainer.style.pointerEvents = 'none';
        mapContainer.style.touchAction = 'none';
        
        // Bring canvas to front
        canvas.style.zIndex = '9999';
        canvas.style.pointerEvents = 'auto';
        
        console.log('[Lasso] Drawing mode ENABLED - map interactions disabled');
      } else {
        // Re-enable map interactions
        map.dragPan.enable();
        map.scrollZoom.enable();
        map.doubleClickZoom.enable();
        map.touchZoomRotate.enable();
        map.boxZoom.enable();
        map.keyboard.enable();
        map.touchPitch.enable();
        
        // Remove drawing-active class
        mapContainer.classList.remove('drawing-active');
        
        // Restore map touch events
        mapContainer.style.pointerEvents = 'auto';
        mapContainer.style.touchAction = 'auto';
        
        // Restore canvas z-index
        canvas.style.zIndex = '1000';
        canvas.style.pointerEvents = 'none';
        
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        drawPath = [];
        
        console.log('[Lasso] Drawing mode DISABLED - map interactions enabled');
      }
    };
    
    // Signal that lasso system is ready
    console.log('[Lasso] Drawing system initialized');
    
    // Render existing sections on map
    window.renderSections = function(sections) {
      // Remove existing section layers
      const existingLayers = map.getStyle().layers.filter(l => l.id.startsWith('section-'));
      existingLayers.forEach(l => map.removeLayer(l.id));
      const existingSources = Object.keys(map.getStyle().sources).filter(s => s.startsWith('section-'));
      existingSources.forEach(s => map.removeSource(s));
      
      // Add new section polygons
      sections.forEach((section, idx) => {
        if (section.polygon && section.polygon.length > 2) {
          const coords = section.polygon.map(p => [p.lng, p.lat]);
          coords.push(coords[0]); // Close the polygon
          
          map.addSource('section-' + section.id, {
            type: 'geojson',
            data: {
              type: 'Feature',
              geometry: { type: 'Polygon', coordinates: [coords] }
            }
          });
          
          map.addLayer({
            id: 'section-fill-' + section.id,
            type: 'fill',
            source: 'section-' + section.id,
            paint: {
              'fill-color': section.color,
              'fill-opacity': 0.25
            }
          });
          
          map.addLayer({
            id: 'section-line-' + section.id,
            type: 'line',
            source: 'section-' + section.id,
            paint: {
              'line-color': section.color,
              'line-width': 3
            }
          });
        }
      });
    };
    
    // Real-time drawing path rendering on map
    window.renderDrawingPath = function(coords) {
      // Remove existing drawing layer
      if (map.getLayer('drawing-fill')) map.removeLayer('drawing-fill');
      if (map.getLayer('drawing-line')) map.removeLayer('drawing-line');
      if (map.getSource('drawing')) map.removeSource('drawing');
      
      if (!coords || coords.length < 2) return;
      
      // Close the polygon
      const closedCoords = [...coords, coords[0]];
      
      map.addSource('drawing', {
        type: 'geojson',
        data: {
          type: 'Feature',
          geometry: { type: 'Polygon', coordinates: [closedCoords] }
        }
      });
      
      // Pink/magenta fill like the reference image
      map.addLayer({
        id: 'drawing-fill',
        type: 'fill',
        source: 'drawing',
        paint: {
          'fill-color': '#ec4899',
          'fill-opacity': 0.3
        }
      });
      
      map.addLayer({
        id: 'drawing-line',
        type: 'line',
        source: 'drawing',
        paint: {
          'line-color': '#ec4899',
          'line-width': 3
        }
      });
    };
    
    // Clear drawing path
    window.clearDrawingPath = function() {
      if (map.getLayer('drawing-fill')) map.removeLayer('drawing-fill');
      if (map.getLayer('drawing-line')) map.removeLayer('drawing-line');
      if (map.getSource('drawing')) map.removeSource('drawing');
    };
  </script>
</body>
</html>
    `;
  }, [mapboxToken, stops, routeGeometry, currentLocation, optimizationHubs]);
}
