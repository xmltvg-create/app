import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  ScrollView,
  Dimensions,
  RefreshControl,
  Animated,
  Platform,
  Pressable,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as Speech from 'expo-speech';
import { useAuth } from '../../src/context/AuthContext';
import { useStopsStore, Stop } from '../../src/store/stopsStore';
import { MapViewComponent } from '../../src/components/MapView';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const SIDEBAR_WIDTH = Math.min(320, SCREEN_WIDTH * 0.85);
const COLLAPSED_WIDTH = 56;
const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL || '';

type ViewMode = 'planning' | 'navigating';

interface NavigationLeg {
  from_stop: Stop | null;
  to_stop: Stop | null;
  distance: number;
  duration: number;
  summary: string;
  steps: any[];
}

interface NavigationData {
  total_distance: number;
  total_duration: number;
  geometry: any;
  legs: NavigationLeg[];
  stops: Stop[];
}

interface LiveRoute {
  distance: number;
  duration: number;
  geometry: any;
  steps: any[];
}

export default function RouteScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { stops, loading, fetchStops, optimizeRoute, optimizing, completeStop } = useStopsStore();
  const [mapboxToken, setMapboxToken] = useState('');
  const [routeGeometry, setRouteGeometry] = useState<any>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [routeStats, setRouteStats] = useState<{ distance: number; duration: number } | null>(null);
  const [sidebarExpanded, setSidebarExpanded] = useState(true);
  
  // View mode
  const [viewMode, setViewMode] = useState<ViewMode>('planning');
  
  // Navigation state
  const [navigationData, setNavigationData] = useState<NavigationData | null>(null);
  const [currentLegIndex, setCurrentLegIndex] = useState(0);
  const [currentLocation, setCurrentLocation] = useState<{ latitude: number; longitude: number; heading?: number } | null>(null);
  const [liveRoute, setLiveRoute] = useState<LiveRoute | null>(null);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [isNavigating, setIsNavigating] = useState(false);
  const [currentSpeed, setCurrentSpeed] = useState(0);
  const locationSubscription = useRef<Location.LocationSubscription | null>(null);
  const lastSpokenInstruction = useRef<string>('');
  
  // Animation values
  const sidebarAnim = useRef(new Animated.Value(1)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (user) {
      fetchStops();
      fetchMapboxToken();
      requestLocationPermission();
    }
    
    return () => {
      if (locationSubscription.current) {
        try {
          locationSubscription.current.remove();
        } catch (e) {
          console.log('Location cleanup:', e);
        }
      }
      Speech.stop();
    };
  }, [user]);

  useEffect(() => {
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 300,
      useNativeDriver: true,
    }).start();
  }, []);

  const requestLocationPermission = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status === 'granted') {
        const location = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        });
        setCurrentLocation({
          latitude: location.coords.latitude,
          longitude: location.coords.longitude,
          heading: location.coords.heading || 0,
        });
      }
    } catch (error) {
      console.error('Location error:', error);
    }
  };

  const toggleSidebar = () => {
    const toValue = sidebarExpanded ? 0 : 1;
    Animated.spring(sidebarAnim, {
      toValue,
      friction: 8,
      tension: 65,
      useNativeDriver: false,
    }).start();
    setSidebarExpanded(!sidebarExpanded);
  };

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchStops();
    if (stops.length >= 2) {
      await fetchRouteDirections();
    }
    setRefreshing(false);
  }, [fetchStops, stops.length]);

  const fetchMapboxToken = async () => {
    try {
      const response = await fetch(`${BACKEND_URL}/api/mapbox-token`);
      const data = await response.json();
      setMapboxToken(data.token);
    } catch (error) {
      console.error('Failed to fetch Mapbox token:', error);
    }
  };

  const fetchRouteDirections = async () => {
    if (stops.length < 2) return;
    
    try {
      const coordinates = stops
        .map((stop) => `${stop.longitude},${stop.latitude}`)
        .join(';');
      
      const response = await fetch(`${BACKEND_URL}/api/directions?coordinates=${coordinates}`);
      const data = await response.json();
      
      if (data.geometry) {
        setRouteGeometry(data.geometry);
        setRouteStats({
          distance: data.distance,
          duration: data.duration,
        });
      }
    } catch (error) {
      console.error('Failed to fetch directions:', error);
    }
  };

  const getAuthHeaders = async () => {
    const token = await AsyncStorage.getItem('session_token');
    return token ? { 'Authorization': `Bearer ${token}` } : {};
  };

  const fetchNavigationData = async () => {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${BACKEND_URL}/api/navigation`, { headers });
      
      if (response.ok) {
        const data = await response.json();
        if (!data.error) {
          setNavigationData(data);
        }
      }
    } catch (error) {
      console.error('Navigation fetch error:', error);
    }
  };

  useEffect(() => {
    if (stops.length >= 2) {
      fetchRouteDirections();
    } else {
      setRouteGeometry(null);
      setRouteStats(null);
    }
  }, [stops]);

  const handleOptimize = async () => {
    if (stops.length < 2) {
      Alert.alert('Not enough stops', 'Add at least 2 stops to optimize your route.');
      return;
    }
    
    const result = await optimizeRoute();
    if (result) {
      Alert.alert(
        '✨ Route Optimized!',
        `${result.reasoning}\n\nTotal distance: ${result.total_distance_km} km`,
        [{ text: 'Great!', style: 'default' }]
      );
      fetchRouteDirections();
    }
  };

  // Navigation functions
  const startNavigation = async () => {
    if (stops.length < 2) {
      Alert.alert('Not enough stops', 'Add at least 2 stops to start navigation.');
      return;
    }
    
    await fetchNavigationData();
    setViewMode('navigating');
    setSidebarExpanded(false);
    
    Animated.spring(sidebarAnim, {
      toValue: 0,
      friction: 8,
      tension: 65,
      useNativeDriver: false,
    }).start();
    
    startLiveTracking();
  };

  const stopNavigation = () => {
    stopLiveTracking();
    setViewMode('planning');
    setIsNavigating(false);
    setSidebarExpanded(true);
    
    Animated.spring(sidebarAnim, {
      toValue: 1,
      friction: 8,
      tension: 65,
      useNativeDriver: false,
    }).start();
  };

  const startLiveTracking = async () => {
    try {
      setIsNavigating(true);
      
      locationSubscription.current = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.BestForNavigation,
          timeInterval: 1500,
          distanceInterval: 5,
        },
        (location) => {
          const newLocation = {
            latitude: location.coords.latitude,
            longitude: location.coords.longitude,
            heading: location.coords.heading || 0,
          };
          setCurrentLocation(newLocation);
          setCurrentSpeed(Math.round((location.coords.speed || 0) * 3.6));
          updateLiveRoute(newLocation);
        }
      );
      
      speakInstruction('Navigation started. Follow the route to your first stop.');
    } catch (error) {
      console.error('Live tracking error:', error);
      Alert.alert('Error', 'Failed to start live navigation');
    }
  };

  const stopLiveTracking = () => {
    setIsNavigating(false);
    if (locationSubscription.current) {
      try {
        locationSubscription.current.remove();
      } catch (e) {
        console.log('Cleanup:', e);
      }
      locationSubscription.current = null;
    }
    Speech.stop();
  };

  const updateLiveRoute = async (location: { latitude: number; longitude: number }) => {
    if (!navigationData || !mapboxToken) return;
    
    const currentLeg = navigationData.legs[currentLegIndex];
    if (!currentLeg?.to_stop) return;
    
    try {
      const coordinates = `${location.longitude},${location.latitude};${currentLeg.to_stop.longitude},${currentLeg.to_stop.latitude}`;
      
      const response = await fetch(`${BACKEND_URL}/api/directions?coordinates=${coordinates}`);
      if (response.ok) {
        const data = await response.json();
        setLiveRoute(data);
        
        if (data.steps && data.steps.length > 0 && voiceEnabled) {
          const nextStep = data.steps[0];
          const instruction = nextStep.voice_instruction || nextStep.instruction;
          
          if (instruction && instruction !== lastSpokenInstruction.current) {
            const distance = nextStep.distance;
            
            if (distance < 50) {
              speakInstruction(instruction);
              lastSpokenInstruction.current = instruction;
            } else if (distance < 150 && distance > 100) {
              speakInstruction(`In ${Math.round(distance)} meters, ${instruction}`);
              lastSpokenInstruction.current = instruction;
            }
          }
        }
        
        const distanceToStop = calculateDistance(
          location.latitude,
          location.longitude,
          currentLeg.to_stop.latitude,
          currentLeg.to_stop.longitude
        );
        
        if (distanceToStop < 50) {
          handleArrivalAtStop();
        }
      }
    } catch (error) {
      console.error('Live route error:', error);
    }
  };

  const calculateDistance = (lat1: number, lon1: number, lat2: number, lon2: number) => {
    const R = 6371000;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
              Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
              Math.sin(dLon/2) * Math.sin(dLon/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    return R * c;
  };

  const handleArrivalAtStop = () => {
    const currentLeg = navigationData?.legs[currentLegIndex];
    if (!currentLeg?.to_stop) return;
    speakInstruction(`You have arrived at ${currentLeg.to_stop.name || 'your destination'}`);
  };

  const handleMarkDelivered = async () => {
    const currentLeg = navigationData?.legs[currentLegIndex];
    if (!currentLeg?.to_stop) return;
    
    await completeStop(currentLeg.to_stop.id);
    speakInstruction('Stop marked as delivered');
    
    if (currentLegIndex < (navigationData?.legs.length || 0) - 1) {
      setCurrentLegIndex(currentLegIndex + 1);
      await fetchNavigationData();
      
      setTimeout(() => {
        const nextLeg = navigationData?.legs[currentLegIndex + 1];
        if (nextLeg?.to_stop) {
          speakInstruction(`Next stop: ${nextLeg.to_stop.name || nextLeg.to_stop.address}`);
        }
      }, 1500);
    } else {
      speakInstruction('All stops completed. Great job!');
      stopNavigation();
    }
  };

  const handleMarkFailed = () => {
    speakInstruction('Delivery marked as failed. Moving to next stop.');
    if (currentLegIndex < (navigationData?.legs.length || 0) - 1) {
      setCurrentLegIndex(currentLegIndex + 1);
    }
  };

  const speakInstruction = (text: string) => {
    if (!voiceEnabled) return;
    Speech.stop();
    Speech.speak(text, {
      language: 'en',
      pitch: 1.0,
      rate: 0.9,
    });
  };

  const formatDistance = (meters: number) => {
    if (meters >= 1000) {
      return `${(meters / 1000).toFixed(1)} km`;
    }
    return `${Math.round(meters)} m`;
  };

  const formatDuration = (seconds: number) => {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    if (hours > 0) {
      return `${hours}h ${minutes}m`;
    }
    return `${minutes} min`;
  };

  const getETA = () => {
    if (!liveRoute) return '--:--';
    const now = new Date();
    const eta = new Date(now.getTime() + (liveRoute.duration * 1000));
    return eta.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const getManeuverIcon = (type: string, modifier: string): string => {
    if (modifier?.includes('left')) return 'arrow-back';
    if (modifier?.includes('right')) return 'arrow-forward';
    if (type === 'arrive') return 'flag';
    if (type === 'depart') return 'navigate';
    return 'arrow-up';
  };

  const completedCount = stops.filter(s => s.completed).length;
  const currentLeg = navigationData?.legs[currentLegIndex];
  const currentStep = liveRoute?.steps?.[0];

  const sidebarWidth = sidebarAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [COLLAPSED_WIDTH, SIDEBAR_WIDTH],
  });

  const contentOpacity = sidebarAnim.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0, 0, 1],
  });

  // Planning map
  const getPlanningMapHtml = () => {
    const center = stops.length > 0
      ? [stops[0].longitude, stops[0].latitude]
      : currentLocation 
        ? [currentLocation.longitude, currentLocation.latitude]
        : [-74.006, 40.7128];
    
    const markersJson = JSON.stringify(stops.map((stop, index) => ({
      lng: stop.longitude,
      lat: stop.latitude,
      label: (index + 1).toString(),
      name: stop.name || stop.address,
      priority: stop.priority,
      completed: stop.completed,
    })));
    
    const routeJson = routeGeometry ? JSON.stringify(routeGeometry) : 'null';
    const currentLocJson = currentLocation ? JSON.stringify(currentLocation) : 'null';
    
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
    body { width: 100%; height: 100vh; }
    #map { width: 100%; height: 100%; }
    .marker {
      width: 34px;
      height: 34px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      color: white;
      font-weight: bold;
      font-size: 14px;
      border: 3px solid white;
      box-shadow: 0 2px 8px rgba(0,0,0,0.3);
    }
    .marker-high { background: #ef4444; }
    .marker-medium { background: #3b82f6; }
    .marker-low { background: #6b7280; }
    .marker-completed { background: #10b981 !important; opacity: 0.7; }
    .current-loc {
      width: 16px;
      height: 16px;
      background: #3b82f6;
      border: 3px solid white;
      border-radius: 50%;
      box-shadow: 0 0 10px rgba(59,130,246,0.5);
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    mapboxgl.accessToken = '${mapboxToken}';
    
    const map = new mapboxgl.Map({
      container: 'map',
      style: 'mapbox://styles/mapbox/dark-v11',
      center: [${center[0]}, ${center[1]}],
      zoom: 11
    });
    
    const markers = ${markersJson};
    const routeGeometry = ${routeJson};
    const currentLoc = ${currentLocJson};
    
    // Current location
    if (currentLoc) {
      const locEl = document.createElement('div');
      locEl.className = 'current-loc';
      new mapboxgl.Marker(locEl)
        .setLngLat([currentLoc.longitude, currentLoc.latitude])
        .addTo(map);
    }
    
    markers.forEach((m, i) => {
      const el = document.createElement('div');
      el.className = 'marker marker-' + m.priority + (m.completed ? ' marker-completed' : '');
      el.textContent = m.label;
      
      new mapboxgl.Marker(el)
        .setLngLat([m.lng, m.lat])
        .setPopup(new mapboxgl.Popup({ offset: 25 }).setHTML(
          '<div style="padding:8px"><strong>' + m.name + '</strong></div>'
        ))
        .addTo(map);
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
      
      if (markers.length > 0) {
        const bounds = new mapboxgl.LngLatBounds();
        markers.forEach(m => bounds.extend([m.lng, m.lat]));
        if (currentLoc) bounds.extend([currentLoc.longitude, currentLoc.latitude]);
        map.fitBounds(bounds, { padding: 60 });
      }
    });
  </script>
</body>
</html>
    `;
  };

  // Navigation map (3D driving view)
  const getNavigationMapHtml = () => {
    if (!mapboxToken || !currentLocation) return '';
    
    const destination = currentLeg?.to_stop;
    const allStopsMarkers = navigationData?.stops.map((stop, index) => ({
      lng: stop.longitude,
      lat: stop.latitude,
      label: (index + 1).toString(),
      name: stop.name || stop.address,
      priority: stop.priority,
      completed: stop.completed,
      isCurrent: index === currentLegIndex,
    })) || stops.map((stop, index) => ({
      lng: stop.longitude,
      lat: stop.latitude,
      label: (index + 1).toString(),
      name: stop.name || stop.address,
      priority: stop.priority,
      completed: stop.completed,
      isCurrent: index === currentLegIndex,
    }));
    
    const markersJson = JSON.stringify(allStopsMarkers);
    const currentLocJson = JSON.stringify(currentLocation);
    const liveRouteJson = liveRoute?.geometry ? JSON.stringify(liveRoute.geometry) : 'null';
    const fullRouteJson = navigationData?.geometry || routeGeometry ? JSON.stringify(navigationData?.geometry || routeGeometry) : 'null';
    const bearing = currentLocation.heading || 0;
    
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
    #map { width: 100%; height: 100%; }
    .mapboxgl-ctrl-top-right, .mapboxgl-ctrl-bottom-left, .mapboxgl-ctrl-bottom-right { display: none !important; }
    
    .current-location {
      width: 0;
      height: 0;
      border-left: 12px solid transparent;
      border-right: 12px solid transparent;
      border-bottom: 28px solid #2563eb;
      filter: drop-shadow(0 2px 4px rgba(0,0,0,0.4));
    }
    
    .stop-marker {
      width: 32px;
      height: 32px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      color: white;
      font-weight: bold;
      font-size: 13px;
      border: 3px solid white;
      box-shadow: 0 2px 8px rgba(0,0,0,0.3);
    }
    .stop-marker.current {
      width: 40px;
      height: 40px;
      font-size: 15px;
      border-width: 4px;
      box-shadow: 0 0 20px rgba(37,99,235,0.5);
      animation: pulse 2s infinite;
    }
    .stop-marker.completed { background: #10b981 !important; opacity: 0.7; }
    .stop-marker.high { background: #ef4444; }
    .stop-marker.medium { background: #2563eb; }
    .stop-marker.low { background: #6b7280; }
    
    @keyframes pulse {
      0%, 100% { transform: scale(1); }
      50% { transform: scale(1.1); }
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    mapboxgl.accessToken = '${mapboxToken}';
    
    const currentLoc = ${currentLocJson};
    const markers = ${markersJson};
    const liveRoute = ${liveRouteJson};
    const fullRoute = ${fullRouteJson};
    
    const map = new mapboxgl.Map({
      container: 'map',
      style: 'mapbox://styles/mapbox/navigation-day-v1',
      center: [currentLoc.longitude, currentLoc.latitude],
      zoom: 17,
      pitch: 60,
      bearing: ${bearing}
    });
    
    const navEl = document.createElement('div');
    navEl.className = 'current-location';
    new mapboxgl.Marker(navEl)
      .setLngLat([currentLoc.longitude, currentLoc.latitude])
      .addTo(map);
    
    markers.forEach((m) => {
      const el = document.createElement('div');
      el.className = 'stop-marker ' + m.priority + (m.completed ? ' completed' : '') + (m.isCurrent ? ' current' : '');
      el.textContent = m.label;
      new mapboxgl.Marker(el).setLngLat([m.lng, m.lat]).addTo(map);
    });
    
    map.on('load', () => {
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
          paint: { 'line-color': '#94a3b8', 'line-width': 6, 'line-opacity': 0.4 }
        });
      }
      
      if (liveRoute && liveRoute.coordinates) {
        map.addSource('live-route', {
          type: 'geojson',
          data: { type: 'Feature', geometry: liveRoute }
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
          paint: { 'line-color': '#3b82f6', 'line-width': 6 }
        });
      }
    });
  </script>
</body>
</html>
    `;
  };

  return (
    <View style={styles.container}>
      {/* Full Screen Map */}
      <View style={styles.mapContainer}>
        {mapboxToken ? (
          <MapViewComponent 
            html={viewMode === 'navigating' ? getNavigationMapHtml() : getPlanningMapHtml()} 
            style={styles.map} 
          />
        ) : (
          <View style={styles.mapPlaceholder}>
            <ActivityIndicator size="large" color="#3b82f6" />
            <Text style={styles.mapPlaceholderText}>Loading map...</Text>
          </View>
        )}
      </View>

      {/* Navigation Top Bar (when navigating) */}
      {viewMode === 'navigating' && currentStep && (
        <View style={[styles.navTopBar, { paddingTop: insets.top + 8 }]}>
          <View style={styles.navInstruction}>
            <View style={styles.navIconContainer}>
              <Ionicons 
                name={getManeuverIcon(currentStep.type, currentStep.modifier) as any} 
                size={32} 
                color="#fff" 
              />
            </View>
            <View style={styles.navTextContainer}>
              <Text style={styles.navDistance}>
                {currentStep.distance ? formatDistance(currentStep.distance) : ''}
              </Text>
              <Text style={styles.navInstructionText} numberOfLines={2}>
                {currentStep.instruction || 'Follow the route'}
              </Text>
            </View>
          </View>
          <View style={styles.navStats}>
            <View style={styles.navStatItem}>
              <Text style={styles.navStatValue}>{currentSpeed}</Text>
              <Text style={styles.navStatLabel}>km/h</Text>
            </View>
            <View style={styles.navStatItem}>
              <Text style={styles.navStatValue}>{getETA()}</Text>
              <Text style={styles.navStatLabel}>ETA</Text>
            </View>
          </View>
        </View>
      )}

      {/* Navigation Bottom Actions (when navigating) */}
      {viewMode === 'navigating' && (
        <View style={[styles.navBottomBar, { paddingBottom: insets.bottom + 8 }]}>
          {currentLeg?.to_stop && (
            <View style={styles.navStopInfo}>
              <Text style={styles.navStopName} numberOfLines={1}>
                {currentLeg.to_stop.name || currentLeg.to_stop.address}
              </Text>
              <Text style={styles.navStopDistance}>
                {liveRoute ? formatDistance(liveRoute.distance) : '--'} • {liveRoute ? formatDuration(liveRoute.duration) : '--'}
              </Text>
            </View>
          )}
          <View style={styles.navActions}>
            <TouchableOpacity style={styles.navActionFailed} onPress={handleMarkFailed}>
              <Ionicons name="close" size={24} color="#ef4444" />
              <Text style={styles.navActionFailedText}>Failed</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.navActionDelivered} onPress={handleMarkDelivered}>
              <Ionicons name="checkmark" size={28} color="#fff" />
              <Text style={styles.navActionDeliveredText}>Delivered</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.navActionVoice} onPress={() => setVoiceEnabled(!voiceEnabled)}>
              <Ionicons name={voiceEnabled ? "volume-high" : "volume-mute"} size={24} color={voiceEnabled ? "#3b82f6" : "#64748b"} />
            </TouchableOpacity>
          </View>
          <TouchableOpacity style={styles.navExitButton} onPress={stopNavigation}>
            <Ionicons name="close-circle" size={20} color="#ef4444" />
            <Text style={styles.navExitText}>Exit Navigation</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Collapsible Left Sidebar */}
      <Animated.View 
        style={[
          styles.sidebar,
          { 
            width: sidebarWidth,
            paddingTop: insets.top + 8,
            paddingBottom: insets.bottom + 8,
          }
        ]}
      >
        {/* Sidebar Header */}
        <View style={styles.sidebarHeader}>
          <Animated.View style={{ opacity: contentOpacity, flex: 1 }}>
            {sidebarExpanded && (
              <Text style={styles.sidebarTitle}>Route Planner</Text>
            )}
          </Animated.View>
          <View style={styles.headerButtons}>
            {sidebarExpanded && (
              <TouchableOpacity 
                style={styles.profileButton} 
                onPress={() => router.push('/profile')}
              >
                <Ionicons name="person-circle" size={24} color="#64748b" />
              </TouchableOpacity>
            )}
            <TouchableOpacity 
              style={styles.toggleButton} 
              onPress={toggleSidebar}
            >
              <Ionicons 
                name={sidebarExpanded ? "chevron-back" : "chevron-forward"} 
                size={20} 
                color="#94a3b8" 
              />
            </TouchableOpacity>
          </View>
        </View>

        {/* Stats Summary */}
        <View style={styles.statsCompact}>
          <View style={styles.statCompactItem}>
            <View style={[styles.statCompactIcon, { backgroundColor: 'rgba(59, 130, 246, 0.2)' }]}>
              <Ionicons name="location" size={16} color="#3b82f6" />
            </View>
            <Animated.Text style={[styles.statCompactValue, { opacity: contentOpacity }]}>
              {sidebarExpanded ? stops.length : ''}
            </Animated.Text>
          </View>
          <View style={styles.statCompactItem}>
            <View style={[styles.statCompactIcon, { backgroundColor: 'rgba(16, 185, 129, 0.2)' }]}>
              <Ionicons name="checkmark-circle" size={16} color="#10b981" />
            </View>
            <Animated.Text style={[styles.statCompactValue, { opacity: contentOpacity }]}>
              {sidebarExpanded ? completedCount : ''}
            </Animated.Text>
          </View>
        </View>

        {/* Expanded Content */}
        <Animated.View style={[styles.expandedContent, { opacity: contentOpacity }]}>
          {sidebarExpanded && (
            <>
              {/* Route Stats */}
              <View style={styles.routeStats}>
                <View style={styles.routeStatRow}>
                  <Ionicons name="navigate" size={14} color="#f59e0b" />
                  <Text style={styles.routeStatText}>
                    {routeStats ? formatDistance(routeStats.distance) : '-- km'}
                  </Text>
                </View>
                <View style={styles.routeStatRow}>
                  <Ionicons name="time" size={14} color="#8b5cf6" />
                  <Text style={styles.routeStatText}>
                    {routeStats ? formatDuration(routeStats.duration) : '-- min'}
                  </Text>
                </View>
              </View>

              {/* Action Buttons */}
              <View style={styles.sidebarActions}>
                <TouchableOpacity
                  style={styles.actionBtn}
                  onPress={() => router.push('/add-stop')}
                >
                  <Ionicons name="add-circle" size={20} color="#3b82f6" />
                  <Text style={styles.actionBtnText}>Add Stop</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.actionBtn}
                  onPress={() => router.push('/import')}
                >
                  <Ionicons name="cloud-upload" size={20} color="#8b5cf6" />
                  <Text style={styles.actionBtnText}>Import</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.actionBtnPrimary, (stops.length < 2 || optimizing) && styles.actionBtnDisabled]}
                  onPress={handleOptimize}
                  disabled={stops.length < 2 || optimizing}
                >
                  {optimizing ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <Ionicons name="sparkles" size={20} color="#fff" />
                  )}
                  <Text style={styles.actionBtnPrimaryText}>
                    {optimizing ? 'Optimizing...' : 'Optimize'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.actionBtnStart, stops.length < 2 && styles.actionBtnDisabled]}
                  onPress={startNavigation}
                  disabled={stops.length < 2}
                >
                  <Ionicons name="navigate" size={20} color="#fff" />
                  <Text style={styles.actionBtnPrimaryText}>Start Navigation</Text>
                </TouchableOpacity>
              </View>

              {/* Stops List */}
              <View style={styles.stopsSection}>
                <View style={styles.stopsSectionHeader}>
                  <Text style={styles.stopsSectionTitle}>Waypoints</Text>
                  <Text style={styles.stopsCount}>{stops.length} stops</Text>
                </View>
                
                <ScrollView 
                  style={styles.stopsList}
                  showsVerticalScrollIndicator={false}
                  refreshControl={
                    <RefreshControl
                      refreshing={refreshing}
                      onRefresh={onRefresh}
                      tintColor="#3b82f6"
                      colors={['#3b82f6']}
                    />
                  }
                >
                  {stops.length === 0 ? (
                    <View style={styles.emptyState}>
                      <Ionicons name="location-outline" size={32} color="#475569" />
                      <Text style={styles.emptyStateText}>No stops added yet</Text>
                      <Text style={styles.emptyStateSubtext}>Add stops to plan your route</Text>
                    </View>
                  ) : (
                    stops.map((stop, index) => (
                      <Pressable
                        key={stop.id}
                        style={({ pressed }) => [
                          styles.stopItem,
                          stop.completed && styles.stopItemCompleted,
                          pressed && styles.stopItemPressed,
                        ]}
                        onPress={() => router.push({ pathname: '/stop-detail', params: { id: stop.id } })}
                      >
                        <View style={[
                          styles.stopIndex,
                          stop.completed && styles.stopIndexCompleted,
                          stop.priority === 'high' && !stop.completed && styles.stopIndexHigh,
                          stop.priority === 'low' && styles.stopIndexLow,
                        ]}>
                          {stop.completed ? (
                            <Ionicons name="checkmark" size={14} color="#fff" />
                          ) : (
                            <Text style={styles.stopIndexText}>{index + 1}</Text>
                          )}
                        </View>
                        
                        <View style={styles.stopInfo}>
                          <Text 
                            style={[styles.stopName, stop.completed && styles.stopNameCompleted]} 
                            numberOfLines={1}
                          >
                            {stop.name || stop.address.split(',')[0]}
                          </Text>
                          <Text style={styles.stopAddress} numberOfLines={1}>
                            {stop.address}
                          </Text>
                        </View>

                        <View style={styles.stopActions}>
                          {stop.priority === 'high' && !stop.completed && (
                            <View style={styles.priorityFlag}>
                              <Ionicons name="flag" size={12} color="#ef4444" />
                            </View>
                          )}
                          <Ionicons name="chevron-forward" size={16} color="#475569" />
                        </View>
                      </Pressable>
                    ))
                  )}
                </ScrollView>
              </View>
            </>
          )}
        </Animated.View>

        {/* Collapsed Quick Actions */}
        {!sidebarExpanded && (
          <View style={styles.collapsedActions}>
            <TouchableOpacity
              style={styles.collapsedBtn}
              onPress={() => router.push('/profile')}
            >
              <Ionicons name="person-circle-outline" size={22} color="#64748b" />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.collapsedBtn}
              onPress={() => router.push('/add-stop')}
            >
              <Ionicons name="add" size={22} color="#3b82f6" />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.collapsedBtn}
              onPress={() => router.push('/import')}
            >
              <Ionicons name="cloud-upload-outline" size={22} color="#8b5cf6" />
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.collapsedBtn, stops.length < 2 && styles.collapsedBtnDisabled]}
              onPress={handleOptimize}
              disabled={stops.length < 2 || optimizing}
            >
              <Ionicons name="sparkles" size={22} color="#f59e0b" />
            </TouchableOpacity>
            {viewMode === 'planning' ? (
              <TouchableOpacity
                style={[styles.collapsedBtnStart, stops.length < 2 && styles.collapsedBtnDisabled]}
                onPress={startNavigation}
                disabled={stops.length < 2}
              >
                <Ionicons name="navigate" size={22} color="#fff" />
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={styles.collapsedBtnStop}
                onPress={stopNavigation}
              >
                <Ionicons name="stop" size={22} color="#fff" />
              </TouchableOpacity>
            )}
          </View>
        )}
      </Animated.View>

      {/* Floating refresh indicator */}
      {refreshing && (
        <View style={[styles.refreshIndicator, { top: insets.top + 60 }]}>
          <ActivityIndicator size="small" color="#3b82f6" />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0f172a',
    flexDirection: 'row',
  },
  mapContainer: {
    flex: 1,
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  map: {
    flex: 1,
  },
  mapPlaceholder: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#1e293b',
  },
  mapPlaceholderText: {
    color: '#94a3b8',
    marginTop: 12,
  },
  
  // Navigation top bar
  navTopBar: {
    position: 'absolute',
    top: 0,
    left: COLLAPSED_WIDTH,
    right: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.95)',
    paddingHorizontal: 16,
    paddingBottom: 12,
    zIndex: 20,
  },
  navInstruction: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  navIconContainer: {
    width: 56,
    height: 56,
    borderRadius: 12,
    backgroundColor: '#3b82f6',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  navTextContainer: {
    flex: 1,
  },
  navDistance: {
    color: '#3b82f6',
    fontSize: 16,
    fontWeight: '700',
  },
  navInstructionText: {
    color: '#f8fafc',
    fontSize: 15,
    fontWeight: '500',
    marginTop: 2,
  },
  navStats: {
    flexDirection: 'row',
    marginTop: 12,
    gap: 24,
  },
  navStatItem: {
    alignItems: 'center',
  },
  navStatValue: {
    color: '#f8fafc',
    fontSize: 18,
    fontWeight: '700',
  },
  navStatLabel: {
    color: '#64748b',
    fontSize: 11,
    marginTop: 2,
  },
  
  // Navigation bottom bar
  navBottomBar: {
    position: 'absolute',
    bottom: 0,
    left: COLLAPSED_WIDTH,
    right: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.95)',
    paddingHorizontal: 16,
    paddingTop: 12,
    zIndex: 20,
  },
  navStopInfo: {
    marginBottom: 12,
  },
  navStopName: {
    color: '#f8fafc',
    fontSize: 16,
    fontWeight: '600',
  },
  navStopDistance: {
    color: '#64748b',
    fontSize: 13,
    marginTop: 2,
  },
  navActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  navActionFailed: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.3)',
    gap: 6,
  },
  navActionFailedText: {
    color: '#ef4444',
    fontSize: 14,
    fontWeight: '600',
  },
  navActionDelivered: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#10b981',
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 12,
    gap: 8,
  },
  navActionDeliveredText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
  navActionVoice: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#1e293b',
    justifyContent: 'center',
    alignItems: 'center',
  },
  navExitButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
    gap: 6,
  },
  navExitText: {
    color: '#ef4444',
    fontSize: 13,
    fontWeight: '500',
  },
  
  // Sidebar styles
  sidebar: {
    backgroundColor: 'rgba(15, 23, 42, 0.95)',
    borderRightWidth: 1,
    borderRightColor: '#1e293b',
    zIndex: 10,
  },
  sidebarHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1e293b',
  },
  sidebarTitle: {
    color: '#f8fafc',
    fontSize: 18,
    fontWeight: '700',
  },
  toggleButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#1e293b',
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  profileButton: {
    padding: 4,
  },
  statsCompact: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    paddingVertical: 12,
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#1e293b',
  },
  statCompactItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statCompactIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  statCompactValue: {
    color: '#f8fafc',
    fontSize: 14,
    fontWeight: '600',
  },
  expandedContent: {
    flex: 1,
  },
  routeStats: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#1e293b',
  },
  routeStatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  routeStatText: {
    color: '#94a3b8',
    fontSize: 13,
  },
  sidebarActions: {
    padding: 12,
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#1e293b',
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1e293b',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 10,
    gap: 10,
  },
  actionBtnText: {
    color: '#e2e8f0',
    fontSize: 14,
    fontWeight: '500',
  },
  actionBtnPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#3b82f6',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 10,
    gap: 10,
  },
  actionBtnStart: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#10b981',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 10,
    gap: 10,
  },
  actionBtnPrimaryText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  actionBtnDisabled: {
    opacity: 0.5,
  },
  stopsSection: {
    flex: 1,
    paddingTop: 12,
  },
  stopsSectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    marginBottom: 8,
  },
  stopsSectionTitle: {
    color: '#64748b',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  stopsCount: {
    color: '#475569',
    fontSize: 12,
  },
  stopsList: {
    flex: 1,
    paddingHorizontal: 8,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 40,
  },
  emptyStateText: {
    color: '#64748b',
    fontSize: 14,
    fontWeight: '500',
    marginTop: 12,
  },
  emptyStateSubtext: {
    color: '#475569',
    fontSize: 12,
    marginTop: 4,
  },
  stopItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1e293b',
    borderRadius: 10,
    padding: 10,
    marginBottom: 6,
  },
  stopItemCompleted: {
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.2)',
  },
  stopItemPressed: {
    backgroundColor: '#334155',
  },
  stopIndex: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#3b82f6',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  stopIndexCompleted: {
    backgroundColor: '#10b981',
  },
  stopIndexHigh: {
    backgroundColor: '#ef4444',
  },
  stopIndexLow: {
    backgroundColor: '#6b7280',
  },
  stopIndexText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '700',
  },
  stopInfo: {
    flex: 1,
  },
  stopName: {
    color: '#f8fafc',
    fontSize: 14,
    fontWeight: '500',
  },
  stopNameCompleted: {
    color: '#64748b',
    textDecorationLine: 'line-through',
  },
  stopAddress: {
    color: '#64748b',
    fontSize: 11,
    marginTop: 2,
  },
  stopActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  priorityFlag: {
    padding: 4,
  },
  collapsedActions: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
    gap: 12,
  },
  collapsedBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#1e293b',
    justifyContent: 'center',
    alignItems: 'center',
  },
  collapsedBtnStart: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#10b981',
    justifyContent: 'center',
    alignItems: 'center',
  },
  collapsedBtnStop: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#ef4444',
    justifyContent: 'center',
    alignItems: 'center',
  },
  collapsedBtnDisabled: {
    opacity: 0.4,
  },
  refreshIndicator: {
    position: 'absolute',
    right: 16,
    backgroundColor: '#1e293b',
    borderRadius: 20,
    padding: 10,
    zIndex: 20,
  },
});
