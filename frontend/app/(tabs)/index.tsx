import React, { useEffect, useState, useCallback, useRef, useMemo } from 'react';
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
  Share,
  Linking,
  Modal,
  FlatList,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as Speech from 'expo-speech';
import * as Haptics from 'expo-haptics';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useAuth } from '../../src/context/AuthContext';
import { useStopsStore, Stop } from '../../src/store/stopsStore';
import { MapViewComponent, MapViewRef } from '../../src/components/MapView';
import { DrawingOverlay } from '../../src/components/DrawingOverlay';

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

interface OptimizationHub {
  id: string;
  latitude: number;
  longitude: number;
  order: number;
  address?: string;
}

export default function RouteScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { stops, loading, fetchStops, optimizeRoute, optimizing, completeStop, deleteAllStops } = useStopsStore();
  const [mapboxToken, setMapboxToken] = useState('');
  const [routeGeometry, setRouteGeometry] = useState<any>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [routeStats, setRouteStats] = useState<{ distance: number; duration: number } | null>(null);
  const [sidebarExpanded, setSidebarExpanded] = useState(true);
  const [stopsCollapsed, setStopsCollapsed] = useState(false);
  const [collapsedSuburbs, setCollapsedSuburbs] = useState<Set<string>>(new Set());
  const [selectedStopModal, setSelectedStopModal] = useState<any>(null);
  
  // Toggle suburb collapse/expand
  const toggleSuburbCollapse = (suburb: string) => {
    setCollapsedSuburbs(prev => {
      const newSet = new Set(prev);
      if (newSet.has(suburb)) {
        newSet.delete(suburb);
      } else {
        newSet.add(suburb);
      }
      return newSet;
    });
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };
  
  // View mode
  const [viewMode, setViewMode] = useState<ViewMode>('planning');
  
  // Algorithm selection
  const [showAlgorithmPicker, setShowAlgorithmPicker] = useState(false);
  const [selectedAlgorithm, setSelectedAlgorithm] = useState<
    'auto' | 'nearest_neighbor' | 'two_opt' | 'simulated_annealing' | 'genetic' | 'clarke_wright' | 'mapbox' | 'generoute'
  >('auto');
  
  // Navigation state
  const [navigationData, setNavigationData] = useState<NavigationData | null>(null);
  const [currentLegIndex, setCurrentLegIndex] = useState(0);
  const [currentLocation, setCurrentLocation] = useState<{ latitude: number; longitude: number; heading?: number } | null>(null);
  const [liveRoute, setLiveRoute] = useState<LiveRoute | null>(null);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [isNavigating, setIsNavigating] = useState(false);
  const [currentSpeed, setCurrentSpeed] = useState(0);
  const [isRerouting, setIsRerouting] = useState(false);
  const [traveledPath, setTraveledPath] = useState<Array<{lng: number; lat: number}>>([]);
  const [undoHistory, setUndoHistory] = useState<Array<{type: string; legIndex: number; stopId?: string}>>([]);
  const [isDragMode, setIsDragMode] = useState(false);
  const [nightMode, setNightMode] = useState(false);
  const [showNotesPreview, setShowNotesPreview] = useState(false);
  const [isMapReady, setIsMapReady] = useState(false);
  const [immersiveMode, setImmersiveMode] = useState(false); // For hiding UI during navigation
  const [mapStyle, setMapStyle] = useState<'streets' | 'satellite' | 'hybrid'>('streets');
  
  // Optimization Hubs State - Sequential waypoints for segmented optimization
  const [optimizationHubs, setOptimizationHubs] = useState<OptimizationHub[]>([]);
  const [showHubsPanel, setShowHubsPanel] = useState(false);
  
  // Route Refinement State - Lasso draw sections
  const [isRefineMode, setIsRefineMode] = useState(false);
  const [isActivelyDrawing, setIsActivelyDrawing] = useState(false); // True when user taps "Start Drawing"
  const [isDrawing, setIsDrawing] = useState(false);
  const [drawnSections, setDrawnSections] = useState<{
    id: number;
    stopIds: string[];
    color: string;
    polygon: { lat: number; lng: number }[];
  }[]>([]);
  const [currentDrawPath, setCurrentDrawPath] = useState<{ lat: number; lng: number }[]>([]);
  
  // Map Alerts State
  const [mapAlerts, setMapAlerts] = useState<any[]>([]);
  const [showAlertModal, setShowAlertModal] = useState(false);
  const [nearbyAlert, setNearbyAlert] = useState<any | null>(null);
  const [alertWarningDismissed, setAlertWarningDismissed] = useState<Set<string>>(new Set());
  const lastAlertFetch = useRef<number>(0);
  const alertCheckInterval = useRef<ReturnType<typeof setInterval> | null>(null);
  
  // Alert types with icons
  const ALERT_TYPES = [
    { type: 'police', label: 'Police', icon: 'shield', color: '#3b82f6' },
    { type: 'speed_camera_fixed', label: 'Speed Camera', icon: 'camera', color: '#ef4444' },
    { type: 'speed_camera_mobile', label: 'Mobile Camera', icon: 'videocam', color: '#f97316' },
    { type: 'hazard', label: 'Hazard', icon: 'warning', color: '#eab308' },
    { type: 'accident', label: 'Accident', icon: 'car', color: '#dc2626' },
    { type: 'road_work', label: 'Road Work', icon: 'construct', color: '#f59e0b' },
  ];
  
  // Section colors
  const SECTION_COLORS = ['#ef4444', '#3b82f6', '#22c55e', '#f97316', '#a855f7', '#06b6d4', '#ec4899', '#eab308'];
  
  const locationSubscription = useRef<Location.LocationSubscription | null>(null);
  const lastSpokenInstruction = useRef<string>('');
  const mapRef = useRef<MapViewRef>(null);
  const mapContainerLayoutRef = useRef<{ width: number; height: number }>({ width: 0, height: 0 });
  const initialLocationRef = useRef<{ latitude: number; longitude: number; heading?: number } | null>(null);
  const lastMapUpdateRef = useRef<number>(0);
  const pendingUpdateRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  
  // Algorithm info
  const algorithms = [
    { id: 'auto', name: '🤖 Auto Select', desc: 'Best algorithm for your route size' },
    { id: 'generoute', name: '🚀 Generoute', desc: 'Cloud-based, real road optimization' },
    { id: 'mapbox', name: '🗺️ Mapbox Optimize', desc: 'Road-based, up to 12 stops' },
    { id: 'nearest_neighbor', name: '📍 Nearest Neighbor', desc: 'Fast, greedy - good for 50+ stops' },
    { id: 'two_opt', name: '🔄 2-Opt', desc: 'Segment reversal - good quality' },
    { id: 'simulated_annealing', name: '🔥 Simulated Annealing', desc: 'Meta-heuristic - medium routes' },
    { id: 'genetic', name: '🧬 Genetic Algorithm', desc: 'Evolutionary - complex routes' },
    { id: 'clarke_wright', name: '🏭 Clarke-Wright', desc: 'VRP savings - depot routes' },
  ];
  
  // Animation values
  const sidebarAnim = useRef(new Animated.Value(1)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;

  // Throttled map updates - batch location, route, and path updates together
  // This prevents rapid-fire updates that cause lag
  const throttledMapUpdate = useCallback(() => {
    if (!mapRef.current || viewMode !== 'navigating' || !isMapReady) {
      console.log('[MapUpdate] Skipped: mapRef=', !!mapRef.current, 'viewMode=', viewMode, 'isMapReady=', isMapReady);
      return;
    }
    
    const now = Date.now();
    const timeSinceLastUpdate = now - lastMapUpdateRef.current;
    
    // Minimum 100ms between updates for smooth performance
    if (timeSinceLastUpdate < 100) {
      // Schedule update for later if one isn't already pending
      if (!pendingUpdateRef.current) {
        pendingUpdateRef.current = setTimeout(() => {
          pendingUpdateRef.current = null;
          throttledMapUpdate();
        }, 100 - timeSinceLastUpdate);
      }
      return;
    }
    
    lastMapUpdateRef.current = now;
    
    // Batch all updates into single call
    if (currentLocation) {
      console.log('[MapUpdate] Updating location:', currentLocation.latitude.toFixed(5), currentLocation.longitude.toFixed(5));
      mapRef.current.updateLocation(currentLocation);
    }
    if (liveRoute?.geometry) {
      console.log('[MapUpdate] Updating live route with', liveRoute.geometry.coordinates?.length || 0, 'coordinates');
      mapRef.current.updateLiveRoute(liveRoute.geometry);
    }
    if (traveledPath.length > 0) {
      console.log('[MapUpdate] Updating traveled path with', traveledPath.length, 'points');
      mapRef.current.updateTraveledPath(traveledPath);
    }
  }, [viewMode, currentLocation, liveRoute, traveledPath, isMapReady]);

  // Update map via throttled batch updates
  useEffect(() => {
    if (viewMode === 'navigating') {
      throttledMapUpdate();
    }
    
    // Cleanup pending updates on unmount
    return () => {
      if (pendingUpdateRef.current) {
        clearTimeout(pendingUpdateRef.current);
        pendingUpdateRef.current = null;
      }
    };
  }, [currentLocation, liveRoute, traveledPath, viewMode, throttledMapUpdate]);

  // Reset map ready state when viewMode changes (map HTML is regenerated)
  useEffect(() => {
    setIsMapReady(false);
  }, [viewMode]);

  // Fetch initial route when map becomes ready during navigation
  useEffect(() => {
    if (isMapReady && viewMode === 'navigating' && currentLocation && navigationData) {
      console.log('[Init] Map ready, fetching initial route...');
      updateLiveRoute(currentLocation);
    }
  }, [isMapReady, viewMode, navigationData]);

  // Sync drawing mode state with the map's WebView (only when actively drawing)
  useEffect(() => {
    if (isMapReady && viewMode === 'planning' && mapRef.current) {
      const script = `
        if (window.setDrawingMode) {
          window.setDrawingMode(${isActivelyDrawing});
        }
        if (window.renderSections) {
          window.renderSections(${JSON.stringify(drawnSections)});
        }
      `;
      mapRef.current.injectJS(script);
    }
  }, [isMapReady, viewMode, isActivelyDrawing, drawnSections]);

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
      console.log('Fetching mapbox token from:', `${BACKEND_URL}/api/mapbox-token`);
      const response = await fetch(`${BACKEND_URL}/api/mapbox-token`);
      const data = await response.json();
      console.log('Mapbox token received:', data.token ? 'Yes' : 'No');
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

  const getAuthHeaders = async (): Promise<Record<string, string>> => {
    const token = await AsyncStorage.getItem('session_token');
    return token ? { 'Authorization': `Bearer ${token}` } : {};
  };

  const fetchNavigationData = async () => {
    try {
      const headers = await getAuthHeaders();
      // Include current location in navigation request
      let url = `${BACKEND_URL}/api/navigation`;
      if (currentLocation) {
        url += `?current_lat=${currentLocation.latitude}&current_lng=${currentLocation.longitude}`;
      }
      const response = await fetch(url, { headers });
      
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

  // Helper to calculate distance between two points in meters
  const calculateDistance = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
    const R = 6371000; // Earth's radius in meters
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
              Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
              Math.sin(dLon/2) * Math.sin(dLon/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    return R * c;
  };

  const handleOptimize = async () => {
    if (stops.length < 2) {
      Alert.alert('Not enough stops', 'Add at least 2 stops to optimize your route.');
      return;
    }
    
    // Get current location before optimizing
    let userLocation = currentLocation;
    if (!userLocation) {
      try {
        const location = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        });
        userLocation = {
          latitude: location.coords.latitude,
          longitude: location.coords.longitude,
        };
        setCurrentLocation(userLocation);
      } catch (error) {
        console.log('Could not get current location');
      }
    }
    
    // Pass current location and hubs to optimization
    const result = await optimizeRoute({
      algorithm: selectedAlgorithm,
      currentLatitude: userLocation?.latitude,
      currentLongitude: userLocation?.longitude,
      useCurrentLocation: !!userLocation,
      hubs: optimizationHubs.length > 0 ? optimizationHubs.map(h => ({
        id: h.id,
        latitude: h.latitude,
        longitude: h.longitude,
        order: h.order,
      })) : undefined,
    });
    
    if (result && result.stops) {
      // Backend already updates the order in database, just refresh stops
      await fetchStops();
      
      // Show optimization result
      Alert.alert(
        '🚀 Route Optimized',
        `Algorithm: ${result.algorithm}\n` +
        `Total distance: ${result.total_distance_km} km\n` +
        `${result.reasoning}`,
        [
          { text: 'Done', style: 'cancel' },
          { 
            text: '✏️ Refine', 
            style: 'default',
            onPress: () => {
              enterRefineMode();
            }
          }
        ]
      );
      
      // Check if there's a nearby stop that's not first in the optimized route
      if (userLocation && stops.length > 0) {
        const NEARBY_THRESHOLD = 500; // 500 meters
        
        // Find all stops within threshold
        const nearbyStops = stops
          .map((stop, index) => ({
            stop,
            index,
            distance: calculateDistance(
              userLocation!.latitude,
              userLocation!.longitude,
              stop.latitude,
              stop.longitude
            )
          }))
          .filter(s => s.distance <= NEARBY_THRESHOLD)
          .sort((a, b) => a.distance - b.distance);
        
        // If there's a nearby stop and it's not the first in the optimized order
        if (nearbyStops.length > 0) {
          const closestStop = nearbyStops[0];
          const firstOptimizedStop = stops[0]; // After optimization, stops are reordered
          
          // Check if the closest stop is not the first one
          if (closestStop.stop.id !== firstOptimizedStop.id) {
            const distanceText = closestStop.distance < 100 
              ? `${Math.round(closestStop.distance)}m` 
              : `${(closestStop.distance / 1000).toFixed(1)}km`;
            
            Alert.alert(
              '📍 Nearby Stop Detected',
              `"${closestStop.stop.name || closestStop.stop.address.split(',')[0]}" is only ${distanceText} away from you.\n\nWould you like to start with this stop instead?`,
              [
                {
                  text: 'Keep Current Order',
                  style: 'cancel',
                },
                {
                  text: 'Start Here',
                  style: 'default',
                  onPress: async () => {
                    // Move the nearby stop to the first position
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                    const headers = await getAuthHeaders();
                    const newOrder = [
                      closestStop.stop.id,
                      ...stops.filter(s => s.id !== closestStop.stop.id).map(s => s.id)
                    ];
                    
                    try {
                      await fetch(`${BACKEND_URL}/api/stops/reorder`, {
                        method: 'POST',
                        headers: { ...headers, 'Content-Type': 'application/json' },
                        body: JSON.stringify({ stop_ids: newOrder }),
                      });
                      await fetchStops();
                      fetchRouteDirections();
                      Alert.alert('✅ Route Updated', `"${closestStop.stop.name || 'Nearby stop'}" is now your first stop.`);
                    } catch (error) {
                      console.error('Reorder error:', error);
                    }
                  },
                },
              ]
            );
            return; // Don't show the regular optimization alert
          }
        }
      }
      
      Alert.alert(
        '✨ Route Optimized!',
        `${result.reasoning}\n\nTotal distance: ${result.total_distance_km} km`,
        [
          { text: 'Done', style: 'cancel' },
          { 
            text: '✏️ Refine Route', 
            style: 'default',
            onPress: () => {
              enterRefineMode();
            }
          }
        ]
      );
      fetchRouteDirections();
    }
  };

  // Clear all stops and start new route
  const handleNewRoute = async () => {
    console.log('handleNewRoute called, stops.length:', stops.length);
    if (stops.length === 0) {
      Alert.alert('No Stops', 'There are no stops to clear.');
      return;
    }

    Alert.alert(
      '🗑️ Start New Route?',
      `This will delete all ${stops.length} stop${stops.length > 1 ? 's' : ''} from your current route. This action cannot be undone.`,
      [
        {
          text: 'Cancel',
          style: 'cancel',
        },
        {
          text: 'Clear All',
          style: 'destructive',
          onPress: async () => {
            console.log('Clear All pressed');
            try {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
              
              // Get auth token directly
              const token = await AsyncStorage.getItem('session_token');
              console.log('Token exists:', !!token);
              
              const BACKEND = process.env.EXPO_PUBLIC_BACKEND_URL || '';
              console.log('BACKEND_URL:', BACKEND);
              
              const response = await fetch(`${BACKEND}/api/stops`, {
                method: 'DELETE',
                headers: {
                  'Content-Type': 'application/json',
                  ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
                },
              });
              
              console.log('Delete response status:', response.status);
              
              if (response.ok) {
                // Clear local state
                setRouteGeometry(null);
                setRouteStats(null);
                // Refresh stops from server
                await fetchStops();
                Alert.alert('✅ Route Cleared', 'All stops have been deleted. Ready for a new route!');
              } else {
                const errorText = await response.text();
                console.error('Delete error:', errorText);
                Alert.alert('Error', `Failed to clear stops: ${response.status}`);
              }
            } catch (error) {
              console.error('Delete all stops error:', error);
              Alert.alert('Error', 'Failed to clear stops. Please try again.');
            }
          },
        },
      ]
    );
  };

  // ========== ROUTE REFINEMENT FUNCTIONS ==========
  
  // Check if a point is inside a polygon (ray casting algorithm)
  const isPointInPolygon = (point: { lat: number; lng: number }, polygon: { lat: number; lng: number }[]): boolean => {
    if (polygon.length < 3) return false;
    
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const xi = polygon[i].lng, yi = polygon[i].lat;
      const xj = polygon[j].lng, yj = polygon[j].lat;
      
      if (((yi > point.lat) !== (yj > point.lat)) &&
          (point.lng < (xj - xi) * (point.lat - yi) / (yj - yi) + xi)) {
        inside = !inside;
      }
    }
    return inside;
  };
  
  // Enter refine mode
  const enterRefineMode = () => {
    if (stops.length < 2) {
      Alert.alert('Not Enough Stops', 'Add at least 2 stops before refining your route.');
      return;
    }
    setIsRefineMode(true);
    setIsActivelyDrawing(false);
    setDrawnSections([]);
    setCurrentDrawPath([]);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  };
  
  // Exit refine mode
  const exitRefineMode = () => {
    setIsRefineMode(false);
    setIsActivelyDrawing(false);
    setIsDrawing(false);
    setDrawnSections([]);
    setCurrentDrawPath([]);
    // Ensure sidebar is expanded when it reappears
    setSidebarExpanded(true);
    sidebarAnim.setValue(1);
    // Clear all drawn layers from the map
    if (mapRef.current) {
      mapRef.current.injectJS(`
        (function() {
          try {
            // Remove drawing overlay layers
            if (map.getLayer('drawing-fill')) map.removeLayer('drawing-fill');
            if (map.getLayer('drawing-line')) map.removeLayer('drawing-line');
            if (map.getSource('drawing')) map.removeSource('drawing');
            // Remove all section layers
            var layers = map.getStyle().layers || [];
            layers.forEach(function(l) {
              if (l.id && l.id.indexOf('drawn-section') === 0) {
                map.removeLayer(l.id);
              }
            });
            var sources = Object.keys(map.getStyle().sources || {});
            sources.forEach(function(s) {
              if (s.indexOf('drawn-section') === 0) {
                map.removeSource(s);
              }
            });
            // Clear canvas
            var canvas = document.getElementById('draw-canvas');
            if (canvas) {
              var ctx = canvas.getContext('2d');
              ctx.clearRect(0, 0, canvas.width, canvas.height);
            }
            // Disable drawing mode
            if (window.setDrawingMode) window.setDrawingMode(false);
          } catch(e) { console.log('Cleanup error:', e); }
        })();
      `);
    }
  };
  
  // Start freehand drawing
  const startFreehandDrawing = () => {
    setIsActivelyDrawing(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };
  
  // Stop freehand drawing (when section is complete or cancelled)
  const stopFreehandDrawing = () => {
    setIsActivelyDrawing(false);
  };
  
  // Handle completing a lasso drawing
  const completeLassoDrawing = (polygon: { lat: number; lng: number }[]) => {
    if (polygon.length < 3) return;
    
    // Stop drawing mode after completing
    setIsActivelyDrawing(false);
    
    // Find stops inside the polygon
    const stopsInside = stops.filter(stop => 
      isPointInPolygon({ lat: stop.latitude, lng: stop.longitude }, polygon)
    );
    
    if (stopsInside.length === 0) {
      Alert.alert('No Stops Selected', 'Draw around stops to include them in a section.');
      return;
    }
    
    // Check if any stops are already in a section
    const alreadySelectedIds = new Set(drawnSections.flatMap(s => s.stopIds));
    const newStopIds = stopsInside
      .filter(s => !alreadySelectedIds.has(s.id))
      .map(s => s.id);
    
    if (newStopIds.length === 0) {
      Alert.alert('Stops Already Selected', 'These stops are already in another section.');
      return;
    }
    
    const sectionNumber = drawnSections.length + 1;
    const newSection = {
      id: sectionNumber,
      stopIds: newStopIds,
      color: SECTION_COLORS[(sectionNumber - 1) % SECTION_COLORS.length],
      polygon: polygon,
    };
    
    setDrawnSections(prev => [...prev, newSection]);
    setCurrentDrawPath([]);
    setIsDrawing(false);
    
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };
  
  // ===================== Map Alerts Functions =====================
  
  // Fetch alerts near current location
  const fetchNearbyAlerts = useCallback(async (lat: number, lng: number) => {
    const now = Date.now();
    // Only fetch every 30 seconds
    if (now - lastAlertFetch.current < 30000) return;
    lastAlertFetch.current = now;
    
    try {
      const response = await fetch(
        `${BACKEND_URL}/api/alerts?lat=${lat}&lng=${lng}&radius_km=10`
      );
      if (response.ok) {
        const alerts = await response.json();
        setMapAlerts(alerts);
        console.log('[Alerts] Fetched', alerts.length, 'alerts nearby');
      }
    } catch (error) {
      console.error('[Alerts] Error fetching:', error);
    }
  }, []);
  
  // Report a new alert
  const reportAlert = async (type: string) => {
    if (!currentLocation) {
      Alert.alert('Location Required', 'Your location is needed to report an alert.');
      return;
    }
    
    try {
      const response = await fetch(`${BACKEND_URL}/api/alerts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type,
          latitude: currentLocation.latitude,
          longitude: currentLocation.longitude,
        }),
      });
      
      if (response.ok) {
        const alert = await response.json();
        setMapAlerts(prev => [...prev, alert]);
        setShowAlertModal(false);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        
        // Show confirmation
        const alertType = ALERT_TYPES.find(a => a.type === type);
        Alert.alert('Alert Reported', `${alertType?.label || 'Alert'} reported successfully. Thank you!`);
      } else {
        Alert.alert('Error', 'Failed to report alert. Please try again.');
      }
    } catch (error) {
      console.error('[Alerts] Error reporting:', error);
      Alert.alert('Error', 'Failed to report alert. Please try again.');
    }
  };
  
  // Confirm an alert still exists
  const confirmAlert = async (alertId: string) => {
    try {
      const response = await fetch(`${BACKEND_URL}/api/alerts/${alertId}/confirm`, {
        method: 'POST',
      });
      if (response.ok) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        setNearbyAlert(null);
        setAlertWarningDismissed(prev => new Set(prev).add(alertId));
      }
    } catch (error) {
      console.error('[Alerts] Error confirming:', error);
    }
  };
  
  // Dismiss an alert (not there)
  const dismissAlert = async (alertId: string) => {
    try {
      const response = await fetch(`${BACKEND_URL}/api/alerts/${alertId}/dismiss`, {
        method: 'POST',
      });
      if (response.ok) {
        setMapAlerts(prev => prev.filter(a => a.id !== alertId));
        setNearbyAlert(null);
        setAlertWarningDismissed(prev => new Set(prev).add(alertId));
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      }
    } catch (error) {
      console.error('[Alerts] Error dismissing:', error);
    }
  };
  
  // Check proximity to alerts and show warning
  const checkAlertProximity = useCallback((lat: number, lng: number) => {
    if (mapAlerts.length === 0) return;
    
    const WARNING_DISTANCE_METERS = 500; // Warn within 500m
    
    for (const alert of mapAlerts) {
      // Skip already dismissed warnings
      if (alertWarningDismissed.has(alert.id)) continue;
      
      const distance = alert.distance_meters || 
        calculateDistance(lat, lng, alert.latitude, alert.longitude);
      
      if (distance <= WARNING_DISTANCE_METERS) {
        setNearbyAlert({ ...alert, distance_meters: distance });
        
        // Speak warning
        const alertType = ALERT_TYPES.find(a => a.type === alert.type);
        const distanceText = distance < 100 ? 'nearby' : `${Math.round(distance)} meters ahead`;
        Speech.speak(`Warning: ${alertType?.label || 'Alert'} ${distanceText}`, {
          language: 'en',
          rate: 1.1,
        });
        
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        break; // Only show one warning at a time
      }
    }
  }, [mapAlerts, alertWarningDismissed]);
  
  // ===================== End Map Alerts Functions =====================
  
  // Undo last section
  const undoLastSection = () => {
    if (drawnSections.length === 0) return;
    setDrawnSections(prev => prev.slice(0, -1));
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };
  
  // Clear all sections
  const clearAllSections = () => {
    setDrawnSections([]);
    setCurrentDrawPath([]);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  };
  
  // Apply sections and re-optimize
  const applySections = async () => {
    if (drawnSections.length === 0) {
      Alert.alert('No Sections', 'Draw sections on the map first.');
      return;
    }
    
    // Convert sections to backend format
    const sectionsForBackend = drawnSections.map(section => ({
      id: section.id,
      stop_ids: section.stopIds,
    }));
    
    // Get current location
    let userLocation = currentLocation;
    if (!userLocation) {
      try {
        const location = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        });
        userLocation = {
          latitude: location.coords.latitude,
          longitude: location.coords.longitude,
        };
        setCurrentLocation(userLocation);
      } catch (error) {
        console.log('Could not get current location');
      }
    }
    
    // Call optimize with sections
    const result = await optimizeRoute({
      algorithm: selectedAlgorithm,
      currentLatitude: userLocation?.latitude,
      currentLongitude: userLocation?.longitude,
      useCurrentLocation: !!userLocation,
      sections: sectionsForBackend,
    });
    
    if (result && result.stops) {
      exitRefineMode();
      Alert.alert(
        '✨ Route Refined!',
        `Optimized with ${drawnSections.length} section${drawnSections.length > 1 ? 's' : ''}.\n\nTotal distance: ${result.total_distance_km} km`,
        [{ text: 'Great!', style: 'default' }]
      );
      fetchRouteDirections();
    }
  };
  
  // Get section for a stop (if any)
  const getStopSection = (stopId: string): { id: number; color: string } | null => {
    for (const section of drawnSections) {
      if (section.stopIds.includes(stopId)) {
        return { id: section.id, color: section.color };
      }
    }
    return null;
  };


  const startNavigation = async () => {
    if (stops.length < 2) {
      Alert.alert('Not enough stops', 'Add at least 2 stops to start navigation.');
      return;
    }
    
    // Reset to first stop when starting navigation
    setCurrentLegIndex(0);
    
    await fetchNavigationData();
    setShowAlgorithmPicker(false);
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
      setTraveledPath([]); // Reset traveled path when starting
      setUndoHistory([]); // Reset undo history
      
      locationSubscription.current = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.BestForNavigation,
          timeInterval: 800,
          distanceInterval: 3,
        },
        (location) => {
          const newLocation = {
            latitude: location.coords.latitude,
            longitude: location.coords.longitude,
            heading: location.coords.heading || 0,
          };
          setCurrentLocation(newLocation);
          setCurrentSpeed(Math.round((location.coords.speed || 0) * 3.6));
          
          // Add to traveled path
          setTraveledPath(prev => {
            const newPoint = { lng: newLocation.longitude, lat: newLocation.latitude };
            // Only add if moved at least 10 meters from last point
            if (prev.length === 0) return [newPoint];
            const lastPoint = prev[prev.length - 1];
            const dist = calculateDistance(lastPoint.lat, lastPoint.lng, newPoint.lat, newPoint.lng);
            if (dist > 10) {
              return [...prev, newPoint];
            }
            return prev;
          });
          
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
    if (!navigationData || !mapboxToken) {
      console.log('[LiveRoute] Skipped: navData=', !!navigationData, 'token=', !!mapboxToken);
      return;
    }
    
    const currentLeg = navigationData.legs[currentLegIndex];
    if (!currentLeg?.to_stop) {
      console.log('[LiveRoute] No current leg or to_stop');
      return;
    }
    
    try {
      const coordinates = `${location.longitude},${location.latitude};${currentLeg.to_stop.longitude},${currentLeg.to_stop.latitude}`;
      console.log('[LiveRoute] Fetching from API:', coordinates);
      
      const response = await fetch(`${BACKEND_URL}/api/directions?coordinates=${coordinates}`);
      console.log('[LiveRoute] Response status:', response.status);
      
      if (response.ok) {
        const data = await response.json();
        console.log('[LiveRoute] Got data, geometry coords:', data.geometry?.coordinates?.length || 0);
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
        
        // Auto-complete removed - user must manually mark as delivered
        // if (distanceToStop < 50) {
        //   handleArrivalAtStop();
        // }
      }
    } catch (error) {
      console.error('Live route error:', error);
    }
  };

  const handleArrivalAtStop = async () => {
    const currentLeg = navigationData?.legs[currentLegIndex];
    if (!currentLeg?.to_stop) return;
    
    // Notification when user arrives within 50m (no auto-complete)
    speakInstruction(`You have arrived at ${currentLeg.to_stop.name || 'your destination'}.`);
    
    // Haptic feedback for arrival
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  const handleMarkDelivered = async () => {
    const currentLeg = navigationData?.legs[currentLegIndex];
    if (!currentLeg?.to_stop) return;
    
    // Save to undo history
    setUndoHistory(prev => [...prev, { 
      type: 'delivered', 
      legIndex: currentLegIndex, 
      stopId: currentLeg.to_stop!.id 
    }]);
    
    await completeStop(currentLeg.to_stop.id);
    speakInstruction('Delivered! Moving to next stop.');
    
    moveToNextStop();
  };

  const handleMarkFailed = () => {
    const currentLeg = navigationData?.legs[currentLegIndex];
    
    // Save to undo history
    setUndoHistory(prev => [...prev, { 
      type: 'failed', 
      legIndex: currentLegIndex,
      stopId: currentLeg?.to_stop?.id
    }]);
    
    speakInstruction('Marked as failed. Moving to next stop.');
    moveToNextStop();
  };

  // NEW: Skip Stop function
  const handleSkipStop = () => {
    // Save to undo history
    setUndoHistory(prev => [...prev, { 
      type: 'skipped', 
      legIndex: currentLegIndex 
    }]);
    
    speakInstruction('Skipping this stop.');
    moveToNextStop();
  };

  // NEW: Undo function
  const handleUndo = async () => {
    if (undoHistory.length === 0) {
      Alert.alert('Nothing to undo', 'No recent actions to undo.');
      return;
    }
    
    const lastAction = undoHistory[undoHistory.length - 1];
    
    // Remove from undo history
    setUndoHistory(prev => prev.slice(0, -1));
    
    // Revert to previous stop
    setCurrentLegIndex(lastAction.legIndex);
    
    // If it was a delivered action, uncomplete the stop
    if (lastAction.type === 'delivered' && lastAction.stopId) {
      try {
        const headers = await getAuthHeaders();
        await fetch(`${BACKEND_URL}/api/stops/${lastAction.stopId}/uncomplete`, {
          method: 'POST',
          headers,
        });
        await fetchStops();
      } catch (error) {
        console.error('Undo error:', error);
      }
    }
    
    speakInstruction('Undone. Returning to previous stop.');
    await fetchNavigationData();
  };

  // NEW: Reroute function
  const handleReroute = async () => {
    if (!currentLocation) {
      Alert.alert('Location Error', 'Cannot determine your current location.');
      return;
    }
    
    setIsRerouting(true);
    speakInstruction('Recalculating route...');
    
    try {
      // Rebuild route from current location through remaining stops
      const remainingStops = navigationData?.stops.slice(currentLegIndex) || stops.slice(currentLegIndex);
      
      if (remainingStops.length === 0) {
        Alert.alert('No Stops', 'No remaining stops to route to.');
        setIsRerouting(false);
        return;
      }
      
      // Get directions from current location to remaining stops
      const coordinates = [
        `${currentLocation.longitude},${currentLocation.latitude}`,
        ...remainingStops.map(stop => `${stop.longitude},${stop.latitude}`)
      ].join(';');
      
      const response = await fetch(`${BACKEND_URL}/api/directions?coordinates=${coordinates}`);
      if (response.ok) {
        const data = await response.json();
        setLiveRoute(data);
        speakInstruction('Route updated. Continue to your next stop.');
      }
    } catch (error) {
      console.error('Reroute error:', error);
      Alert.alert('Reroute Failed', 'Could not recalculate route.');
    } finally {
      setIsRerouting(false);
    }
  };

  const moveToNextStop = async () => {
    if (currentLegIndex < (navigationData?.legs.length || 0) - 1) {
      const nextIndex = currentLegIndex + 1;
      setCurrentLegIndex(nextIndex);
      
      // Don't refetch navigation data - just announce the next stop
      // Refetching would rebuild the route without completed stops, causing index issues
      setTimeout(() => {
        const nextLeg = navigationData?.legs[nextIndex];
        if (nextLeg?.to_stop) {
          speakInstruction(`Next: ${nextLeg.to_stop.name || nextLeg.to_stop.address}`);
        }
      }, 500);
    } else {
      speakInstruction('All stops completed! Great job!');
      stopNavigation();
    }
  };

  const speakInstruction = (text: string) => {
    if (!voiceEnabled) return;
    Speech.stop();
    Speech.speak(text, {
      language: 'en',
      pitch: 1.0,
      rate: 0.95,
    });
  };

  // Extract phone number from mobile_number field or notes
  const extractPhoneNumber = (stop: Stop | null | undefined): string | null => {
    if (!stop) return null;
    
    // First, check the mobile_number field (from XLS import)
    if (stop.mobile_number) {
      // Clean and return the mobile number
      const cleaned = stop.mobile_number.toString().replace(/[-.\s()]/g, '');
      if (cleaned.length >= 8) return cleaned;  // Valid phone number length
    }
    
    // Fallback: Try to find phone number in notes
    const notes = stop.notes || '';
    // Match common phone number patterns
    const phoneRegex = /(?:\+?\d{1,3}[-.\s]?)?\(?\d{2,4}\)?[-.\s]?\d{3,4}[-.\s]?\d{3,4}/;
    const match = notes.match(phoneRegex);
    if (match) return match[0].replace(/[-.\s()]/g, '');
    
    return null;
  };

  // Handle calling customer
  const handleCallCustomer = async () => {
    const currentStop = currentLeg?.to_stop;
    const phoneNumber = extractPhoneNumber(currentStop);
    
    if (!phoneNumber) {
      Alert.alert(
        'No Phone Number',
        'No phone number found for this stop. Make sure to map the "Customer Number" column when importing from XLS.',
        [{ text: 'OK' }]
      );
      return;
    }
    
    try {
      const phoneUrl = Platform.OS === 'ios' 
        ? `tel:${phoneNumber}` 
        : `tel:${phoneNumber}`;
      
      const canOpen = await Linking.canOpenURL(phoneUrl);
      if (canOpen) {
        await Linking.openURL(phoneUrl);
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      } else {
        Alert.alert('Error', 'Unable to make phone calls on this device');
      }
    } catch (error) {
      console.error('Call error:', error);
      Alert.alert('Error', 'Failed to initiate call');
    }
  };

  // Handle sharing ETA with customer
  const handleShareETA = async () => {
    const currentStop = currentLeg?.to_stop;
    const eta = getETA();
    const stopName = currentStop?.name || currentStop?.address || 'your location';
    const distance = liveRoute ? formatDistance(liveRoute.distance) : '';
    
    const message = `Hi! I'm on my way to ${stopName}. My estimated arrival time is ${eta}${distance ? ` (${distance} away)` : ''}. See you soon!`;
    
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      const result = await Share.share({
        message,
        title: 'Share ETA',
      });
      
      if (result.action === Share.sharedAction) {
        // Successfully shared
      }
    } catch (error) {
      console.error('Share error:', error);
      Alert.alert('Error', 'Failed to share ETA');
    }
  };

  // Handle drag and drop reorder
  const handleDragEnd = async ({ data }: { data: Stop[] }) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    
    // Update local state immediately for smooth UX
    const newOrder = data.map(stop => stop.id);
    
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${BACKEND_URL}/api/stops/reorder`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ stop_ids: newOrder }),
      });
      
      if (response.ok) {
        await fetchStops();
        fetchRouteDirections();
      } else {
        Alert.alert('Error', 'Failed to reorder stops');
      }
    } catch (error) {
      console.error('Reorder error:', error);
      Alert.alert('Error', 'Failed to save new order');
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

  // Generate consistent color for each suburb
  const getSuburbColor = (suburb: string | null | undefined): string => {
    if (!suburb) return '#6b7280'; // Gray for no suburb
    
    // Highly distinct color palette - maximized for visual differentiation
    const colors = [
      '#e11d48', // Bright Red
      '#f97316', // Vivid Orange  
      '#eab308', // Golden Yellow
      '#22c55e', // Lime Green
      '#10b981', // Emerald
      '#14b8a6', // Teal
      '#06b6d4', // Cyan
      '#3b82f6', // Bright Blue
      '#6366f1', // Indigo
      '#8b5cf6', // Purple
      '#a855f7', // Violet
      '#d946ef', // Fuchsia
      '#ec4899', // Pink
      '#f43f5e', // Rose
      '#fb923c', // Coral
      '#4ade80', // Light Green
      '#2dd4bf', // Aqua
      '#60a5fa', // Sky Blue
      '#c084fc', // Lavender
      '#fb7185', // Salmon
    ];
    
    // Simple hash function for consistent color assignment
    let hash = 0;
    for (let i = 0; i < suburb.length; i++) {
      hash = suburb.charCodeAt(i) + ((hash << 5) - hash);
    }
    
    const index = Math.abs(hash) % colors.length;
    return colors[index];
  };

  const getManeuverIcon = (type: string, modifier: string): string => {
    if (modifier?.includes('left')) return 'arrow-back';
    if (modifier?.includes('right')) return 'arrow-forward';
    if (modifier?.includes('slight left')) return 'arrow-back';
    if (modifier?.includes('slight right')) return 'arrow-forward';
    if (modifier?.includes('sharp left')) return 'return-down-back';
    if (modifier?.includes('sharp right')) return 'return-down-forward';
    if (type === 'arrive') return 'flag';
    if (type === 'depart') return 'navigate';
    if (type === 'roundabout' || type === 'rotary') return 'sync';
    if (type === 'merge') return 'git-merge';
    if (type === 'fork') return 'git-branch';
    return 'arrow-up';
  };

  const completedCount = stops.filter(s => s.completed).length;
  const totalWeight = stops.reduce((sum, stop) => sum + (stop.weight || 0), 0);
  const currentLeg = navigationData?.legs[currentLegIndex];
  const currentStep = liveRoute?.steps?.[0];
  const nextStep = liveRoute?.steps?.[1];
  // Filter out "Current Location" virtual stop from total count
  const realStops = navigationData?.stops.filter((s: any) => !s.is_current_location) || stops;
  const totalStops = realStops.length;
  const currentStopNumber = currentLegIndex + 1;

  const sidebarWidth = sidebarAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [COLLAPSED_WIDTH, SIDEBAR_WIDTH],
  });

  const contentOpacity = sidebarAnim.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0, 0, 1],
  });

  // Planning map
  // Planning map HTML - memoized to prevent unnecessary re-renders
  const planningMapHtml = useMemo(() => {
    if (!mapboxToken) return '';
    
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
      suburb: stop.suburb || null,
      suburbColor: getSuburbColor(stop.suburb),
      completed: stop.completed,
      stopId: stop._id || stop.id,
      stopIndex: index,
    })));
    
    const hubsJson = JSON.stringify(optimizationHubs.map((hub, index) => ({
      lng: hub.longitude,
      lat: hub.latitude,
      order: hub.order,
      id: hub.id,
    })));
    
    const routeJson = routeGeometry ? JSON.stringify(routeGeometry) : 'null';
    const currentLocJson = currentLocation ? JSON.stringify(currentLocation) : 'null';
    
    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <script>
    // Safe postMessage wrapper for Android WebView compatibility
    (function() {
      window.safePostMessage = function(message) {
        try {
          var msgStr = typeof message === 'string' ? message : JSON.stringify(message);
          if (window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === 'function') {
            window.ReactNativeWebView.postMessage(msgStr);
          } else if (window.parent && window.parent !== window) {
            window.parent.postMessage(typeof message === 'string' ? JSON.parse(message) : message, '*');
          } else {
            console.log('No postMessage target available');
          }
        } catch(e) {
          console.log('safePostMessage error:', e);
        }
      };
    })();
  </script>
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
      transition: opacity 0.3s ease;
    }
    .marker-completed { opacity: 0.5 !important; }
    .current-loc {
      width: 16px;
      height: 16px;
      background: #3b82f6;
      border: 3px solid white;
      border-radius: 50%;
      box-shadow: 0 0 10px rgba(59,130,246,0.5);
    }
    .hub-marker {
      width: 30px;
      height: 40px;
      position: relative;
      cursor: pointer;
    }
    .hub-marker::before {
      content: '';
      position: absolute;
      top: 0;
      left: 50%;
      transform: translateX(-50%);
      width: 24px;
      height: 24px;
      background: linear-gradient(135deg, #ef4444, #dc2626);
      border-radius: 50% 50% 50% 0;
      transform: translateX(-50%) rotate(-45deg);
      box-shadow: 0 3px 10px rgba(239,68,68,0.5);
      border: 2px solid white;
    }
    .hub-marker::after {
      content: attr(data-order);
      position: absolute;
      top: 3px;
      left: 50%;
      transform: translateX(-50%);
      color: white;
      font-weight: bold;
      font-size: 11px;
      z-index: 1;
    }
    .hub-marker-shadow {
      position: absolute;
      bottom: -2px;
      left: 50%;
      transform: translateX(-50%);
      width: 10px;
      height: 4px;
      background: rgba(0,0,0,0.2);
      border-radius: 50%;
    }
    /* Lasso Drawing Canvas */
    #draw-canvas {
      position: absolute;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
      z-index: 1000;
      touch-action: none !important;
      -webkit-touch-callout: none;
      -webkit-user-select: none;
      user-select: none;
    }
    #draw-canvas.drawing {
      pointer-events: auto !important;
      cursor: crosshair;
      touch-action: none !important;
      -webkit-touch-callout: none;
      -webkit-user-select: none;
      user-select: none;
      /* Block ALL default touch behavior */
      -ms-touch-action: none !important;
    }
    /* When drawing, disable map touch completely */
    #map.drawing-active {
      pointer-events: none !important;
      touch-action: none !important;
    }
    /* Refine Mode Indicator */
    .refine-indicator {
      position: absolute;
      top: 10px;
      left: 50%;
      transform: translateX(-50%);
      background: linear-gradient(135deg, #8b5cf6, #6d28d9);
      color: white;
      padding: 8px 16px;
      border-radius: 20px;
      font-size: 13px;
      font-weight: 600;
      box-shadow: 0 2px 10px rgba(139,92,246,0.4);
      z-index: 1001;
      display: none;
    }
    .refine-indicator.active {
      display: block;
    }
    /* Section badge on markers */
    .section-badge {
      position: absolute;
      top: -8px;
      right: -8px;
      width: 20px;
      height: 20px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      color: white;
      font-size: 10px;
      font-weight: bold;
      border: 2px solid white;
      box-shadow: 0 1px 4px rgba(0,0,0,0.3);
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <canvas id="draw-canvas"></canvas>
  <div id="refine-indicator" class="refine-indicator">✏️ Draw around stops to create sections</div>
  <script>
    mapboxgl.accessToken = '${mapboxToken}';
    
    const map = new mapboxgl.Map({
      container: 'map',
      style: 'mapbox://styles/mapbox/light-v11',
      center: [${center[0]}, ${center[1]}],
      zoom: 11,
      fadeDuration: 0,
      antialias: true
    });
    
    const markers = ${markersJson};
    const routeGeometry = ${routeJson};
    const currentLoc = ${currentLocJson};
    
    if (currentLoc) {
      const locEl = document.createElement('div');
      locEl.className = 'current-loc';
      new mapboxgl.Marker(locEl)
        .setLngLat([currentLoc.longitude, currentLoc.latitude])
        .addTo(map);
    }
    
    markers.forEach((m, i) => {
      const el = document.createElement('div');
      el.className = 'marker' + (m.completed ? ' marker-completed' : '');
      el.style.backgroundColor = m.suburbColor;
      el.textContent = m.label;
      el.style.cursor = 'pointer';
      el.onclick = () => {
        window.safePostMessage({ 
          type: 'MARKER_CLICKED', 
          stopId: m.stopId, 
          stopIndex: m.stopIndex 
        });
      };
      new mapboxgl.Marker(el).setLngLat([m.lng, m.lat]).addTo(map);
    });
    
    // Render optimization hubs (red pins)
    const hubs = ${hubsJson};
    const hubMarkers = [];
    hubs.forEach((hub) => {
      const el = document.createElement('div');
      el.className = 'hub-marker';
      el.setAttribute('data-order', hub.order.toString());
      const shadow = document.createElement('div');
      shadow.className = 'hub-marker-shadow';
      el.appendChild(shadow);
      const marker = new mapboxgl.Marker(el).setLngLat([hub.lng, hub.lat]).addTo(map);
      hubMarkers.push({ marker, id: hub.id });
    });
    
    // Long-press detection for adding hubs
    let longPressTimer = null;
    let longPressCoords = null;
    const LONG_PRESS_DURATION = 500; // ms
    
    function sendHubAdded(lng, lat) {
      window.safePostMessage({ type: 'HUB_ADDED', longitude: lng, latitude: lat });
    }
    
    // Use map's built-in touch/mouse events for better coordinate accuracy
    map.on('touchstart', (e) => {
      if (e.originalEvent.touches.length === 1) {
        longPressCoords = e.lngLat;
        longPressTimer = setTimeout(() => {
          if (longPressCoords) {
            sendHubAdded(longPressCoords.lng, longPressCoords.lat);
            longPressCoords = null;
          }
        }, LONG_PRESS_DURATION);
      }
    });
    
    map.on('touchmove', () => {
      if (longPressTimer) {
        clearTimeout(longPressTimer);
        longPressTimer = null;
        longPressCoords = null;
      }
    });
    
    map.on('touchend', () => {
      if (longPressTimer) {
        clearTimeout(longPressTimer);
        longPressTimer = null;
        longPressCoords = null;
      }
    });
    
    // Context menu for desktop (right-click)
    map.on('contextmenu', (e) => {
      e.preventDefault();
      sendHubAdded(e.lngLat.lng, e.lngLat.lat);
    });
    
    // Listen for JS execution from React Native (for hub updates)
    window.addEventListener('message', (e) => {
      if (e.data?.type === 'EXEC_JS' && e.data.script) {
        try { eval(e.data.script); } catch(err) { console.error('Exec error:', err); }
      }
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
        map.fitBounds(bounds, { 
          padding: 60,
          duration: 1000,
          easing: function(t) { return t * (2 - t); }
        });
      }
    });
    
    // ========== LASSO DRAWING SYSTEM ==========
    const canvas = document.getElementById('draw-canvas');
    const ctx = canvas.getContext('2d');
    const indicator = document.getElementById('refine-indicator');
    let isDrawingMode = false;
    let isCurrentlyDrawing = false;
    let drawPath = [];
    
    // Resize canvas to match window
    function resizeCanvas() {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    }
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);
    
    // Convert screen coordinates to map lng/lat
    function screenToLngLat(x, y) {
      const rect = document.getElementById('map').getBoundingClientRect();
      const point = map.unproject([x - rect.left, y - rect.top]);
      return { lng: point.lng, lat: point.lat };
    }
    
    // Draw the current lasso path
    function drawLasso() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (drawPath.length < 2) return;
      
      ctx.beginPath();
      ctx.moveTo(drawPath[0].x, drawPath[0].y);
      for (let i = 1; i < drawPath.length; i++) {
        ctx.lineTo(drawPath[i].x, drawPath[i].y);
      }
      ctx.closePath();
      
      // Fill with semi-transparent purple
      ctx.fillStyle = 'rgba(139, 92, 246, 0.2)';
      ctx.fill();
      
      // Stroke with purple
      ctx.strokeStyle = '#8b5cf6';
      ctx.lineWidth = 3;
      ctx.lineDashOffset = 0;
      ctx.setLineDash([8, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    
    // Handle touch/mouse events for drawing
    function handleDrawStart(e) {
      console.log('[Lasso] Draw start, isDrawingMode:', isDrawingMode);
      if (!isDrawingMode) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      isCurrentlyDrawing = true;
      drawPath = [];
      const point = e.touches ? e.touches[0] : e;
      drawPath.push({ x: point.clientX, y: point.clientY });
      console.log('[Lasso] Started at:', point.clientX, point.clientY);
      return false;
    }
    
    function handleDrawMove(e) {
      if (!isDrawingMode || !isCurrentlyDrawing) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      const point = e.touches ? e.touches[0] : e;
      drawPath.push({ x: point.clientX, y: point.clientY });
      drawLasso();
      return false;
    }
    
    function handleDrawEnd(e) {
      console.log('[Lasso] Draw end, points:', drawPath.length);
      if (!isDrawingMode || !isCurrentlyDrawing) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      isCurrentlyDrawing = false;
      
      if (drawPath.length > 10) {
        // Convert screen coordinates to map coordinates
        const polygon = drawPath.map(p => screenToLngLat(p.x, p.y));
        console.log('[Lasso] Sending polygon with', polygon.length, 'points');
        
        // Send to React Native
        window.safePostMessage({
          type: 'LASSO_COMPLETE',
          polygon: polygon
        });
      } else {
        console.log('[Lasso] Not enough points:', drawPath.length);
      }
      
      // Clear the canvas after a short delay
      setTimeout(() => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        drawPath = [];
      }, 300);
      return false;
    }
    
    // Global touch handler to block default browser actions during drawing
    // Note: Only preventDefault, NOT stopPropagation - canvas needs to receive the events
    function globalTouchHandler(e) {
      if (isDrawingMode && e.target !== canvas) {
        e.preventDefault();
        return false;
      }
    }
    
    // Add event listeners to canvas with highest priority capture
    canvas.addEventListener('touchstart', handleDrawStart, { passive: false, capture: true });
    canvas.addEventListener('touchmove', handleDrawMove, { passive: false, capture: true });
    canvas.addEventListener('touchend', handleDrawEnd, { passive: false, capture: true });
    canvas.addEventListener('mousedown', handleDrawStart, { capture: true });
    canvas.addEventListener('mousemove', handleDrawMove, { capture: true });
    canvas.addEventListener('mouseup', handleDrawEnd, { capture: true });
    
    // Add global handlers to document to catch any leaking events during draw mode
    document.addEventListener('touchstart', globalTouchHandler, { passive: false, capture: true });
    document.addEventListener('touchmove', globalTouchHandler, { passive: false, capture: true });
    
    // Enable/disable drawing mode from React Native
    window.setDrawingMode = function(enabled) {
      console.log('[Lasso] setDrawingMode called:', enabled);
      isDrawingMode = enabled;
      canvas.classList.toggle('drawing', enabled);
      indicator.classList.toggle('active', enabled);
      
      // Get the map container
      const mapContainer = document.getElementById('map');
      
      // Also disable map interactions when drawing
      if (enabled) {
        // Disable ALL map interactions
        map.dragPan.disable();
        map.scrollZoom.disable();
        map.doubleClickZoom.disable();
        map.touchZoomRotate.disable();
        map.boxZoom.disable();
        map.keyboard.disable();
        map.touchPitch.disable();
        
        // Add drawing-active class to block map touch via CSS
        mapContainer.classList.add('drawing-active');
        
        // Block touch events on map container
        mapContainer.style.pointerEvents = 'none';
        mapContainer.style.touchAction = 'none';
        
        // Bring canvas to front
        canvas.style.zIndex = '9999';
        canvas.style.pointerEvents = 'auto';
        
        console.log('[Lasso] Drawing mode ENABLED - map interactions disabled');
      } else {
        // Re-enable map interactions
        map.dragPan.enable();
        map.scrollZoom.enable();
        map.doubleClickZoom.enable();
        map.touchZoomRotate.enable();
        map.boxZoom.enable();
        map.keyboard.enable();
        map.touchPitch.enable();
        
        // Remove drawing-active class
        mapContainer.classList.remove('drawing-active');
        
        // Restore map touch events
        mapContainer.style.pointerEvents = 'auto';
        mapContainer.style.touchAction = 'auto';
        
        // Restore canvas z-index
        canvas.style.zIndex = '1000';
        canvas.style.pointerEvents = 'none';
        
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        drawPath = [];
        
        console.log('[Lasso] Drawing mode DISABLED - map interactions enabled');
      }
    };
    
    // Signal that lasso system is ready
    console.log('[Lasso] Drawing system initialized');
    
    // Render existing sections on map
    window.renderSections = function(sections) {
      // Remove existing section layers
      const existingLayers = map.getStyle().layers.filter(l => l.id.startsWith('section-'));
      existingLayers.forEach(l => map.removeLayer(l.id));
      const existingSources = Object.keys(map.getStyle().sources).filter(s => s.startsWith('section-'));
      existingSources.forEach(s => map.removeSource(s));
      
      // Add new section polygons
      sections.forEach((section, idx) => {
        if (section.polygon && section.polygon.length > 2) {
          const coords = section.polygon.map(p => [p.lng, p.lat]);
          coords.push(coords[0]); // Close the polygon
          
          map.addSource('section-' + section.id, {
            type: 'geojson',
            data: {
              type: 'Feature',
              geometry: { type: 'Polygon', coordinates: [coords] }
            }
          });
          
          map.addLayer({
            id: 'section-fill-' + section.id,
            type: 'fill',
            source: 'section-' + section.id,
            paint: {
              'fill-color': section.color,
              'fill-opacity': 0.25
            }
          });
          
          map.addLayer({
            id: 'section-line-' + section.id,
            type: 'line',
            source: 'section-' + section.id,
            paint: {
              'line-color': section.color,
              'line-width': 3
            }
          });
        }
      });
    };
    
    // Real-time drawing path rendering on map
    window.renderDrawingPath = function(coords) {
      // Remove existing drawing layer
      if (map.getLayer('drawing-fill')) map.removeLayer('drawing-fill');
      if (map.getLayer('drawing-line')) map.removeLayer('drawing-line');
      if (map.getSource('drawing')) map.removeSource('drawing');
      
      if (!coords || coords.length < 2) return;
      
      // Close the polygon
      const closedCoords = [...coords, coords[0]];
      
      map.addSource('drawing', {
        type: 'geojson',
        data: {
          type: 'Feature',
          geometry: { type: 'Polygon', coordinates: [closedCoords] }
        }
      });
      
      // Pink/magenta fill like the reference image
      map.addLayer({
        id: 'drawing-fill',
        type: 'fill',
        source: 'drawing',
        paint: {
          'fill-color': '#ec4899',
          'fill-opacity': 0.3
        }
      });
      
      map.addLayer({
        id: 'drawing-line',
        type: 'line',
        source: 'drawing',
        paint: {
          'line-color': '#ec4899',
          'line-width': 3
        }
      });
    };
    
    // Clear drawing path
    window.clearDrawingPath = function() {
      if (map.getLayer('drawing-fill')) map.removeLayer('drawing-fill');
      if (map.getLayer('drawing-line')) map.removeLayer('drawing-line');
      if (map.getSource('drawing')) map.removeSource('drawing');
    };
  </script>
</body>
</html>
    `;
  }, [mapboxToken, stops, routeGeometry, currentLocation, optimizationHubs]);

  // Circuit-style Navigation map (3D driving view) - memoized
  const navigationMapHtml = useMemo(() => {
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
    #map { width: 100%; height: 100%; }
    .mapboxgl-ctrl-top-right, .mapboxgl-ctrl-bottom-left, .mapboxgl-ctrl-bottom-right { display: none !important; }
    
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
      width: 40px;
      height: 40px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      color: white;
      font-weight: 700;
      font-size: 15px;
      border: 3px solid white;
      box-shadow: 0 4px 12px rgba(0,0,0,0.4);
      transition: all 0.3s ease;
    }
    .stop-marker.current {
      width: 52px;
      height: 52px;
      font-size: 20px;
      border-width: 4px;
      box-shadow: 0 0 0 10px rgba(37,99,235,0.3), 0 6px 20px rgba(0,0,0,0.5);
      animation: marker-pulse 1.5s infinite;
    }
    .stop-marker.completed { opacity: 0.5 !important; }
    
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
      streets: 'mapbox://styles/mapbox/navigation-day-v1',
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
    
    // ========== SMOOTH PANNING SYSTEM WITH INTERPOLATOR ==========
    // Professional-grade smooth navigation using PanTo with custom interpolators
    
    // Interpolator class for smooth value transitions
    class Interpolator {
      constructor(options = {}) {
        this.duration = options.duration || 300;
        this.easing = options.easing || Interpolator.easeOutCubic;
        this.startValue = 0;
        this.endValue = 0;
        this.startTime = 0;
        this.isRunning = false;
      }
      
      // Easing functions
      static linear(t) { return t; }
      static easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
      static easeOutQuart(t) { return 1 - Math.pow(1 - t, 4); }
      static easeOutQuint(t) { return 1 - Math.pow(1 - t, 5); }
      static easeInOutCubic(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
      static easeInOutQuad(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
      static smoothStep(t) { return t * t * (3 - 2 * t); }
      static smootherStep(t) { return t * t * t * (t * (6 * t - 15) + 10); }
      
      start(from, to) {
        this.startValue = from;
        this.endValue = to;
        this.startTime = performance.now();
        this.isRunning = true;
      }
      
      update(targetValue) {
        // Seamlessly update target while interpolating
        if (this.isRunning) {
          const currentValue = this.getValue();
          this.startValue = currentValue;
          this.endValue = targetValue;
          this.startTime = performance.now();
        } else {
          this.start(this.endValue, targetValue);
        }
      }
      
      getValue() {
        if (!this.isRunning) return this.endValue;
        
        const elapsed = performance.now() - this.startTime;
        const progress = Math.min(elapsed / this.duration, 1);
        const easedProgress = this.easing(progress);
        
        if (progress >= 1) {
          this.isRunning = false;
          return this.endValue;
        }
        
        return this.startValue + (this.endValue - this.startValue) * easedProgress;
      }
    }
    
    // Angle interpolator (handles wrap-around at 360°)
    class AngleInterpolator extends Interpolator {
      getValue() {
        if (!this.isRunning) return this.endValue;
        
        const elapsed = performance.now() - this.startTime;
        const progress = Math.min(elapsed / this.duration, 1);
        const easedProgress = this.easing(progress);
        
        if (progress >= 1) {
          this.isRunning = false;
          return this.endValue;
        }
        
        // Handle angle wrap-around
        let delta = this.endValue - this.startValue;
        while (delta > 180) delta -= 360;
        while (delta < -180) delta += 360;
        
        return this.startValue + delta * easedProgress;
      }
    }
    
    // SmoothPanTo class for smooth camera panning
    // Inspired by Mapbox Android SDK camera handling patterns
    class SmoothPanTo {
      constructor(map, options = {}) {
        this.map = map;
        this.lngInterpolator = new Interpolator({ 
          duration: options.duration || 900, 
          easing: Interpolator.smootherStep 
        });
        this.latInterpolator = new Interpolator({ 
          duration: options.duration || 900, 
          easing: Interpolator.smootherStep 
        });
        this.bearingInterpolator = new AngleInterpolator({ 
          duration: options.bearingDuration || 800, 
          easing: Interpolator.easeOutQuart 
        });
        this.pitchInterpolator = new Interpolator({ 
          duration: options.pitchDuration || 400, 
          easing: Interpolator.easeOutCubic 
        });
        this.zoomInterpolator = new Interpolator({
          duration: options.zoomDuration || 500,
          easing: Interpolator.easeOutCubic
        });
        
        this.currentLng = 0;
        this.currentLat = 0;
        this.currentBearing = 0;
        this.currentPitch = 65;
        this.currentZoom = 16;
        this.isActive = false;
        this.isAnimating = false;
        this.isUserInteracting = false;
        this.animFrameId = null;
        this.userInteractionTimeout = null;
        
        // Track user interactions to pause camera updates
        if (map) {
          map.on('dragstart', () => {
            this.isUserInteracting = true;
            this.isAnimating = true;
            clearTimeout(this.userInteractionTimeout);
          });
          map.on('dragend', () => {
            // Resume camera tracking after user stops interacting
            this.userInteractionTimeout = setTimeout(() => {
              this.isUserInteracting = false;
              this.isAnimating = false;
            }, 1500); // Wait 1.5s before resuming tracking
          });
          map.on('zoomstart', () => {
            this.isUserInteracting = true;
            this.isAnimating = true;
            clearTimeout(this.userInteractionTimeout);
          });
          map.on('zoomend', () => {
            this.userInteractionTimeout = setTimeout(() => {
              this.isUserInteracting = false;
              this.isAnimating = false;
              // Save user's zoom preference
              this.currentZoom = map.getZoom();
            }, 1500);
          });
          map.on('rotatestart', () => {
            this.isUserInteracting = true;
            this.isAnimating = true;
            clearTimeout(this.userInteractionTimeout);
          });
          map.on('rotateend', () => {
            this.userInteractionTimeout = setTimeout(() => {
              this.isUserInteracting = false;
              this.isAnimating = false;
            }, 1500);
          });
          map.on('pitchstart', () => {
            this.isUserInteracting = true;
            this.isAnimating = true;
          });
          map.on('pitchend', () => {
            this.userInteractionTimeout = setTimeout(() => {
              this.isUserInteracting = false;
              this.isAnimating = false;
              this.currentPitch = map.getPitch();
            }, 1500);
          });
        }
      }
      
      init(lng, lat, bearing, pitch, zoom) {
        this.currentLng = lng;
        this.currentLat = lat;
        this.currentBearing = bearing;
        this.currentPitch = pitch || 65;
        this.currentZoom = zoom || 16;
        
        this.lngInterpolator.endValue = lng;
        this.latInterpolator.endValue = lat;
        this.bearingInterpolator.endValue = bearing;
        this.pitchInterpolator.endValue = this.currentPitch;
        this.zoomInterpolator.endValue = this.currentZoom;
      }
      
      panTo(lng, lat, bearing, pitch, zoom) {
        // Don't update camera if user is interacting or animation is in progress
        if (this.isUserInteracting || this.isAnimating) {
          return;
        }
        
        this.lngInterpolator.update(lng);
        this.latInterpolator.update(lat);
        if (bearing !== undefined) this.bearingInterpolator.update(bearing);
        if (pitch !== undefined) this.pitchInterpolator.update(pitch);
        if (zoom !== undefined) this.zoomInterpolator.update(zoom);
        
        if (!this.isActive) {
          this.isActive = true;
          this.animate();
        }
      }
      
      // Force camera update (e.g., when user taps "recenter" button)
      forcePanTo(lng, lat, bearing, pitch, zoom) {
        this.isUserInteracting = false;
        this.isAnimating = false;
        clearTimeout(this.userInteractionTimeout);
        
        // Use easeTo for smooth forced centering
        if (this.map) {
          this.map.easeTo({
            center: [lng, lat],
            bearing: bearing !== undefined ? bearing : this.currentBearing,
            pitch: pitch !== undefined ? pitch : this.currentPitch,
            zoom: zoom !== undefined ? zoom : this.currentZoom,
            duration: 500
          });
        }
        
        this.currentLng = lng;
        this.currentLat = lat;
        if (bearing !== undefined) this.currentBearing = bearing;
        if (pitch !== undefined) this.currentPitch = pitch;
        if (zoom !== undefined) this.currentZoom = zoom;
      }
      
      animate() {
        if (!this.isActive) return;
        
        // Skip animation frame if user is interacting
        if (this.isUserInteracting) {
          this.animFrameId = requestAnimationFrame(() => this.animate());
          return;
        }
        
        this.currentLng = this.lngInterpolator.getValue();
        this.currentLat = this.latInterpolator.getValue();
        this.currentBearing = this.bearingInterpolator.getValue();
        this.currentPitch = this.pitchInterpolator.getValue();
        
        // Update camera with smooth interpolated values
        if (this.map) {
          this.map.jumpTo({
            center: [this.currentLng, this.currentLat],
            bearing: this.currentBearing,
            pitch: this.currentPitch
          });
          
          // Update focal point for gestures to center on user location
          const userPixel = this.map.project([this.currentLng, this.currentLat]);
          // Focal point is set implicitly by keeping user centered
        }
        
        this.animFrameId = requestAnimationFrame(() => this.animate());
      }
      
      stop() {
        this.isActive = false;
        if (this.animFrameId) {
          cancelAnimationFrame(this.animFrameId);
          this.animFrameId = null;
        }
        clearTimeout(this.userInteractionTimeout);
      }
      
      getPosition() {
        return { lng: this.currentLng, lat: this.currentLat };
      }
      
      isTracking() {
        return !this.isUserInteracting && !this.isAnimating;
      }
    }
    
    // ========== MARKER INTERPOLATOR ==========
    class MarkerInterpolator {
      constructor(marker, options = {}) {
        this.marker = marker;
        this.lngInterpolator = new Interpolator({ 
          duration: options.duration || 150, 
          easing: Interpolator.easeOutCubic 
        });
        this.latInterpolator = new Interpolator({ 
          duration: options.duration || 150, 
          easing: Interpolator.easeOutCubic 
        });
        this.rotationInterpolator = new AngleInterpolator({ 
          duration: options.rotationDuration || 200, 
          easing: Interpolator.easeOutQuad 
        });
        
        this.isActive = false;
        this.animFrameId = null;
      }
      
      init(lng, lat, rotation) {
        this.lngInterpolator.endValue = lng;
        this.latInterpolator.endValue = lat;
        this.rotationInterpolator.endValue = rotation || 0;
      }
      
      moveTo(lng, lat, rotation) {
        this.lngInterpolator.update(lng);
        this.latInterpolator.update(lat);
        if (rotation !== undefined) this.rotationInterpolator.update(rotation);
        
        if (!this.isActive) {
          this.isActive = true;
          this.animate();
        }
      }
      
      animate() {
        if (!this.isActive || !this.marker) return;
        
        const lng = this.lngInterpolator.getValue();
        const lat = this.latInterpolator.getValue();
        const rotation = this.rotationInterpolator.getValue();
        
        this.marker.setLngLat([lng, lat]);
        this.marker.setRotation(rotation);
        
        this.animFrameId = requestAnimationFrame(() => this.animate());
      }
      
      stop() {
        this.isActive = false;
        if (this.animFrameId) {
          cancelAnimationFrame(this.animFrameId);
        }
      }
    }
    
    // Current GPS values
    let gpsLng = currentLoc.longitude;
    let gpsLat = currentLoc.latitude;
    let gpsHeading = ${bearing};
    
    // Create smooth panning system
    let smoothPanTo = null;
    let markerInterpolator = null;
    
    // Start the smooth panning system after map loads
    map.on('load', function() {
      // Initialize smooth pan system
      smoothPanTo = new SmoothPanTo(map, {
        duration: 350,
        bearingDuration: 400,
        pitchDuration: 300
      });
      smoothPanTo.init(gpsLng, gpsLat, gpsHeading, 65);
      
      // Initialize marker interpolator after marker is created
      setTimeout(() => {
        if (window.driverMarker) {
          markerInterpolator = new MarkerInterpolator(window.driverMarker, {
            duration: 120,
            rotationDuration: 180
          });
          markerInterpolator.init(gpsLng, gpsLat, gpsHeading);
        }
      }, 100);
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
    
    markers.forEach((m) => {
      const el = document.createElement('div');
      el.className = 'stop-marker' + (m.completed ? ' completed' : '') + (m.isCurrent ? ' current' : '');
      el.style.backgroundColor = m.suburbColor;
      el.textContent = m.label;
      el.style.cursor = 'pointer';
      el.onclick = () => {
        window.safePostMessage({ 
          type: 'MARKER_CLICKED', 
          stopId: m.stopId, 
          stopIndex: m.stopIndex 
        });
      };
      new mapboxgl.Marker(el).setLngLat([m.lng, m.lat]).addTo(map);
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
        
        // Use SmoothPanTo for camera movement
        if (smoothPanTo) {
          smoothPanTo.panTo(lng, lat, heading);
        }
        
        // Use MarkerInterpolator for marker movement
        if (markerInterpolator) {
          markerInterpolator.moveTo(lng, lat, heading);
        } else if (window.driverMarker) {
          // Fallback if interpolator not ready
          window.driverMarker.setLngLat([lng, lat]);
          window.driverMarker.setRotation(heading);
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
    });
  </script>
</body>
</html>
    `;
  // CRITICAL: Do NOT include liveRoute or traveledPath in dependencies!
  // These are updated via JavaScript injection (updateLiveRoute/updateTraveledPath)
  // Including them would cause the entire map to reload on every location update
  }, [mapboxToken, currentLeg, currentLegIndex, navigationData, stops, routeGeometry]);

  // Handle native drawing overlay completion - convert screen coords to lng/lat
  const handleNativeDrawComplete = useCallback((screenPoints: { x: number; y: number }[]) => {
    if (!mapRef.current || screenPoints.length < 10) return;
    
    // Use fraction-based mapping to avoid dp/CSS pixel mismatch
    // Convert native overlay coordinates to fractions (0-1), then map to WebView space
    const layout = mapContainerLayoutRef.current;
    if (layout.width === 0 || layout.height === 0) return;
    
    const fractions = screenPoints.map(p => ({
      fx: p.x / layout.width,
      fy: p.y / layout.height
    }));
    
    const script = `
      (function() {
        try {
          var fractions = ${JSON.stringify(fractions)};
          var webW = window.innerWidth;
          var webH = window.innerHeight;
          
          var polygon = fractions.map(function(f) {
            var mapX = f.fx * webW;
            var mapY = f.fy * webH;
            var lngLat = map.unproject([mapX, mapY]);
            return { lng: lngLat.lng, lat: lngLat.lat };
          });
          
          window.safePostMessage({ type: 'NATIVE_LASSO_COMPLETE', polygon: polygon });
        } catch(e) {
          console.log('Lasso conversion error:', e);
        }
      })();
    `;
    mapRef.current.injectJS(script);
  }, []);

  return (
    <View style={styles.container}>
      {/* Full Screen Map */}
      <View style={styles.mapContainer} onLayout={(e) => {
        mapContainerLayoutRef.current = { width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height };
      }}>
        {mapboxToken ? (
          <>
            <MapViewComponent 
              ref={mapRef}
              html={viewMode === 'navigating' ? navigationMapHtml : planningMapHtml} 
              style={styles.map}
              onMapReady={() => {
                console.log('Map ready for updates');
                setIsMapReady(true);
              }}
              onMessage={(message) => {
                if (message.type === 'MARKER_CLICKED') {
                  // Find stop by ID or by index as fallback
                  const clickedStop = stops.find(s => 
                    (s._id && s._id === message.stopId) || 
                    (s.id && s.id === message.stopId)
                  ) || stops[message.stopIndex];
                  if (clickedStop) {
                    setSelectedStopModal(clickedStop);
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                  }
                } else if (message.type === 'HUB_ADDED') {
                  // Add new optimization hub from long-press
                  const newHub: OptimizationHub = {
                    id: `hub-${Date.now()}`,
                    latitude: message.latitude,
                    longitude: message.longitude,
                    order: optimizationHubs.length + 1,
                  };
                  setOptimizationHubs(prev => [...prev, newHub]);
                  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                } else if (message.type === 'LASSO_COMPLETE' || message.type === 'NATIVE_LASSO_COMPLETE') {
                  // Handle completed lasso drawing from map or native overlay
                  completeLassoDrawing(message.polygon);
                }
              }}
            />
            {/* Native Drawing Overlay - only rendered in refine mode */}
            {isRefineMode && (
              <DrawingOverlay 
                isActive={isActivelyDrawing}
                onDrawComplete={handleNativeDrawComplete}
              />
            )}
          </>
        ) : (
          <View style={styles.mapPlaceholder}>
            <ActivityIndicator size="large" color="#3b82f6" />
            <Text style={styles.mapPlaceholderText}>Loading map...</Text>
          </View>
        )}
      </View>

      {/* IMMERSIVE Full-Screen Navigation UI */}
      {viewMode === 'navigating' && (
        <>
          {/* Minimal Floating Turn Instruction - Tap map to toggle full UI */}
          <TouchableOpacity 
            style={[styles.immersiveTurnBanner, { top: insets.top + 8 }]}
            onPress={() => setImmersiveMode(!immersiveMode)}
            activeOpacity={0.9}
          >
            <View style={styles.immersiveManeuver}>
              <Ionicons 
                name={currentStep ? getManeuverIcon(currentStep.type, currentStep.modifier) as any : 'arrow-up'} 
                size={32} 
                color="#1d4ed8" 
              />
            </View>
            <View style={styles.immersiveTurnInfo}>
              <Text style={styles.immersiveTurnDistance}>
                {currentStep?.distance ? formatDistance(currentStep.distance) : '--'}
              </Text>
              <Text style={styles.immersiveTurnText} numberOfLines={1}>
                {currentStep?.instruction || 'Continue'}
              </Text>
            </View>
            <TouchableOpacity style={styles.immersiveExitBtn} onPress={stopNavigation}>
              <Ionicons name="close" size={22} color="#ef4444" />
            </TouchableOpacity>
          </TouchableOpacity>

          {/* Floating Speed Display - Always visible */}
          <View style={[styles.immersiveSpeedDisplay, { top: insets.top + 80 }]}>
            <Text style={styles.immersiveSpeedValue}>{currentSpeed}</Text>
            <Text style={styles.immersiveSpeedUnit}>km/h</Text>
          </View>

          {/* Compact Stats Row - Only when not in immersive mode */}
          {!immersiveMode && (
            <View style={[styles.immersiveStatsRow, { top: insets.top + 80 }]}>
              <View style={styles.immersiveStatChip}>
                <Ionicons name="time-outline" size={14} color="#10b981" />
                <Text style={styles.immersiveStatText}>{getETA()}</Text>
              </View>
              <View style={styles.immersiveStatChip}>
                <Ionicons name="navigate-outline" size={14} color="#3b82f6" />
                <Text style={styles.immersiveStatText}>
                  {liveRoute ? formatDistance(liveRoute.distance) : '--'}
                </Text>
              </View>
            </View>
          )}

          {/* Expandable Bottom Panel - Tap to expand */}
          {!immersiveMode ? (
            <View style={[styles.immersiveBottomFull, { paddingBottom: insets.bottom + 8 }]}>
              {/* Stop Info */}
              <View style={styles.immersiveStopRow}>
                <View style={styles.immersiveStopBadge}>
                  <Text style={styles.immersiveStopNum}>{currentStopNumber}</Text>
                  <Text style={styles.immersiveStopOf}>/{totalStops}</Text>
                </View>
                <View style={styles.immersiveStopInfo}>
                  <Text style={styles.immersiveStopName} numberOfLines={1}>
                    {currentLeg?.to_stop?.name || currentLeg?.to_stop?.address?.split(',')[0] || 'Next Stop'}
                  </Text>
                  <Text style={styles.immersiveStopAddress} numberOfLines={1}>
                    {currentLeg?.to_stop?.address || ''}
                  </Text>
                </View>
                <TouchableOpacity 
                  style={styles.immersiveVoiceBtn}
                  onPress={() => {
                    const styles: ('streets' | 'satellite' | 'hybrid')[] = ['streets', 'satellite', 'hybrid'];
                    const currentIndex = styles.indexOf(mapStyle);
                    const nextIndex = (currentIndex + 1) % styles.length;
                    setMapStyle(styles[nextIndex]);
                  }}
                >
                  <Ionicons 
                    name={mapStyle === 'streets' ? 'map-outline' : mapStyle === 'satellite' ? 'earth' : 'globe-outline'} 
                    size={20} 
                    color={mapStyle === 'streets' ? '#64748b' : '#3b82f6'} 
                  />
                </TouchableOpacity>
                <TouchableOpacity 
                  style={styles.immersiveVoiceBtn}
                  onPress={() => setVoiceEnabled(!voiceEnabled)}
                >
                  <Ionicons 
                    name={voiceEnabled ? "volume-high" : "volume-mute"} 
                    size={20} 
                    color={voiceEnabled ? "#3b82f6" : "#64748b"} 
                  />
                </TouchableOpacity>
              </View>

              {/* Weight & Quantity Info */}
              <View style={styles.immersiveDetailsRow}>
                {currentLeg?.to_stop?.weight ? (
                  <View style={styles.immersiveDetailChip}>
                    <Ionicons name="cube-outline" size={14} color="#f59e0b" />
                    <Text style={styles.immersiveDetailText}>{currentLeg.to_stop.weight} kg</Text>
                  </View>
                ) : null}
                {currentLeg?.to_stop?.quantity ? (
                  <View style={styles.immersiveDetailChip}>
                    <Ionicons name="layers-outline" size={14} color="#8b5cf6" />
                    <Text style={styles.immersiveDetailText}>x{currentLeg.to_stop.quantity}</Text>
                  </View>
                ) : null}
                {currentLeg?.to_stop?.notes ? (
                  <View style={[styles.immersiveDetailChip, { flex: 1 }]}>
                    <Ionicons name="document-text-outline" size={14} color="#64748b" />
                    <Text style={styles.immersiveDetailText} numberOfLines={1}>{currentLeg.to_stop.notes}</Text>
                  </View>
                ) : null}
              </View>

              {/* Quick Actions */}
              <View style={styles.immersiveQuickRow}>
                <TouchableOpacity style={styles.immersiveQuickBtn} onPress={handleCallCustomer}>
                  <Ionicons name="call" size={20} color="#10b981" />
                </TouchableOpacity>
                <TouchableOpacity style={styles.immersiveQuickBtn} onPress={handleShareETA}>
                  <Ionicons name="share-outline" size={20} color="#3b82f6" />
                </TouchableOpacity>
                <TouchableOpacity 
                  style={styles.immersiveQuickBtn} 
                  onPress={handleReroute}
                  disabled={isRerouting}
                >
                  {isRerouting ? (
                    <ActivityIndicator size="small" color="#f59e0b" />
                  ) : (
                    <Ionicons name="refresh" size={20} color="#f59e0b" />
                  )}
                </TouchableOpacity>
                <TouchableOpacity 
                  style={[styles.immersiveQuickBtn, undoHistory.length === 0 && { opacity: 0.4 }]} 
                  onPress={handleUndo}
                  disabled={undoHistory.length === 0}
                >
                  <Ionicons name="arrow-undo" size={20} color="#8b5cf6" />
                </TouchableOpacity>
              </View>

              {/* Main Actions - Large buttons */}
              <View style={styles.immersiveMainActions}>
                <TouchableOpacity style={styles.immersiveSkipBtn} onPress={handleSkipStop}>
                  <Ionicons name="play-skip-forward" size={24} color="#f59e0b" />
                </TouchableOpacity>
                
                <TouchableOpacity style={styles.immersiveDeliveredBtn} onPress={handleMarkDelivered}>
                  <Ionicons name="checkmark" size={28} color="#fff" />
                  <Text style={styles.immersiveDeliveredText}>Delivered</Text>
                </TouchableOpacity>
                
                <TouchableOpacity style={styles.immersiveFailedBtn} onPress={handleMarkFailed}>
                  <Ionicons name="close" size={24} color="#ef4444" />
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            /* Minimal Bottom Bar - Just main action */
            <View style={[styles.immersiveBottomMinimal, { paddingBottom: insets.bottom + 8 }]}>
              <TouchableOpacity 
                style={styles.immersiveMinimalInfo} 
                onPress={() => setImmersiveMode(false)}
              >
                <Text style={styles.immersiveMinimalStop}>
                  Stop {currentStopNumber}/{totalStops}
                </Text>
                <Ionicons name="chevron-up" size={18} color="#64748b" />
              </TouchableOpacity>
              
              <TouchableOpacity style={styles.immersiveMinimalDelivered} onPress={handleMarkDelivered}>
                <Ionicons name="checkmark" size={26} color="#fff" />
              </TouchableOpacity>
            </View>
          )}
        </>
      )}

      {/* Collapsible Left Sidebar (planning only, hidden during refine mode) */}
      {viewMode === 'planning' && !isRefineMode && (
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
              <Text style={styles.sidebarTitle}>PathPilot</Text>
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
          <View style={styles.statCompactItem}>
            <View style={[styles.statCompactIcon, { backgroundColor: 'rgba(245, 158, 11, 0.2)' }]}>
              <Ionicons name="cube" size={16} color="#f59e0b" />
            </View>
            <Animated.Text style={[styles.statCompactValue, { opacity: contentOpacity }]}>
              {sidebarExpanded ? (totalWeight > 0 ? `${totalWeight.toFixed(1)} kg` : '0 kg') : ''}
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

                {/* Optimize Button with Algorithm Selector */}
                <View style={styles.optimizeButtonContainer}>
                  <TouchableOpacity
                    style={[styles.actionBtnPrimary, styles.optimizeMainBtn, (stops.length < 2 || optimizing) && styles.actionBtnDisabled]}
                    onPress={handleOptimize}
                    disabled={stops.length < 2 || optimizing}
                  >
                    {optimizing ? (
                      <ActivityIndicator size="small" color="#fff" />
                    ) : (
                      <>
                        <Ionicons name="sparkles" size={20} color="#fff" />
                        {currentLocation && (
                          <Ionicons name="location" size={14} color="#86efac" style={{ marginLeft: -4, marginRight: 2 }} />
                        )}
                      </>
                    )}
                    <Text style={styles.actionBtnPrimaryText}>
                      {optimizing ? 'Optimizing...' : (currentLocation ? 'Optimize' : 'Optimize')}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.algorithmPickerBtn, (stops.length < 2 || optimizing) && styles.actionBtnDisabled]}
                    onPress={() => setShowAlgorithmPicker(true)}
                    disabled={stops.length < 2 || optimizing}
                  >
                    <Ionicons name="chevron-down" size={16} color="#fff" />
                  </TouchableOpacity>
                </View>

                <TouchableOpacity
                  style={[styles.actionBtnStart, stops.length < 2 && styles.actionBtnDisabled]}
                  onPress={startNavigation}
                  disabled={stops.length < 2}
                >
                  <Ionicons name="navigate" size={20} color="#fff" />
                  <Text style={styles.actionBtnPrimaryText}>Start</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.actionBtnNewRoute, stops.length === 0 && styles.actionBtnDisabled]}
                  onPress={() => {
                    console.log('New Route button pressed! stops.length:', stops.length);
                    Alert.alert('Debug', `stops.length = ${stops.length}`);
                    handleNewRoute();
                  }}
                  disabled={stops.length === 0}
                >
                  <Ionicons name="refresh" size={20} color="#ef4444" />
                  <Text style={styles.actionBtnNewRouteText}>New Route</Text>
                </TouchableOpacity>

                {/* Clear Hubs Button - Only show when hubs exist */}
                {optimizationHubs.length > 0 && (
                  <TouchableOpacity
                    style={styles.actionBtnClearHubs}
                    onPress={() => {
                      setOptimizationHubs([]);
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                    }}
                  >
                    <Ionicons name="pin" size={18} color="#ef4444" />
                    <Text style={styles.actionBtnClearHubsText}>Clear {optimizationHubs.length} Hub{optimizationHubs.length > 1 ? 's' : ''}</Text>
                  </TouchableOpacity>
                )}
              </View>

              {/* Hub Hint - Show when no hubs */}
              {optimizationHubs.length === 0 && stops.length >= 2 && !isRefineMode && (
                <View style={styles.hubHintContainer}>
                  <Ionicons name="information-circle-outline" size={14} color="#6b7280" />
                  <Text style={styles.hubHintText}>Long-press map to add optimization waypoints</Text>
                </View>
              )}

              {/* Stops List - Draggable */}
              <View style={styles.stopsSection}>
                <TouchableOpacity 
                  style={styles.stopsSectionHeader}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setStopsCollapsed(!stopsCollapsed);
                  }}
                  activeOpacity={0.7}
                >
                  <Ionicons 
                    name={stopsCollapsed ? "chevron-forward" : "chevron-down"} 
                    size={16} 
                    color="#64748b" 
                  />
                  <Text style={styles.stopsSectionTitle}>Stops</Text>
                  <Text style={styles.stopsCount}>{stops.length}</Text>
                  <View style={{ flex: 1 }} />
                  <TouchableOpacity 
                    style={[styles.reorderToggle, isDragMode && styles.reorderToggleActive]}
                    onPress={(e) => {
                      e.stopPropagation();
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setIsDragMode(!isDragMode);
                    }}
                  >
                    <Ionicons 
                      name={isDragMode ? "checkmark" : "reorder-three"} 
                      size={18} 
                      color={isDragMode ? "#10b981" : "#64748b"} 
                    />
                  </TouchableOpacity>
                </TouchableOpacity>
                
                {stops.length === 0 ? (
                  <View style={styles.emptyState}>
                    <Ionicons name="location-outline" size={32} color="#475569" />
                    <Text style={styles.emptyStateText}>No stops yet</Text>
                  </View>
                ) : isDragMode ? (
                  // Drag mode - using regular FlatList (DraggableFlatList disabled due to React 19 compatibility)
                  <View style={styles.dragListContainer}>
                    <Text style={styles.dragHint}>Drag mode temporarily unavailable</Text>
                    <FlatList
                      data={stops}
                      keyExtractor={(item) => item.id}
                      renderItem={({ item, index }) => (
                        <Pressable
                          style={[styles.stopItem, item.completed && styles.stopItemCompleted]}
                          onPress={() => router.push({ pathname: '/stop-detail', params: { id: item.id } })}
                        >
                          <View style={[styles.stopIndex, item.completed && styles.stopIndexCompleted]}>
                            {item.completed ? (
                              <Ionicons name="checkmark" size={14} color="#fff" />
                            ) : (
                              <Text style={styles.stopIndexText}>{index + 1}</Text>
                            )}
                          </View>
                          <View style={styles.stopInfo}>
                            <Text style={[styles.stopName, item.completed && styles.stopNameCompleted]} numberOfLines={2}>
                              {item.address}
                            </Text>
                          </View>
                        </Pressable>
                      )}
                      contentContainerStyle={styles.stopsList}
                    />
                  </View>
                ) : (
                  // Normal mode - grouped by suburb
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
                    {stops.map((stop, index) => (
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
                          !stop.completed && { backgroundColor: getSuburbColor(stop.suburb) },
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
                            numberOfLines={2}
                          >
                            {stop.address}
                          </Text>
                          {stop.weight && (
                            <Text style={styles.stopWeight}>
                              📦 {stop.weight} kg
                            </Text>
                          )}
                        </View>
                      </Pressable>
                    ))}
                  </ScrollView>
                )}
              </View>
            </>
          )}
        </Animated.View>

        {/* Collapsed Quick Actions */}
        {!sidebarExpanded && (
          <View style={styles.collapsedActions}>
            <TouchableOpacity style={styles.collapsedBtn} onPress={() => router.push('/add-stop')}>
              <Ionicons name="add" size={22} color="#3b82f6" />
            </TouchableOpacity>
            <TouchableOpacity style={styles.collapsedBtn} onPress={() => router.push('/import')}>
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
              <TouchableOpacity style={styles.collapsedBtnStop} onPress={stopNavigation}>
                <Ionicons name="stop" size={22} color="#fff" />
              </TouchableOpacity>
            )}
          </View>
        )}
        </Animated.View>
      )}

      {/* Floating Refine Route Entry Button - on the map, visible in planning mode */}
      {!isRefineMode && viewMode === 'planning' && stops.length >= 2 && (
        <TouchableOpacity
          style={[styles.floatingRefineEntryBtn, { bottom: insets.bottom + 16 }]}
          onPress={enterRefineMode}
          activeOpacity={0.85}
          data-testid="refine-route-btn"
        >
          <Ionicons name="pencil" size={18} color="#fff" />
          <Text style={styles.floatingRefineEntryBtnText}>Refine Route</Text>
        </TouchableOpacity>
      )}

      {/* Floating Refine Mode Controls - Positioned over the map */}
      {isRefineMode && viewMode === 'planning' && (
        <View style={[styles.floatingRefinePanel, { bottom: insets.bottom + 16 }]} data-testid="refine-mode-controls">
          {isActivelyDrawing ? (
            <View style={styles.drawingStatusBar} data-testid="drawing-status-bar">
              <View style={styles.drawingPulse} />
              <Text style={styles.drawingStatusText}>Draw around stops to group them</Text>
              <TouchableOpacity 
                style={styles.cancelDrawingBtn}
                onPress={stopFreehandDrawing}
                data-testid="cancel-drawing-btn"
              >
                <Ionicons name="close-circle" size={24} color="#ef4444" />
              </TouchableOpacity>
            </View>
          ) : (
            <>
              {/* Section Summary */}
              {drawnSections.length > 0 && (
                <View style={styles.sectionSummary} data-testid="section-summary">
                  {drawnSections.map((section) => (
                    <View key={section.id} style={[styles.sectionPill, { backgroundColor: section.color + '40' }]}>
                      <View style={[styles.sectionPillDot, { backgroundColor: section.color }]} />
                      <Text style={[styles.sectionPillText, { color: section.color }]}>
                        Group {section.id}: {section.stopIds.length} stops
                      </Text>
                    </View>
                  ))}
                </View>
              )}
              
              {/* Action Buttons Row */}
              <View style={styles.refineActionRow}>
                <TouchableOpacity 
                  style={[styles.refineActionBtn, drawnSections.length === 0 && styles.refineActionBtnDisabled]}
                  onPress={undoLastSection}
                  disabled={drawnSections.length === 0}
                  data-testid="undo-section-btn"
                >
                  <Ionicons name="arrow-undo" size={20} color={drawnSections.length > 0 ? "#fff" : "#94a3b8"} />
                  <Text style={[styles.refineActionBtnText, drawnSections.length === 0 && styles.refineActionBtnTextDisabled]}>Undo</Text>
                </TouchableOpacity>
                
                <TouchableOpacity 
                  style={styles.drawNextGroupBtn}
                  onPress={startFreehandDrawing}
                  data-testid="draw-next-group-btn"
                >
                  <Ionicons name="brush" size={20} color="#fff" />
                  <Text style={styles.drawNextGroupBtnText}>Draw group</Text>
                </TouchableOpacity>
                
                <TouchableOpacity 
                  style={[styles.reoptimizeBtn, drawnSections.length === 0 && styles.reoptimizeBtnDisabled]}
                  onPress={applySections}
                  disabled={drawnSections.length === 0 || optimizing}
                  data-testid="reoptimize-route-btn"
                >
                  {optimizing ? (
                    <ActivityIndicator size="small" color="white" />
                  ) : (
                    <>
                      <Ionicons name="refresh" size={18} color="white" />
                      <Text style={styles.reoptimizeBtnText}>Reoptimize</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
              
              {/* Exit Button */}
              <TouchableOpacity 
                style={styles.exitRefineBtn}
                onPress={exitRefineMode}
                data-testid="exit-refine-mode-btn"
              >
                <Ionicons name="close" size={16} color="rgba(255,255,255,0.7)" />
                <Text style={styles.exitRefineBtnText}>Exit drawing mode</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      )}


      {/* Algorithm Picker Modal */}
      <Modal
        visible={showAlgorithmPicker}
        transparent
        animationType="fade"
        onRequestClose={() => setShowAlgorithmPicker(false)}
      >
        <TouchableOpacity 
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setShowAlgorithmPicker(false)}
        >
          <View style={styles.algorithmModal}>
            <View style={styles.algorithmModalHeader}>
              <Text style={styles.algorithmModalTitle}>Select Algorithm</Text>
              <TouchableOpacity onPress={() => setShowAlgorithmPicker(false)}>
                <Ionicons name="close" size={24} color="#94a3b8" />
              </TouchableOpacity>
            </View>
            
            <Text style={styles.algorithmModalSubtitle}>
              Choose optimization strategy for your route
            </Text>
            
            <ScrollView style={styles.algorithmList}>
              {algorithms.map((algo) => (
                <TouchableOpacity
                  key={algo.id}
                  style={[
                    styles.algorithmOption,
                    selectedAlgorithm === algo.id && styles.algorithmOptionSelected
                  ]}
                  onPress={() => {
                    setSelectedAlgorithm(algo.id as any);
                    setShowAlgorithmPicker(false);
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  }}
                >
                  <View style={styles.algorithmOptionContent}>
                    <Text style={[
                      styles.algorithmOptionName,
                      selectedAlgorithm === algo.id && styles.algorithmOptionNameSelected
                    ]}>
                      {algo.name}
                    </Text>
                    <Text style={styles.algorithmOptionDesc}>{algo.desc}</Text>
                  </View>
                  {selectedAlgorithm === algo.id && (
                    <Ionicons name="checkmark-circle" size={24} color="#3b82f6" />
                  )}
                </TouchableOpacity>
              ))}
            </ScrollView>
            
            <TouchableOpacity
              style={styles.algorithmApplyBtn}
              onPress={() => {
                setShowAlgorithmPicker(false);
                handleOptimize();
              }}
            >
              <Ionicons name="sparkles" size={20} color="#fff" />
              <Text style={styles.algorithmApplyText}>Optimize with {algorithms.find(a => a.id === selectedAlgorithm)?.name.split(' ').slice(1).join(' ')}</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Stop Details Modal */}
      <Modal
        visible={!!selectedStopModal}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedStopModal(null)}
      >
        <View style={styles.stopModalOverlay}>
          <TouchableOpacity 
            style={styles.stopModalBackdrop} 
            activeOpacity={1} 
            onPress={() => setSelectedStopModal(null)}
          />
          <View style={styles.stopModalContent}>
            {selectedStopModal && (
              <>
                <View style={styles.stopModalHeader}>
                  <View style={[
                    styles.stopModalBadge,
                    { backgroundColor: getSuburbColor(selectedStopModal.suburb) }
                  ]}>
                    <Text style={styles.stopModalBadgeText}>
                      #{stops.findIndex(s => s._id === selectedStopModal._id) + 1}
                    </Text>
                  </View>
                  <TouchableOpacity 
                    onPress={() => setSelectedStopModal(null)}
                    style={styles.stopModalClose}
                  >
                    <Ionicons name="close" size={24} color="#64748b" />
                  </TouchableOpacity>
                </View>

                <View style={styles.stopModalBody}>
                  <Text style={styles.stopModalAddress}>{selectedStopModal.address}</Text>
                  {selectedStopModal.suburb && (
                    <View style={styles.stopModalSuburbContainer}>
                      <Ionicons name="business" size={14} color="#8b5cf6" />
                      <Text style={styles.stopModalSuburb}>{selectedStopModal.suburb}</Text>
                    </View>
                  )}
                  
                  <View style={styles.stopModalStatus}>
                    {selectedStopModal.completed ? (
                      <>
                        <Ionicons name="checkmark-circle" size={18} color="#10b981" />
                        <Text style={[styles.stopModalStatusText, { color: '#10b981' }]}>
                          Completed
                        </Text>
                      </>
                    ) : (
                      <>
                        <Ionicons name="time-outline" size={18} color="#f59e0b" />
                        <Text style={[styles.stopModalStatusText, { color: '#f59e0b' }]}>
                          Pending
                        </Text>
                      </>
                    )}
                  </View>
                </View>

                <View style={styles.stopModalActions}>
                  {!selectedStopModal.completed && (
                    <TouchableOpacity
                      style={[styles.stopModalBtn, styles.stopModalBtnComplete]}
                      onPress={async () => {
                        await completeStop(selectedStopModal._id || selectedStopModal.id);
                        setSelectedStopModal(null);
                        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                      }}
                    >
                      <Ionicons name="checkmark-circle-outline" size={20} color="#fff" />
                      <Text style={styles.stopModalBtnText}>Mark Complete</Text>
                    </TouchableOpacity>
                  )}
                  
                  <TouchableOpacity
                    style={[styles.stopModalBtn, styles.stopModalBtnNavigate]}
                    onPress={async () => {
                      // Start in-app navigation to this specific waypoint
                      if (!currentLocation) {
                        Alert.alert('Location Required', 'Please enable location services to navigate.');
                        return;
                      }
                      
                      const targetStop = selectedStopModal;
                      setSelectedStopModal(null);
                      
                      // Create single-stop navigation data
                      try {
                        const headers = await getAuthHeaders();
                        // Fetch directions from current location to selected stop
                        const coordsStr = `${currentLocation.longitude},${currentLocation.latitude};${targetStop.longitude},${targetStop.latitude}`;
                        const response = await fetch(`${BACKEND_URL}/api/directions?coordinates=${coordsStr}`, { headers });
                        
                        if (response.ok) {
                          const directionsData = await response.json();
                          
                          // Create navigation data structure for single stop
                          const singleStopNavData = {
                            stops: [
                              {
                                id: 'current_location',
                                name: 'Current Location',
                                address: 'Your current location',
                                latitude: currentLocation.latitude,
                                longitude: currentLocation.longitude,
                                is_current_location: true
                              },
                              targetStop
                            ],
                            legs: [{
                              from_stop: {
                                id: 'current_location',
                                name: 'Current Location',
                                address: 'Your current location',
                                latitude: currentLocation.latitude,
                                longitude: currentLocation.longitude,
                                is_current_location: true
                              },
                              to_stop: targetStop,
                              distance: directionsData.distance,
                              duration: directionsData.duration,
                              geometry: directionsData.geometry,
                              steps: directionsData.steps || []
                            }],
                            total_distance: directionsData.distance,
                            total_duration: directionsData.duration,
                            geometry: directionsData.geometry
                          };
                          
                          // Set navigation data and start navigation
                          setNavigationData(singleStopNavData);
                          setCurrentLegIndex(0);
                          setViewMode('navigating');
                          setSidebarExpanded(false);
                          
                          Animated.spring(sidebarAnim, {
                            toValue: 0,
                            friction: 8,
                            tension: 65,
                            useNativeDriver: false,
                          }).start();
                          
                          startLiveTracking();
                          speakInstruction(`Starting navigation to ${targetStop.name || targetStop.address}`);
                          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                        } else {
                          Alert.alert('Navigation Error', 'Could not get directions to this location.');
                        }
                      } catch (error) {
                        console.error('Navigation error:', error);
                        Alert.alert('Navigation Error', 'Failed to start navigation.');
                      }
                    }}
                  >
                    <Ionicons name="navigate-outline" size={20} color="#fff" />
                    <Text style={styles.stopModalBtnText}>Navigate</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>

    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8fafc',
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
    backgroundColor: '#f1f5f9',
  },
  mapPlaceholderText: {
    color: '#475569',
    marginTop: 12,
  },
  
  // Circuit-style Navigation UI
  // ============================================
  // IMMERSIVE NAVIGATION STYLES - Maximum Map View
  // ============================================
  
  // Floating Turn Banner - Minimal top bar
  immersiveTurnBanner: {
    position: 'absolute',
    left: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    borderRadius: 16,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.08)',
    zIndex: 20,
  },
  immersiveManeuver: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: 'rgba(59, 130, 246, 0.12)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  immersiveTurnInfo: {
    flex: 1,
  },
  immersiveTurnDistance: {
    color: '#1d4ed8',
    fontSize: 13,
    fontWeight: '700',
  },
  immersiveTurnText: {
    color: '#0f172a',
    fontSize: 15,
    fontWeight: '600',
  },
  immersiveExitBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 8,
  },
  
  // Floating Speed Display - Left side
  immersiveSpeedDisplay: {
    position: 'absolute',
    left: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.08)',
    zIndex: 15,
  },
  immersiveSpeedValue: {
    color: '#0f172a',
    fontSize: 28,
    fontWeight: '800',
  },
  immersiveSpeedUnit: {
    color: '#475569',
    fontSize: 11,
    fontWeight: '600',
  },
  
  // Stats Row - Right side (ETA + Distance)
  immersiveStatsRow: {
    position: 'absolute',
    right: 12,
    flexDirection: 'row',

    zIndex: 15,
  },
  immersiveStatChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderRadius: 10,
    paddingVertical: 6,
    paddingHorizontal: 10,

    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.08)',
  },
  immersiveStatText: {
    color: '#0f172a',
    fontSize: 14,
    fontWeight: '700',
  },
  
  // Full Bottom Panel
  immersiveBottomFull: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 16,
    paddingHorizontal: 16,
    borderTopWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.08)',
    zIndex: 20,
  },
  immersiveStopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  immersiveStopBadge: {
    flexDirection: 'row',
    alignItems: 'baseline',
    backgroundColor: '#2563eb',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginRight: 12,
  },
  immersiveStopNum: {
    color: '#fff',
    fontSize: 20,
    fontWeight: '800',
  },
  immersiveStopOf: {
    color: 'rgba(255,255,255,0.6)',
    fontSize: 13,
    fontWeight: '500',
  },
  immersiveStopInfo: {
    flex: 1,
  },
  immersiveStopName: {
    color: '#0f172a',
    fontSize: 16,
    fontWeight: '700',
  },
  immersiveStopAddress: {
    color: '#64748b',
    fontSize: 12,
    marginTop: 2,
  },
  immersiveDetailsRow: {
    flexDirection: 'row',
    alignItems: 'center',

    marginBottom: 12,
    paddingHorizontal: 4,
  },
  immersiveDetailChip: {
    flexDirection: 'row',
    alignItems: 'center',

    backgroundColor: '#f1f5f9',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  immersiveDetailText: {
    color: '#475569',
    fontSize: 13,
    fontWeight: '600',
  },
  immersiveVoiceBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  
  // Quick Actions Row
  immersiveQuickRow: {
    flexDirection: 'row',
    justifyContent: 'center',

    marginBottom: 12,
  },
  immersiveQuickBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  
  // Main Action Buttons
  immersiveMainActions: {
    flexDirection: 'row',
    alignItems: 'center',

    marginBottom: 8,
  },
  immersiveSkipBtn: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    borderWidth: 1.5,
    borderColor: 'rgba(245, 158, 11, 0.3)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  immersiveDeliveredBtn: {
    flex: 1,
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#10b981',
    borderRadius: 16,

  },
  immersiveDeliveredText: {
    color: '#fff',
    fontSize: 17,
    fontWeight: '700',
  },
  immersiveFailedBtn: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    borderWidth: 1.5,
    borderColor: 'rgba(239, 68, 68, 0.3)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  
  // Minimal Bottom Bar (Immersive Mode)
  immersiveBottomMinimal: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: 12,
    paddingHorizontal: 16,
    borderTopWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.08)',
    zIndex: 20,
  },
  immersiveMinimalInfo: {
    flexDirection: 'row',
    alignItems: 'center',

  },
  immersiveMinimalStop: {
    color: '#334155',
    fontSize: 14,
    fontWeight: '600',
  },
  immersiveMinimalDelivered: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#10b981',
    justifyContent: 'center',
    alignItems: 'center',
  },
  
  // Sidebar styles
  sidebar: {
    backgroundColor: 'rgba(255, 255, 255, 0.97)',
    borderRightWidth: 1,
    borderRightColor: '#e2e8f0',
    zIndex: 10,
  },
  sidebarHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  sidebarTitle: {
    color: '#0f172a',
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  toggleButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerButtons: {
    flexDirection: 'row',
    alignItems: 'center',

  },
  profileButton: {
    padding: 4,
  },
  statsCompact: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    paddingVertical: 12,

    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  statCompactItem: {
    flexDirection: 'row',
    alignItems: 'center',

  },
  statCompactIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.06)',
  },
  statCompactValue: {
    color: '#0f172a',
    fontSize: 14,
    fontWeight: '700',
  },
  expandedContent: {
    flex: 1,
  },
  routeStats: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    paddingVertical: 10,

    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  routeStatRow: {
    flexDirection: 'row',
    alignItems: 'center',

  },
  routeStatText: {
    color: '#475569',
    fontSize: 13,
    fontWeight: '600',
  },
  sidebarActions: {
    padding: 12,

    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 10,

    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  actionBtnText: {
    color: '#0f172a',
    fontSize: 14,
    fontWeight: '700',
  },
  actionBtnPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#3b82f6',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 10,

  },
  actionBtnStart: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#10b981',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 10,

  },
  actionBtnNewRoute: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,

    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.3)',
  },
  actionBtnNewRouteText: {
    color: '#ef4444',
    fontSize: 13,
    fontWeight: '500',
  },
  actionBtnClearHubs: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',

    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: '#fef2f2',
    borderWidth: 1,
    borderColor: '#fecaca',
    marginTop: 8,
  },
  actionBtnClearHubsText: {
    color: '#ef4444',
    fontSize: 12,
    fontWeight: '500',
  },
  hubHintContainer: {
    flexDirection: 'row',
    alignItems: 'center',

    paddingHorizontal: 12,
    paddingVertical: 8,
    marginTop: 8,
    backgroundColor: '#f9fafb',
    borderRadius: 8,
  },
  hubHintText: {
    color: '#6b7280',
    fontSize: 11,
    flex: 1,
  },
  actionBtnPrimaryText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  actionBtnDisabled: {
    opacity: 0.5,
  },
  optimizeButtonContainer: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    backgroundColor: '#ffffff',
  },
  optimizeMainBtn: {
    flex: 1,
    borderTopRightRadius: 0,
    borderBottomRightRadius: 0,
    borderRightWidth: 1,
    borderRightColor: '#e2e8f0',
  },
  algorithmPickerBtn: {
    backgroundColor: '#2563eb',
    paddingHorizontal: 12,
    justifyContent: 'center',
    alignItems: 'center',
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
    color: '#3b82f6',
    fontSize: 12,
    fontWeight: '600',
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
  stopItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 10,
    padding: 10,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  stopItemCompleted: {
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.2)',
  },
  stopItemPressed: {
    backgroundColor: '#e2e8f0',
  },
  stopIndex: {
    minWidth: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#3b82f6',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
    paddingHorizontal: 6,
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
    fontSize: 11,
    fontWeight: '700',
  },
  stopInfo: {
    flex: 1,
  },
  stopName: {
    color: '#0f172a',
    fontSize: 14,
    fontWeight: '700',
  },
  stopNameCompleted: {
    color: '#64748b',
    textDecorationLine: 'line-through',
  },
  stopWeight: {
    color: '#64748b',
    fontSize: 12,
    marginTop: 4,
    fontWeight: '500',
  },
  collapsedActions: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',

  },
  collapsedBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: '#e2e8f0',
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
  // Suburb grouping styles
  suburbGroup: {
    marginBottom: 12,
  },
  suburbHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 4,

  },
  suburbTitle: {
    color: '#8b5cf6',
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },
  suburbCount: {
    color: '#475569',
    fontSize: 12,
    fontWeight: '700',
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  // Drag and drop styles
  reorderToggle: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 8,
  },
  reorderToggleActive: {
    backgroundColor: 'rgba(16, 185, 129, 0.2)',
  },
  dragListContainer: {
    flex: 1,
  },
  dragHint: {
    color: '#64748b',
    fontSize: 12,
    textAlign: 'center',
    marginBottom: 8,
    fontStyle: 'italic',
  },
  dragHandle: {
    width: 24,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 4,
  },
  stopItemDragging: {
    backgroundColor: '#f1f5f9',
    borderColor: '#2563eb',
    borderWidth: 2,
    transform: [{ scale: 1.02 }],
  },
  stopSuburb: {
    color: '#64748b',
    fontSize: 11,
    marginTop: 2,
  },
  
  // Algorithm Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  algorithmModal: {
    backgroundColor: '#ffffff',
    borderRadius: 20,
    padding: 20,
    width: '100%',
    maxWidth: 400,
    maxHeight: '80%',
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  algorithmModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  algorithmModalTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0f172a',
  },
  algorithmModalSubtitle: {
    fontSize: 14,
    color: '#475569',
    marginBottom: 16,
    fontWeight: '600',
  },
  algorithmList: {
    maxHeight: 350,
  },
  algorithmOption: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f8fafc',
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  algorithmOptionSelected: {
    borderColor: '#2563eb',
    backgroundColor: 'rgba(37, 99, 235, 0.08)',
  },
  algorithmOptionContent: {
    flex: 1,
  },
  algorithmOptionName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0f172a',
    marginBottom: 4,
  },
  algorithmOptionNameSelected: {
    color: '#2563eb',
  },
  algorithmOptionDesc: {
    fontSize: 13,
    color: '#475569',
    fontWeight: '600',
  },
  algorithmApplyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2563eb',
    borderRadius: 12,
    paddingVertical: 14,
    marginTop: 16,

  },
  algorithmApplyText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#fff',
  },
  // Stop Modal Styles
  stopModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  stopModalBackdrop: {
    flex: 1,
  },
  stopModalContent: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    paddingBottom: 32,
  },
  stopModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  stopModalBadge: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stopModalBadgeText: {
    fontSize: 18,
    fontWeight: '700',
    color: '#fff',
  },
  stopModalClose: {
    padding: 8,
  },
  stopModalBody: {
    marginBottom: 24,
  },
  stopModalAddress: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1e293b',
    marginBottom: 12,
    lineHeight: 24,
  },
  stopModalSuburbContainer: {
    flexDirection: 'row',
    alignItems: 'center',

    marginBottom: 16,
  },
  stopModalSuburb: {
    fontSize: 14,
    color: '#64748b',
    fontWeight: '500',
  },
  stopModalStatus: {
    flexDirection: 'row',
    alignItems: 'center',

  },
  stopModalStatusText: {
    fontSize: 14,
    fontWeight: '600',
  },
  stopModalActions: {

  },
  stopModalBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 12,

  },
  stopModalBtnComplete: {
    backgroundColor: '#10b981',
  },
  stopModalBtnNavigate: {
    backgroundColor: '#3b82f6',
  },
  stopModalBtnText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#fff',
  },
  // Refine Mode Styles
  refineModeContainer: {
    backgroundColor: '#fafafa',
    borderRadius: 12,
    padding: 12,
    marginTop: 8,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  // New Bottom Bar Styles for Refine Mode
  floatingRefinePanel: {
    position: 'absolute',
    left: 16,
    right: 16,
    backgroundColor: 'rgba(15, 23, 42, 0.92)',
    borderRadius: 20,
    padding: 16,
    zIndex: 20,
    elevation: 10,
  },
  refineModeBottomBar: {
    backgroundColor: 'rgba(15, 23, 42, 0.92)',
    borderRadius: 16,
    padding: 16,
    marginTop: 8,
    marginBottom: 8,
  },
  drawingStatusBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(254, 243, 199, 0.15)',
    padding: 12,
    borderRadius: 12,
  },
  drawingStatusText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: '#fbbf24',
    marginLeft: 10,
  },
  cancelDrawingBtn: {
    padding: 4,
  },
  sectionSummary: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 12,
  },
  sectionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 20,
    marginRight: 8,
    marginBottom: 6,
  },
  sectionPillDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 6,
  },
  sectionPillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  refineActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  refineActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
  },
  refineActionBtnDisabled: {
    opacity: 0.5,
  },
  refineActionBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#e2e8f0',
    marginLeft: 6,
  },
  refineActionBtnTextDisabled: {
    color: '#94a3b8',
  },
  drawNextGroupBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: 'rgba(139, 92, 246, 0.3)',
    borderWidth: 1,
    borderColor: '#8b5cf6',
  },
  drawNextGroupBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#c4b5fd',
    marginLeft: 8,
  },
  reoptimizeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: '#3b82f6',
  },
  reoptimizeBtnDisabled: {
    backgroundColor: '#93c5fd',
  },
  reoptimizeBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#fff',
    marginLeft: 6,
  },
  exitRefineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.1)',
    marginTop: 4,
  },
  exitRefineBtnText: {
    fontSize: 13,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.6)',
    marginLeft: 6,
  },
  refineModeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  refineModeTitle: {
    flexDirection: 'row',
    alignItems: 'center',

  },
  refineModeHeaderText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0f172a',
  },
  refineModeHint: {
    fontSize: 13,
    color: '#64748b',
    marginBottom: 12,
    lineHeight: 18,
  },
  startDrawingBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#8b5cf6',

    marginBottom: 12,
  },
  startDrawingBtnActive: {
    backgroundColor: '#fef2f2',
    borderColor: '#ef4444',
  },
  startDrawingBtnText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#8b5cf6',
  },
  startDrawingBtnTextActive: {
    color: '#ef4444',
  },
  drawingActiveIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fef3c7',
    padding: 10,
    borderRadius: 8,
    marginBottom: 12,

  },
  drawingPulse: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#f59e0b',
  },
  drawingActiveText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#92400e',
    flex: 1,
  },
  sectionList: {
    marginBottom: 12,

  },
  sectionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    padding: 10,
    borderRadius: 8,

    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  sectionBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sectionBadgeText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#fff',
  },
  sectionItemText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#374151',
  },
  refineModeEmpty: {
    alignItems: 'center',
    paddingVertical: 20,

  },
  refineModeEmptyText: {
    fontSize: 14,
    color: '#9ca3af',
    fontWeight: '500',
  },
  refineModeActions: {
    flexDirection: 'row',
    justifyContent: 'center',

    marginBottom: 12,
  },
  refineModeActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',

    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  refineModeActionBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#64748b',
  },
  refineModeApplyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#8b5cf6',
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 12,

  },
  refineModeApplyBtnText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#fff',
  },
  floatingRefineEntryBtn: {
    position: 'absolute',
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#7c3aed',
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: 24,
    zIndex: 15,
    elevation: 8,
    shadowColor: '#7c3aed',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
  },
  floatingRefineEntryBtnText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '700',
    marginLeft: 8,
  },
});
