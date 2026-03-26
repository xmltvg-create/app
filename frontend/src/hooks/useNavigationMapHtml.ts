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
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    mapboxgl.accessToken = '${mapboxToken}';
    
    var currentLoc = ${currentLocJson};
    var stopsGeoJSON = ${stopsGeoJSON};
    var fullRoute = ${fullRouteJson};
    var overviewRoute = ${overviewRouteJson};
    var liveRoute = ${liveRouteJson};
    var traveledPath = ${traveledPathJson};
    
    var mapStyles = {
      streets: 'mapbox://styles/mapbox/streets-v12',
      satellite: 'mapbox://styles/mapbox/satellite-v9',
      hybrid: 'mapbox://styles/mapbox/satellite-streets-v12'
    };
    
    var map = new mapboxgl.Map({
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
    
    // ========== VELOCITY-BASED SMOOTH CAMERA SYSTEM ==========
    var SPEED_POS = 5.0;
    var SPEED_BEARING = 4.0;
    var SPEED_DRIVER = 8.0;
    var SPEED_DRIVER_ROT = 6.0;
    var LOOK_AHEAD = 0.0004;

    var targetLng = currentLoc.longitude, targetLat = currentLoc.latitude, targetBearing = ${bearing};
    var camLng = targetLng, camLat = targetLat, camBearing = targetBearing;
    var driverLng = targetLng, driverLat = targetLat, driverBearing = targetBearing;
    
    var velocityLoopRunning = false;
    var lastFrameTime = 0;
    var isProgrammaticMove = false;
    var isUserInteracting = false;
    var userInteractionTimeout = null;
    var followModePauseUntil = 0;
    var OVERVIEW_FOLLOW_PAUSE_MS = 8000;
    var isOverviewMode = false;

    function setFollowModePausedFor(ms) {
      followModePauseUntil = Date.now() + Math.max(ms || 0, 0);
      isUserInteracting = true;
      clearTimeout(userInteractionTimeout);
      userInteractionTimeout = setTimeout(function() {
        isUserInteracting = false;
      }, Math.max(ms || 0, 0));
    }

    function isFollowModePaused() {
      return isOverviewMode || Date.now() < followModePauseUntil;
    }
    
    function shortestAngleDelta(from, to) {
      var d = ((to - from) % 360 + 540) % 360 - 180;
      return d;
    }
    
    function startVelocityLoop() {
      if (velocityLoopRunning) return;
      velocityLoopRunning = true;
      lastFrameTime = performance.now();
      requestAnimationFrame(velocityTick);
    }
    
    function velocityTick(now) {
      if (!velocityLoopRunning) return;
      var dt = Math.min((now - lastFrameTime) / 1000, 0.1);
      lastFrameTime = now;
      
      // Always chase driver position (GPU-rendered via GeoJSON source)
      driverLng += (targetLng - driverLng) * SPEED_DRIVER * dt;
      driverLat += (targetLat - driverLat) * SPEED_DRIVER * dt;
      var dBearingDelta = shortestAngleDelta(driverBearing, targetBearing);
      driverBearing += dBearingDelta * SPEED_DRIVER_ROT * dt;
      
      // Update driver GeoJSON source (GPU-rendered, no DOM)
      var driverSource = map.getSource('driver');
      if (driverSource) {
        driverSource.setData({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [driverLng, driverLat] },
          properties: { bearing: driverBearing }
        });
      }
      
      // Chase camera (only when user isn't interacting and follow mode isn't paused)
      if (!isUserInteracting && !isFollowModePaused()) {
        camLng += (targetLng - camLng) * SPEED_POS * dt;
        camLat += (targetLat - camLat) * SPEED_POS * dt;
        var bearingDelta = shortestAngleDelta(camBearing, targetBearing);
        camBearing += bearingDelta * SPEED_BEARING * dt;
        
        var centerLng = camLng + Math.sin(camBearing * Math.PI / 180) * LOOK_AHEAD;
        var centerLat = camLat + Math.cos(camBearing * Math.PI / 180) * LOOK_AHEAD;
        
        if (map) {
          isProgrammaticMove = true;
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
    
    // Recenter camera — snap velocity state only, let the loop handle smooth movement
    function forcePanTo(lng, lat, bearing) {
      isOverviewMode = false;
      followModePauseUntil = 0;
      isUserInteracting = false;
      clearTimeout(userInteractionTimeout);
      camLng = lng; camLat = lat; camBearing = bearing;
      targetLng = lng; targetLat = lat; targetBearing = bearing;
    }
    window.forcePanTo = forcePanTo;

    // Track user interactions — isProgrammaticMove guard prevents own jumpTo from triggering
    map.on('dragstart', function() { if (isProgrammaticMove) return; isUserInteracting = true; clearTimeout(userInteractionTimeout); });
    map.on('dragend', function() { if (isProgrammaticMove) return; userInteractionTimeout = setTimeout(function() { isUserInteracting = false; }, 1500); });
    map.on('zoomstart', function() { if (isProgrammaticMove) return; isUserInteracting = true; clearTimeout(userInteractionTimeout); });
    map.on('zoomend', function() { if (isProgrammaticMove) return; userInteractionTimeout = setTimeout(function() { isUserInteracting = false; }, 1500); });
    map.on('rotatestart', function() { if (isProgrammaticMove) return; isUserInteracting = true; clearTimeout(userInteractionTimeout); });
    map.on('rotateend', function() { if (isProgrammaticMove) return; userInteractionTimeout = setTimeout(function() { isUserInteracting = false; }, 1500); });
    map.on('pitchstart', function() { if (isProgrammaticMove) return; isUserInteracting = true; });
    map.on('pitchend', function() { if (isProgrammaticMove) return; userInteractionTimeout = setTimeout(function() { isUserInteracting = false; }, 1500); });
    
    // GPS values
    var gpsLng = currentLoc.longitude;
    var gpsLat = currentLoc.latitude;
    var gpsHeading = ${bearing};
    
    // Initialize velocity system
    map.on('load', function() {
      camLng = gpsLng; camLat = gpsLat; camBearing = gpsHeading;
      driverLng = gpsLng; driverLat = gpsLat; driverBearing = gpsHeading;
      targetLng = gpsLng; targetLat = gpsLat; targetBearing = gpsHeading;
      startVelocityLoop();
    });
    
    // 3D terrain and sky
    map.on('style.load', function() {
      map.addSource('mapbox-dem', {
        type: 'raster-dem',
        url: 'mapbox://mapbox.mapbox-terrain-dem-v1',
        tileSize: 512,
        maxzoom: 14
      });
      map.setTerrain({ source: 'mapbox-dem', exaggeration: 1.5 });
      
      map.setFog({
        color: 'rgb(20, 30, 50)',
        'high-color': 'rgb(40, 60, 100)',
        'horizon-blend': 0.08,
        'space-color': 'rgb(10, 15, 30)',
        'star-intensity': 0.5
      });
      
      var layers = map.getStyle().layers;
      var labelLayerId = layers.find(function(layer) {
        return layer.type === 'symbol' && layer.layout['text-field'];
      });
      if (labelLayerId) labelLayerId = labelLayerId.id;
      
      map.addLayer({
        id: '3d-buildings',
        source: 'composite',
        'source-layer': 'building',
        filter: ['==', 'extrude', 'true'],
        type: 'fill-extrusion',
        minzoom: 15,
        paint: {
          'fill-extrusion-color': '#1e293b',
          'fill-extrusion-height': ['get', 'height'],
          'fill-extrusion-base': ['get', 'min_height'],
          'fill-extrusion-opacity': 0.7
        }
      }, labelLayerId);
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
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: { 'line-color': '#475569', 'line-width': 5, 'line-opacity': 0.4 }
        });
      }
      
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
          'text-font': ['DIN Pro Bold', 'Arial Unicode MS Bold'],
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
        
        map.flyTo({
          center: coords,
          zoom: Math.max(map.getZoom(), 16),
          pitch: 45,
          essential: true,
          duration: 1000,
          easing: function(t) { return t * (2 - t); }
        });
        
        userInteractionTimeout = setTimeout(function() { isUserInteracting = false; }, 8000);
        
        window.safePostMessage({ 
          type: 'MARKER_CLICKED', 
          stopId: props.stopId, 
          stopIndex: parseInt(props.label) - 1
        });
      });
      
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

        var bounds = new mapboxgl.LngLatBounds(coords[0], coords[0]);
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
        followModePauseUntil = 0;
        // Snap camera back to driver
        camLng = targetLng;
        camLat = targetLat;
        camBearing = targetBearing;
      };

      // --- Global update functions (JS injection from React Native) ---
      window.updateDriverLocation = function(lat, lng, heading) {
        // Snap to route for smooth on-road positioning
        var snapped = snapToLiveRoute(lng, lat);
        gpsLng = snapped.lng;
        gpsLat = snapped.lat;
        gpsHeading = heading;
        targetLng = snapped.lng;
        targetLat = snapped.lat;
        targetBearing = heading;
      };
      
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
        
        // 4. Reset NavigationCamera to Following — snap velocity state only.
        // The velocity loop's own interpolation provides the smooth transition.
        // Using flyTo here would FIGHT with the velocity loop's jumpTo every frame.
        if (cameraTarget) {
          isUserInteracting = false;
          clearTimeout(userInteractionTimeout);
          
          // Snap both camera AND target so the velocity loop continues smoothly
          camLng = cameraTarget.lng;
          camLat = cameraTarget.lat;
          targetLng = cameraTarget.lng;
          targetLat = cameraTarget.lat;
          if (cameraTarget.bearing !== undefined) {
            camBearing = cameraTarget.bearing;
            targetBearing = cameraTarget.bearing;
          }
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
  }, [mapboxToken, navigationData, routeGeometry, mapStyle, nightMode]);
}
