import React, { useEffect, useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  Dimensions,
  Platform,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as Speech from 'expo-speech';
import { MapViewComponent } from '../src/components/MapView';
import { useStopsStore, Stop } from '../src/store/stopsStore';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL || '';

interface NavigationStep {
  distance: number;
  duration: number;
  instruction: string;
  type: string;
  modifier: string;
  location: number[];
  name: string;
  geometry: any;
  voice_instruction?: string;
}

interface NavigationLeg {
  from_stop: Stop | null;
  to_stop: Stop | null;
  distance: number;
  duration: number;
  summary: string;
  steps: NavigationStep[];
}

interface NavigationData {
  total_distance: number;
  total_duration: number;
  geometry: any;
  legs: NavigationLeg[];
  stops: Stop[];
  completed_count?: number;
  total_stops?: number;
}

interface LiveRoute {
  distance: number;
  duration: number;
  geometry: any;
  steps: any[];
}

type ViewMode = 'overview' | 'driving';

export default function NavigationScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { stops, completeStop, fetchStops } = useStopsStore();
  const [loading, setLoading] = useState(true);
  const [navigationData, setNavigationData] = useState<NavigationData | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('overview');
  const [currentLegIndex, setCurrentLegIndex] = useState(0);
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [mapboxToken, setMapboxToken] = useState('');
  const [currentSpeed, setCurrentSpeed] = useState(0);
  const [showStopCard, setShowStopCard] = useState(true);
  
  // Live location state
  const [currentLocation, setCurrentLocation] = useState<{ latitude: number; longitude: number; heading?: number } | null>(null);
  const [liveRoute, setLiveRoute] = useState<LiveRoute | null>(null);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [isNavigating, setIsNavigating] = useState(false);
  const locationSubscription = useRef<Location.LocationSubscription | null>(null);
  const lastSpokenInstruction = useRef<string>('');

  useEffect(() => {
    fetchMapboxToken();
    fetchNavigationData();
    requestLocationPermission();
    
    return () => {
      // Safely cleanup location subscription
      if (locationSubscription.current) {
        try {
          locationSubscription.current.remove();
        } catch (e) {
          // Subscription may already be removed
          console.log('Location subscription cleanup:', e);
        }
        locationSubscription.current = null;
      }
      Speech.stop();
    };
  }, []);

  const requestLocationPermission = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission Denied', 'Location permission is required for navigation');
        return;
      }
      
      const location = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });
      setCurrentLocation({
        latitude: location.coords.latitude,
        longitude: location.coords.longitude,
        heading: location.coords.heading || 0,
      });
    } catch (error) {
      console.error('Location permission error:', error);
    }
  };

  const startLiveTracking = async () => {
    try {
      setIsNavigating(true);
      setViewMode('driving');
      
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
          setCurrentSpeed(Math.round((location.coords.speed || 0) * 3.6)); // Convert m/s to km/h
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
        console.log('Location subscription cleanup:', e);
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
            } else if (distance < 300 && distance > 250) {
              if (nextStep.type === 'turn' || nextStep.type === 'roundabout') {
                speakInstruction(`Ahead, ${instruction}`);
                lastSpokenInstruction.current = instruction;
              }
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
      console.error('Live route update error:', error);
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

  const handleArrivalAtStop = async () => {
    const currentLeg = navigationData?.legs[currentLegIndex];
    if (!currentLeg?.to_stop) return;
    
    speakInstruction(`You have arrived at ${currentLeg.to_stop.name || 'your destination'}`);
  };

  const handleMarkDelivered = async () => {
    const currentLeg = navigationData?.legs[currentLegIndex];
    if (!currentLeg?.to_stop) return;
    
    await completeStop(currentLeg.to_stop.id);
    speakInstruction('Stop marked as delivered');
    
    // Move to next stop
    if (currentLegIndex < (navigationData?.legs.length || 0) - 1) {
      setCurrentLegIndex(currentLegIndex + 1);
      setCurrentStepIndex(0);
      await fetchNavigationData();
      
      setTimeout(() => {
        const nextLeg = navigationData?.legs[currentLegIndex + 1];
        if (nextLeg?.to_stop) {
          speakInstruction(`Next stop: ${nextLeg.to_stop.name || nextLeg.to_stop.address}`);
        }
      }, 1500);
    } else {
      speakInstruction('All stops completed. Great job!');
      stopLiveTracking();
    }
  };

  const handleMarkFailed = async () => {
    const currentLeg = navigationData?.legs[currentLegIndex];
    if (!currentLeg?.to_stop) return;
    
    speakInstruction('Delivery marked as failed. Moving to next stop.');
    
    // Move to next stop without marking complete
    if (currentLegIndex < (navigationData?.legs.length || 0) - 1) {
      setCurrentLegIndex(currentLegIndex + 1);
      setCurrentStepIndex(0);
    }
  };

  const handleRestart = () => {
    setCurrentLegIndex(0);
    setCurrentStepIndex(0);
    speakInstruction('Restarting from the beginning');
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

  const getAuthHeaders = async () => {
    const token = await AsyncStorage.getItem('session_token');
    return token ? { 'Authorization': `Bearer ${token}` } : {};
  };

  const fetchMapboxToken = async () => {
    try {
      const response = await fetch(`${BACKEND_URL}/api/mapbox-token`);
      const data = await response.json();
      setMapboxToken(data.token);
    } catch (error) {
      console.error('Failed to fetch Mapbox token:', error);
    }
  };

  const fetchNavigationData = async () => {
    setLoading(true);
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
    } finally {
      setLoading(false);
    }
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
    if (type === 'roundabout' || type === 'rotary') return 'refresh';
    return 'arrow-up';
  };

  const goToLeg = (index: number) => {
    setCurrentLegIndex(index);
    setCurrentStepIndex(0);
    setViewMode('driving');
    if (!isNavigating) {
      startLiveTracking();
    }
  };

  const currentLeg = navigationData?.legs[currentLegIndex];
  const currentStep = liveRoute?.steps?.[0] || currentLeg?.steps?.[currentStepIndex];
  const nextStep = liveRoute?.steps?.[1] || currentLeg?.steps?.[currentStepIndex + 1];

  // Circuit-style driving map
  const getDrivingMapHtml = () => {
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
    })) || [];
    
    const markersJson = JSON.stringify(allStopsMarkers);
    const currentLocJson = JSON.stringify(currentLocation);
    const liveRouteJson = liveRoute?.geometry ? JSON.stringify(liveRoute.geometry) : 'null';
    const fullRouteJson = navigationData?.geometry ? JSON.stringify(navigationData.geometry) : 'null';
    const destJson = destination ? JSON.stringify({ lng: destination.longitude, lat: destination.latitude }) : 'null';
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
    .mapboxgl-ctrl-top-right { display: none !important; }
    .mapboxgl-ctrl-bottom-left { display: none !important; }
    .mapboxgl-ctrl-bottom-right { display: none !important; }
    
    .current-location {
      width: 0;
      height: 0;
      border-left: 12px solid transparent;
      border-right: 12px solid transparent;
      border-bottom: 28px solid #2563eb;
      filter: drop-shadow(0 2px 4px rgba(0,0,0,0.4));
    }
    .current-location::after {
      content: '';
      position: absolute;
      top: 8px;
      left: 50%;
      transform: translateX(-50%);
      width: 8px;
      height: 8px;
      background: white;
      border-radius: 50%;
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
    .stop-marker.completed {
      background: #10b981 !important;
      opacity: 0.7;
    }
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
    const destination = ${destJson};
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
    
    // Current location marker (triangle/arrow)
    const navEl = document.createElement('div');
    navEl.className = 'current-location';
    navEl.style.transform = 'rotate(0deg)';
    new mapboxgl.Marker(navEl)
      .setLngLat([currentLoc.longitude, currentLoc.latitude])
      .addTo(map);
    
    // Stop markers
    markers.forEach((m) => {
      const el = document.createElement('div');
      el.className = 'stop-marker ' + m.priority + (m.completed ? ' completed' : '') + (m.isCurrent ? ' current' : '');
      el.textContent = m.label;
      
      new mapboxgl.Marker(el)
        .setLngLat([m.lng, m.lat])
        .addTo(map);
    });
    
    map.on('load', () => {
      // Full route (faded)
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
      
      // Live route (bright blue)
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

  // Overview map (2D)
  const getOverviewMapHtml = () => {
    if (!navigationData || !mapboxToken) return '';
    
    const center = currentLocation 
      ? [currentLocation.longitude, currentLocation.latitude]
      : navigationData.stops.length > 0
        ? [navigationData.stops[0].longitude, navigationData.stops[0].latitude]
        : [-74.006, 40.7128];
    
    const markersJson = JSON.stringify(navigationData.stops.map((stop, index) => ({
      lng: stop.longitude,
      lat: stop.latitude,
      label: (index + 1).toString(),
      name: stop.name || stop.address,
      priority: stop.priority,
      completed: stop.completed,
    })));
    
    const routeJson = navigationData.geometry ? JSON.stringify(navigationData.geometry) : 'null';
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
      width: 30px;
      height: 30px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      color: white;
      font-weight: bold;
      font-size: 12px;
      border: 3px solid white;
      box-shadow: 0 2px 6px rgba(0,0,0,0.3);
    }
    .marker-high { background: #ef4444; }
    .marker-medium { background: #2563eb; }
    .marker-low { background: #6b7280; }
    .marker-completed { background: #10b981; }
    .current-location {
      width: 18px;
      height: 18px;
      background: #2563eb;
      border-radius: 50%;
      border: 3px solid white;
      box-shadow: 0 0 12px rgba(37,99,235,0.6);
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    mapboxgl.accessToken = '${mapboxToken}';
    
    const currentLoc = ${currentLocJson};
    const markers = ${markersJson};
    const routeGeometry = ${routeJson};
    
    const map = new mapboxgl.Map({
      container: 'map',
      style: 'mapbox://styles/mapbox/streets-v12',
      center: [${center[0]}, ${center[1]}],
      zoom: 12
    });
    
    if (currentLoc) {
      const el = document.createElement('div');
      el.className = 'current-location';
      new mapboxgl.Marker(el)
        .setLngLat([currentLoc.longitude, currentLoc.latitude])
        .addTo(map);
    }
    
    markers.forEach((m) => {
      const el = document.createElement('div');
      el.className = 'marker marker-' + m.priority + (m.completed ? ' marker-completed' : '');
      el.textContent = m.label;
      new mapboxgl.Marker(el)
        .setLngLat([m.lng, m.lat])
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
      
      const bounds = new mapboxgl.LngLatBounds();
      if (currentLoc) bounds.extend([currentLoc.longitude, currentLoc.latitude]);
      markers.forEach(m => bounds.extend([m.lng, m.lat]));
      if (markers.length > 0 || currentLoc) {
        map.fitBounds(bounds, { padding: 60 });
      }
    });
  </script>
</body>
</html>
    `;
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#2563eb" />
        <Text style={styles.loadingText}>Loading navigation...</Text>
      </View>
    );
  }

  if (!navigationData || navigationData.legs.length === 0) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.emptyHeader}>
          <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={24} color="#1f2937" />
          </TouchableOpacity>
          <Text style={styles.emptyHeaderTitle}>Navigation</Text>
          <View style={{ width: 40 }} />
        </View>
        <View style={styles.emptyContainer}>
          <Ionicons name="navigate-outline" size={80} color="#9ca3af" />
          <Text style={styles.emptyTitle}>No Route Available</Text>
          <Text style={styles.emptyText}>Add at least 2 stops to start navigation</Text>
          <TouchableOpacity style={styles.addStopsButton} onPress={() => router.push('/add-stop')}>
            <Text style={styles.addStopsButtonText}>Add Stops</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  // ========== DRIVING MODE UI (Circuit-style) ==========
  if (viewMode === 'driving') {
    return (
      <View style={styles.drivingContainer}>
        {/* Full-screen Map */}
        <View style={styles.fullScreenMap}>
          {mapboxToken && currentLocation ? (
            <MapViewComponent html={getDrivingMapHtml()} style={styles.map} />
          ) : (
            <View style={styles.mapPlaceholder}>
              <ActivityIndicator size="large" color="#2563eb" />
              <Text style={styles.mapPlaceholderText}>Getting location...</Text>
            </View>
          )}
        </View>

        {/* Top Instruction Bar */}
        <View style={[styles.topInstructionBar, { paddingTop: insets.top + 8 }]}>
          <View style={styles.instructionRow}>
            <View style={styles.maneuverIconBox}>
              <Ionicons 
                name={getManeuverIcon(currentStep?.type || '', currentStep?.modifier || '') as any} 
                size={32} 
                color="#fff" 
              />
            </View>
            <View style={styles.instructionTextContainer}>
              <Text style={styles.distanceText}>
                {currentStep ? formatDistance(currentStep.distance) : '--'}
              </Text>
              <Text style={styles.streetNameText} numberOfLines={1}>
                {currentStep?.name || currentStep?.instruction || 'Continue on route'}
              </Text>
            </View>
            <View style={styles.etaContainer}>
              <Text style={styles.etaTime}>{getETA()}</Text>
              <Text style={styles.etaLabel}>ETA</Text>
            </View>
          </View>
        </View>

        {/* "Then" Preview Bar */}
        {nextStep && (
          <View style={[styles.thenBar, { top: insets.top + 72 }]}>
            <Text style={styles.thenLabel}>Then</Text>
            <Ionicons 
              name={getManeuverIcon(nextStep.type || '', nextStep.modifier || '') as any} 
              size={18} 
              color="#64748b" 
            />
            <Text style={styles.thenText} numberOfLines={1}>
              {nextStep.name || nextStep.instruction || 'Continue'}
            </Text>
          </View>
        )}

        {/* Floating Action Buttons (Right side) */}
        <View style={[styles.fabContainer, { top: insets.top + 120 }]}>
          <TouchableOpacity 
            style={[styles.fab, styles.fabWarning]} 
            onPress={() => Alert.alert('Report Issue', 'Report a road hazard or issue')}
          >
            <Ionicons name="warning" size={22} color="#fff" />
          </TouchableOpacity>
          <TouchableOpacity 
            style={[styles.fab, voiceEnabled ? styles.fabActive : styles.fabInactive]} 
            onPress={() => setVoiceEnabled(!voiceEnabled)}
          >
            <Ionicons name={voiceEnabled ? "volume-high" : "volume-mute"} size={22} color="#fff" />
          </TouchableOpacity>
          <TouchableOpacity 
            style={[styles.fab, styles.fabDefault]} 
            onPress={() => setViewMode('overview')}
          >
            <Ionicons name="list" size={22} color="#374151" />
          </TouchableOpacity>
          <TouchableOpacity 
            style={[styles.fab, styles.fabPrimary]} 
            onPress={() => {/* Re-center map */}}
          >
            <Ionicons name="locate" size={22} color="#fff" />
          </TouchableOpacity>
        </View>

        {/* Speed Indicator (Bottom left) */}
        <View style={[styles.speedIndicator, { bottom: showStopCard ? 280 : 100 }]}>
          <Text style={styles.speedValue}>{currentSpeed}</Text>
          <Text style={styles.speedUnit}>km/h</Text>
        </View>

        {/* Stop Progress Badge */}
        <View style={[styles.progressBadge, { bottom: showStopCard ? 290 : 110, left: 80 }]}>
          <View style={styles.progressDot} />
          <Text style={styles.progressText}>
            {currentLegIndex + 1}/{navigationData.total_stops || navigationData.stops.length}
          </Text>
        </View>

        {/* Bottom Stop Card */}
        {showStopCard && currentLeg?.to_stop && (
          <View style={[styles.bottomCard, { paddingBottom: insets.bottom + 16 }]}>
            {/* Drag Handle */}
            <TouchableOpacity style={styles.dragHandle} onPress={() => setShowStopCard(false)}>
              <View style={styles.dragBar} />
            </TouchableOpacity>

            {/* Stop Address */}
            <View style={styles.stopAddressSection}>
              <Ionicons name="location" size={24} color="#2563eb" />
              <View style={styles.stopAddressTextContainer}>
                <Text style={styles.stopName} numberOfLines={1}>
                  {currentLeg.to_stop.name || 'Stop ' + (currentLegIndex + 1)}
                </Text>
                <Text style={styles.stopAddress} numberOfLines={2}>
                  {currentLeg.to_stop.address}
                </Text>
              </View>
            </View>

            {/* Distance & Time */}
            <View style={styles.stopMeta}>
              <View style={styles.stopMetaItem}>
                <Ionicons name="navigate" size={16} color="#6b7280" />
                <Text style={styles.stopMetaText}>
                  {liveRoute ? formatDistance(liveRoute.distance) : formatDistance(currentLeg.distance)}
                </Text>
              </View>
              <View style={styles.stopMetaItem}>
                <Ionicons name="time" size={16} color="#6b7280" />
                <Text style={styles.stopMetaText}>
                  {liveRoute ? formatDuration(liveRoute.duration) : formatDuration(currentLeg.duration)}
                </Text>
              </View>
              {currentLeg.to_stop.priority === 'high' && (
                <View style={[styles.priorityBadge, styles.priorityHigh]}>
                  <Text style={styles.priorityText}>HIGH</Text>
                </View>
              )}
            </View>

            {/* Notes if any */}
            {currentLeg.to_stop.notes && (
              <View style={styles.notesSection}>
                <Ionicons name="document-text" size={16} color="#6b7280" />
                <Text style={styles.notesText} numberOfLines={2}>
                  {currentLeg.to_stop.notes}
                </Text>
              </View>
            )}

            {/* Action Buttons */}
            <View style={styles.actionButtons}>
              <TouchableOpacity style={[styles.actionBtn, styles.actionRestart]} onPress={handleRestart}>
                <Ionicons name="refresh" size={20} color="#2563eb" />
                <Text style={[styles.actionBtnText, { color: '#2563eb' }]}>Restart</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.actionBtn, styles.actionFailed]} onPress={handleMarkFailed}>
                <Ionicons name="close-circle" size={20} color="#ef4444" />
                <Text style={[styles.actionBtnText, { color: '#ef4444' }]}>Failed</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.actionBtn, styles.actionDelivered]} onPress={handleMarkDelivered}>
                <Ionicons name="checkmark-circle" size={20} color="#fff" />
                <Text style={[styles.actionBtnText, { color: '#fff' }]}>Delivered</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Show card button when hidden */}
        {!showStopCard && (
          <TouchableOpacity 
            style={[styles.showCardButton, { bottom: insets.bottom + 20 }]}
            onPress={() => setShowStopCard(true)}
          >
            <Ionicons name="chevron-up" size={24} color="#fff" />
            <Text style={styles.showCardButtonText}>Show Stop Details</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  }

  // ========== OVERVIEW MODE UI ==========
  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.overviewHeader}>
        <TouchableOpacity onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={24} color="#1f2937" />
        </TouchableOpacity>
        <Text style={styles.overviewHeaderTitle}>Route Overview</Text>
        <TouchableOpacity onPress={() => setVoiceEnabled(!voiceEnabled)}>
          <Ionicons 
            name={voiceEnabled ? "volume-high" : "volume-mute"} 
            size={24} 
            color={voiceEnabled ? "#2563eb" : "#9ca3af"} 
          />
        </TouchableOpacity>
      </View>

      {/* Overview Map */}
      <View style={styles.overviewMapContainer}>
        {mapboxToken ? (
          <MapViewComponent html={getOverviewMapHtml()} style={styles.map} />
        ) : (
          <ActivityIndicator size="large" color="#2563eb" />
        )}
      </View>

      {/* Route Summary */}
      <View style={styles.summaryCard}>
        <View style={styles.summaryItem}>
          <Ionicons name="navigate" size={22} color="#2563eb" />
          <Text style={styles.summaryValue}>{formatDistance(navigationData.total_distance)}</Text>
          <Text style={styles.summaryLabel}>Total</Text>
        </View>
        <View style={styles.summaryDivider} />
        <View style={styles.summaryItem}>
          <Ionicons name="time" size={22} color="#10b981" />
          <Text style={styles.summaryValue}>{formatDuration(navigationData.total_duration)}</Text>
          <Text style={styles.summaryLabel}>Est. Time</Text>
        </View>
        <View style={styles.summaryDivider} />
        <View style={styles.summaryItem}>
          <Ionicons name="checkmark-circle" size={22} color="#f59e0b" />
          <Text style={styles.summaryValue}>
            {navigationData.completed_count || 0}/{navigationData.total_stops || navigationData.stops.length}
          </Text>
          <Text style={styles.summaryLabel}>Done</Text>
        </View>
      </View>

      {/* Stops List */}
      <ScrollView style={styles.stopsList} showsVerticalScrollIndicator={false}>
        <Text style={styles.stopsListTitle}>Stops</Text>
        {navigationData.legs.map((leg, index) => (
          <TouchableOpacity
            key={index}
            style={[styles.stopCard, leg.to_stop?.completed && styles.stopCardCompleted]}
            onPress={() => goToLeg(index)}
          >
            <View style={[
              styles.stopNumber,
              leg.to_stop?.completed && styles.stopNumberCompleted,
              leg.to_stop?.priority === 'high' && !leg.to_stop?.completed && styles.stopNumberHigh
            ]}>
              {leg.to_stop?.completed ? (
                <Ionicons name="checkmark" size={16} color="#fff" />
              ) : (
                <Text style={styles.stopNumberText}>{index + 1}</Text>
              )}
            </View>
            <View style={styles.stopCardContent}>
              <Text style={styles.stopCardName} numberOfLines={1}>
                {leg.to_stop?.name || leg.to_stop?.address?.split(',')[0] || 'Stop'}
              </Text>
              <Text style={styles.stopCardAddress} numberOfLines={1}>
                {leg.to_stop?.address}
              </Text>
            </View>
            <View style={styles.stopCardMeta}>
              <Text style={styles.stopCardDistance}>{formatDistance(leg.distance)}</Text>
              <Text style={styles.stopCardDuration}>{formatDuration(leg.duration)}</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#9ca3af" />
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* Start Navigation Button */}
      <View style={[styles.bottomButtonContainer, { paddingBottom: insets.bottom + 16 }]}>
        <TouchableOpacity
          style={[styles.startNavButton, isNavigating && styles.stopNavButton]}
          onPress={isNavigating ? stopLiveTracking : startLiveTracking}
        >
          <Ionicons name={isNavigating ? "stop" : "navigate"} size={24} color="#fff" />
          <Text style={styles.startNavButtonText}>
            {isNavigating ? 'Stop Navigation' : 'Start Navigation'}
          </Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  // Loading
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f8fafc',
  },
  loadingText: {
    color: '#64748b',
    marginTop: 16,
    fontSize: 16,
  },

  // Empty state
  container: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },
  emptyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#f3f4f6',
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyHeaderTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1f2937',
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
  },
  emptyTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#1f2937',
    marginTop: 20,
  },
  emptyText: {
    fontSize: 15,
    color: '#6b7280',
    textAlign: 'center',
    marginTop: 8,
  },
  addStopsButton: {
    marginTop: 24,
    backgroundColor: '#2563eb',
    paddingHorizontal: 32,
    paddingVertical: 14,
    borderRadius: 12,
  },
  addStopsButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },

  // ========== DRIVING MODE ==========
  drivingContainer: {
    flex: 1,
    backgroundColor: '#000',
  },
  fullScreenMap: {
    ...StyleSheet.absoluteFillObject,
  },
  map: {
    flex: 1,
  },
  mapPlaceholder: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#e5e7eb',
  },
  mapPlaceholderText: {
    marginTop: 12,
    color: '#6b7280',
    fontSize: 15,
  },

  // Top instruction bar
  topInstructionBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: '#1e3a5f',
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  instructionRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  maneuverIconBox: {
    width: 52,
    height: 52,
    borderRadius: 12,
    backgroundColor: '#2563eb',
    justifyContent: 'center',
    alignItems: 'center',
  },
  instructionTextContainer: {
    flex: 1,
    marginLeft: 14,
  },
  distanceText: {
    fontSize: 28,
    fontWeight: '700',
    color: '#fff',
  },
  streetNameText: {
    fontSize: 15,
    color: '#94a3b8',
    marginTop: 2,
  },
  etaContainer: {
    alignItems: 'flex-end',
  },
  etaTime: {
    fontSize: 20,
    fontWeight: '700',
    color: '#fff',
  },
  etaLabel: {
    fontSize: 12,
    color: '#94a3b8',
  },

  // "Then" bar
  thenBar: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f1f5f9',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    gap: 10,
  },
  thenLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#64748b',
  },
  thenText: {
    flex: 1,
    fontSize: 14,
    color: '#374151',
  },

  // FABs
  fabContainer: {
    position: 'absolute',
    right: 16,
    gap: 12,
  },
  fab: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 5,
  },
  fabWarning: {
    backgroundColor: '#f97316',
  },
  fabActive: {
    backgroundColor: '#2563eb',
  },
  fabInactive: {
    backgroundColor: '#9ca3af',
  },
  fabDefault: {
    backgroundColor: '#fff',
  },
  fabPrimary: {
    backgroundColor: '#2563eb',
  },

  // Speed indicator
  speedIndicator: {
    position: 'absolute',
    left: 16,
    backgroundColor: '#fff',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 3,
  },
  speedValue: {
    fontSize: 24,
    fontWeight: '700',
    color: '#1f2937',
  },
  speedUnit: {
    fontSize: 11,
    color: '#6b7280',
  },

  // Progress badge
  progressBadge: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    gap: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 3,
  },
  progressDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#2563eb',
  },
  progressText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1f2937',
  },

  // Bottom card
  bottomCard: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#fff',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 10,
  },
  dragHandle: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  dragBar: {
    width: 40,
    height: 4,
    backgroundColor: '#d1d5db',
    borderRadius: 2,
  },
  stopAddressSection: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: 8,
  },
  stopAddressTextContainer: {
    flex: 1,
    marginLeft: 12,
  },
  stopName: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1f2937',
  },
  stopAddress: {
    fontSize: 14,
    color: '#6b7280',
    marginTop: 4,
    lineHeight: 20,
  },
  stopMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
    gap: 16,
  },
  stopMetaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stopMetaText: {
    fontSize: 14,
    color: '#6b7280',
    fontWeight: '500',
  },
  priorityBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  priorityHigh: {
    backgroundColor: '#fef2f2',
  },
  priorityText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#ef4444',
  },
  notesSection: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: 12,
    backgroundColor: '#f8fafc',
    padding: 12,
    borderRadius: 10,
    gap: 10,
  },
  notesText: {
    flex: 1,
    fontSize: 13,
    color: '#4b5563',
    lineHeight: 18,
  },
  actionButtons: {
    flexDirection: 'row',
    marginTop: 20,
    gap: 12,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 12,
    gap: 8,
  },
  actionRestart: {
    backgroundColor: '#eff6ff',
    borderWidth: 1,
    borderColor: '#bfdbfe',
  },
  actionFailed: {
    backgroundColor: '#fef2f2',
    borderWidth: 1,
    borderColor: '#fecaca',
  },
  actionDelivered: {
    backgroundColor: '#10b981',
  },
  actionBtnText: {
    fontSize: 14,
    fontWeight: '600',
  },

  // Show card button
  showCardButton: {
    position: 'absolute',
    left: 20,
    right: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2563eb',
    paddingVertical: 14,
    borderRadius: 12,
    gap: 8,
  },
  showCardButtonText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },

  // ========== OVERVIEW MODE ==========
  overviewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
  },
  overviewHeaderTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1f2937',
  },
  overviewMapContainer: {
    height: SCREEN_HEIGHT * 0.35,
    margin: 16,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#e5e7eb',
  },
  summaryCard: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    marginHorizontal: 16,
    padding: 16,
    borderRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  summaryItem: {
    flex: 1,
    alignItems: 'center',
  },
  summaryValue: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1f2937',
    marginTop: 6,
  },
  summaryLabel: {
    fontSize: 12,
    color: '#6b7280',
    marginTop: 2,
  },
  summaryDivider: {
    width: 1,
    backgroundColor: '#e5e7eb',
    marginVertical: 4,
  },
  stopsList: {
    flex: 1,
    paddingHorizontal: 16,
    marginTop: 16,
  },
  stopsListTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#6b7280',
    marginBottom: 12,
  },
  stopCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    padding: 14,
    borderRadius: 14,
    marginBottom: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  stopCardCompleted: {
    backgroundColor: '#f0fdf4',
    borderWidth: 1,
    borderColor: '#bbf7d0',
  },
  stopNumber: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#2563eb',
    justifyContent: 'center',
    alignItems: 'center',
  },
  stopNumberCompleted: {
    backgroundColor: '#10b981',
  },
  stopNumberHigh: {
    backgroundColor: '#ef4444',
  },
  stopNumberText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 14,
  },
  stopCardContent: {
    flex: 1,
    marginLeft: 12,
  },
  stopCardName: {
    fontSize: 15,
    fontWeight: '600',
    color: '#1f2937',
  },
  stopCardAddress: {
    fontSize: 13,
    color: '#6b7280',
    marginTop: 2,
  },
  stopCardMeta: {
    alignItems: 'flex-end',
    marginRight: 8,
  },
  stopCardDistance: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1f2937',
  },
  stopCardDuration: {
    fontSize: 12,
    color: '#6b7280',
  },
  bottomButtonContainer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: '#e5e7eb',
  },
  startNavButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#10b981',
    paddingVertical: 16,
    borderRadius: 14,
    gap: 10,
  },
  stopNavButton: {
    backgroundColor: '#ef4444',
  },
  startNavButtonText: {
    color: '#fff',
    fontSize: 17,
    fontWeight: '600',
  },
});
