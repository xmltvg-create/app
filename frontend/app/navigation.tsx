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
import { SafeAreaView } from 'react-native-safe-area-context';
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
  const { stops, completeStop } = useStopsStore();
  const [loading, setLoading] = useState(true);
  const [navigationData, setNavigationData] = useState<NavigationData | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('overview');
  const [currentLegIndex, setCurrentLegIndex] = useState(0);
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [mapboxToken, setMapboxToken] = useState('');
  
  // Live location state
  const [currentLocation, setCurrentLocation] = useState<{ latitude: number; longitude: number } | null>(null);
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
      // Cleanup location subscription
      if (locationSubscription.current) {
        locationSubscription.current.remove();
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
      
      // Get initial location
      const location = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });
      setCurrentLocation({
        latitude: location.coords.latitude,
        longitude: location.coords.longitude,
      });
    } catch (error) {
      console.error('Location permission error:', error);
    }
  };

  const startLiveTracking = async () => {
    try {
      setIsNavigating(true);
      
      // Start watching location with 1.5 second updates for responsive tracking
      locationSubscription.current = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.BestForNavigation,
          timeInterval: 1500,  // 1.5 seconds for responsive updates
          distanceInterval: 5,  // Update every 5 meters of movement
        },
        (location) => {
          const newLocation = {
            latitude: location.coords.latitude,
            longitude: location.coords.longitude,
          };
          setCurrentLocation(newLocation);
          
          // Update live route to next stop
          updateLiveRoute(newLocation);
        }
      );
      
      // Speak first instruction
      speakInstruction('Navigation started. Follow the route to your first stop.');
    } catch (error) {
      console.error('Live tracking error:', error);
      Alert.alert('Error', 'Failed to start live navigation');
    }
  };

  const stopLiveTracking = () => {
    setIsNavigating(false);
    if (locationSubscription.current) {
      locationSubscription.current.remove();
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
        
        // Enhanced voice guidance - announce turns at multiple distances
        if (data.steps && data.steps.length > 0 && voiceEnabled) {
          const nextStep = data.steps[0];
          const instruction = nextStep.voice_instruction || nextStep.instruction;
          
          if (instruction && instruction !== lastSpokenInstruction.current) {
            // Announce at different distance thresholds for better guidance
            const distance = nextStep.distance;
            
            if (distance < 50) {
              // Very close - announce immediately
              speakInstruction(instruction);
              lastSpokenInstruction.current = instruction;
            } else if (distance < 150 && distance > 100) {
              // Approaching - give heads up
              speakInstruction(`In ${Math.round(distance)} meters, ${instruction}`);
              lastSpokenInstruction.current = instruction;
            } else if (distance < 300 && distance > 250) {
              // Far ahead - early warning for major turns
              if (nextStep.type === 'turn' || nextStep.type === 'roundabout') {
                speakInstruction(`Ahead, ${instruction}`);
                lastSpokenInstruction.current = instruction;
              }
            }
          }
        }
        
        // Check if arrived at stop (within 50 meters)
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
    const R = 6371000; // Earth's radius in meters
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
    
    // Mark stop as complete
    await completeStop(currentLeg.to_stop.id);
    
    // Move to next leg
    if (currentLegIndex < (navigationData?.legs.length || 0) - 1) {
      setCurrentLegIndex(currentLegIndex + 1);
      setCurrentStepIndex(0);
      
      setTimeout(() => {
        const nextLeg = navigationData?.legs[currentLegIndex + 1];
        if (nextLeg?.to_stop) {
          speakInstruction(`Next stop: ${nextLeg.to_stop.name || nextLeg.to_stop.address}`);
        }
      }, 2000);
    } else {
      speakInstruction('You have completed all stops. Great job!');
      stopLiveTracking();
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

  const getManeuverIcon = (type: string, modifier: string) => {
    const iconMap: Record<string, string> = {
      'turn-left': 'arrow-back',
      'turn-right': 'arrow-forward',
      'turn-slight-left': 'arrow-back',
      'turn-slight-right': 'arrow-forward',
      'turn-sharp-left': 'arrow-back',
      'turn-sharp-right': 'arrow-forward',
      'uturn': 'return-down-back',
      'straight': 'arrow-up',
      'merge': 'git-merge',
      'fork-left': 'git-branch',
      'fork-right': 'git-branch',
      'roundabout': 'refresh',
      'rotary': 'refresh',
      'arrive': 'flag',
      'depart': 'navigate',
    };

    const key = modifier ? `${type}-${modifier}` : type;
    return iconMap[key] || iconMap[type] || 'navigate';
  };

  const currentLeg = navigationData?.legs[currentLegIndex];
  const currentStep = currentLeg?.steps[currentStepIndex];
  const totalSteps = currentLeg?.steps.length || 0;

  const nextStep = () => {
    if (!currentLeg) return;
    
    if (currentStepIndex < totalSteps - 1) {
      setCurrentStepIndex(currentStepIndex + 1);
      const step = currentLeg.steps[currentStepIndex + 1];
      if (step?.instruction && voiceEnabled) {
        speakInstruction(step.instruction);
      }
    } else if (currentLegIndex < (navigationData?.legs.length || 0) - 1) {
      setCurrentLegIndex(currentLegIndex + 1);
      setCurrentStepIndex(0);
    }
  };

  const prevStep = () => {
    if (currentStepIndex > 0) {
      setCurrentStepIndex(currentStepIndex - 1);
    } else if (currentLegIndex > 0) {
      setCurrentLegIndex(currentLegIndex - 1);
      const prevLeg = navigationData?.legs[currentLegIndex - 1];
      setCurrentStepIndex((prevLeg?.steps.length || 1) - 1);
    }
  };

  const goToLeg = (index: number) => {
    setCurrentLegIndex(index);
    setCurrentStepIndex(0);
    setViewMode('driving');
  };

  const getLiveMapHtml = () => {
    if (!mapboxToken || !currentLocation) return '';
    
    const currentLeg = navigationData?.legs[currentLegIndex];
    const destination = currentLeg?.to_stop;
    
    // All stops markers
    const allStopsMarkers = navigationData?.stops.map((stop, index) => ({
      lng: stop.longitude,
      lat: stop.latitude,
      label: (index + 1).toString(),
      name: stop.name || stop.address,
      priority: stop.priority,
      completed: stop.completed,
    })) || [];
    
    const markersJson = JSON.stringify(allStopsMarkers);
    const currentLocJson = JSON.stringify(currentLocation);
    const liveRouteJson = liveRoute?.geometry ? JSON.stringify(liveRoute.geometry) : 'null';
    const fullRouteJson = navigationData?.geometry ? JSON.stringify(navigationData.geometry) : 'null';
    const destJson = destination ? JSON.stringify({ lng: destination.longitude, lat: destination.latitude }) : 'null';
    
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
      width: 28px;
      height: 28px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      color: white;
      font-weight: bold;
      font-size: 12px;
      border: 2px solid white;
      box-shadow: 0 2px 4px rgba(0,0,0,0.3);
    }
    .marker-high { background: #ef4444; }
    .marker-medium { background: #3b82f6; }
    .marker-low { background: #6b7280; }
    .marker-completed { background: #10b981; opacity: 0.6; }
    .current-location {
      width: 24px;
      height: 24px;
      background: #3b82f6;
      border-radius: 50%;
      border: 4px solid white;
      box-shadow: 0 0 20px rgba(59,130,246,0.6);
      animation: pulse 2s infinite;
    }
    @keyframes pulse {
      0% { box-shadow: 0 0 0 0 rgba(59,130,246,0.6); }
      70% { box-shadow: 0 0 0 20px rgba(59,130,246,0); }
      100% { box-shadow: 0 0 0 0 rgba(59,130,246,0); }
    }
    .destination-marker {
      width: 36px;
      height: 36px;
      background: #10b981;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      color: white;
      font-weight: bold;
      border: 3px solid white;
      box-shadow: 0 0 15px rgba(16,185,129,0.5);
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
    
    const center = currentLoc ? [currentLoc.longitude, currentLoc.latitude] : [-74.006, 40.7128];
    
    const map = new mapboxgl.Map({
      container: 'map',
      style: 'mapbox://styles/mapbox/navigation-night-v1',
      center: center,
      zoom: 15,
      pitch: ${isNavigating ? '60' : '0'},
      bearing: 0
    });
    
    map.addControl(new mapboxgl.NavigationControl(), 'top-right');
    
    // Add current location marker
    if (currentLoc) {
      const el = document.createElement('div');
      el.className = 'current-location';
      new mapboxgl.Marker(el)
        .setLngLat([currentLoc.longitude, currentLoc.latitude])
        .addTo(map);
    }
    
    // Add stop markers
    markers.forEach((m, i) => {
      const el = document.createElement('div');
      el.className = 'marker marker-' + m.priority + (m.completed ? ' marker-completed' : '');
      el.textContent = m.label;
      
      new mapboxgl.Marker(el)
        .setLngLat([m.lng, m.lat])
        .setPopup(new mapboxgl.Popup().setHTML('<strong>' + m.name + '</strong>'))
        .addTo(map);
    });
    
    // Add destination marker if navigating
    if (destination && ${isNavigating}) {
      const destEl = document.createElement('div');
      destEl.className = 'destination-marker';
      destEl.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="white"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z"/></svg>';
      new mapboxgl.Marker(destEl)
        .setLngLat([destination.lng, destination.lat])
        .addTo(map);
    }
    
    map.on('load', () => {
      // Add full route (faded)
      if (fullRoute && fullRoute.coordinates) {
        map.addSource('full-route', {
          type: 'geojson',
          data: { type: 'Feature', geometry: fullRoute }
        });
        
        map.addLayer({
          id: 'full-route-bg',
          type: 'line',
          source: 'full-route',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: { 'line-color': '#475569', 'line-width': 6, 'line-opacity': 0.5 }
        });
      }
      
      // Add live route (bright)
      if (liveRoute && liveRoute.coordinates) {
        map.addSource('live-route', {
          type: 'geojson',
          data: { type: 'Feature', geometry: liveRoute }
        });
        
        map.addLayer({
          id: 'live-route-bg',
          type: 'line',
          source: 'live-route',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: { 'line-color': '#1e40af', 'line-width': 8 }
        });
        
        map.addLayer({
          id: 'live-route',
          type: 'line',
          source: 'live-route',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: { 'line-color': '#3b82f6', 'line-width': 5 }
        });
      }
      
      // Fit to show current location and destination
      if (currentLoc && destination && ${isNavigating}) {
        const bounds = new mapboxgl.LngLatBounds();
        bounds.extend([currentLoc.longitude, currentLoc.latitude]);
        bounds.extend([destination.lng, destination.lat]);
        map.fitBounds(bounds, { padding: 80 });
      }
    });
  </script>
</body>
</html>
    `;
  };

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
      width: 28px;
      height: 28px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      color: white;
      font-weight: bold;
      font-size: 12px;
      border: 2px solid white;
      box-shadow: 0 2px 4px rgba(0,0,0,0.3);
    }
    .marker-high { background: #ef4444; }
    .marker-medium { background: #3b82f6; }
    .marker-low { background: #6b7280; }
    .marker-completed { background: #10b981; }
    .current-location {
      width: 20px;
      height: 20px;
      background: #3b82f6;
      border-radius: 50%;
      border: 3px solid white;
      box-shadow: 0 0 15px rgba(59,130,246,0.5);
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
      style: 'mapbox://styles/mapbox/navigation-night-v1',
      center: [${center[0]}, ${center[1]}],
      zoom: 11
    });
    
    // Add current location
    if (currentLoc) {
      const el = document.createElement('div');
      el.className = 'current-location';
      new mapboxgl.Marker(el)
        .setLngLat([currentLoc.longitude, currentLoc.latitude])
        .addTo(map);
    }
    
    // Add stop markers
    markers.forEach((m, i) => {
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
          paint: { 'line-color': '#1e3a5f', 'line-width': 8 }
        });
        
        map.addLayer({
          id: 'route',
          type: 'line',
          source: 'route',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: { 'line-color': '#3b82f6', 'line-width': 5 }
        });
      }
      
      // Fit bounds
      const bounds = new mapboxgl.LngLatBounds();
      if (currentLoc) bounds.extend([currentLoc.longitude, currentLoc.latitude]);
      markers.forEach(m => bounds.extend([m.lng, m.lat]));
      if (markers.length > 0 || currentLoc) {
        map.fitBounds(bounds, { padding: 50 });
      }
    });
  </script>
</body>
</html>
    `;
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#3b82f6" />
          <Text style={styles.loadingText}>Loading navigation...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!navigationData || navigationData.legs.length === 0) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()}>
            <Ionicons name="close" size={28} color="#f8fafc" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Navigation</Text>
          <View style={{ width: 28 }} />
        </View>
        <View style={styles.emptyContainer}>
          <Ionicons name="navigate-outline" size={64} color="#475569" />
          <Text style={styles.emptyTitle}>No Route Available</Text>
          <Text style={styles.emptyText}>
            Add at least 2 stops to start navigation
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => { stopLiveTracking(); router.back(); }}>
          <Ionicons name="close" size={28} color="#f8fafc" />
        </TouchableOpacity>
        <View style={styles.headerTabs}>
          <TouchableOpacity
            style={[styles.tabButton, viewMode === 'overview' && styles.tabButtonActive]}
            onPress={() => setViewMode('overview')}
          >
            <Text style={[styles.tabText, viewMode === 'overview' && styles.tabTextActive]}>
              Overview
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tabButton, viewMode === 'driving' && styles.tabButtonActive]}
            onPress={() => setViewMode('driving')}
          >
            <Text style={[styles.tabText, viewMode === 'driving' && styles.tabTextActive]}>
              Driving
            </Text>
          </TouchableOpacity>
        </View>
        <TouchableOpacity onPress={() => setVoiceEnabled(!voiceEnabled)}>
          <Ionicons 
            name={voiceEnabled ? "volume-high" : "volume-mute"} 
            size={24} 
            color={voiceEnabled ? "#3b82f6" : "#64748b"} 
          />
        </TouchableOpacity>
      </View>

      {viewMode === 'overview' ? (
        <>
          {/* Overview Map */}
          <View style={styles.mapContainer}>
            {mapboxToken ? (
              <MapViewComponent html={getOverviewMapHtml()} style={styles.map} />
            ) : (
              <ActivityIndicator size="large" color="#3b82f6" />
            )}
          </View>

          {/* Route Summary */}
          <View style={styles.summaryCard}>
            <View style={styles.summaryRow}>
              <View style={styles.summaryItem}>
                <Ionicons name="navigate" size={20} color="#3b82f6" />
                <Text style={styles.summaryValue}>
                  {formatDistance(navigationData.total_distance)}
                </Text>
                <Text style={styles.summaryLabel}>Total</Text>
              </View>
              <View style={styles.summaryDivider} />
              <View style={styles.summaryItem}>
                <Ionicons name="time" size={20} color="#10b981" />
                <Text style={styles.summaryValue}>
                  {formatDuration(navigationData.total_duration)}
                </Text>
                <Text style={styles.summaryLabel}>Est. Time</Text>
              </View>
              <View style={styles.summaryDivider} />
              <View style={styles.summaryItem}>
                <Ionicons name="checkmark-circle" size={20} color="#f59e0b" />
                <Text style={styles.summaryValue}>
                  {navigationData.completed_count || 0}/{navigationData.total_stops || navigationData.stops.length}
                </Text>
                <Text style={styles.summaryLabel}>Done</Text>
              </View>
            </View>
          </View>

          {/* Legs List */}
          <ScrollView style={styles.legsList}>
            <Text style={styles.legsTitle}>Route Segments</Text>
            {navigationData.legs.map((leg, index) => (
              <TouchableOpacity
                key={index}
                style={[
                  styles.legCard,
                  leg.to_stop?.completed && styles.legCardCompleted
                ]}
                onPress={() => goToLeg(index)}
              >
                <View style={[
                  styles.legNumber,
                  leg.to_stop?.completed && styles.legNumberCompleted
                ]}>
                  {leg.to_stop?.completed ? (
                    <Ionicons name="checkmark" size={16} color="#fff" />
                  ) : (
                    <Text style={styles.legNumberText}>{index + 1}</Text>
                  )}
                </View>
                <View style={styles.legInfo}>
                  <Text style={styles.legFrom} numberOfLines={1}>
                    {leg.from_stop?.name || leg.from_stop?.address?.split(',')[0] || 'Start'}
                  </Text>
                  <Ionicons name="arrow-down" size={14} color="#64748b" />
                  <Text style={styles.legTo} numberOfLines={1}>
                    {leg.to_stop?.name || leg.to_stop?.address?.split(',')[0] || 'End'}
                  </Text>
                </View>
                <View style={styles.legStats}>
                  <Text style={styles.legDistance}>{formatDistance(leg.distance)}</Text>
                  <Text style={styles.legDuration}>{formatDuration(leg.duration)}</Text>
                </View>
                <Ionicons name="chevron-forward" size={20} color="#64748b" />
              </TouchableOpacity>
            ))}
          </ScrollView>

          {/* Start Navigation Button */}
          <TouchableOpacity
            style={[styles.startButton, isNavigating && styles.stopButton]}
            onPress={isNavigating ? stopLiveTracking : startLiveTracking}
          >
            <Ionicons 
              name={isNavigating ? "stop" : "navigate"} 
              size={24} 
              color="#fff" 
            />
            <Text style={styles.startButtonText}>
              {isNavigating ? 'Stop Navigation' : 'Start Live Navigation'}
            </Text>
          </TouchableOpacity>
        </>
      ) : (
        <>
          {/* Live Driving Map */}
          <View style={styles.drivingMapContainer}>
            {mapboxToken && currentLocation ? (
              <MapViewComponent html={getLiveMapHtml()} style={styles.map} />
            ) : (
              <View style={styles.mapPlaceholder}>
                <ActivityIndicator size="large" color="#3b82f6" />
                <Text style={styles.mapPlaceholderText}>
                  {currentLocation ? 'Loading map...' : 'Getting your location...'}
                </Text>
              </View>
            )}
          </View>

          {/* Current Instruction Card */}
          <View style={styles.instructionCard}>
            {/* Live status indicator */}
            {isNavigating && (
              <View style={styles.liveIndicator}>
                <View style={styles.liveDot} />
                <Text style={styles.liveText}>LIVE</Text>
              </View>
            )}
            
            {currentLeg && (
              <View style={styles.legProgress}>
                <Text style={styles.legProgressText}>
                  Leg {currentLegIndex + 1} of {navigationData.legs.length}
                </Text>
                <Text style={styles.legDestination}>
                  To: {currentLeg.to_stop?.name || currentLeg.to_stop?.address?.split(',')[0]}
                </Text>
                {liveRoute && (
                  <Text style={styles.etaText}>
                    {formatDistance(liveRoute.distance)} • {formatDuration(liveRoute.duration)}
                  </Text>
                )}
              </View>
            )}

            {currentStep && (
              <View style={styles.currentInstruction}>
                <View style={styles.instructionIcon}>
                  <Ionicons
                    name={getManeuverIcon(currentStep.type, currentStep.modifier) as any}
                    size={32}
                    color="#fff"
                  />
                </View>
                <View style={styles.instructionContent}>
                  <Text style={styles.instructionText}>
                    {currentStep.instruction || 'Continue on route'}
                  </Text>
                  <View style={styles.instructionMeta}>
                    <Text style={styles.instructionDistance}>
                      {formatDistance(currentStep.distance)}
                    </Text>
                    {currentStep.name && (
                      <Text style={styles.instructionStreet}>
                        on {currentStep.name}
                      </Text>
                    )}
                  </View>
                </View>
              </View>
            )}
          </View>

          {/* Navigation Controls */}
          <View style={styles.navControls}>
            <TouchableOpacity
              style={[styles.navButton, currentStepIndex === 0 && currentLegIndex === 0 && styles.navButtonDisabled]}
              onPress={prevStep}
              disabled={currentStepIndex === 0 && currentLegIndex === 0}
            >
              <Ionicons name="chevron-back" size={28} color="#fff" />
              <Text style={styles.navButtonText}>Prev</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.liveButton, isNavigating && styles.liveButtonActive]}
              onPress={isNavigating ? stopLiveTracking : startLiveTracking}
            >
              <Ionicons 
                name={isNavigating ? "pause" : "play"} 
                size={28} 
                color="#fff" 
              />
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.navButton,
                styles.navButtonNext,
                currentStepIndex === totalSteps - 1 && currentLegIndex === navigationData.legs.length - 1 && styles.navButtonDisabled
              ]}
              onPress={nextStep}
              disabled={currentStepIndex === totalSteps - 1 && currentLegIndex === navigationData.legs.length - 1}
            >
              <Text style={styles.navButtonText}>Next</Text>
              <Ionicons name="chevron-forward" size={28} color="#fff" />
            </TouchableOpacity>
          </View>
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0f172a',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    color: '#94a3b8',
    marginTop: 16,
    fontSize: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1e293b',
  },
  headerTitle: {
    color: '#f8fafc',
    fontSize: 18,
    fontWeight: '600',
  },
  headerTabs: {
    flexDirection: 'row',
    backgroundColor: '#1e293b',
    borderRadius: 8,
    padding: 4,
  },
  tabButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 6,
  },
  tabButtonActive: {
    backgroundColor: '#3b82f6',
  },
  tabText: {
    color: '#94a3b8',
    fontSize: 14,
    fontWeight: '600',
  },
  tabTextActive: {
    color: '#fff',
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
  },
  emptyTitle: {
    color: '#f8fafc',
    fontSize: 20,
    fontWeight: '600',
    marginTop: 16,
  },
  emptyText: {
    color: '#94a3b8',
    fontSize: 14,
    textAlign: 'center',
    marginTop: 8,
  },
  mapContainer: {
    height: SCREEN_HEIGHT * 0.35,
    borderRadius: 16,
    overflow: 'hidden',
    margin: 16,
    marginBottom: 0,
  },
  drivingMapContainer: {
    flex: 1,
    maxHeight: SCREEN_HEIGHT * 0.4,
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
  summaryCard: {
    backgroundColor: '#1e293b',
    margin: 16,
    borderRadius: 16,
    padding: 16,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  summaryItem: {
    alignItems: 'center',
  },
  summaryValue: {
    color: '#f8fafc',
    fontSize: 18,
    fontWeight: 'bold',
    marginTop: 4,
  },
  summaryLabel: {
    color: '#64748b',
    fontSize: 12,
  },
  summaryDivider: {
    width: 1,
    height: 40,
    backgroundColor: '#334155',
  },
  legsList: {
    flex: 1,
    paddingHorizontal: 16,
  },
  legsTitle: {
    color: '#94a3b8',
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 12,
  },
  legCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1e293b',
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
  },
  legCardCompleted: {
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    borderWidth: 1,
    borderColor: '#10b981',
  },
  legNumber: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#3b82f6',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  legNumberCompleted: {
    backgroundColor: '#10b981',
  },
  legNumberText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 14,
  },
  legInfo: {
    flex: 1,
  },
  legFrom: {
    color: '#f8fafc',
    fontSize: 14,
    fontWeight: '500',
  },
  legTo: {
    color: '#94a3b8',
    fontSize: 13,
  },
  legStats: {
    alignItems: 'flex-end',
    marginRight: 8,
  },
  legDistance: {
    color: '#f8fafc',
    fontSize: 14,
    fontWeight: '600',
  },
  legDuration: {
    color: '#64748b',
    fontSize: 12,
  },
  startButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#10b981',
    margin: 16,
    paddingVertical: 16,
    borderRadius: 12,
    gap: 12,
  },
  stopButton: {
    backgroundColor: '#ef4444',
  },
  startButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '600',
  },
  instructionCard: {
    backgroundColor: '#1e293b',
    margin: 16,
    borderRadius: 16,
    padding: 16,
  },
  liveIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#ef4444',
    marginRight: 8,
  },
  liveText: {
    color: '#ef4444',
    fontSize: 12,
    fontWeight: '700',
  },
  legProgress: {
    borderBottomWidth: 1,
    borderBottomColor: '#334155',
    paddingBottom: 12,
    marginBottom: 12,
  },
  legProgressText: {
    color: '#64748b',
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  legDestination: {
    color: '#f8fafc',
    fontSize: 14,
    marginTop: 4,
  },
  etaText: {
    color: '#10b981',
    fontSize: 14,
    fontWeight: '600',
    marginTop: 4,
  },
  currentInstruction: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  instructionIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#3b82f6',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  instructionContent: {
    flex: 1,
  },
  instructionText: {
    color: '#f8fafc',
    fontSize: 18,
    fontWeight: '600',
  },
  instructionMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    gap: 8,
  },
  instructionDistance: {
    color: '#10b981',
    fontSize: 14,
    fontWeight: '600',
  },
  instructionStreet: {
    color: '#94a3b8',
    fontSize: 14,
  },
  navControls: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 16,
    gap: 12,
  },
  navButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#334155',
    paddingVertical: 14,
    borderRadius: 12,
    gap: 4,
  },
  navButtonNext: {
    backgroundColor: '#3b82f6',
  },
  navButtonDisabled: {
    opacity: 0.4,
  },
  navButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  liveButton: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#10b981',
    justifyContent: 'center',
    alignItems: 'center',
  },
  liveButtonActive: {
    backgroundColor: '#ef4444',
  },
});
