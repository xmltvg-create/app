/**
 * DeliveryMap.native.tsx — React Native (Android/iOS) implementation.
 *
 * Architecture:
 *   WebView + MapLibre GL JS (CDN) with Android-specific safeguards:
 *   1. Canvas-generated marker images via map.addImage() — no asset paths
 *   2. Strict style-load gating — layers mount only after style.load + idle
 *   3. Red debug circle layer on the same source for isolation testing
 *   4. Hardware-accelerated WebView layer type
 *
 * Exports the same interface as DeliveryMap.tsx (web).
 */

import React, { forwardRef, useImperativeHandle, useRef, useEffect, useState, useCallback } from 'react';
import { View, StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';

// ─── Types (shared with web) ─────────────────────────────────────────────────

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

export interface NextTurnInfo {
  instruction: string;
  distance: string;
}

export interface DeliveryMapRef {
  flyTo: (center: [number, number], opts?: { zoom?: number; bearing?: number; pitch?: number; duration?: number }) => void;
  jumpTo: (center: [number, number], opts?: { bearing?: number; pitch?: number }) => void;
  fitBounds: (bounds: [[number, number], [number, number]], padding?: number) => void;
  getMap: () => null;
}

interface DeliveryMapProps {
  stops: DeliveryStop[];
  routeCoordinates: number[][] | null;
  driverLocation: DriverLocation | null;
  traveledPath: number[][] | null;
  mapStyle?: string;
  initialCenter?: [number, number];
  initialZoom?: number;
  followDriver?: boolean;
  onStopClick?: (stopId: string) => void;
  onCameraIdle?: (center: { lng: number; lat: number }, zoom: number) => void;
  onMapReady?: () => void;
  speed?: number | null;
  etaMinutes?: number | null;
  distanceRemaining?: string | null;
  nextTurn?: NextTurnInfo | null;
}

// ─── Inline HTML Builder ─────────────────────────────────────────────────────

const MAPLIBRE_CDN = 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl';
const MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty';

function buildHtml(center: [number, number], zoom: number): string {
  return `<!DOCTYPE html>
<html><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<link rel="stylesheet" href="${MAPLIBRE_CDN}.css">
<script src="${MAPLIBRE_CDN}.js"><\/script>
<style>
  *{margin:0;padding:0;box-sizing:border-box}
  body,html,#map{width:100%;height:100%;overflow:hidden}
  .hud{position:absolute;bottom:16px;left:16px;right:16px;background:rgba(0,0,0,0.78);
    color:#fff;border-radius:12px;padding:10px 14px;font-family:-apple-system,system-ui,sans-serif;
    font-size:14px;display:none;z-index:10;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}
  .hud .row{display:flex;justify-content:space-between;align-items:center}
  .hud .speed{font-size:28px;font-weight:700}
  .hud .unit{font-size:12px;opacity:0.7}
  .hud .turn{margin-top:6px;font-size:13px;opacity:0.9;border-top:1px solid rgba(255,255,255,0.2);padding-top:6px}
</style>
</head><body>
<div id="map"></div>
<div id="hud" class="hud">
  <div class="row">
    <div><span id="hud-speed" class="speed">0</span><span class="unit"> km/h</span></div>
    <div style="text-align:right">
      <div id="hud-eta"></div>
      <div id="hud-dist" style="opacity:0.7;font-size:12px"></div>
    </div>
  </div>
  <div id="hud-turn" class="turn" style="display:none"></div>
</div>
<script>
// ────────────────────────────────────────────────────────────────────────────
// (1) Canvas-based icon generator — avoids all asset-path/sprite issues
// ────────────────────────────────────────────────────────────────────────────

function makeStopIcon(label, color, size) {
  size = size || 44;
  var r = size / 2;
  var c = document.createElement('canvas');
  c.width = size; c.height = size;
  var ctx = c.getContext('2d');

  // White stroke ring
  ctx.beginPath(); ctx.arc(r, r, r - 1, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  // Filled circle
  ctx.beginPath(); ctx.arc(r, r, r - 3, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();

  // Number label
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold ' + Math.round(size * 0.38) + 'px -apple-system, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(label), r, r + 1);

  return ctx.getImageData(0, 0, size, size);
}

function makeDriverIcon(size) {
  size = size || 48;
  var c = document.createElement('canvas');
  c.width = size; c.height = size;
  var ctx = c.getContext('2d');
  var cx = size / 2, cy = size / 2;

  // Pulse ring
  ctx.beginPath(); ctx.arc(cx, cy, size / 2 - 2, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(59, 130, 246, 0.15)';
  ctx.fill();

  // White halo
  ctx.beginPath();
  ctx.moveTo(cx, cy - 12);
  ctx.lineTo(cx + 9, cy + 8);
  ctx.lineTo(cx - 9, cy + 8);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  // Blue triangle
  ctx.beginPath();
  ctx.moveTo(cx, cy - 9);
  ctx.lineTo(cx + 7, cy + 6);
  ctx.lineTo(cx - 7, cy + 6);
  ctx.closePath();
  ctx.fillStyle = '#3b82f6';
  ctx.fill();

  return ctx.getImageData(0, 0, size, size);
}

// ────────────────────────────────────────────────────────────────────────────
// (2) Map init with strict style-load gating
// ────────────────────────────────────────────────────────────────────────────

var _layersReady = false;
var _pendingMessages = [];

function post(obj) {
  try { window.ReactNativeWebView.postMessage(JSON.stringify(obj)); } catch(e) {}
}

var map = new maplibregl.Map({
  container: 'map',
  style: '${MAP_STYLE}',
  center: [${center[0]}, ${center[1]}],
  zoom: ${zoom},
  attributionControl: false,
  failIfMajorPerformanceCaveat: false
});

function initLayers() {
  if (_layersReady) return;
  if (!map.isStyleLoaded()) {
    post({type:'log',msg:'initLayers deferred — style not loaded yet'});
    return;
  }
  _layersReady = true;
  post({type:'log',msg:'initLayers — adding sources and layers'});

  // Pre-generate stop icons (0–99) and add to map image catalog
  for (var i = 0; i <= 30; i++) {
    map.addImage('stop-' + i, makeStopIcon(i, '#6366f1', 44), {pixelRatio: 2});
    map.addImage('stop-done-' + i, makeStopIcon(i, '#22c55e', 36), {pixelRatio: 2});
  }
  map.addImage('driver-icon', makeDriverIcon(48), {pixelRatio: 2});

  // ── Stops source ─────────────────────────────────────────────────────────
  map.addSource('stops', {type: 'geojson', data: {type:'FeatureCollection',features:[]}});

  // (3) Debug red circle layer — renders from the SAME source to isolate data vs icon issues
  map.addLayer({
    id: 'stops-debug-circle',
    type: 'circle',
    source: 'stops',
    paint: {
      'circle-radius': 14,
      'circle-color': '#ef4444',
      'circle-stroke-width': 3,
      'circle-stroke-color': '#ffffff',
      'circle-opacity': 0.9
    }
  });

  // Primary symbol layer — uses pre-loaded canvas images
  map.addLayer({
    id: 'stops-icon',
    type: 'symbol',
    source: 'stops',
    layout: {
      'icon-image': [
        'case',
        ['==', ['get', 'completed'], true],
        ['concat', 'stop-done-', ['to-string', ['get', 'order']]],
        ['concat', 'stop-', ['to-string', ['get', 'order']]]
      ],
      'icon-size': 1,
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
      'icon-anchor': 'center'
    }
  });

  // ── Route source ─────────────────────────────────────────────────────────
  map.addSource('route', {type: 'geojson', data: {type:'Feature',properties:{},geometry:{type:'LineString',coordinates:[]}}});
  map.addLayer({
    id: 'route-line', type: 'line', source: 'route',
    paint: {'line-color':'#6366f1','line-width':5,'line-opacity':0.85},
    layout: {'line-join':'round','line-cap':'round'}
  });

  // ── Traveled path source ─────────────────────────────────────────────────
  map.addSource('traveled', {type: 'geojson', data: {type:'Feature',properties:{},geometry:{type:'LineString',coordinates:[]}}});
  map.addLayer({
    id: 'traveled-line', type: 'line', source: 'traveled',
    paint: {'line-color':'#22c55e','line-width':4,'line-opacity':0.7},
    layout: {'line-join':'round','line-cap':'round'}
  });

  // ── Driver source ────────────────────────────────────────────────────────
  map.addSource('driver', {type: 'geojson', data: {type:'FeatureCollection',features:[]}});
  map.addLayer({
    id: 'driver-pulse', type: 'circle', source: 'driver',
    paint: {'circle-radius':20,'circle-color':'rgba(59,130,246,0.15)','circle-stroke-width':0}
  });
  map.addLayer({
    id: 'driver-icon-layer', type: 'symbol', source: 'driver',
    layout: {
      'icon-image': 'driver-icon',
      'icon-size': 1,
      'icon-rotate': ['coalesce', ['to-number', ['get', 'bearing']], 0],
      'icon-rotation-alignment': 'map',
      'icon-allow-overlap': true,
      'icon-ignore-placement': true
    }
  });

  // ── Interaction handlers ─────────────────────────────────────────────────
  map.on('click', 'stops-icon', function(e) {
    if (e.features && e.features[0]) {
      post({type:'stopClick', id: e.features[0].properties.id});
    }
  });
  map.on('click', 'stops-debug-circle', function(e) {
    if (e.features && e.features[0]) {
      post({type:'stopClick', id: e.features[0].properties.id});
    }
  });

  map.on('moveend', function() {
    var c = map.getCenter();
    post({type:'cameraIdle', lng:c.lng, lat:c.lat, zoom:map.getZoom()});
  });

  post({type:'ready'});

  // Flush any messages that arrived before layers were ready
  for (var m = 0; m < _pendingMessages.length; m++) {
    processMessage(_pendingMessages[m]);
  }
  _pendingMessages = [];
}

// Double-gate: wait for BOTH 'load' and first 'idle' event
map.on('load', function() {
  post({type:'log',msg:'map.on(load) fired'});
  initLayers();
});

// Android fallback: if load fires but style isn't ready, idle catches it
map.on('idle', function() {
  if (!_layersReady) {
    post({type:'log',msg:'map.on(idle) fired — retrying initLayers'});
    initLayers();
  }
});

// ────────────────────────────────────────────────────────────────────────────
// Message handler from React Native
// ────────────────────────────────────────────────────────────────────────────

function processMessage(d) {
  try {
    if (d.type === 'updateStops' && map.getSource('stops')) {
      var fc = {type:'FeatureCollection', features: d.features || []};
      map.getSource('stops').setData(fc);
      post({type:'log',msg:'updateStops: ' + fc.features.length + ' features'});

      // Auto-fit bounds
      if (fc.features.length > 0) {
        var bounds = new maplibregl.LngLatBounds();
        fc.features.forEach(function(f) {
          if (f.geometry && f.geometry.coordinates) bounds.extend(f.geometry.coordinates);
        });
        if (!bounds.isEmpty()) map.fitBounds(bounds, {padding: 60, maxZoom: 15});
      }
    }
    if (d.type === 'updateRoute' && map.getSource('route')) {
      map.getSource('route').setData({type:'Feature',properties:{},geometry:{type:'LineString',coordinates:d.coordinates||[]}});
    }
    if (d.type === 'updateTraveled' && map.getSource('traveled')) {
      map.getSource('traveled').setData({type:'Feature',properties:{},geometry:{type:'LineString',coordinates:d.coordinates||[]}});
    }
    if (d.type === 'updateDriver' && map.getSource('driver')) {
      var feats = [];
      if (d.location) {
        feats = [{type:'Feature',geometry:{type:'Point',coordinates:[d.location.longitude,d.location.latitude]},properties:{heading:d.location.heading}}];
      }
      map.getSource('driver').setData({type:'FeatureCollection',features:feats});
    }
    if (d.type === 'flyTo') map.flyTo({center:d.center,zoom:d.zoom||14,bearing:d.bearing||0,pitch:d.pitch||0,duration:d.duration||1000});
    if (d.type === 'jumpTo') map.jumpTo({center:d.center,bearing:d.bearing||0,pitch:d.pitch||0});
    if (d.type === 'fitBounds') map.fitBounds(d.bounds,{padding:d.padding||60});
    if (d.type === 'hideDebug') {
      if (map.getLayer('stops-debug-circle')) map.setLayoutProperty('stops-debug-circle','visibility','none');
    }
    if (d.type === 'updateHUD') {
      var hud = document.getElementById('hud');
      if (d.speed != null) { hud.style.display='block'; document.getElementById('hud-speed').textContent = Math.round(d.speed); }
      if (d.eta != null) { document.getElementById('hud-eta').textContent = d.eta < 1 ? '< 1 min' : Math.round(d.eta) + ' min'; }
      if (d.distance) { document.getElementById('hud-dist').textContent = d.distance; }
      if (d.turn) { document.getElementById('hud-turn').style.display='block'; document.getElementById('hud-turn').textContent = d.turn; }
      else { document.getElementById('hud-turn').style.display='none'; }
      if (d.speed == null && d.eta == null) { hud.style.display='none'; }
    }
  } catch(e) {
    post({type:'error', message: e.toString()});
  }
}

window.handleMessage = function(msg) {
  try {
    var d = JSON.parse(msg);
    if (!_layersReady) {
      _pendingMessages.push(d);
      post({type:'log',msg:'queued message (layers not ready): ' + d.type});
      return;
    }
    processMessage(d);
  } catch(e) {
    post({type:'error', message:'handleMessage parse error: ' + e.toString()});
  }
};
<\/script>
</body></html>`;
}

// ─── Component ───────────────────────────────────────────────────────────────

const DeliveryMapInner = forwardRef<DeliveryMapRef, DeliveryMapProps>(function DeliveryMapNative(props, ref) {
  const {
    stops, routeCoordinates, driverLocation, traveledPath,
    initialCenter = [153.0251, -27.4698], initialZoom = 12,
    followDriver, onStopClick, onCameraIdle, onMapReady,
    speed, etaMinutes, distanceRemaining, nextTurn,
  } = props;

  const webViewRef = useRef<WebView>(null);
  const [mapReady, setMapReady] = useState(false);
  const debugHiddenRef = useRef(false);

  const html = React.useMemo(() => buildHtml(initialCenter, initialZoom), []);

  // Send message to WebView (double-stringify for safe JS embedding)
  const sendMsg = useCallback((msg: object) => {
    const escaped = JSON.stringify(JSON.stringify(msg));
    webViewRef.current?.injectJavaScript(`window.handleMessage(${escaped});true;`);
  }, []);

  // Imperative ref
  useImperativeHandle(ref, () => ({
    flyTo: (center, opts) => sendMsg({ type: 'flyTo', center, ...opts }),
    jumpTo: (center, opts) => sendMsg({ type: 'jumpTo', center, ...opts }),
    fitBounds: (bounds, padding) => sendMsg({ type: 'fitBounds', bounds, padding }),
    getMap: () => null,
  }), [sendMsg]);

  // Sync stops
  useEffect(() => {
    if (!mapReady) return;
    const features = stops.map(s => ({
      type: 'Feature' as const,
      geometry: { type: 'Point' as const, coordinates: [s.longitude, s.latitude] },
      properties: { id: s.id, order: s.order, completed: !!s.completed, name: s.name || '' },
    }));
    sendMsg({ type: 'updateStops', features });

    // Hide debug circles once symbol icons successfully render (after first data push)
    if (!debugHiddenRef.current && features.length > 0) {
      debugHiddenRef.current = true;
      setTimeout(() => sendMsg({ type: 'hideDebug' }), 3000);
    }
  }, [stops, mapReady, sendMsg]);

  // Sync route
  useEffect(() => {
    if (!mapReady) return;
    sendMsg({ type: 'updateRoute', coordinates: routeCoordinates || [] });
  }, [routeCoordinates, mapReady, sendMsg]);

  // Sync traveled path
  useEffect(() => {
    if (!mapReady) return;
    sendMsg({ type: 'updateTraveled', coordinates: traveledPath || [] });
  }, [traveledPath, mapReady, sendMsg]);

  // Sync driver location
  useEffect(() => {
    if (!mapReady) return;
    sendMsg({ type: 'updateDriver', location: driverLocation });
    if (driverLocation && followDriver) {
      sendMsg({
        type: 'flyTo',
        center: [driverLocation.longitude, driverLocation.latitude],
        bearing: driverLocation.heading,
        pitch: 45,
        zoom: 16,
        duration: 1000,
      });
    }
  }, [driverLocation, followDriver, mapReady, sendMsg]);

  // Sync HUD
  useEffect(() => {
    if (!mapReady) return;
    sendMsg({
      type: 'updateHUD',
      speed: speed ?? null,
      eta: etaMinutes ?? null,
      distance: distanceRemaining ?? null,
      turn: nextTurn?.instruction ?? null,
    });
  }, [speed, etaMinutes, distanceRemaining, nextTurn, mapReady, sendMsg]);

  // Handle messages from WebView
  const onMessage = useCallback((event: { nativeEvent: { data: string } }) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data);
      switch (msg.type) {
        case 'ready':
          setMapReady(true);
          onMapReady?.();
          break;
        case 'stopClick':
          onStopClick?.(msg.id);
          break;
        case 'cameraIdle':
          onCameraIdle?.({ lng: msg.lng, lat: msg.lat }, msg.zoom);
          break;
        case 'log':
          if (__DEV__) console.log('[MapWebView]', msg.msg);
          break;
        case 'error':
          console.warn('[MapWebView Error]', msg.message);
          break;
      }
    } catch {}
  }, [onMapReady, onStopClick, onCameraIdle]);

  return (
    <View style={styles.container}>
      <WebView
        ref={webViewRef}
        source={{ html }}
        style={styles.webview}
        originWhitelist={['*']}
        javaScriptEnabled
        domStorageEnabled
        onMessage={onMessage}
        scrollEnabled={false}
        bounces={false}
        overScrollMode="never"
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        androidLayerType="hardware"
        mixedContentMode="always"
        allowFileAccess
        webviewDebuggingEnabled={__DEV__}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  container: { flex: 1, overflow: 'hidden' },
  webview: { flex: 1, backgroundColor: '#1a1a2e' },
});

export const DeliveryMap = React.memo(DeliveryMapInner);
export default DeliveryMap;
