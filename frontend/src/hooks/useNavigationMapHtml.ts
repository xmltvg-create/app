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
    
    .stop-marker {
      cursor: pointer;
      transition: opacity 0.3s ease;
    }
    .stop-marker svg {
      filter: drop-shadow(0 2px 3px rgba(0,0,0,0.35));
      display: block;
    }
    .stop-marker.current svg {
      filter: drop-shadow(0 0 8px rgba(229,62,62,0.5)) drop-shadow(0 2px 3px rgba(0,0,0,0.35));
      animation: marker-pulse 1.5s infinite;
    }
    .stop-marker.completed { opacity: 0.4 !important; }
    
    @keyframes marker-pulse {
      0%, 100% { box-shadow: 0 0 0 10px rgba(37,99,235,0.3), 0 6px 20px rgba(0,0,0,0.5); }
      50% { box-shadow: 0 0 0 18px rgba(37,99,235,0.15), 0 6px 20px rgba(0,0,0,0.5); }
    }
  </style>
</head>
<body>
  <div id="map"></div>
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
      // Enhanced caching and performance settings
      maxTileCacheSize: 300,           // Increased tile cache (default ~50)
      collectResourceTiming: false,     // Disable for performance
      crossSourceCollisions: false,     // Faster rendering
      localIdeographFontFamily: false,  // Disable local font rendering
      trackResize: false,               // Disable auto-resize tracking
      preserveDrawingBuffer: false,     // Better performance
      refreshExpiredTiles: false        // Don't refresh during navigation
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
          map.jumpTo({
            center: [centerLng, centerLat],
            bearing: camBearing,
            pitch: 65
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
        map.jumpTo({ center: [centerLng, centerLat], bearing: bearing, pitch: 65 });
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
      .setLngLat([currentLoc.longitude, currentLoc.latitude])
      .addTo(map);
    
    // Store references globally for JS injection updates
    window.driverMarker = driverMarker;
    window.driverEl = driverEl;
    window.map = map;
    
    // Stop markers rendered as GeoJSON symbol layer inside map.on('load') for GPU acceleration
    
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
      
      // ========== GPU-ACCELERATED STOP MARKERS (GeoJSON Symbol Layer) ==========
      var pinSvg = '<svg width="56" height="72" viewBox="0 0 28 36" xmlns="http://www.w3.org/2000/svg">' +
        '<path d="M14,0 C21.73,0 28,6.27 28,14 C28,24.5 14,36 14,36 C14,36 0,24.5 0,14 C0,6.27 6.27,0 14,0 Z" fill="#e53e3e"/>' +
        '<circle cx="14" cy="13" r="9" fill="white"/>' +
        '</svg>';
      var pinCurrentSvg = '<svg width="68" height="88" viewBox="0 0 34 44" xmlns="http://www.w3.org/2000/svg">' +
        '<path d="M17,0 C26.39,0 34,7.61 34,17 C34,29.92 17,44 17,44 C17,44 0,29.92 0,17 C0,7.61 7.61,0 17,0 Z" fill="#e53e3e"/>' +
        '<circle cx="17" cy="15" r="11" fill="white"/>' +
        '</svg>';
      
      var imagesLoaded = 0;
      var totalImages = 2;
      function onImageLoaded() {
        imagesLoaded++;
        if (imagesLoaded < totalImages) return;
        
        map.addSource('nav-stops', {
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
                  completed: m.completed ? 1 : 0,
                  isCurrent: m.isCurrent ? 1 : 0
                }
              };
            })
          }
        });
        
        map.addLayer({
          id: 'nav-stops-icons',
          type: 'symbol',
          source: 'nav-stops',
          layout: {
            'icon-image': ['case', ['==', ['get', 'isCurrent'], 1], 'pin-current', 'pin-red'],
            'icon-size': 1,
            'icon-anchor': 'bottom',
            'icon-allow-overlap': true,
            'text-allow-overlap': true,
            'text-field': ['get', 'label'],
            'text-size': ['case', ['==', ['get', 'isCurrent'], 1], 13, 11],
            'text-font': ['DIN Pro Bold', 'Arial Unicode MS Bold'],
            'text-offset': ['case', ['==', ['get', 'isCurrent'], 1], ['literal', [0, -2.5]], ['literal', [0, -2.1]]],
            'text-anchor': 'center'
          },
          paint: {
            'text-color': '#e53e3e',
            'icon-opacity': ['case', ['==', ['get', 'completed'], 1], 0.4, 1],
            'text-opacity': ['case', ['==', ['get', 'completed'], 1], 0.4, 1]
          }
        });
        
        map.on('click', 'nav-stops-icons', function(e) {
          if (e.features && e.features[0]) {
            var props = e.features[0].properties;
            window.safePostMessage({
              type: 'MARKER_CLICKED',
              stopId: props.stopId,
              stopIndex: props.stopIndex
            });
          }
        });
        map.on('mouseenter', 'nav-stops-icons', function() { map.getCanvas().style.cursor = 'pointer'; });
        map.on('mouseleave', 'nav-stops-icons', function() { map.getCanvas().style.cursor = ''; });
      }
      
      var pinImg = new Image(56, 72);
      pinImg.onload = function() { map.addImage('pin-red', pinImg, { pixelRatio: 2 }); onImageLoaded(); };
      pinImg.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(pinSvg);
      
      var pinCurImg = new Image(68, 88);
      pinCurImg.onload = function() { map.addImage('pin-current', pinCurImg, { pixelRatio: 2 }); onImageLoaded(); };
      pinCurImg.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(pinCurrentSvg);
      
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
