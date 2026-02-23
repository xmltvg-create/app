import { useMemo, MutableRefObject } from "react";
import { Stop } from "../store/stopsStore";
import { NavigationData, NavigationLeg } from "../types/route";
import { getSuburbColor } from "../utils/route";

interface NavigationMapParams {
  mapboxToken: string;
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
}

export function useNavigationMapHtml({
  mapboxToken, currentLocation, currentLeg, currentLegIndex, navigationData,
  stops, routeGeometry, initialLocationRef, mapStyle, nightMode, liveRoute, traveledPath
}: NavigationMapParams): string {
  return useMemo(() => {
    if (!mapboxToken) return '';
    
    // Store initial location in ref (only used for initial map center)
    if (currentLocation && !initialLocationRef.current) {
      initialLocationRef.current = currentLocation;
    }
    const initLoc = initialLocationRef.current || currentLocation || { latitude: -26.78, longitude: 153.12, heading: 0 };
    
    const destination = currentLeg?.to_stop;
    const allStopsMarkers = navigationData?.stops.map((stop, index) => ({
      lng: stop.longitude,
      lat: stop.latitude,
      label: (index + 1).toString(),
      name: stop.name || stop.address,
      suburb: stop.suburb || null,
      suburbColor: getSuburbColor(stop.suburb),
      completed: stop.completed,
      isCurrent: index === currentLegIndex,
    })) || stops.map((stop, index) => ({
      lng: stop.longitude,
      lat: stop.latitude,
      label: (index + 1).toString(),
      name: stop.name || stop.address,
      suburb: stop.suburb || null,
      suburbColor: getSuburbColor(stop.suburb),
      completed: stop.completed,
      isCurrent: index === currentLegIndex,
    }));
    
    const markersJson = JSON.stringify(allStopsMarkers);
    const currentLocJson = JSON.stringify(initLoc);
    const fullRouteJson = navigationData?.geometry || routeGeometry ? JSON.stringify(navigationData?.geometry || routeGeometry) : 'null';
    const liveRouteJson = liveRoute?.geometry ? JSON.stringify(liveRoute.geometry) : 'null';
    const traveledPathJson = JSON.stringify(traveledPath);
    const bearing = initLoc.heading || 0;
    
    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <script src="https://api.mapbox.com/mapbox-gl-js/v3.0.1/mapbox-gl.js"></script>
  <link href="https://api.mapbox.com/mapbox-gl-js/v3.0.1/mapbox-gl.css" rel="stylesheet">
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { width: 100%; height: 100vh; overflow: hidden; }
    #map { width: 100%; height: 100%; will-change: transform; transform: translateZ(0); }
    .mapboxgl-ctrl-top-right, .mapboxgl-ctrl-bottom-left, .mapboxgl-ctrl-bottom-right { display: none !important; }
    .mapboxgl-canvas { will-change: transform; }
    
    .nav-arrow {
      width: 48px;
      height: 48px;
      position: relative;
    }
    .nav-arrow::before {
      content: '';
      position: absolute;
      top: 0;
      left: 50%;
      transform: translateX(-50%);
      width: 0;
      height: 0;
      border-left: 20px solid transparent;
      border-right: 20px solid transparent;
      border-bottom: 40px solid #2563eb;
      filter: drop-shadow(0 4px 12px rgba(37, 99, 235, 0.6));
    }
    .nav-arrow::after {
      content: '';
      position: absolute;
      top: 14px;
      left: 50%;
      transform: translateX(-50%);
      width: 14px;
      height: 14px;
      background: radial-gradient(circle, #fff 0%, #93c5fd 100%);
      border-radius: 50%;
      box-shadow: 0 0 12px rgba(255,255,255,0.8);
    }
    
    /* 3D glow effect under arrow */
    .nav-glow {
      position: absolute;
      top: 36px;
      left: 50%;
      transform: translateX(-50%);
      width: 60px;
      height: 30px;
      background: radial-gradient(ellipse, rgba(37, 99, 235, 0.5) 0%, transparent 70%);
      border-radius: 50%;
      animation: glow-pulse 2s ease-in-out infinite;
    }
    
    @keyframes glow-pulse {
      0%, 100% { transform: translateX(-50%) scale(1); opacity: 0.7; }
      50% { transform: translateX(-50%) scale(1.3); opacity: 0.4; }
    }
    
    .nav-ring {
      position: absolute;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      width: 80px;
      height: 80px;
      border: 3px solid rgba(37, 99, 235, 0.4);
      border-radius: 50%;
      animation: ring-expand 2s ease-out infinite;
    }
    
    @keyframes ring-expand {
      0% { transform: translate(-50%, -50%) scale(0.6); opacity: 1; }
      100% { transform: translate(-50%, -50%) scale(2); opacity: 0; }
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <div id="debug-overlay" style="position:fixed;top:50%;right:8px;transform:translateY(-50%);z-index:9999;background:rgba(0,0,0,0.85);color:#0f0;font-family:monospace;font-size:13px;padding:8px 12px;border-radius:8px;pointer-events:none;line-height:1.6;max-width:260px;border:1px solid #0f0;">GPS: waiting...</div>
  <script>
    mapboxgl.accessToken = '${mapboxToken}';
    
    const currentLoc = ${currentLocJson};
    const markers = ${markersJson};
    const fullRoute = ${fullRouteJson};
    const liveRoute = ${liveRouteJson};
    const traveledPath = ${traveledPathJson};
    
    // Map style URLs
    const mapStyles = {
      streets: 'mapbox://styles/mapbox/streets-v12',
      satellite: 'mapbox://styles/mapbox/satellite-v9',
      hybrid: 'mapbox://styles/mapbox/satellite-streets-v12'
    };
    
    const map = new mapboxgl.Map({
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
      maxTileCacheSize: 300,
      collectResourceTiming: false,
      crossSourceCollisions: false,
      localIdeographFontFamily: false,
      trackResize: false,
      preserveDrawingBuffer: false,
      refreshExpiredTiles: false
    });
    
    // Pre-fetch tiles in navigation direction
    map.on('load', () => {
      // Set higher tile cache after load
      if (map.style) {
        map.style._sourceCaches && Object.values(map.style._sourceCaches).forEach(cache => {
          if (cache._cache) cache._cache.max = 500;
        });
      }
    });
    
    // ========== VELOCITY-BASED SMOOTH CAMERA SYSTEM ==========
    // Continuously chases the target using proportional velocity (no fixed-duration animations)
    // Inspired by: velocity = (target - current) * speed; current += velocity * dt;
    
    const SPEED_POS = 5.0;      // Position chase speed
    const SPEED_BEARING = 4.0;  // Bearing chase speed
    const SPEED_MARKER = 8.0;   // Marker chase speed (slightly faster than camera)
    const SPEED_MARKER_ROT = 6.0;

    let targetLng = 0, targetLat = 0, targetBearing = 0;
    let camLng = 0, camLat = 0, camBearing = 0;
    let markerLng = 0, markerLat = 0, markerBearing = 0;
    let lastFrameTime = 0;
    let velocityLoopRunning = false;
    let isUserInteracting = false;
    let userInteractionTimeout = null;
    let isProgrammaticMove = false; // guard: prevents our own jumpTo from triggering interaction lock

    function shortestAngleDelta(from, to) {
      let d = ((to - from) % 360 + 540) % 360 - 180;
      return d;
    }

    function startVelocityLoop() {
      if (velocityLoopRunning) return;
      velocityLoopRunning = true;
      lastFrameTime = performance.now();
      requestAnimationFrame(velocityTick);
    }

    function stopVelocityLoop() {
      velocityLoopRunning = false;
    }

    function velocityTick(now) {
      if (!velocityLoopRunning) return;
      const dt = Math.min((now - lastFrameTime) / 1000, 0.1); // cap at 100ms
      lastFrameTime = now;

      // Always chase marker position
      const mVelLng = (targetLng - markerLng) * SPEED_MARKER;
      const mVelLat = (targetLat - markerLat) * SPEED_MARKER;
      markerLng += mVelLng * dt;
      markerLat += mVelLat * dt;
      const mBearingDelta = shortestAngleDelta(markerBearing, targetBearing);
      markerBearing += mBearingDelta * SPEED_MARKER_ROT * dt;

      if (window.driverMarker) {
        window.driverMarker.setLngLat([markerLng, markerLat]);
        window.driverMarker.setRotation(markerBearing);
      }

      // Chase camera position (skip if user is interacting)
      if (!isUserInteracting) {
        const velLng = (targetLng - camLng) * SPEED_POS;
        const velLat = (targetLat - camLat) * SPEED_POS;
        camLng += velLng * dt;
        camLat += velLat * dt;
        const bearingDelta = shortestAngleDelta(camBearing, targetBearing);
        camBearing += bearingDelta * SPEED_BEARING * dt;

        // Offset camera center BEHIND the heading direction so the user
        // appears in the lower third and more road ahead is visible
        const LOOK_AHEAD = 0.0004; // ~40-50m in degrees
        const headingRad = camBearing * Math.PI / 180;
        const centerLng = camLng + Math.sin(headingRad) * LOOK_AHEAD;
        const centerLat = camLat + Math.cos(headingRad) * LOOK_AHEAD;

        if (map) {
          isProgrammaticMove = true;
          // jumpTo is SYNCHRONOUS — events fire during this call while
          // isProgrammaticMove is still true, so they won't set
          // isUserInteracting. (easeTo was async & broke the guard.)
          map.jumpTo({
            center: [centerLng, centerLat],
            bearing: camBearing,
            pitch: 65,
          });
          isProgrammaticMove = false;
        }
      }

      requestAnimationFrame(velocityTick);
    }

    // Force recenter (e.g. user taps recenter button)
    function forcePanTo(lng, lat, bearing) {
      isUserInteracting = false;
      clearTimeout(userInteractionTimeout);
      camLng = lng; camLat = lat; camBearing = bearing;
      targetLng = lng; targetLat = lat; targetBearing = bearing;
      // Apply look-ahead offset
      const LOOK_AHEAD = 0.0004;
      const headingRad = bearing * Math.PI / 180;
      const centerLng = lng + Math.sin(headingRad) * LOOK_AHEAD;
      const centerLat = lat + Math.cos(headingRad) * LOOK_AHEAD;
      if (map) {
        isProgrammaticMove = true;
        // Use flyTo for recenter button - more dramatic and intentional
        map.flyTo({
          center: [centerLng, centerLat],
          bearing: bearing,
          pitch: 65,
          zoom: 17, // Zoom in for street-level view
          duration: 1500,
          curve: 1.42,
          essential: true,
          easing: function(t) { return t * (2 - t); } // easeOutQuad
        });
        isProgrammaticMove = false;
      }
    }
    window.forcePanTo = forcePanTo;

    // Track user interactions to pause camera updates
    // isProgrammaticMove guard prevents our own jumpTo from triggering these
    map.on('dragstart', () => { if (isProgrammaticMove) return; isUserInteracting = true; clearTimeout(userInteractionTimeout); });
    map.on('dragend', () => { if (isProgrammaticMove) return; userInteractionTimeout = setTimeout(() => { isUserInteracting = false; }, 1500); });
    map.on('zoomstart', () => { if (isProgrammaticMove) return; isUserInteracting = true; clearTimeout(userInteractionTimeout); });
    map.on('zoomend', () => { if (isProgrammaticMove) return; userInteractionTimeout = setTimeout(() => { isUserInteracting = false; }, 1500); });
    map.on('rotatestart', () => { if (isProgrammaticMove) return; isUserInteracting = true; clearTimeout(userInteractionTimeout); });
    map.on('rotateend', () => { if (isProgrammaticMove) return; userInteractionTimeout = setTimeout(() => { isUserInteracting = false; }, 1500); });
    map.on('pitchstart', () => { if (isProgrammaticMove) return; isUserInteracting = true; });
    map.on('pitchend', () => { if (isProgrammaticMove) return; userInteractionTimeout = setTimeout(() => { isUserInteracting = false; }, 1500); });
    
    // Current GPS values
    let gpsLng = currentLoc.longitude;
    let gpsLat = currentLoc.latitude;
    let gpsHeading = ${bearing};
    
    // Initialize velocity system after map loads
    map.on('load', function() {
      camLng = gpsLng; camLat = gpsLat; camBearing = gpsHeading;
      markerLng = gpsLng; markerLat = gpsLat; markerBearing = gpsHeading;
      targetLng = gpsLng; targetLat = gpsLat; targetBearing = gpsHeading;
      startVelocityLoop();
    });
    
    // Enable 3D terrain and sky for immersive view
    map.on('style.load', () => {
      // Add 3D terrain
      map.addSource('mapbox-dem', {
        type: 'raster-dem',
        url: 'mapbox://mapbox.mapbox-terrain-dem-v1',
        tileSize: 512,
        maxzoom: 14
      });
      map.setTerrain({ source: 'mapbox-dem', exaggeration: 1.5 });
      
      // Add atmospheric sky for 3D effect
      map.setFog({
        color: 'rgb(20, 30, 50)',
        'high-color': 'rgb(40, 60, 100)',
        'horizon-blend': 0.08,
        'space-color': 'rgb(10, 15, 30)',
        'star-intensity': 0.5
      });
      
      // Add 3D buildings
      const layers = map.getStyle().layers;
      const labelLayerId = layers.find(
        (layer) => layer.type === 'symbol' && layer.layout['text-field']
      )?.id;
      
      map.addLayer({
        'id': '3d-buildings',
        'source': 'composite',
        'source-layer': 'building',
        'filter': ['==', 'extrude', 'true'],
        'type': 'fill-extrusion',
        'minzoom': 15,
        'paint': {
          'fill-extrusion-color': '#1e293b',
          'fill-extrusion-height': ['get', 'height'],
          'fill-extrusion-base': ['get', 'min_height'],
          'fill-extrusion-opacity': 0.7
        }
      }, labelLayerId);
    });
    
    // Create 3D driver marker with glow effects
    const driverEl = document.createElement('div');
    driverEl.className = 'nav-arrow';
    driverEl.innerHTML = '<div class="nav-glow"></div><div class="nav-ring"></div>';
    const driverMarker = new mapboxgl.Marker({ element: driverEl, rotationAlignment: 'map', pitchAlignment: 'map' })
      .setLngLat([parseFloat(currentLoc.longitude), parseFloat(currentLoc.latitude)])
      .addTo(map);
    
    // Store references globally for JS injection updates
    window.driverMarker = driverMarker;
    window.driverEl = driverEl;
    window.map = map;
    
    // Stop markers as DOM elements with SVG icons
    markers.forEach(function(m) {
      var el = document.createElement('div');
      el.className = 'stop-marker' + (m.completed ? ' completed' : '') + (m.isCurrent ? ' current' : '');
      var w = m.isCurrent ? 34 : 28;
      var h = m.isCurrent ? 44 : 36;
      var cr = m.isCurrent ? 11 : 9;
      var cy = m.isCurrent ? 15 : 13;
      var fs = m.isCurrent ? 13 : 11;
      el.innerHTML = '<svg width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" xmlns="http://www.w3.org/2000/svg">' +
        '<path d="M' + (w/2) + ',0 C' + (w*0.776) + ',0 ' + w + ',' + (w*0.224) + ' ' + w + ',' + (w/2) + ' C' + w + ',' + (h*0.68) + ' ' + (w/2) + ',' + h + ' ' + (w/2) + ',' + h + ' C' + (w/2) + ',' + h + ' 0,' + (h*0.68) + ' 0,' + (w/2) + ' C0,' + (w*0.224) + ' ' + (w*0.224) + ',0 ' + (w/2) + ',0 Z" fill="#e53e3e"/>' +
        '<circle cx="' + (w/2) + '" cy="' + cy + '" r="' + cr + '" fill="white"/>' +
        '<text x="' + (w/2) + '" y="' + (cy+4) + '" text-anchor="middle" font-size="' + fs + '" font-weight="700" fill="#e53e3e">' + m.label + '</text>' +
        '</svg>';
      el.style.cursor = 'pointer';
      el.onclick = function() {
        // Smooth camera animation to marker (only in navigation mode without auto-chase)
        var markerLng = parseFloat(m.lng);
        var markerLat = parseFloat(m.lat);
        
        // Temporarily disable user interaction lock to allow manual inspect
        isUserInteracting = false;
        clearTimeout(userInteractionTimeout);
        
        // Smooth fly to clicked stop
        map.flyTo({
          center: [markerLng, markerLat],
          zoom: Math.max(map.getZoom(), 16),
          pitch: 45, // Less aggressive pitch for better stop viewing
          essential: true,
          duration: 1000,
          curve: 1.42,
          easing: function(t) { return t * (2 - t); }
        });
        
        // Set a longer timeout before auto-chase resumes
        userInteractionTimeout = setTimeout(function() {
          isUserInteracting = false;
        }, 8000); // 8 seconds to view stop info
        
        window.safePostMessage({ 
          type: 'MARKER_CLICKED', 
          stopId: m.stopId, 
          stopIndex: m.stopIndex 
        });
      };
      // ⚠️ CRITICAL: Ensure lng/lat are floats, not strings
      var lng = parseFloat(m.lng);
      var lat = parseFloat(m.lat);
      new mapboxgl.Marker({ element: el, anchor: 'bottom' }).setLngLat([lng, lat]).addTo(map);
    });
    
    map.on('load', () => {
      // Grey traveled path (where you've been) - initially empty, updated via JS injection
      map.addSource('traveled-path', {
        type: 'geojson',
        data: { 
          type: 'Feature', 
          geometry: { 
            type: 'LineString', 
            coordinates: [] 
          } 
        }
      });
      map.addLayer({
        id: 'traveled-path-line',
        type: 'line',
        source: 'traveled-path',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 
          'line-color': '#6b7280', 
          'line-width': 6, 
          'line-opacity': 0.8,
          'line-dasharray': [0.5, 1.5]
        }
      });
      
      // Full route (dimmed)
      if (fullRoute && fullRoute.coordinates) {
        map.addSource('full-route', {
          type: 'geojson',
          data: { type: 'Feature', geometry: fullRoute }
        });
        map.addLayer({
          id: 'full-route-line',
          type: 'line',
          source: 'full-route',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: { 'line-color': '#475569', 'line-width': 5, 'line-opacity': 0.4 }
        });
      }
      
      // Live route (bright blue) - always create source for dynamic updates
      map.addSource('live-route', {
        type: 'geojson',
        data: liveRoute && liveRoute.coordinates 
          ? { type: 'Feature', geometry: liveRoute }
          : { type: 'Feature', geometry: { type: 'LineString', coordinates: [] } }
      });
      map.addLayer({
        id: 'live-route-glow',
        type: 'line',
        source: 'live-route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#3b82f6', 'line-width': 16, 'line-opacity': 0.25 }
      });
      map.addLayer({
        id: 'live-route-border',
        type: 'line',
        source: 'live-route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#1e40af', 'line-width': 10 }
      });
      map.addLayer({
        id: 'live-route-line',
        type: 'line',
        source: 'live-route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#60a5fa', 'line-width': 6 }
      });
      
      // Expose global update functions for JS injection (prevents WebView reload!)
      window.updateDriverLocation = function(lat, lng, heading) {
        // Update GPS values
        gpsLng = lng;
        gpsLat = lat;
        gpsHeading = heading;
        
        // Set velocity targets — the rAF loop chases these
        targetLng = lng;
        targetLat = lat;
        targetBearing = heading;

        // Update debug overlay
        var dbg = document.getElementById('debug-overlay');
        if (dbg) {
          dbg.innerHTML = 'GPS: ' + lat.toFixed(5) + ', ' + lng.toFixed(5) +
            '<br>Hdg: ' + (heading||0).toFixed(1) +
            '<br>Loop: ' + (velocityLoopRunning ? 'ON' : 'OFF') +
            '<br>User: ' + (isUserInteracting ? 'YES' : 'no') +
            '<br>T: ' + new Date().toLocaleTimeString();
        }
      };
      
      window.updateLiveRoute = function(geometry) {
        if (!geometry || !geometry.coordinates || !window.map) return;
        var source = window.map.getSource('live-route');
        if (!source) return;
        source.setData({
          type: 'Feature',
          geometry: geometry
        });
      };
      
      window.updateTraveledPath = function(path) {
        if (!window.map || !window.map.getSource('traveled-path') || !path) return;
        const coords = path.map(function(p) { return [p.lng, p.lat]; });
        window.map.getSource('traveled-path').setData({
          type: 'Feature',
          geometry: { type: 'LineString', coordinates: coords }
        });
      };
      
      // Signal map is ready
      if (window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'MAP_READY' }));
      }
      // Also post to parent for web/iframe
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'MAP_READY' }, '*');
      }
    });
    
    // Listen for EXEC_JS messages from parent (web/iframe mode)
    window.addEventListener('message', function(event) {
      if (event.data && event.data.type === 'EXEC_JS' && event.data.script) {
        try { eval(event.data.script); } catch(e) { console.error('EXEC_JS error:', e); }
      }
    });
  </script>
</body>
</html>
    `;
  // CRITICAL: Do NOT include liveRoute or traveledPath in dependencies!
  // These are updated via JavaScript injection (updateLiveRoute/updateTraveledPath)
  // Including them would cause the entire map to reload on every location update
  }, [mapboxToken, currentLeg, currentLegIndex, navigationData, stops, routeGeometry, mapStyle, nightMode]);
}
