/**
 * DeliveryMap.native.tsx — React Native (Android/iOS) implementation.
 * Uses WebView + MapLibre GL JS (CDN) to render the map on native platforms.
 * Exports the same interface as DeliveryMap.tsx (web) for seamless platform switching.
 */

import React, { forwardRef, useImperativeHandle, useRef, useEffect, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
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

// ─── Inline HTML ─────────────────────────────────────────────────────────────

const MAPLIBRE_CDN = 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl';
const MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty';

function buildHtml(center: [number, number], zoom: number): string {
  return `<!DOCTYPE html>
<html><head>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<link rel="stylesheet" href="${MAPLIBRE_CDN}.css">
<script src="${MAPLIBRE_CDN}.js"><\/script>
<style>
  *{margin:0;padding:0}
  body,html,#map{width:100%;height:100%;overflow:hidden}
  .hud{position:absolute;bottom:16px;left:16px;right:16px;background:rgba(0,0,0,0.75);
    color:#fff;border-radius:12px;padding:10px 14px;font-family:-apple-system,sans-serif;
    font-size:14px;display:none;z-index:10;backdrop-filter:blur(8px)}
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
var map = new maplibregl.Map({
  container:'map', style:'${MAP_STYLE}',
  center:[${center[0]},${center[1]}], zoom:${zoom},
  attributionControl:false
});
var stopsData = {type:'FeatureCollection',features:[]};
var routeData = {type:'Feature',geometry:{type:'LineString',coordinates:[]}};
var traveledData = {type:'Feature',geometry:{type:'LineString',coordinates:[]}};
var driverData = {type:'FeatureCollection',features:[]};

map.on('load', function(){
  // Stops
  map.addSource('stops',{type:'geojson',data:stopsData});
  map.addLayer({id:'stops-circle',type:'circle',source:'stops',
    paint:{'circle-radius':10,'circle-color':['case',['==',['get','completed'],true],'#22c55e','#6366f1'],
      'circle-stroke-width':2,'circle-stroke-color':'#fff'}});
  map.addLayer({id:'stops-label',type:'symbol',source:'stops',
    layout:{'text-field':['to-string',['get','order']],'text-size':11,'text-allow-overlap':true,'text-ignore-placement':true},
    paint:{'text-color':'#fff'}});

  // Route
  map.addSource('route',{type:'geojson',data:routeData});
  map.addLayer({id:'route-line',type:'line',source:'route',
    paint:{'line-color':'#6366f1','line-width':5,'line-opacity':0.85},
    layout:{'line-join':'round','line-cap':'round'}});

  // Traveled
  map.addSource('traveled',{type:'geojson',data:traveledData});
  map.addLayer({id:'traveled-line',type:'line',source:'traveled',
    paint:{'line-color':'#22c55e','line-width':4,'line-opacity':0.7},
    layout:{'line-join':'round','line-cap':'round'}});

  // Driver marker
  map.addSource('driver',{type:'geojson',data:driverData});
  map.addLayer({id:'driver-marker',type:'circle',source:'driver',
    paint:{'circle-radius':8,'circle-color':'#3b82f6','circle-stroke-width':3,'circle-stroke-color':'#fff'}});
  map.addLayer({id:'driver-pulse',type:'circle',source:'driver',
    paint:{'circle-radius':16,'circle-color':'#3b82f6','circle-opacity':0.25}});

  // Click handler
  map.on('click','stops-circle',function(e){
    if(e.features&&e.features[0]){
      window.ReactNativeWebView.postMessage(JSON.stringify({type:'stopClick',id:e.features[0].properties.id}));
    }
  });

  map.on('moveend',function(){
    var c=map.getCenter();
    window.ReactNativeWebView.postMessage(JSON.stringify({type:'cameraIdle',lng:c.lng,lat:c.lat,zoom:map.getZoom()}));
  });

  window.ReactNativeWebView.postMessage(JSON.stringify({type:'ready'}));
});

// Message handler from React Native
window.handleMessage = function(msg){
  try{
    var d = JSON.parse(msg);
    if(d.type==='updateStops'&&map.getSource('stops')){
      map.getSource('stops').setData({type:'FeatureCollection',features:d.features||[]});
      // Auto-fit to stops bounds if we have features
      if(d.features&&d.features.length>0){
        var bounds = new maplibregl.LngLatBounds();
        d.features.forEach(function(f){
          if(f.geometry&&f.geometry.coordinates){bounds.extend(f.geometry.coordinates);}
        });
        if(!bounds.isEmpty()){map.fitBounds(bounds,{padding:60,maxZoom:15});}
      }
    }
    if(d.type==='updateRoute'&&map.getSource('route')){
      map.getSource('route').setData({type:'Feature',properties:{},geometry:{type:'LineString',coordinates:d.coordinates||[]}});
    }
    if(d.type==='updateTraveled'&&map.getSource('traveled')){
      map.getSource('traveled').setData({type:'Feature',properties:{},geometry:{type:'LineString',coordinates:d.coordinates||[]}});
    }
    if(d.type==='updateDriver'&&map.getSource('driver')){
      var feats=[];
      if(d.location){feats=[{type:'Feature',geometry:{type:'Point',coordinates:[d.location.longitude,d.location.latitude]},properties:{heading:d.location.heading}}];}
      map.getSource('driver').setData({type:'FeatureCollection',features:feats});
    }
    if(d.type==='flyTo'){map.flyTo({center:d.center,zoom:d.zoom||14,bearing:d.bearing||0,pitch:d.pitch||0,duration:d.duration||1000});}
    if(d.type==='jumpTo'){map.jumpTo({center:d.center,bearing:d.bearing||0,pitch:d.pitch||0});}
    if(d.type==='fitBounds'){map.fitBounds(d.bounds,{padding:d.padding||60});}
    if(d.type==='updateHUD'){
      var hud=document.getElementById('hud');
      if(d.speed!=null){hud.style.display='block';document.getElementById('hud-speed').textContent=Math.round(d.speed);}
      if(d.eta!=null){document.getElementById('hud-eta').textContent=d.eta<1?'< 1 min':Math.round(d.eta)+' min';}
      if(d.distance){document.getElementById('hud-dist').textContent=d.distance;}
      if(d.turn){document.getElementById('hud-turn').style.display='block';document.getElementById('hud-turn').textContent=d.turn;}
      else{document.getElementById('hud-turn').style.display='none';}
      if(d.speed==null&&d.eta==null){hud.style.display='none';}
    }
  }catch(e){
    window.ReactNativeWebView.postMessage(JSON.stringify({type:'error',message:e.toString()}));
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

  const html = React.useMemo(() => buildHtml(initialCenter, initialZoom), []);

  // Send message to WebView (double-stringify for safe JS embedding)
  const sendMsg = (msg: object) => {
    const escaped = JSON.stringify(JSON.stringify(msg));
    webViewRef.current?.injectJavaScript(`window.handleMessage(${escaped});true;`);
  };

  // Imperative ref
  useImperativeHandle(ref, () => ({
    flyTo: (center, opts) => sendMsg({ type: 'flyTo', center, ...opts }),
    jumpTo: (center, opts) => sendMsg({ type: 'jumpTo', center, ...opts }),
    fitBounds: (bounds, padding) => sendMsg({ type: 'fitBounds', bounds, padding }),
    getMap: () => null,
  }), []);

  // Sync stops
  useEffect(() => {
    if (!mapReady) return;
    const features = stops.map(s => ({
      type: 'Feature' as const,
      geometry: { type: 'Point' as const, coordinates: [s.longitude, s.latitude] },
      properties: { id: s.id, order: s.order, completed: !!s.completed, name: s.name || '' },
    }));
    sendMsg({ type: 'updateStops', features });
  }, [stops, mapReady]);

  // Sync route
  useEffect(() => {
    if (!mapReady) return;
    sendMsg({ type: 'updateRoute', coordinates: routeCoordinates || [] });
  }, [routeCoordinates, mapReady]);

  // Sync traveled path
  useEffect(() => {
    if (!mapReady) return;
    sendMsg({ type: 'updateTraveled', coordinates: traveledPath || [] });
  }, [traveledPath, mapReady]);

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
  }, [driverLocation, followDriver, mapReady]);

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
  }, [speed, etaMinutes, distanceRemaining, nextTurn, mapReady]);

  // Handle messages from WebView
  const onMessage = React.useCallback((event: { nativeEvent: { data: string } }) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data);
      if (msg.type === 'ready') {
        setMapReady(true);
        onMapReady?.();
      } else if (msg.type === 'stopClick') {
        onStopClick?.(msg.id);
      } else if (msg.type === 'cameraIdle') {
        onCameraIdle?.({ lng: msg.lng, lat: msg.lat }, msg.zoom);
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
