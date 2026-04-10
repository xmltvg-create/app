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
  TextInput,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as Speech from 'expo-speech';
import * as Haptics from 'expo-haptics';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useOfflineCache } from '../../src/hooks/useOfflineCache';
import { useAuth } from '../../src/context/AuthContext';
import { useStopsStore, Stop } from '../../src/store/stopsStore';
import BenchmarkModal from '../../src/components/route/BenchmarkModal';
import { MapViewComponent, MapViewRef } from '../../src/components/MapView';
import { DrawingOverlay } from '../../src/components/DrawingOverlay';
import { MapContainer } from '../../src/components/route/MapContainer';
import { NavigationPanel } from '../../src/components/route/NavigationPanel';
import { Sidebar } from '../../src/components/route/Sidebar';
import { RefinePanel, RefineEntryButton } from '../../src/components/route/RefinePanel';
import { HistoryModal } from '../../src/components/route/HistoryModal';
import { ViewMode, NavigationLeg, NavigationData, LiveRoute, OptimizationHub, DrawnSection } from '../../src/types/route';
import { usePlanningMapHtml } from '../../src/hooks/usePlanningMapHtml';
import { useNavigationMapHtml } from '../../src/hooks/useNavigationMapHtml';
import {
  calculateDistance, formatDistance, formatDuration, getSuburbColor,
  getManeuverIcon, isPointInPolygon, extractPhoneNumber, getGeocodeMetadataEntries,
  SECTION_COLORS, ALERT_TYPES,
} from '../../src/utils/route';
import { RouteProgressObserver } from '../../src/utils/RouteProgressObserver';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const SIDEBAR_WIDTH = Math.min(320, SCREEN_WIDTH * 0.85);
const COLLAPSED_WIDTH = 56;
const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL || '';
const AUTO_REROUTE_DEVIATION_METERS = 40;
const AUTO_REROUTE_COOLDOWN_MS = 12000;

