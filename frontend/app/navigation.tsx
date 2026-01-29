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
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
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
  waypoints: any[];
}

type ViewMode = 'overview' | 'driving';

export default function NavigationScreen() {
  const router = useRouter();
  const { stops } = useStopsStore();
  const [loading, setLoading] = useState(true);
  const [navigationData, setNavigationData] = useState<NavigationData | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('overview');
  const [currentLegIndex, setCurrentLegIndex] = useState(0);
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [mapboxToken, setMapboxToken] = useState('');

  useEffect(() => {
    fetchMapboxToken();
    fetchNavigationData();
  }, []);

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

  const getOverviewMapHtml = () => {
    if (!navigationData || !mapboxToken) return '';
    
    const center = navigationData.stops.length > 0
      ? [navigationData.stops[0].longitude, navigationData.stops[0].latitude]
      : [-74.006, 40.7128];
    
    const markersJson = JSON.stringify(navigationData.stops.map((stop, index) => ({
      lng: stop.longitude,
      lat: stop.latitude,
      label: (index + 1).toString(),
      name: stop.name || stop.address,
      priority: stop.priority,
    })));
    
    const routeJson = navigationData.geometry ? JSON.stringify(navigationData.geometry) : 'null';
    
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
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    mapboxgl.accessToken = '${mapboxToken}';
    
    const map = new mapboxgl.Map({
      container: 'map',
      style: 'mapbox://styles/mapbox/navigation-night-v1',
      center: [${center[0]}, ${center[1]}],
      zoom: 11
    });
    
    const markers = ${markersJson};
    const routeGeometry = ${routeJson};
    
    markers.forEach((m, i) => {
      const el = document.createElement('div');
      el.className = 'marker marker-' + m.priority;
      el.textContent = m.label;
      
      new mapboxgl.Marker(el)
        .setLngLat([m.lng, m.lat])
        .addTo(map);
    });
    
    map.on('load', () => {
      if (routeGeometry && routeGeometry.coordinates) {
        map.addSource('route', {
          type: 'geojson',
          data: {
            type: 'Feature',
            geometry: routeGeometry
          }
        });
        
        map.addLayer({
          id: 'route-outline',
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
      
      if (markers.length > 0) {
        const bounds = new mapboxgl.LngLatBounds();
        markers.forEach(m => bounds.extend([m.lng, m.lat]));
        map.fitBounds(bounds, { padding: 40 });
      }
    });
  </script>
</body>
</html>
    `;
  };

  const getDrivingMapHtml = () => {
    if (!currentStep || !mapboxToken || !currentLeg) return '';
    
    const center = currentStep.location.length >= 2 
      ? currentStep.location 
      : [-74.006, 40.7128];
    
    const stepGeometry = currentStep.geometry?.coordinates 
      ? JSON.stringify(currentStep.geometry) 
      : 'null';
    
    // Show next few steps on map
    const upcomingSteps = currentLeg.steps.slice(currentStepIndex, currentStepIndex + 5);
    const stepsJson = JSON.stringify(upcomingSteps.map(s => ({
      location: s.location,
      type: s.type,
    })));
    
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
    .current-marker {
      width: 20px;
      height: 20px;
      background: #3b82f6;
      border-radius: 50%;
      border: 3px solid white;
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
      style: 'mapbox://styles/mapbox/navigation-night-v1',
      center: [${center[0]}, ${center[1]}],
      zoom: 16,
      pitch: 45,
      bearing: 0
    });
    
    const stepGeometry = ${stepGeometry};
    const steps = ${stepsJson};
    
    // Current position marker
    const el = document.createElement('div');
    el.className = 'current-marker';
    new mapboxgl.Marker(el)
      .setLngLat([${center[0]}, ${center[1]}])
      .addTo(map);
    
    map.on('load', () => {
      if (stepGeometry && stepGeometry.coordinates) {
        map.addSource('step-route', {
          type: 'geojson',
          data: { type: 'Feature', geometry: stepGeometry }
        });
        
        map.addLayer({
          id: 'step-route',
          type: 'line',
          source: 'step-route',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: { 'line-color': '#10b981', 'line-width': 6 }
        });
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
        <TouchableOpacity onPress={() => router.back()}>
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
        <View style={{ width: 28 }} />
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
                <Ionicons name="location" size={20} color="#f59e0b" />
                <Text style={styles.summaryValue}>{navigationData.stops.length}</Text>
                <Text style={styles.summaryLabel}>Stops</Text>
              </View>
            </View>
          </View>

          {/* Legs List */}
          <ScrollView style={styles.legsList}>
            <Text style={styles.legsTitle}>Route Segments</Text>
            {navigationData.legs.map((leg, index) => (
              <TouchableOpacity
                key={index}
                style={styles.legCard}
                onPress={() => goToLeg(index)}
              >
                <View style={styles.legNumber}>
                  <Text style={styles.legNumberText}>{index + 1}</Text>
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
            style={styles.startButton}
            onPress={() => setViewMode('driving')}
          >
            <Ionicons name="navigate" size={24} color="#fff" />
            <Text style={styles.startButtonText}>Start Navigation</Text>
          </TouchableOpacity>
        </>
      ) : (
        <>
          {/* Driving Map */}
          <View style={styles.drivingMapContainer}>
            {mapboxToken ? (
              <MapViewComponent html={getDrivingMapHtml()} style={styles.map} />
            ) : (
              <ActivityIndicator size="large" color="#3b82f6" />
            )}
          </View>

          {/* Current Instruction Card */}
          <View style={styles.instructionCard}>
            {currentLeg && (
              <View style={styles.legProgress}>
                <Text style={styles.legProgressText}>
                  Leg {currentLegIndex + 1} of {navigationData.legs.length}
                </Text>
                <Text style={styles.legDestination}>
                  To: {currentLeg.to_stop?.name || currentLeg.to_stop?.address?.split(',')[0]}
                </Text>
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

            <View style={styles.stepProgress}>
              <Text style={styles.stepProgressText}>
                Step {currentStepIndex + 1} of {totalSteps}
              </Text>
            </View>
          </View>

          {/* Navigation Controls */}
          <View style={styles.navControls}>
            <TouchableOpacity
              style={[styles.navButton, currentStepIndex === 0 && currentLegIndex === 0 && styles.navButtonDisabled]}
              onPress={prevStep}
              disabled={currentStepIndex === 0 && currentLegIndex === 0}
            >
              <Ionicons name="chevron-back" size={28} color="#fff" />
              <Text style={styles.navButtonText}>Previous</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.overviewButton}
              onPress={() => setViewMode('overview')}
            >
              <Ionicons name="map" size={24} color="#3b82f6" />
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
  legNumber: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#3b82f6',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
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
    backgroundColor: '#3b82f6',
    margin: 16,
    paddingVertical: 16,
    borderRadius: 12,
    gap: 12,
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
  stepProgress: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#334155',
  },
  stepProgressText: {
    color: '#64748b',
    fontSize: 12,
    textAlign: 'center',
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
  overviewButton: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#1e293b',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#3b82f6',
  },
});
