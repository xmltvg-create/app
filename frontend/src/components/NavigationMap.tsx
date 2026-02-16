import React, { useRef, useEffect, useCallback, forwardRef, useImperativeHandle } from 'react';
import { View, StyleSheet, Platform } from 'react-native';

interface NavigationMapProps {
  mapboxToken: string;
  style?: any;
  onMapReady?: () => void;
}

export interface NavigationMapRef {
  updateLocation: (location: { latitude: number; longitude: number; heading?: number }) => void;
  updateRoute: (routeGeometry: any) => void;
  updateLiveRoute: (liveRouteGeometry: any) => void;
  updateMarkers: (markers: any[]) => void;
  updateTraveledPath: (path: Array<{ lng: number; lat: number }>) => void;
  setNavigationMode: (enabled: boolean) => void;
  centerOnLocation: () => void;
}

export const NavigationMap = forwardRef<NavigationMapRef, NavigationMapProps>(
  ({ mapboxToken, style, onMapReady }, ref) => {
    const webViewRef = useRef<any>(null);
    const iframeRef = useRef<any>(null);

    const sendMessage = useCallback((message: any) => {
      const messageStr = JSON.stringify(message);
      if (Platform.OS === 'web') {
        iframeRef.current?.contentWindow?.postMessage(messageStr, '*');
      } else {
        webViewRef.current?.injectJavaScript(`
          window.handleMessage(${messageStr});
          true;
        `);
      }
    }, []);

    useImperativeHandle(ref, () => ({
      updateLocation: (location) => {
        sendMessage({ type: 'UPDATE_LOCATION', payload: location });
      },
      updateRoute: (routeGeometry) => {
        sendMessage({ type: 'UPDATE_ROUTE', payload: routeGeometry });
      },
      updateLiveRoute: (liveRouteGeometry) => {
        sendMessage({ type: 'UPDATE_LIVE_ROUTE', payload: liveRouteGeometry });
      },
      updateMarkers: (markers) => {
        sendMessage({ type: 'UPDATE_MARKERS', payload: markers });
      },
      updateTraveledPath: (path) => {
        sendMessage({ type: 'UPDATE_TRAVELED_PATH', payload: path });
      },
      setNavigationMode: (enabled) => {
        sendMessage({ type: 'SET_NAVIGATION_MODE', payload: enabled });
      },
      centerOnLocation: () => {
        sendMessage({ type: 'CENTER_ON_LOCATION' });
      },
    }));

    const getMapHtml = () => `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <script src="https://api.mapbox.com/mapbox-gl-js/v3.0.1/mapbox-gl.js"></script>
  <link href="https://api.mapbox.com/mapbox-gl-js/v3.0.1/mapbox-gl.css" rel="stylesheet">
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { width: 100%; height: 100vh; overflow: hidden; background: #0f172a; }
    #map { width: 100%; height: 100%; }
    .mapboxgl-ctrl-top-right, .mapboxgl-ctrl-bottom-left, .mapboxgl-ctrl-bottom-right { display: none !important; }
    
    .nav-arrow {
      width: 0;
      height: 0;
      border-left: 16px solid transparent;
      border-right: 16px solid transparent;
      border-bottom: 36px solid #2563eb;
      filter: drop-shadow(0 4px 8px rgba(0,0,0,0.5));
      position: relative;
      transition: transform 0.3s ease;
    }
    .nav-arrow::before {
      content: '';
      position: absolute;
      top: 12px;
      left: 50%;
      transform: translateX(-50%);
      width: 12px;
      height: 12px;
      background: white;
      border-radius: 50%;
    }
    .nav-arrow::after {
      content: '';
      position: absolute;
      bottom: -36px;
      left: 50%;
      transform: translateX(-50%);
      width: 32px;
      height: 32px;
      background: rgba(37, 99, 235, 0.4);
      border-radius: 50%;
      animation: pulse-ring 1.5s infinite;
    }
    
    @keyframes pulse-ring {
      0% { transform: translateX(-50%) scale(0.8); opacity: 1; }
      100% { transform: translateX(-50%) scale(2.5); opacity: 0; }
    }
    
    .location-dot {
      width: 20px;
      height: 20px;
      background: #3b82f6;
      border: 3px solid white;
      border-radius: 50%;
      box-shadow: 0 2px 8px rgba(0,0,0,0.3);
    }
    
    .stop-marker {
      width: 30px;
      height: 42px;
      position: relative;
      cursor: pointer;
      filter: drop-shadow(0 3px 4px rgba(0,0,0,0.35));
      transition: all 0.3s ease;
    }
    .stop-marker::before {
      content: '';
      position: absolute;
      top: 0; left: 0;
      width: 30px;
      height: 42px;
      background: #e53e3e;
      clip-path: path('M15,0 C23.28,0 30,6.72 30,15 C30,25.5 15,42 15,42 C15,42 0,25.5 0,15 C0,6.72 6.72,0 15,0 Z');
    }
    .stop-marker .pin-label {
      position: absolute;
      top: 3px; left: 50%;
      transform: translateX(-50%);
      width: 20px; height: 20px;
      background: white;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 11px;
      font-weight: 700;
      color: #e53e3e;
      z-index: 1;
    }
    .stop-marker.current {
      width: 36px;
      height: 50px;
      filter: drop-shadow(0 0 8px rgba(229,62,62,0.5)) drop-shadow(0 3px 4px rgba(0,0,0,0.35));
      animation: marker-pulse 1.5s infinite;
    }
    .stop-marker.current::before {
      width: 36px;
      height: 50px;
      clip-path: path('M18,0 C27.94,0 36,8.06 36,18 C36,30.6 18,50 18,50 C18,50 0,30.6 0,18 C0,8.06 8.06,0 18,0 Z');
    }
    .stop-marker.current .pin-label {
      top: 4px;
      width: 24px; height: 24px;
      font-size: 13px;
    }
    .stop-marker.completed { opacity: 0.4 !important; }
    
    @keyframes marker-pulse {
      0%, 100% { box-shadow: 0 0 0 8px rgba(37,99,235,0.3), 0 6px 20px rgba(0,0,0,0.5); }
      50% { box-shadow: 0 0 0 16px rgba(37,99,235,0.15), 0 6px 20px rgba(0,0,0,0.5); }
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    mapboxgl.accessToken = '${mapboxToken}';
    
    let map;
    let locationMarker;
    let stopMarkers = [];
    let isNavigationMode = false;
    let currentLocation = null;
    let currentHeading = 0;
    
    // Initialize map
    map = new mapboxgl.Map({
      container: 'map',
      style: 'mapbox://styles/mapbox/streets-v12',
      center: [153.1, -26.78],
      zoom: 13,
      pitch: 0,
      bearing: 0,
      antialias: true
    });
    
    // Add terrain when ready
    map.on('style.load', () => {
      if (!map.getSource('mapbox-dem')) {
        map.addSource('mapbox-dem', {
          type: 'raster-dem',
          url: 'mapbox://mapbox.mapbox-terrain-dem-v1',
          tileSize: 512,
          maxzoom: 14
        });
      }
      
      // Add route sources
      if (!map.getSource('full-route')) {
        map.addSource('full-route', {
          type: 'geojson',
          data: { type: 'Feature', geometry: { type: 'LineString', coordinates: [] } }
        });
        map.addLayer({
          id: 'full-route-line',
          type: 'line',
          source: 'full-route',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: { 'line-color': '#475569', 'line-width': 5, 'line-opacity': 0.4 }
        });
      }
      
      if (!map.getSource('live-route')) {
        map.addSource('live-route', {
          type: 'geojson',
          data: { type: 'Feature', geometry: { type: 'LineString', coordinates: [] } }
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
      }
      
      if (!map.getSource('traveled-path')) {
        map.addSource('traveled-path', {
          type: 'geojson',
          data: { type: 'Feature', geometry: { type: 'LineString', coordinates: [] } }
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
      }
      
      // Signal ready
      if (window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'MAP_READY' }));
      } else {
        window.parent.postMessage(JSON.stringify({ type: 'MAP_READY' }), '*');
      }
    });
    
    // Create location marker
    function createLocationMarker(isNav) {
      if (locationMarker) locationMarker.remove();
      const el = document.createElement('div');
      el.className = isNav ? 'nav-arrow' : 'location-dot';
      locationMarker = new mapboxgl.Marker(el);
      return locationMarker;
    }
    
    // ========== VELOCITY-BASED SMOOTH CAMERA SYSTEM ==========
    // Continuously chases the target using proportional velocity
    let targetLng = 0, targetLat = 0, targetBearing = 0;
    let camLng = 0, camLat = 0, camBearing = 0;
    let lastFrameTime = 0;
    let velocityLoopRunning = false;
    const SPEED_POS = 5.0;
    const SPEED_BEARING = 4.0;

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

    function velocityTick(now) {
      if (!velocityLoopRunning) return;
      const dt = Math.min((now - lastFrameTime) / 1000, 0.1);
      lastFrameTime = now;

      const velLng = (targetLng - camLng) * SPEED_POS;
      const velLat = (targetLat - camLat) * SPEED_POS;
      camLng += velLng * dt;
      camLat += velLat * dt;

      const bearingDelta = shortestAngleDelta(camBearing, targetBearing);
      camBearing += bearingDelta * SPEED_BEARING * dt;

      if (isNavigationMode && map) {
        // Offset center AHEAD of user so camera sits "behind" the direction of travel
        const LOOK_AHEAD = 0.0004;
        const headingRad = camBearing * Math.PI / 180;
        const centerLng = camLng + Math.sin(headingRad) * LOOK_AHEAD;
        const centerLat = camLat + Math.cos(headingRad) * LOOK_AHEAD;
        map.jumpTo({
          center: [centerLng, centerLat],
          bearing: camBearing,
          pitch: 65,
          zoom: 17
        });
      }

      if (locationMarker) {
        locationMarker.setLngLat([camLng, camLat]);
        if (isNavigationMode && locationMarker.getElement()) {
          locationMarker.getElement().style.transform = 'rotate(' + camBearing + 'deg)';
        }
      }

      requestAnimationFrame(velocityTick);
    }

    // Update location
    function updateLocation(loc) {
      if (!loc) return;
      currentLocation = loc;
      if (loc.heading !== undefined) currentHeading = loc.heading;

      if (!locationMarker) {
        createLocationMarker(isNavigationMode);
      }

      targetLng = loc.longitude;
      targetLat = loc.latitude;
      targetBearing = currentHeading;

      if (isNavigationMode) {
        if (!velocityLoopRunning) {
          camLng = loc.longitude;
          camLat = loc.latitude;
          camBearing = currentHeading;
          startVelocityLoop();
        }
      } else {
        locationMarker.setLngLat([loc.longitude, loc.latitude]).addTo(map);
      }
    }
    
    // Update route
    function updateRoute(geometry) {
      if (!map.getSource('full-route')) return;
      map.getSource('full-route').setData({
        type: 'Feature',
        geometry: geometry || { type: 'LineString', coordinates: [] }
      });
      
      // Fit bounds if we have coordinates
      if (geometry && geometry.coordinates && geometry.coordinates.length > 1 && !isNavigationMode) {
        const bounds = new mapboxgl.LngLatBounds();
        geometry.coordinates.forEach(coord => bounds.extend(coord));
        map.fitBounds(bounds, { padding: 60, duration: 500 });
      }
    }
    
    // Update live route
    function updateLiveRoute(geometry) {
      if (!map.getSource('live-route')) return;
      map.getSource('live-route').setData({
        type: 'Feature',
        geometry: geometry || { type: 'LineString', coordinates: [] }
      });
    }
    
    // Update traveled path
    function updateTraveledPath(path) {
      if (!map.getSource('traveled-path')) return;
      const coordinates = path.map(p => [p.lng, p.lat]);
      map.getSource('traveled-path').setData({
        type: 'Feature',
        geometry: { type: 'LineString', coordinates }
      });
    }
    
    // Update markers
    function updateMarkers(markers) {
      // Remove old markers
      stopMarkers.forEach(m => m.remove());
      stopMarkers = [];
      
      markers.forEach((m) => {
        const el = document.createElement('div');
        el.className = 'stop-marker' + (m.completed ? ' completed' : '') + (m.isCurrent ? ' current' : '');
        const label = document.createElement('span');
        label.className = 'pin-label';
        label.textContent = m.label;
        el.appendChild(label);
        const marker = new mapboxgl.Marker({ element: el, anchor: 'bottom' }).setLngLat([m.lng, m.lat]).addTo(map);
        stopMarkers.push(marker);
      });
    }
    
    // Set navigation mode
    function setNavigationMode(enabled) {
      isNavigationMode = enabled;
      
      // Recreate location marker with appropriate style
      if (currentLocation) {
        createLocationMarker(enabled);
        locationMarker.setLngLat([currentLocation.longitude, currentLocation.latitude]).addTo(map);
      }
      
      if (enabled) {
        // Switch to navigation style and 3D view
        map.setStyle('mapbox://styles/mapbox/navigation-night-v1');
        map.once('style.load', () => {
          setTimeout(() => {
            if (!map.getSource('mapbox-dem')) {
              map.addSource('mapbox-dem', {
                type: 'raster-dem',
                url: 'mapbox://mapbox.mapbox-terrain-dem-v1',
                tileSize: 512,
                maxzoom: 14
              });
            }
            map.setTerrain({ source: 'mapbox-dem', exaggeration: 1.5 });
            addRouteSources();
          }, 100);
        });
        
        // Snap camera and start velocity loop
        if (currentLocation) {
          camLng = currentLocation.longitude;
          camLat = currentLocation.latitude;
          camBearing = currentHeading;
          targetLng = camLng;
          targetLat = camLat;
          targetBearing = camBearing;
          // Apply look-ahead offset for initial snap
          const LOOK_AHEAD = 0.0004;
          const headingRad = camBearing * Math.PI / 180;
          map.jumpTo({
            center: [camLng + Math.sin(headingRad) * LOOK_AHEAD, camLat + Math.cos(headingRad) * LOOK_AHEAD],
            bearing: camBearing,
            pitch: 65,
            zoom: 17
          });
          startVelocityLoop();
        }
      } else {
        // Stop velocity loop when leaving nav mode
        velocityLoopRunning = false;
        map.setStyle('mapbox://styles/mapbox/streets-v12');
        map.once('style.load', () => {
          setTimeout(addRouteSources, 100);
        });
        map.easeTo({
          pitch: 0,
          bearing: 0,
          zoom: 13,
          duration: 800
        });
      }
    }
    
    function addRouteSources() {
      if (!map.getSource('full-route')) {
        map.addSource('full-route', {
          type: 'geojson',
          data: { type: 'Feature', geometry: { type: 'LineString', coordinates: [] } }
        });
        map.addLayer({
          id: 'full-route-line',
          type: 'line',
          source: 'full-route',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: { 'line-color': '#475569', 'line-width': 5, 'line-opacity': 0.4 }
        });
      }
      
      if (!map.getSource('live-route')) {
        map.addSource('live-route', {
          type: 'geojson',
          data: { type: 'Feature', geometry: { type: 'LineString', coordinates: [] } }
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
      }
      
      if (!map.getSource('traveled-path')) {
        map.addSource('traveled-path', {
          type: 'geojson',
          data: { type: 'Feature', geometry: { type: 'LineString', coordinates: [] } }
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
      }
    }
    
    // Center on location
    function centerOnLocation() {
      if (currentLocation) {
        if (isNavigationMode) {
          // Snap the velocity system to current location
          camLng = currentLocation.longitude;
          camLat = currentLocation.latitude;
          camBearing = currentHeading;
          targetLng = camLng;
          targetLat = camLat;
          targetBearing = camBearing;
          map.jumpTo({
            center: [camLng, camLat],
            bearing: camBearing,
            pitch: 65,
            zoom: 17
          });
        } else {
          map.flyTo({
            center: [currentLocation.longitude, currentLocation.latitude],
            zoom: 15,
            duration: 800
          });
        }
      }
    }
    
    // Message handler
    window.handleMessage = function(msg) {
      try {
        switch(msg.type) {
          case 'UPDATE_LOCATION':
            updateLocation(msg.payload);
            break;
          case 'UPDATE_ROUTE':
            updateRoute(msg.payload);
            break;
          case 'UPDATE_LIVE_ROUTE':
            updateLiveRoute(msg.payload);
            break;
          case 'UPDATE_MARKERS':
            updateMarkers(msg.payload);
            break;
          case 'UPDATE_TRAVELED_PATH':
            updateTraveledPath(msg.payload);
            break;
          case 'SET_NAVIGATION_MODE':
            setNavigationMode(msg.payload);
            break;
          case 'CENTER_ON_LOCATION':
            centerOnLocation();
            break;
        }
      } catch(e) {
        console.error('Message error:', e);
      }
    };
    
    // Listen for messages
    window.addEventListener('message', (e) => {
      try {
        const msg = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
        window.handleMessage(msg);
      } catch(e) {}
    });
  </script>
</body>
</html>
    `;

    const onWebViewMessage = useCallback((event: any) => {
      try {
        const data = JSON.parse(event.nativeEvent?.data || event.data);
        if (data.type === 'MAP_READY') {
          onMapReady?.();
        }
      } catch (e) {}
    }, [onMapReady]);

    useEffect(() => {
      if (Platform.OS === 'web') {
        const handleMessage = (event: MessageEvent) => {
          onWebViewMessage({ data: event.data });
        };
        window.addEventListener('message', handleMessage);
        return () => window.removeEventListener('message', handleMessage);
      }
    }, [onWebViewMessage]);

    if (Platform.OS === 'web') {
      return (
        <View style={[styles.container, style]}>
          <iframe
            ref={iframeRef}
            srcDoc={getMapHtml()}
            style={{ width: '100%', height: '100%', border: 'none' }}
            title="Navigation Map"
          />
        </View>
      );
    }

    const { WebView } = require('react-native-webview');
    return (
      <WebView
        ref={webViewRef}
        source={{ html: getMapHtml() }}
        style={[styles.container, style]}
        scrollEnabled={false}
        javaScriptEnabled={true}
        onMessage={onWebViewMessage}
        originWhitelist={['*']}
        cacheEnabled={true}
        cacheMode="LOAD_CACHE_ELSE_NETWORK"
      />
    );
  }
);

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0f172a',
  },
});