export default function RouteScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { stops, loading, fetchStops, optimizeRoute, optimizing, completeStop, uncompleteStop, deleteAllStops, archiveRoute, updateStop, deleteStop, reorderStops, fetchRecommendation, recommendation } = useStopsStore();
  const offline = useOfflineCache();
  const [mapboxToken] = useState('maplibre');
  const [routeGeometry, setRouteGeometry] = useState<any>(null);
  const [clusterOverlays, setClusterOverlays] = useState<import('../../src/store/stopsStore').ClusterInfo[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [routeStats, setRouteStats] = useState<{ distance: number; duration: number } | null>(null);
  const [sidebarExpanded, setSidebarExpanded] = useState(true);
  const [stopsCollapsed, setStopsCollapsed] = useState(false);
  const [collapsedSuburbs, setCollapsedSuburbs] = useState<Set<string>>(new Set());
  const [selectedStopModal, setSelectedStopModal] = useState<any>(null);
  const [editingStopAddress, setEditingStopAddress] = useState('');
  const [savingStopAddress, setSavingStopAddress] = useState(false);
  const [regeocodingStop, setRegeocodingStop] = useState(false);
  const [deletingStop, setDeletingStop] = useState(false);
  const selectedStopMetadataEntries = useMemo(
    () => getGeocodeMetadataEntries(selectedStopModal?.geocode_metadata),
    [selectedStopModal?.geocode_metadata]
  );

  useEffect(() => {
    if (selectedStopModal?.address) {
      setEditingStopAddress(selectedStopModal.address);
    } else {
      setEditingStopAddress('');
    }
  }, [selectedStopModal?.id, selectedStopModal?.address]);
  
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
  const [showBenchmarkModal, setShowBenchmarkModal] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [selectedAlgorithm, setSelectedAlgorithm] = useState<
    'auto' | 'alns' | 'ortools' | 'vroom' | 'nearest_neighbor' | 'two_opt' | 'simulated_annealing' | 'genetic' | 'clarke_wright' | 'mapbox' | 'generoute'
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
  const [immersiveMode, setImmersiveMode] = useState(true); // Start collapsed; auto-expands at 50m proximity
  const [mapStyle, setMapStyle] = useState<'streets' | 'satellite' | 'hybrid'>('streets');
  const [routeLineMode, setRouteLineMode] = useState<'full' | 'leg' | 'remaining'>('full');
  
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
  // Section colors
  const locationSubscription = useRef<Location.LocationSubscription | null>(null);
  const lastSpokenInstruction = useRef<string>('');
  const mapRef = useRef<MapViewRef>(null);
  const mapContainerLayoutRef = useRef<{ width: number; height: number }>({ width: 0, height: 0 });

  // RouteProgressObserver — manages arrival detection and route reset at each waypoint
  const progressObserverRef = useRef(
    new RouteProgressObserver({
      arrivalRadiusMeters: 50,
      arrivalCooldownMs: 3000,
      backendUrl: BACKEND_URL,
    })
  );
  const initialLocationRef = useRef<{ latitude: number; longitude: number; heading?: number } | null>(null);
  const proximityNotifiedRef = useRef<number>(-1); // tracks legIndex for which proximity notification was already fired
  const lastMapUpdateRef = useRef<number>(0);
  const pendingUpdateRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const navigationDataRef = useRef<NavigationData | null>(null);
  const currentLegIndexRef = useRef<number>(0);
  const mapboxTokenRef = useRef<string>('');
  const isNavigatingRef = useRef<boolean>(false);
  const currentLocationRef = useRef<{ latitude: number; longitude: number; heading?: number } | null>(null);
  const updateLiveRouteRef = useRef<(location: { latitude: number; longitude: number }) => void | Promise<void>>(() => {});
  const autoRerouteLockRef = useRef<boolean>(false);
  const lastAutoRerouteAtRef = useRef<number>(0);
  
  // Algorithm info
  const algorithms = [
    { id: 'auto', name: '🤖 Auto Select', desc: 'Best algorithm for your route size' },
    { id: 'vroom', name: '🚀 VROOM', desc: 'Industry VRP solver + OSRM durations' },
    { id: 'alns', name: '⚡ Hybrid Metaheuristic', desc: 'ALNS + SA + Local Search - best quality' },
    { id: 'ortools', name: '🧠 OR-Tools', desc: 'Google OR-Tools TSP with duration matrix' },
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
      return;
    }
    
    const now = Date.now();
    const timeSinceLastUpdate = now - lastMapUpdateRef.current;
    
    // rAF-aligned 16ms (~60 FPS) with coalescing
    if (timeSinceLastUpdate < 16) {
      if (!pendingUpdateRef.current) {
        pendingUpdateRef.current = requestAnimationFrame(() => {
          pendingUpdateRef.current = null;
          throttledMapUpdate();
        });
      }
      return;
    }
    
    lastMapUpdateRef.current = now;
    
    // Batch all updates into single call
    if (currentLocation) {
      mapRef.current.updateLocation(currentLocation);
    }
    if (liveRoute?.geometry) {
      mapRef.current.updateLiveRoute(liveRoute.geometry);
    }
    if (traveledPath.length > 0) {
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
        cancelAnimationFrame(pendingUpdateRef.current);
        pendingUpdateRef.current = null;
      }
    };
  }, [currentLocation, liveRoute, traveledPath, viewMode, throttledMapUpdate]);

  // Reset map ready state when viewMode changes (map HTML is regenerated)
  useEffect(() => {
    setIsMapReady(false);
  }, [viewMode]);

  // Keep latest mutable values for long-lived GPS callbacks
  useEffect(() => {
    navigationDataRef.current = navigationData;
  }, [navigationData]);

  useEffect(() => {
    currentLegIndexRef.current = currentLegIndex;
  }, [currentLegIndex]);

  useEffect(() => {
    mapboxTokenRef.current = mapboxToken;
  }, [mapboxToken]);

  useEffect(() => {
    isNavigatingRef.current = isNavigating;
  }, [isNavigating]);

  useEffect(() => {
    currentLocationRef.current = currentLocation;
  }, [currentLocation]);

  // Fetch initial route when map becomes ready during navigation (runs ONCE)
  const initRouteRef = useRef(false);
  useEffect(() => {
    if (isMapReady && viewMode === 'navigating' && currentLocation && navigationData && !initRouteRef.current) {
      initRouteRef.current = true;
      console.log('[Init] Map ready, fetching initial route...');
      updateLiveRouteRef.current?.(currentLocation);
    }
    // Reset when leaving navigation so it re-fires on next entry
    if (viewMode !== 'navigating') {
      initRouteRef.current = false;
    }
  }, [isMapReady, viewMode, navigationData, currentLocation]);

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

  // Cache stops for offline use whenever they change
  useEffect(() => {
    if (stops.length > 0) {
      offline.cacheStops(stops);
    }
  }, [stops]);

  const requestLocationPermission = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status === 'granted') {
        const location = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        });
        const initialLoc = {
          latitude: location.coords.latitude,
          longitude: location.coords.longitude,
          heading: location.coords.heading || 0,
        };
        setCurrentLocation(initialLoc);
        currentLocationRef.current = initialLoc;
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
        // Cache for offline use
        offline.cacheRouteGeometry(data.geometry);
      }
    } catch (error) {
      console.error('Failed to fetch directions:', error);
      // Try loading from offline cache
      const cached = await offline.loadCachedRouteGeometry();
      if (cached) {
        setRouteGeometry(cached);
        offline.setIsOffline(true);
      }
    }
  };

  const getAuthHeaders = async (): Promise<Record<string, string>> => {
    const token = await AsyncStorage.getItem('session_token');
    return token ? { 'Authorization': `Bearer ${token}` } : {};
  };

  const fetchNavigationData = async (originOverride?: { latitude: number; longitude: number } | null) => {
    try {
      const headers = await getAuthHeaders();
      // Include current location in navigation request
      let url = `${BACKEND_URL}/api/navigation`;
      const liveOrigin = originOverride || currentLocationRef.current || currentLocation;
      if (liveOrigin) {
        url += `?current_lat=${liveOrigin.latitude}&current_lng=${liveOrigin.longitude}`;
      }
      const response = await fetch(url, { headers });
      
      if (response.ok) {
        const data = await response.json();
        if (!data.error) {
          setNavigationData(data);
          // Sync observer with fresh navigation data
          progressObserverRef.current.setNavigationData(data);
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
  const runOptimization = async (userLocation: { latitude: number; longitude: number } | null) => {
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
    return result;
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
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') {
          return new Promise<void>((resolve) => {
            Alert.alert(
              'Location Permission Required',
              'GPS access is needed to optimize from your current location. Optimize without GPS?',
              [
                { text: 'Cancel', style: 'cancel', onPress: () => resolve() },
                {
                  text: 'Optimize Without GPS',
                  onPress: async () => {
                    await runOptimization(null);
                    resolve();
                  },
                },
              ]
            );
          });
        }
        const location = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
          timeInterval: 5000,
        });
        userLocation = {
          latitude: location.coords.latitude,
          longitude: location.coords.longitude,
        };
        setCurrentLocation(userLocation);
        currentLocationRef.current = userLocation;
      } catch (error) {
        console.log('Could not get current location:', error);
        return new Promise<void>((resolve) => {
          Alert.alert(
            'GPS Unavailable',
            'Could not get your current location. The route will be optimized without a starting point.',
            [
              { text: 'Cancel', style: 'cancel', onPress: () => resolve() },
              {
                text: 'Optimize Anyway',
                onPress: async () => {
                  await runOptimization(null);
                  resolve();
                },
              },
            ]
          );
        });
        return;
      }
    }
    
    // Pass current location and hubs to optimization
    const result = await runOptimization(userLocation);
    
    if (result && result.stops) {
      // The store already has the optimized stops from optimizeRoute()
      // No need to fetchStops() - it was causing a race condition where
      // the DB wasn't fully updated yet
      
      // Store cluster overlay data if present (from cluster_first algorithm)
      if (result.clusters && result.clusters.length > 0) {
        setClusterOverlays(result.clusters);
      } else {
        setClusterOverlays([]);
      }
      
      // Build shadow comparison text
      const shadow = (result as any).shadow;
      let shadowText = '';
      if (shadow && !shadow.error) {
        const algoNames: Record<string, string> = { alns: 'ALNS', ortools: 'OR-Tools', two_opt: '2-Opt' };
        const name = algoNames[shadow.algorithm] || shadow.algorithm;
        if (shadow.savings_km < 0) {
          shadowText = `\nShadow: ${name} saved ${Math.abs(shadow.savings_km).toFixed(1)}km (${shadow.total_distance_km.toFixed(1)}km)`;
        } else if (shadow.savings_km > 0) {
          shadowText = `\nShadow: ${name} was ${shadow.savings_km.toFixed(1)}km longer`;
        } else {
          shadowText = `\nShadow: ${name} matched distance`;
        }
      }

      // Show optimization result
      Alert.alert(
        'Route Optimized',
        `Algorithm: ${result.algorithm}\n` +
        `Total distance: ${result.total_distance_km} km\n` +
        `${result.reasoning}${shadowText}`,
        [
          { text: 'Done', style: 'cancel' },
          { 
            text: 'Refine', 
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
  const handleNewRoute = () => {
    Alert.alert(
      'Start New Route?',
      'Current route will be saved to history before clearing.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Save & Start New',
          style: 'destructive',
          onPress: async () => {
            // Archive current route to history
            if (stops.length > 0) {
              await archiveRoute();
            }
            // Call API to clear all stops from the database
            const success = await deleteAllStops();
            if (!success) {
              Alert.alert('Error', 'Failed to clear stops. Please try again.');
              return;
            }
            // Clear all local UI state
            setRouteGeometry(null);
            setRouteStats(null);
            setOptimizationHubs([]);
            setNavigationData(null);
            setCurrentLegIndex(0);
            setViewMode('planning');
            setIsRefineMode(false);
            setIsActivelyDrawing(false);
            setDrawnSections([]);
            try { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch {}
          },
        },
      ]
    );
  };

  // ========== ROUTE REFINEMENT FUNCTIONS ==========
  
  // Check if a point is inside a polygon (ray casting algorithm)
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
    
    // Get current location FIRST before starting navigation
    let userLocation = currentLocation;
    if (!userLocation) {
      try {
        const location = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        });
        userLocation = {
          latitude: location.coords.latitude,
          longitude: location.coords.longitude,
          heading: location.coords.heading || 0,
        };
        setCurrentLocation(userLocation);
        currentLocationRef.current = userLocation;
        console.log('✅ Got current location for navigation:', userLocation);
      } catch (error) {
        console.error('❌ Could not get current location:', error);
        Alert.alert(
          'Location Required', 
          'Please enable location services to start navigation.',
          [{ text: 'OK', style: 'cancel' }]
        );
        return;
      }
    }
    
    // Reset to first stop when starting navigation
    setCurrentLegIndex(0);
    currentLegIndexRef.current = 0;
    if (userLocation) {
      initialLocationRef.current = userLocation;
    }
    
    // Initialize RouteProgressObserver for this navigation session
    progressObserverRef.current.resetToFirstLeg();
    
    // Fetch navigation data with current live location (prevents stale/static origin)
    await fetchNavigationData(userLocation || null);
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
      setClusterOverlays([]); // Clear cluster overlays during driving
      
      locationSubscription.current = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.BestForNavigation,
          timeInterval: 800,
          distanceInterval: 0, // fire on time interval even when stationary
        },
        (location) => {
          const newLocation = {
            latitude: location.coords.latitude,
            longitude: location.coords.longitude,
            heading: location.coords.heading || 0,
          };

          // Inject directly into the navigation map — bypasses the entire
          // React state chain (useCallback/useEffect/isMapReady) which has
          // multiple cancellation points and timing gaps.
          // The window.updateDriverLocation guard handles the case where
          // the map hasn't finished loading yet.
          if (mapRef.current) {
            const lat = newLocation.latitude;
            const lng = newLocation.longitude;
            const hdg = newLocation.heading || 0;
            const LOOK = 0.001;
            const cLng = lng + Math.sin(hdg * Math.PI / 180) * LOOK;
            const cLat = lat + Math.cos(hdg * Math.PI / 180) * LOOK;
            mapRef.current.injectJS(
              `try { if (window.updateDriverLocation) { window.updateDriverLocation(${lat}, ${lng}, ${hdg}); } } catch(e) { console.error('UDL error:', e); }` +
              `try { if (map) { map.jumpTo({ center: [${cLng}, ${cLat}], bearing: ${hdg}, pitch: 65 }); } } catch(e) {}`
            );
          }

          setCurrentLocation(newLocation);
          currentLocationRef.current = newLocation;
          setCurrentSpeed(Math.round((location.coords.speed || 0) * 3.6));
          
          // Add to traveled path
          setTraveledPath(prev => {
            const newPoint = { lng: newLocation.longitude, lat: newLocation.latitude };
            // Only add if moved at least 10 meters from last point
            if (prev.length === 0) return [newPoint];
            const lastPoint = prev[prev.length - 1];
            const dist = calculateDistance(lastPoint.lat, lastPoint.lng, newPoint.lat, newPoint.lng);
            if (dist > 10) {
              // Direct WebView injection for traveled path
              const updated = [...prev, newPoint];
              if (mapRef.current) {
                mapRef.current.updateTraveledPath(updated);
              }
              return updated;
            }
            return prev;
          });
          
          updateLiveRouteRef.current?.(newLocation);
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
    initialLocationRef.current = null;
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

  // Snap a GPS point to the nearest position on the active route polyline.
  // Returns the snapped [lng, lat] or the original if too far from the route (>100m).
  const snapToRouteGeometry = (lng: number, lat: number): { lng: number; lat: number } => {
    const coords = navigationData?.geometry?.coordinates;
    if (!coords || coords.length < 2) return { lng, lat };

    let minDistSq = Infinity;
    let snappedLng = lng;
    let snappedLat = lat;

    for (let i = 0; i < coords.length - 1; i++) {
      const ax = coords[i][0], ay = coords[i][1];
      const bx = coords[i + 1][0], by = coords[i + 1][1];
      const dx = bx - ax, dy = by - ay;
      const lenSq = dx * dx + dy * dy;
      if (lenSq === 0) continue;

      // Project point onto segment, clamped to [0,1]
      const t = Math.max(0, Math.min(1, ((lng - ax) * dx + (lat - ay) * dy) / lenSq));
      const px = ax + t * dx;
      const py = ay + t * dy;
      const dSq = (lng - px) * (lng - px) + (lat - py) * (lat - py);

      if (dSq < minDistSq) {
        minDistSq = dSq;
        snappedLng = px;
        snappedLat = py;
      }
    }

    // If snapped point is > ~100m from raw GPS, don't snap (driver may have left the route)
    // Rough conversion: 0.001° ≈ 111m at equator
    if (Math.sqrt(minDistSq) > 0.001) return { lng, lat };

    return { lng: snappedLng, lat: snappedLat };
  };

  const updateLiveRoute = async (location: { latitude: number; longitude: number }) => {
    if (!navigationData) {
      console.log('[LiveRoute] Skipped: navData=', !!navigationData);
      return;
    }
    
    const currentLeg = navigationData.legs[currentLegIndex];
    if (!currentLeg?.to_stop) {
      console.log('[LiveRoute] No current leg or to_stop');
      return;
    }
    
    try {
      // Snap GPS to the active route geometry before calling Directions API
      // This prevents Mapbox from snapping to parallel streets or service roads
      const snapped = snapToRouteGeometry(location.longitude, location.latitude);
      const coordinates = `${snapped.lng},${snapped.lat};${currentLeg.to_stop.longitude},${currentLeg.to_stop.latitude}`;
      console.log('[LiveRoute] Fetching from API (snapped):', coordinates);
      
      const response = await fetch(`${BACKEND_URL}/api/directions?coordinates=${coordinates}`);
      console.log('[LiveRoute] Response status:', response.status);
      
      if (response.ok) {
        const data = await response.json();
        console.log('[LiveRoute] Got data, geometry coords:', data.geometry?.coordinates?.length || 0);
        
        // Keep exactly one visible segment: current position -> active waypoint
        
        setLiveRoute(data);
        
        // Direct WebView injection — bypasses React state chain for immediate update
        if (mapRef.current && data.geometry) {
          mapRef.current.updateLiveRoute(data.geometry);
        }
        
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
        
        // Proximity alert: expand bottom panel at 50m so driver sees notes and can confirm
        if (distanceToStop < 50 && isNavigating) {
          // Fire notification once per leg (avoid repeated haptics/speech)
          if (proximityNotifiedRef.current !== currentLegIndex) {
            proximityNotifiedRef.current = currentLegIndex;
            handleArrivalAtStop();
          }
          // Auto-expand bottom panel so notes/details are visible
          if (immersiveMode) {
            setImmersiveMode(false);
          }
        }
      }
    } catch (error) {
      console.error('Live route error:', error);
    }
  };

  useEffect(() => {
    updateLiveRouteRef.current = updateLiveRoute;
  }, [updateLiveRoute]);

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
    
    // If it was a delivered action, uncomplete the stop using the store
    if (lastAction.type === 'delivered' && lastAction.stopId) {
      await uncompleteStop(lastAction.stopId);
    }

    // Navigate back to the correct leg by finding the leg that matches the stop ID
    if (navigationData?.legs && lastAction.stopId) {
      const targetLegIdx = navigationData.legs.findIndex(
        (leg: any) => leg.to_stop?.id === lastAction.stopId
      );
      if (targetLegIdx >= 0) {
        setCurrentLegIndex(targetLegIdx);
        progressObserverRef.current.setLegIndex(targetLegIdx);
      } else {
        // Fallback to saved index if leg not found (shouldn't happen)
        setCurrentLegIndex(lastAction.legIndex);
        progressObserverRef.current.setLegIndex(lastAction.legIndex);
      }
    } else {
      setCurrentLegIndex(lastAction.legIndex);
      progressObserverRef.current.setLegIndex(lastAction.legIndex);
    }
    
    speakInstruction('Undone. Returning to previous stop.');
  };

  // Reroute current segment only
  const handleReroute = async () => {
    if (!currentLocation) {
      Alert.alert('Location Error', 'Cannot determine your current location.');
      return;
    }
    
    setIsRerouting(true);
    speakInstruction('Recalculating route...');
    
    try {
      const activeLeg = navigationData?.legs[currentLegIndex];
      const activeStop = activeLeg?.to_stop;

      if (!activeStop) {
        Alert.alert('No Active Stop', 'No active waypoint to route to.');
        setIsRerouting(false);
        return;
      }
      
      // Single segment only: current location -> active waypoint
      const coordinates = [
        `${currentLocation.longitude},${currentLocation.latitude}`,
        `${activeStop.longitude},${activeStop.latitude}`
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

  const handleShowRouteOverview = useCallback(() => {
    if (viewMode !== 'navigating') return;
    if (!mapRef.current || !isMapReady) {
      Alert.alert('Map not ready', 'Please wait for the map to finish loading.');
      return;
    }

    const hasOverviewRoute =
      (navigationData?.geometry?.coordinates?.length || 0) > 0 ||
      (routeGeometry?.coordinates?.length || 0) > 0 ||
      (liveRoute?.geometry?.coordinates?.length || 0) > 0;

    if (!hasOverviewRoute) {
      Alert.alert('No route available', 'Start navigation to view a route overview.');
      return;
    }

    mapRef.current.injectJS(`
      if (window.showRouteOverview) {
        window.showRouteOverview();
      }
    `);

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }, [viewMode, isMapReady, navigationData, routeGeometry, liveRoute]);

  const moveToNextStop = async () => {
    if (currentLegIndex < (navigationData?.legs.length || 0) - 1) {
      const nextIndex = currentLegIndex + 1;
      setCurrentLegIndex(nextIndex);
      progressObserverRef.current.setLegIndex(nextIndex);
      
      // ── setRoutes() equivalent: rebuild route from current GPS → remaining stops ──
      const nav = navigationData;
      if (nav && currentLocation && mapRef.current) {
        const remainingWaypoints = nav.legs
          .slice(nextIndex, nextIndex + 1)
          .filter((leg) => leg.to_stop)
          .map((leg) => ({
            longitude: leg.to_stop!.longitude,
            latitude: leg.to_stop!.latitude,
          }));
        
        // Build updated stops GeoJSON (mark completed, highlight next)
        const stopsGeoJSON = {
          type: 'FeatureCollection',
          features: nav.stops.map((stop, index) => ({
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [stop.longitude, stop.latitude] },
            properties: {
              label: stop.order != null ? (stop.order + 1).toString() : (index + 1).toString(),
              name: stop.name || stop.address,
              completed: stop.completed || (!stop.completed && index < nextIndex) ? 1 : 0,
              isCurrent: !stop.completed && index === nextIndex ? 1 : 0,
            },
          })),
        };
        
        // Fetch fresh route from current position → remaining waypoints
        const resetPayload = await progressObserverRef.current.fetchResetRoute(
          currentLocation,
          remainingWaypoints
        );
        
        // Camera target: the next stop
        const nextLeg = nav.legs[nextIndex];
        const cameraTarget = nextLeg?.to_stop ? {
          lng: currentLocation.longitude,
          lat: currentLocation.latitude,
          bearing: currentLocation.heading || 0,
        } : null;
        
        // Inject into WebView: update map sources + reset camera to Following
        const resetScript = `
          if (window.resetNavigationForNextLeg) {
            window.resetNavigationForNextLeg(
              ${JSON.stringify(stopsGeoJSON)},
              ${resetPayload?.geometry ? JSON.stringify(resetPayload.geometry) : 'null'},
              ${resetPayload?.liveRoute?.geometry ? JSON.stringify(resetPayload.liveRoute.geometry) : 'null'},
              ${cameraTarget ? JSON.stringify(cameraTarget) : 'null'}
            );
          }
        `;
        mapRef.current.injectJS(resetScript);
        
        // Update React state with the fresh route
        if (resetPayload?.liveRoute) {
          setLiveRoute(resetPayload.liveRoute);
        }
        
        // Announce the next stop
        setTimeout(() => {
          if (nextLeg?.to_stop) {
            speakInstruction(`Next: ${nextLeg.to_stop.name || nextLeg.to_stop.address}`);
          }
        }, 500);
      } else {
        // Fallback: no GPS or map ref available — just announce
        setTimeout(() => {
          const nextLeg = navigationData?.legs[nextIndex];
          if (nextLeg?.to_stop) {
            speakInstruction(`Next: ${nextLeg.to_stop.name || nextLeg.to_stop.address}`);
          }
        }, 500);
      }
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

  const handleSaveStopAddressOnly = async () => {
    const selectedStopId = selectedStopModal?.id;
    const nextAddress = editingStopAddress.trim();

    if (!selectedStopId) {
      Alert.alert('No stop selected', 'Please reopen stop details and try again.');
      return;
    }
    if (!nextAddress) {
      Alert.alert('Address required', 'Please enter an address before saving.');
      return;
    }

    const metadata = {
      ...(selectedStopModal?.geocode_metadata || {}),
      geocode_needs_fix: true,
      geocode_status: 'pending_regeocode',
      geocode_issue: 'Address updated manually. Re-geocode required.',
      import_original_address: nextAddress,
    };

    setSavingStopAddress(true);
    try {
      await updateStop(selectedStopId, {
        address: nextAddress,
        geocode_metadata: metadata,
      });

      setSelectedStopModal((prev: any) => {
        if (!prev) return prev;
        return {
          ...prev,
          address: nextAddress,
          geocode_metadata: metadata,
        };
      });

      await fetchStops();
      Alert.alert('Address saved', 'Address updated. Tap Re-geocode to refresh location coordinates.');
    } catch (error) {
      console.error('Save stop address error:', error);
      Alert.alert('Update failed', 'Could not save the updated address.');
    } finally {
      setSavingStopAddress(false);
    }
  };

  const handleRegeocodeSelectedStop = async () => {
    const selectedStopId = selectedStopModal?.id;
    if (!selectedStopId) {
      Alert.alert('No stop selected', 'Please reopen stop details and try again.');
      return;
    }

    setRegeocodingStop(true);
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${BACKEND_URL}/api/stops/${selectedStopId}/regeocode`, {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ address: editingStopAddress.trim() || selectedStopModal?.address || '' }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.detail || 'Failed to re-geocode address');
      }

      if (data?.stop) {
        setSelectedStopModal(data.stop);
      }
      await fetchStops();

      if (data?.geocoded) {
        Alert.alert('Geocoded', data?.message || 'Stop location updated successfully.');
      } else {
        Alert.alert('Geocode warning', data?.message || 'Could not geocode address. Previous coordinates were kept.');
      }
    } catch (error: any) {
      console.error('Re-geocode stop error:', error);
      Alert.alert('Re-geocode failed', error?.message || 'Could not re-geocode this stop.');
    } finally {
      setRegeocodingStop(false);
    }
  };

  const handleDeleteSelectedStop = async () => {
    const selectedStopId = selectedStopModal?.id;
    if (!selectedStopId) {
      Alert.alert('No stop selected', 'Please reopen stop details and try again.');
      return;
    }

    setDeletingStop(true);
    try {
      const remainingStopsAfterDelete = stops
        .filter((s) => s.id !== selectedStopId)
        .sort((a, b) => (a.order || 0) - (b.order || 0));

      await deleteStop(selectedStopId);

      // Keep remaining order contiguous
      if (remainingStopsAfterDelete.length > 0) {
        await reorderStops(remainingStopsAfterDelete.map((s) => s.id));
      }

      // If navigating, rebuild route immediately from current location.
      if (viewMode === 'navigating') {
        if (remainingStopsAfterDelete.length === 0) {
          setSelectedStopModal(null);
          setNavigationData(null);
          setLiveRoute(null);
          stopNavigation();
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
          return;
        }

        await fetchNavigationData(currentLocation || null);
        setCurrentLegIndex(0);
        progressObserverRef.current.resetToFirstLeg();
        speakInstruction('Stop deleted. Updated route loaded.');
      }

      await fetchStops();
      setSelectedStopModal(null);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      console.error('Delete stop error:', error);
      Alert.alert('Delete failed', 'Could not delete this stop. Please try again.');
    } finally {
      setDeletingStop(false);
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

  const getETA = () => {
    if (!liveRoute) return '--:--';
    const now = new Date();
    const eta = new Date(now.getTime() + (liveRoute.duration * 1000));
    return eta.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  // Generate consistent color for each suburb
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
  // Create a stable hash of stop coordinates for cache-busting
  const stopsCoordHash = useMemo(() => {
    return stops.map(s => `${s.longitude?.toFixed(6)},${s.latitude?.toFixed(6)}`).join('|');
  }, [stops]);
  
  const planningMapHtml = usePlanningMapHtml({
    stops, routeGeometry, currentLocation, optimizationHubs, clusters: clusterOverlays
  });



  const navigationMapHtml = useNavigationMapHtml({
    currentLocation, currentLeg, currentLegIndex, navigationData,
    stops, routeGeometry, initialLocationRef, mapStyle, nightMode, liveRoute, traveledPath,
    clusters: clusterOverlays, routeLineMode
  });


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
      <MapContainer
        mapboxToken={mapboxToken}
        mapHtml={viewMode === 'navigating' ? navigationMapHtml : planningMapHtml}
        isRefineMode={isRefineMode}
        isActivelyDrawing={isActivelyDrawing}
        mapRef={mapRef}
        onLayout={(e) => {
          mapContainerLayoutRef.current = { width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height };
        }}
        onMapReady={() => setIsMapReady(true)}
        onMessage={(message) => {
          if (message.type === 'MARKER_CLICKED') {
            const navStops = (navigationData?.stops || []).filter((s: any) => !s.is_current_location);
            const clickedStopById = [...navStops, ...stops].find((s: any) => s?.id === message.stopId);
            const clickedStop = clickedStopById;

            if (clickedStop) {
              setSelectedStopModal(clickedStop);
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            }
          } else if (message.type === 'HUB_ADDED') {
            const newHub: OptimizationHub = {
              id: `hub-${Date.now()}`,
              latitude: message.latitude,
              longitude: message.longitude,
              order: optimizationHubs.length + 1,
            };
            setOptimizationHubs(prev => [...prev, newHub]);
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          } else if (message.type === 'LASSO_COMPLETE' || message.type === 'NATIVE_LASSO_COMPLETE') {
            completeLassoDrawing(message.polygon);
          }
        }}
        onDrawComplete={handleNativeDrawComplete}
      />

      {/* IMMERSIVE Full-Screen Navigation UI */}
      {viewMode === 'navigating' && (
        <NavigationPanel
          viewMode={viewMode}
          immersiveMode={immersiveMode}
          setImmersiveMode={setImmersiveMode}
          currentStep={currentStep}
          currentLeg={currentLeg}
          stops={stops}
          currentLegIndex={currentLegIndex}
          showNotesPreview={showNotesPreview}
          setShowNotesPreview={setShowNotesPreview}
          isVoiceEnabled={voiceEnabled}
          setIsVoiceEnabled={setVoiceEnabled}
          currentMapStyle={mapStyle}
          cycleMapStyle={() => {
            const styleList: ('streets' | 'satellite' | 'hybrid')[] = ['streets', 'satellite', 'hybrid'];
            const idx = styleList.indexOf(mapStyle);
            setMapStyle(styleList[(idx + 1) % styleList.length]);
          }}
          speedKmh={currentSpeed}
          distanceToNextStop={liveRoute ? formatDistance(liveRoute.distance) : '--'}
          etaToNextStop={getETA()}
          routeStats={routeStats}
          completedCount={completedCount}
          insets={insets}
          isRerouting={isRerouting}
          canUndo={undoHistory.length > 0}
          liveRoute={liveRoute}
          onStopNavigation={stopNavigation}
          onMarkDelivered={handleMarkDelivered}
          onMarkFailed={handleMarkFailed}
          onSkipStop={handleSkipStop}
          onUndoStop={handleUndo}
          onReroute={handleReroute}
          onShowRouteOverview={handleShowRouteOverview}
          onOpenSidebar={() => {
            setSidebarExpanded(true);
            Animated.spring(sidebarAnim, { toValue: 1, useNativeDriver: false }).start();
          }}
          onShareETA={handleShareETA}
          onCallCustomer={handleCallCustomer}
          getSuburbColor={getSuburbColor}
        />
      )}

      {/* Collapsible Left Sidebar (planning only, hidden during refine mode) */}
      {viewMode === 'planning' && !isRefineMode && (
        <Sidebar
          sidebarExpanded={sidebarExpanded}
          stops={stops}
          completedCount={completedCount}
          totalWeight={totalWeight}
          routeStats={routeStats}
          optimizing={optimizing}
          optimizationHubs={optimizationHubs}
          stopsCollapsed={stopsCollapsed}
          isDragMode={isDragMode}
          refreshing={refreshing}
          currentLocation={currentLocation}
          viewMode={viewMode}
          isRefineMode={isRefineMode}
          sidebarWidth={sidebarWidth}
          contentOpacity={contentOpacity}
          insets={insets}
          toggleSidebar={toggleSidebar}
          onAddStop={() => router.push('/add-stop')}
          onImport={() => router.push('/import')}
          onOptimize={handleOptimize}
          onShowAlgorithmPicker={() => setShowAlgorithmPicker(true)}
          onBenchmark={() => setShowBenchmarkModal(true)}
          onStartNavigation={startNavigation}
          onStopNavigation={stopNavigation}
          onNewRoute={handleNewRoute}
          onClearHubs={() => {
            setOptimizationHubs([]);
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          }}
          onStopPress={(stop) => {
            setSelectedStopModal(stop);
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          }}
          onProfilePress={() => router.push('/profile')}
          onHistoryPress={() => setShowHistoryModal(true)}
          onRefresh={onRefresh}
          onEnterRefineMode={enterRefineMode}
          setStopsCollapsed={setStopsCollapsed}
          setIsDragMode={setIsDragMode}
          getSuburbColor={getSuburbColor}
        />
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
                  {drawnSections.map((section, idx) => (
                    <View key={`section-${idx}`} style={[styles.sectionPill, { backgroundColor: section.color + '40' }]}>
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
        onShow={() => fetchRecommendation()}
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
            
            {recommendation && (
              <View style={styles.recommendationBanner} data-testid="algorithm-recommendation-banner">
                <Ionicons name="bulb" size={16} color="#f59e0b" />
                <Text style={styles.recommendationText}>
                  Recommended: <Text style={styles.recommendationHighlight}>{algorithms.find(a => a.id === recommendation.algorithm)?.name || recommendation.algorithm}</Text>
                  {' '}({Math.round(recommendation.confidence * 100)}% confidence)
                </Text>
              </View>
            )}
            
            <Text style={styles.algorithmModalSubtitle}>
              Choose optimization strategy for your route
            </Text>
            
            <ScrollView style={styles.algorithmList}>
              {algorithms.map((algo) => (
                <TouchableOpacity
                  key={algo.id}
                  style={[
                    styles.algorithmOption,
                    selectedAlgorithm === algo.id && styles.algorithmOptionSelected,
                    recommendation?.algorithm === algo.id && selectedAlgorithm !== algo.id && styles.algorithmOptionRecommended
                  ]}
                  onPress={() => {
                    setSelectedAlgorithm(algo.id as any);
                    setShowAlgorithmPicker(false);
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  }}
                >
                  <View style={styles.algorithmOptionContent}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={[
                        styles.algorithmOptionName,
                        selectedAlgorithm === algo.id && styles.algorithmOptionNameSelected
                      ]}>
                        {algo.name}
                      </Text>
                      {recommendation?.algorithm === algo.id && (
                        <View style={styles.recommendedBadge}>
                          <Text style={styles.recommendedBadgeText}>BEST FIT</Text>
                        </View>
                      )}
                    </View>
                    <Text style={styles.algorithmOptionDesc}>{algo.desc}</Text>
                    {recommendation?.algorithm === algo.id && recommendation.reasoning && (
                      <Text style={styles.recommendationReason}>{recommendation.reasoning}</Text>
                    )}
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

      {/* Benchmark Modal */}
      <BenchmarkModal
        visible={showBenchmarkModal}
        onClose={() => setShowBenchmarkModal(false)}
      />

      {/* Route History Modal */}
      <HistoryModal
        visible={showHistoryModal}
        onClose={() => setShowHistoryModal(false)}
        onResume={async (routeId: string) => {
          try {
            const token = await AsyncStorage.getItem('session_token');
            const res = await fetch(`${BACKEND_URL}/api/routes/history/${routeId}/resume`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
              },
              credentials: 'include',
            });
            if (res.ok) {
              setShowHistoryModal(false);
              setRouteGeometry(null);
              setRouteStats(null);
              setNavigationData(null);
              setCurrentLegIndex(0);
              setViewMode('planning');
              await fetchStops();
              try { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch {}
            } else {
              Alert.alert('Error', 'Failed to resume route');
            }
          } catch (e) {
            Alert.alert('Error', 'Failed to resume route');
          }
        }}
        insets={insets}
      />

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
                      #{stops.findIndex(s => s.id === selectedStopModal.id) + 1}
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
                  <Text style={styles.stopModalFieldLabel}>Address</Text>
                  <TextInput
                    style={styles.stopModalAddressInput}
                    value={editingStopAddress}
                    onChangeText={setEditingStopAddress}
                    placeholder="Enter stop address"
                    multiline
                    testID="stop-address-edit-input"
                  />

                  {selectedStopModal?.geocode_metadata?.geocode_needs_fix ? (
                    <View style={styles.stopModalNeedsFixBadge} testID="stop-needs-geocode-fix-badge">
                      <Ionicons name="warning-outline" size={14} color="#f59e0b" />
                      <Text style={styles.stopModalNeedsFixText}>Needs geocode fix</Text>
                    </View>
                  ) : null}

                  <View style={styles.stopModalAddressActions}>
                    <TouchableOpacity
                      style={[styles.stopModalAddressBtn, styles.stopModalAddressSaveBtn, savingStopAddress && styles.stopModalAddressBtnDisabled]}
                      onPress={handleSaveStopAddressOnly}
                      disabled={savingStopAddress}
                      testID="stop-address-save-button"
                    >
                      {savingStopAddress ? (
                        <ActivityIndicator size="small" color="#fff" />
                      ) : (
                        <>
                          <Ionicons name="save-outline" size={18} color="#fff" />
                          <Text style={styles.stopModalAddressBtnText}>Save Address</Text>
                        </>
                      )}
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.stopModalAddressBtn, styles.stopModalAddressGeocodeBtn, regeocodingStop && styles.stopModalAddressBtnDisabled]}
                      onPress={handleRegeocodeSelectedStop}
                      disabled={regeocodingStop}
                      testID="stop-address-regeocode-button"
                    >
                      {regeocodingStop ? (
                        <ActivityIndicator size="small" color="#fff" />
                      ) : (
                        <>
                          <Ionicons name="locate-outline" size={18} color="#fff" />
                          <Text style={styles.stopModalAddressBtnText}>Re-geocode</Text>
                        </>
                      )}
                    </TouchableOpacity>
                  </View>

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

                  {viewMode !== 'navigating' && selectedStopMetadataEntries.length > 0 && (
                    <View style={styles.stopModalMetaCard} testID="sidebar-stop-geocode-metadata-box">
                      <View style={styles.stopModalMetaHeader}>
                        <Ionicons name="information-circle-outline" size={16} color="#2563eb" />
                        <Text style={styles.stopModalMetaTitle}>Geocoding Metadata</Text>
                      </View>
                      <ScrollView style={styles.stopModalMetaList} nestedScrollEnabled>
                        {selectedStopMetadataEntries.map((entry) => (
                          <View
                            key={entry.key}
                            style={styles.stopModalMetaRow}
                            testID={`sidebar-stop-geocode-meta-${entry.key}`}
                          >
                            <Text style={styles.stopModalMetaLabel}>{entry.label}</Text>
                            <Text style={styles.stopModalMetaValue}>{entry.value}</Text>
                          </View>
                        ))}
                      </ScrollView>
                    </View>
                  )}
                </View>

                <View style={styles.stopModalActions}>
                  <TouchableOpacity
                    style={[styles.stopModalBtn, styles.stopModalBtnDelete, deletingStop && styles.stopModalAddressBtnDisabled]}
                    onPress={handleDeleteSelectedStop}
                    disabled={deletingStop}
                    testID="stop-delete-button"
                  >
                    {deletingStop ? (
                      <ActivityIndicator size="small" color="#fff" />
                    ) : (
                      <>
                        <Ionicons name="trash-outline" size={20} color="#fff" />
                        <Text style={styles.stopModalBtnText}>Delete</Text>
                      </>
                    )}
                  </TouchableOpacity>

                  {!selectedStopModal.completed && (
                    <TouchableOpacity
                      style={[styles.stopModalBtn, styles.stopModalBtnComplete]}
                      onPress={async () => {
                        await completeStop(selectedStopModal.id);
                        setSelectedStopModal(null);
                        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                      }}
                    >
                      <Ionicons name="checkmark-circle-outline" size={20} color="#fff" />
                      <Text style={styles.stopModalBtnText}>Mark Complete</Text>
                    </TouchableOpacity>
                  )}
                  
                  {selectedStopModal.completed && (
                    <TouchableOpacity
                      style={[styles.stopModalBtn, { backgroundColor: '#f59e0b' }]}
                      onPress={async () => {
                        await uncompleteStop(selectedStopModal.id);
                        setSelectedStopModal(null);
                        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
                      }}
                      data-testid="stop-uncomplete-button"
                    >
                      <Ionicons name="arrow-undo" size={20} color="#fff" />
                      <Text style={styles.stopModalBtnText}>Undo Complete</Text>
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
  collapsedBtnNewRoute: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#fef2f2',
    borderWidth: 1,
    borderColor: '#fecaca',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 4,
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
  algorithmOptionRecommended: {
    borderColor: '#f59e0b',
    backgroundColor: 'rgba(245, 158, 11, 0.06)',
  },
  recommendationBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(245, 158, 11, 0.1)',
    borderRadius: 8,
    padding: 10,
    marginBottom: 8,
  },
  recommendationText: {
    fontSize: 13,
    color: '#92400e',
    flex: 1,
  },
  recommendationHighlight: {
    fontWeight: '700',
    color: '#b45309',
  },
  recommendedBadge: {
    backgroundColor: '#f59e0b',
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  recommendedBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#fff',
  },
  recommendationReason: {
    fontSize: 11,
    color: '#92400e',
    fontStyle: 'italic',
    marginTop: 4,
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
  stopModalFieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748b',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginBottom: 8,
  },
  stopModalAddressInput: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: '#0f172a',
    lineHeight: 22,
    backgroundColor: '#f8fafc',
    minHeight: 58,
    marginBottom: 10,
  },
  stopModalAddress: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1e293b',
    marginBottom: 12,
    lineHeight: 24,
  },
  stopModalNeedsFixBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.35)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    marginBottom: 10,
  },
  stopModalNeedsFixText: {
    color: '#b45309',
    fontSize: 12,
    fontWeight: '700',
    marginLeft: 6,
  },
  stopModalAddressActions: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  stopModalAddressBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  stopModalAddressSaveBtn: {
    backgroundColor: '#334155',
  },
  stopModalAddressGeocodeBtn: {
    backgroundColor: '#2563eb',
  },
  stopModalAddressBtnDisabled: {
    opacity: 0.65,
  },
  stopModalAddressBtnText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '700',
    marginLeft: 6,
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
  stopModalMetaCard: {
    marginTop: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#bfdbfe',
    backgroundColor: '#eff6ff',
    padding: 12,
  },
  stopModalMetaHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  stopModalMetaTitle: {
    color: '#1d4ed8',
    fontSize: 13,
    fontWeight: '700',
  },
  stopModalMetaList: {
    maxHeight: 160,
    marginTop: 8,
  },
  stopModalMetaRow: {
    marginBottom: 8,
  },
  stopModalMetaLabel: {
    color: '#1e3a8a',
    fontSize: 11,
    fontWeight: '700',
  },
  stopModalMetaValue: {
    color: '#334155',
    fontSize: 11,
    marginTop: 2,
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
  stopModalBtnDelete: {
    backgroundColor: '#dc2626',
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
