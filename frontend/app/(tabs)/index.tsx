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
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as Speech from 'expo-speech';
import * as Haptics from 'expo-haptics';
import DraggableFlatList, { ScaleDecorator, RenderItemParams } from 'react-native-draggable-flatlist';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useAuth } from '../../src/context/AuthContext';
import { useStopsStore, Stop } from '../../src/store/stopsStore';
import { MapViewComponent, MapViewRef } from '../../src/components/MapView';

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
  const { stops, loading, fetchStops, optimizeRoute, optimizing, completeStop, deleteAllStops } = useStopsStore();
  const [mapboxToken, setMapboxToken] = useState('');
  const [routeGeometry, setRouteGeometry] = useState<any>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [routeStats, setRouteStats] = useState<{ distance: number; duration: number } | null>(null);
  const [sidebarExpanded, setSidebarExpanded] = useState(true);
  
  // View mode
  const [viewMode, setViewMode] = useState<ViewMode>('planning');
  
  // Algorithm selection
  const [showAlgorithmPicker, setShowAlgorithmPicker] = useState(false);
  const [selectedAlgorithm, setSelectedAlgorithm] = useState<'auto' | 'nearest_neighbor' | 'two_opt' | 'simulated_annealing' | 'genetic' | 'clarke_wright'>('auto');
  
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
  const locationSubscription = useRef<Location.LocationSubscription | null>(null);
  const lastSpokenInstruction = useRef<string>('');
  const mapRef = useRef<MapViewRef>(null);
  const initialLocationRef = useRef<{ latitude: number; longitude: number; heading?: number } | null>(null);
  const lastMapUpdateRef = useRef<number>(0);
  const pendingUpdateRef = useRef<NodeJS.Timeout | null>(null);
  
  // Algorithm info
  const algorithms = [
    { id: 'auto', name: '🤖 Auto Select', desc: 'Best algorithm for your route size' },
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
    
    // Minimum 150ms between updates for smooth performance
    if (timeSinceLastUpdate < 150) {
      // Schedule update for later if one isn't already pending
      if (!pendingUpdateRef.current) {
        pendingUpdateRef.current = setTimeout(() => {
          pendingUpdateRef.current = null;
          throttledMapUpdate();
        }, 150 - timeSinceLastUpdate);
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
    
    // Pass current location to optimization
    const result = await optimizeRoute({
      algorithm: selectedAlgorithm,
      currentLatitude: userLocation?.latitude,
      currentLongitude: userLocation?.longitude,
      useCurrentLocation: !!userLocation,
    });
    
    if (result) {
      // Show optimization result
      Alert.alert(
        '🚀 Route Optimized',
        `Algorithm: ${result.algorithm}\n` +
        `Total distance: ${result.total_distance_km} km\n` +
        `${result.reasoning}`,
        [{ text: 'OK' }]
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
        [{ text: 'Great!', style: 'default' }]
      );
      fetchRouteDirections();
    }
  };

  // Clear all stops and start new route
  const handleNewRoute = () => {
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
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
            const success = await deleteAllStops();
            if (success) {
              setRouteGeometry(null);
              setRouteStats(null);
              Alert.alert('✅ Route Cleared', 'All stops have been deleted. Ready for a new route!');
            } else {
              Alert.alert('Error', 'Failed to clear stops. Please try again.');
            }
          },
        },
      ]
    );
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
      setTraveledPath([]); // Reset traveled path when starting
      setUndoHistory([]); // Reset undo history
      
      locationSubscription.current = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.BestForNavigation,
          timeInterval: 2500, // Increased from 1500ms for smoother updates
          distanceInterval: 8, // Increased from 5m to reduce update frequency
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

  const handleArrivalAtStop = async () => {
    const currentLeg = navigationData?.legs[currentLegIndex];
    if (!currentLeg?.to_stop) return;
    
    // Auto-complete the stop when user arrives within 50m
    speakInstruction(`You have arrived at ${currentLeg.to_stop.name || 'your destination'}. Auto-completing stop.`);
    
    // Haptic feedback for arrival
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    
    // Save to undo history before auto-completing
    setUndoHistory(prev => [...prev, { 
      type: 'delivered', 
      legIndex: currentLegIndex, 
      stopId: currentLeg.to_stop!.id 
    }]);
    
    // Auto-complete the stop
    await completeStop(currentLeg.to_stop.id);
    
    // Move to next stop
    moveToNextStop();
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
      setCurrentLegIndex(currentLegIndex + 1);
      await fetchNavigationData();
      
      setTimeout(() => {
        const nextLeg = navigationData?.legs[currentLegIndex + 1];
        if (nextLeg?.to_stop) {
          speakInstruction(`Next: ${nextLeg.to_stop.name || nextLeg.to_stop.address}`);
        }
      }, 1000);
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

  // Extract phone number from notes or any field
  const extractPhoneNumber = (stop: Stop | null | undefined): string | null => {
    if (!stop) return null;
    
    // Try to find phone number in notes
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
        'No phone number found for this stop. You can add phone numbers in the stop notes.',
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

  // Render draggable stop item
  const renderDraggableStop = ({ item, drag, isActive, getIndex }: RenderItemParams<Stop>) => {
    const index = getIndex() || 0;
    return (
      <ScaleDecorator>
        <TouchableOpacity
          activeOpacity={0.7}
          onLongPress={drag}
          disabled={isActive}
          style={[
            styles.stopItem,
            item.completed && styles.stopItemCompleted,
            isActive && styles.stopItemDragging,
          ]}
        >
          <View style={styles.dragHandle}>
            <Ionicons name="menu" size={18} color="#64748b" />
          </View>
          
          <View style={[
            styles.stopIndex,
            item.completed && styles.stopIndexCompleted,
          ]}>
            {item.completed ? (
              <Ionicons name="checkmark" size={14} color="#fff" />
            ) : (
              <Text style={styles.stopIndexText}>{index + 1}</Text>
            )}
          </View>
          
          <View style={styles.stopInfo}>
            <Text 
              style={[styles.stopName, item.completed && styles.stopNameCompleted]} 
              numberOfLines={1}
            >
              {item.name || item.address.split(',')[0]}
            </Text>
            {item.suburb && (
              <Text style={styles.stopSuburb} numberOfLines={1}>
                {item.suburb}
              </Text>
            )}
          </View>
        </TouchableOpacity>
      </ScaleDecorator>
    );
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
  const currentLeg = navigationData?.legs[currentLegIndex];
  const currentStep = liveRoute?.steps?.[0];
  const nextStep = liveRoute?.steps?.[1];
  const totalStops = navigationData?.stops.length || stops.length;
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
      new mapboxgl.Marker(el).setLngLat([m.lng, m.lat]).addTo(map);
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
  }, [mapboxToken, stops, routeGeometry, currentLocation]);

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
      width: 0;
      height: 0;
      border-left: 16px solid transparent;
      border-right: 16px solid transparent;
      border-bottom: 36px solid #2563eb;
      filter: drop-shadow(0 4px 8px rgba(0,0,0,0.5));
      position: relative;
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
    .stop-marker.completed { background: #059669 !important; opacity: 0.7; }
    .stop-marker.high { background: #dc2626; }
    .stop-marker.medium { background: #2563eb; }
    .stop-marker.low { background: #6b7280; }
    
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
    
    const map = new mapboxgl.Map({
      container: 'map',
      style: 'mapbox://styles/mapbox/navigation-night-v1',
      center: [currentLoc.longitude, currentLoc.latitude],
      zoom: 18,
      pitch: 75,
      bearing: ${bearing},
      antialias: true
    });
    
    // Enable 3D terrain
    map.on('style.load', () => {
      map.addSource('mapbox-dem', {
        type: 'raster-dem',
        url: 'mapbox://mapbox.mapbox-terrain-dem-v1',
        tileSize: 512,
        maxzoom: 14
      });
      map.setTerrain({ source: 'mapbox-dem', exaggeration: 1.2 });
    });
    
    // Create driver marker - store in global scope for updates
    const driverEl = document.createElement('div');
    driverEl.className = 'nav-arrow';
    const driverMarker = new mapboxgl.Marker(driverEl)
      .setLngLat([currentLoc.longitude, currentLoc.latitude])
      .addTo(map);
    
    // Store references globally for JS injection updates
    window.driverMarker = driverMarker;
    window.driverEl = driverEl;
    window.map = map;
    
    markers.forEach((m) => {
      const el = document.createElement('div');
      el.className = 'stop-marker ' + m.priority + (m.completed ? ' completed' : '') + (m.isCurrent ? ' current' : '');
      el.textContent = m.label;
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
        if (!window.driverMarker) return;
        window.driverMarker.setLngLat([lng, lat]);
        window.driverMarker.setRotation(heading);
        
        // Smooth camera follow
        if (window.map) {
          window.map.easeTo({
            center: [lng, lat],
            bearing: heading,
            duration: 800,
            easing: function(t) { return t * (2 - t); }
          });
        }
      };
      
      window.updateLiveRoute = function(geometry) {
        if (!geometry || !window.map || !window.map.getSource('live-route')) return;
        window.map.getSource('live-route').setData({
          type: 'Feature',
          geometry: geometry
        });
      };
      
      window.updateTraveledPath = function(path) {
        if (!window.map || !window.map.getSource('traveled-path')) return;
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

  return (
    <View style={styles.container}>
      {/* Full Screen Map */}
      <View style={styles.mapContainer}>
        {mapboxToken ? (
          <MapViewComponent 
            ref={mapRef}
            html={viewMode === 'navigating' ? navigationMapHtml : planningMapHtml} 
            style={styles.map}
            onMapReady={() => {
              console.log('Map ready for updates');
              setIsMapReady(true);
            }}
          />
        ) : (
          <View style={styles.mapPlaceholder}>
            <ActivityIndicator size="large" color="#3b82f6" />
            <Text style={styles.mapPlaceholderText}>Loading map...</Text>
          </View>
        )}
      </View>

      {/* Circuit-Style Navigation UI */}
      {viewMode === 'navigating' && (
        <>
          {/* Top Instruction Bar */}
          <View style={[styles.circuitTopBar, { paddingTop: insets.top }]}>
            {/* Main Turn Instruction */}
            <View style={styles.circuitInstruction}>
              <View style={styles.circuitManeuverBox}>
                <Ionicons 
                  name={currentStep ? getManeuverIcon(currentStep.type, currentStep.modifier) as any : 'arrow-up'} 
                  size={36} 
                  color="#fff" 
                />
                {currentStep?.distance && (
                  <Text style={styles.circuitManeuverDistance}>
                    {formatDistance(currentStep.distance)}
                  </Text>
                )}
              </View>
              <View style={styles.circuitInstructionText}>
                <Text style={styles.circuitMainInstruction} numberOfLines={2}>
                  {currentStep?.instruction || 'Continue on route'}
                </Text>
                {currentStep?.name && (
                  <Text style={styles.circuitStreetName} numberOfLines={1}>
                    {currentStep.name}
                  </Text>
                )}
              </View>
            </View>
            
            {/* Next Turn Preview */}
            {nextStep && (
              <View style={styles.circuitNextTurn}>
                <Text style={styles.circuitNextLabel}>Then</Text>
                <Ionicons 
                  name={getManeuverIcon(nextStep.type, nextStep.modifier) as any} 
                  size={18} 
                  color="#94a3b8" 
                />
                <Text style={styles.circuitNextDistance}>
                  {formatDistance(nextStep.distance)}
                </Text>
              </View>
            )}
          </View>

          {/* Speed & Stats Bar */}
          <View style={styles.circuitStatsBar}>
            <View style={styles.circuitSpeedBox}>
              <Text style={styles.circuitSpeedValue}>{currentSpeed}</Text>
              <Text style={styles.circuitSpeedUnit}>km/h</Text>
            </View>
            <View style={styles.circuitStatsDivider} />
            <View style={styles.circuitETABox}>
              <Text style={styles.circuitETALabel}>ETA</Text>
              <Text style={styles.circuitETAValue}>{getETA()}</Text>
            </View>
            <View style={styles.circuitStatsDivider} />
            <View style={styles.circuitDistanceBox}>
              <Text style={styles.circuitDistanceLabel}>Distance</Text>
              <Text style={styles.circuitDistanceValue}>
                {liveRoute ? formatDistance(liveRoute.distance) : '--'}
              </Text>
            </View>
          </View>

          {/* Bottom Stop Card */}
          <View style={[styles.circuitBottomCard, { paddingBottom: insets.bottom + 8 }]}>
            {/* Stop Info Header */}
            <View style={styles.circuitStopHeader}>
              <View style={styles.circuitStopBadge}>
                <Text style={styles.circuitStopBadgeText}>{currentStopNumber}/{totalStops}</Text>
              </View>
              <View style={styles.circuitStopInfo}>
                <Text style={styles.circuitStopName} numberOfLines={1}>
                  {currentLeg?.to_stop?.name || currentLeg?.to_stop?.address || 'Next Stop'}
                </Text>
                <Text style={styles.circuitStopAddress} numberOfLines={1}>
                  {currentLeg?.to_stop?.address || ''}
                </Text>
              </View>
              <TouchableOpacity 
                style={styles.circuitVoiceBtn}
                onPress={() => setVoiceEnabled(!voiceEnabled)}
              >
                <Ionicons 
                  name={voiceEnabled ? "volume-high" : "volume-mute"} 
                  size={22} 
                  color={voiceEnabled ? "#3b82f6" : "#64748b"} 
                />
              </TouchableOpacity>
            </View>

            {/* Quick Contact Actions */}
            <View style={styles.circuitContactActions}>
              <TouchableOpacity 
                style={styles.circuitCallBtn}
                onPress={handleCallCustomer}
              >
                <Ionicons name="call" size={18} color="#10b981" />
                <Text style={styles.circuitCallText}>Call</Text>
              </TouchableOpacity>
              
              <TouchableOpacity 
                style={styles.circuitShareBtn}
                onPress={handleShareETA}
              >
                <Ionicons name="share-outline" size={18} color="#3b82f6" />
                <Text style={styles.circuitShareText}>Share ETA</Text>
              </TouchableOpacity>
            </View>

            {/* Action Buttons Row */}
            <View style={styles.circuitActions}>
              <TouchableOpacity style={styles.circuitActionSkip} onPress={handleSkipStop}>
                <Ionicons name="play-skip-forward" size={20} color="#f59e0b" />
                <Text style={styles.circuitActionSkipText}>Skip</Text>
              </TouchableOpacity>
              
              <TouchableOpacity style={styles.circuitActionFailed} onPress={handleMarkFailed}>
                <Ionicons name="close" size={22} color="#ef4444" />
                <Text style={styles.circuitActionFailedText}>Failed</Text>
              </TouchableOpacity>
              
              <TouchableOpacity style={styles.circuitActionDelivered} onPress={handleMarkDelivered}>
                <Ionicons name="checkmark" size={26} color="#fff" />
                <Text style={styles.circuitActionDeliveredText}>Delivered</Text>
              </TouchableOpacity>
            </View>

            {/* Bottom Controls */}
            <View style={styles.circuitBottomControls}>
              <TouchableOpacity 
                style={[styles.circuitUndoBtn, undoHistory.length === 0 && styles.circuitUndoBtnDisabled]} 
                onPress={handleUndo}
                disabled={undoHistory.length === 0}
              >
                <Ionicons name="arrow-undo" size={18} color={undoHistory.length > 0 ? "#8b5cf6" : "#475569"} />
                <Text style={[styles.circuitUndoText, undoHistory.length === 0 && styles.circuitUndoTextDisabled]}>
                  Undo
                </Text>
              </TouchableOpacity>
              
              <TouchableOpacity 
                style={[styles.circuitRerouteBtn, isRerouting && styles.circuitRerouteBtnActive]} 
                onPress={handleReroute}
                disabled={isRerouting}
              >
                {isRerouting ? (
                  <ActivityIndicator size="small" color="#3b82f6" />
                ) : (
                  <Ionicons name="refresh" size={18} color="#3b82f6" />
                )}
                <Text style={styles.circuitRerouteText}>
                  {isRerouting ? 'Rerouting...' : 'Reroute'}
                </Text>
              </TouchableOpacity>
              
              <TouchableOpacity style={styles.circuitExitBtn} onPress={stopNavigation}>
                <Ionicons name="close-circle" size={18} color="#ef4444" />
                <Text style={styles.circuitExitText}>Exit</Text>
              </TouchableOpacity>
            </View>
          </View>
        </>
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
              <Text style={styles.sidebarTitle}>Spoke</Text>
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
                      <Ionicons name="sparkles" size={20} color="#fff" />
                    )}
                    <Text style={styles.actionBtnPrimaryText}>
                      {optimizing ? 'Optimizing...' : 'Optimize'}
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
                  onPress={handleNewRoute}
                  disabled={stops.length === 0}
                >
                  <Ionicons name="refresh" size={20} color="#ef4444" />
                  <Text style={styles.actionBtnNewRouteText}>New Route</Text>
                </TouchableOpacity>
              </View>

              {/* Stops List - Draggable */}
              <View style={styles.stopsSection}>
                <View style={styles.stopsSectionHeader}>
                  <Text style={styles.stopsSectionTitle}>Stops</Text>
                  <Text style={styles.stopsCount}>{stops.length}</Text>
                  <TouchableOpacity 
                    style={[styles.reorderToggle, isDragMode && styles.reorderToggleActive]}
                    onPress={() => {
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
                </View>
                
                {stops.length === 0 ? (
                  <View style={styles.emptyState}>
                    <Ionicons name="location-outline" size={32} color="#475569" />
                    <Text style={styles.emptyStateText}>No stops yet</Text>
                  </View>
                ) : isDragMode ? (
                  // Drag mode - flat list for reordering
                  <View style={styles.dragListContainer}>
                    <Text style={styles.dragHint}>Hold and drag to reorder</Text>
                    <GestureHandlerRootView style={{ flex: 1 }}>
                      <DraggableFlatList
                        data={stops}
                        onDragEnd={handleDragEnd}
                        keyExtractor={(item) => item.id}
                        renderItem={renderDraggableStop}
                        containerStyle={styles.stopsList}
                        onDragBegin={() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)}
                      />
                    </GestureHandlerRootView>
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
                    {Object.entries(
                      stops.reduce((groups: { [key: string]: typeof stops }, stop, index) => {
                        const suburb = stop.suburb || 'Other';
                        if (!groups[suburb]) groups[suburb] = [];
                        groups[suburb].push({ ...stop, _originalIndex: index });
                        return groups;
                      }, {})
                    ).map(([suburb, suburbStops]) => (
                      <View key={suburb} style={styles.suburbGroup}>
                        <View style={styles.suburbHeader}>
                          <Ionicons name="business" size={14} color="#8b5cf6" />
                          <Text style={styles.suburbTitle}>{suburb}</Text>
                          <Text style={styles.suburbCount}>{suburbStops.length}</Text>
                        </View>
                        {(suburbStops as any[]).map((stop: any) => (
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
                            ]}>
                              {stop.completed ? (
                                <Ionicons name="checkmark" size={14} color="#fff" />
                              ) : (
                                <Text style={styles.stopIndexText}>{stop._originalIndex + 1}</Text>
                              )}
                            </View>
                            
                            <View style={styles.stopInfo}>
                              <Text 
                                style={[styles.stopName, stop.completed && styles.stopNameCompleted]} 
                                numberOfLines={1}
                              >
                                {stop.name || stop.address.split(',')[0]}
                              </Text>
                            </View>
                          </Pressable>
                        ))}
                      </View>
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
  
  // Circuit-style Navigation UI
  circuitTopBar: {
    position: 'absolute',
    top: 0,
    left: COLLAPSED_WIDTH,
    right: 0,
    backgroundColor: '#0f172a',
    zIndex: 20,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
    overflow: 'hidden',
  },
  circuitInstruction: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  circuitManeuverBox: {
    width: 72,
    height: 72,
    borderRadius: 16,
    backgroundColor: '#2563eb',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  circuitManeuverDistance: {
    color: '#93c5fd',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  circuitInstructionText: {
    flex: 1,
  },
  circuitMainInstruction: {
    color: '#f8fafc',
    fontSize: 18,
    fontWeight: '600',
    lineHeight: 24,
  },
  circuitStreetName: {
    color: '#94a3b8',
    fontSize: 14,
    marginTop: 4,
  },
  circuitNextTurn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 12,
    gap: 8,
  },
  circuitNextLabel: {
    color: '#64748b',
    fontSize: 13,
  },
  circuitNextDistance: {
    color: '#94a3b8',
    fontSize: 13,
    fontWeight: '500',
  },
  
  // Stats Bar
  circuitStatsBar: {
    position: 'absolute',
    top: 170,
    left: COLLAPSED_WIDTH + 16,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.9)',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 16,
    zIndex: 15,
  },
  circuitSpeedBox: {
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  circuitSpeedValue: {
    color: '#f8fafc',
    fontSize: 24,
    fontWeight: '700',
  },
  circuitSpeedUnit: {
    color: '#64748b',
    fontSize: 11,
  },
  circuitStatsDivider: {
    width: 1,
    height: 30,
    backgroundColor: '#334155',
    marginHorizontal: 12,
  },
  circuitETABox: {
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  circuitETALabel: {
    color: '#64748b',
    fontSize: 11,
  },
  circuitETAValue: {
    color: '#10b981',
    fontSize: 16,
    fontWeight: '700',
  },
  circuitDistanceBox: {
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  circuitDistanceLabel: {
    color: '#64748b',
    fontSize: 11,
  },
  circuitDistanceValue: {
    color: '#f8fafc',
    fontSize: 16,
    fontWeight: '600',
  },
  
  // Bottom Stop Card
  circuitBottomCard: {
    position: 'absolute',
    bottom: 0,
    left: COLLAPSED_WIDTH,
    right: 0,
    backgroundColor: '#0f172a',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 16,
    paddingHorizontal: 16,
    zIndex: 20,
  },
  circuitStopHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  circuitStopBadge: {
    backgroundColor: '#2563eb',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    marginRight: 12,
  },
  circuitStopBadgeText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '700',
  },
  circuitStopInfo: {
    flex: 1,
  },
  circuitStopName: {
    color: '#f8fafc',
    fontSize: 17,
    fontWeight: '600',
  },
  circuitStopAddress: {
    color: '#64748b',
    fontSize: 13,
    marginTop: 2,
  },
  circuitVoiceBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#1e293b',
    justifyContent: 'center',
    alignItems: 'center',
  },
  
  // Contact Actions (Call & Share ETA)
  circuitContactActions: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 14,
  },
  circuitCallBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(16, 185, 129, 0.3)',
    gap: 6,
  },
  circuitCallText: {
    color: '#10b981',
    fontSize: 14,
    fontWeight: '600',
  },
  circuitShareBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(59, 130, 246, 0.15)',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(59, 130, 246, 0.3)',
    gap: 6,
  },
  circuitShareText: {
    color: '#3b82f6',
    fontSize: 14,
    fontWeight: '600',
  },
  
  // Action Buttons
  circuitActions: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 14,
  },
  circuitActionSkip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: 'rgba(245, 158, 11, 0.3)',
    gap: 6,
  },
  circuitActionSkipText: {
    color: '#f59e0b',
    fontSize: 14,
    fontWeight: '600',
  },
  circuitActionFailed: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: 'rgba(239, 68, 68, 0.3)',
    gap: 6,
  },
  circuitActionFailedText: {
    color: '#ef4444',
    fontSize: 14,
    fontWeight: '600',
  },
  circuitActionDelivered: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#10b981',
    paddingVertical: 16,
    borderRadius: 14,
    gap: 8,
  },
  circuitActionDeliveredText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
  
  // Bottom Controls
  circuitBottomControls: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 24,
    paddingTop: 8,
  },
  circuitRerouteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  circuitRerouteBtnActive: {
    opacity: 0.6,
  },
  circuitRerouteText: {
    color: '#3b82f6',
    fontSize: 14,
    fontWeight: '500',
  },
  circuitExitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  circuitExitText: {
    color: '#ef4444',
    fontSize: 14,
    fontWeight: '500',
  },
  circuitUndoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  circuitUndoBtnDisabled: {
    opacity: 0.5,
  },
  circuitUndoText: {
    color: '#8b5cf6',
    fontSize: 14,
    fontWeight: '500',
  },
  circuitUndoTextDisabled: {
    color: '#475569',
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
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.5,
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
  actionBtnNewRoute: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
    gap: 8,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.3)',
  },
  actionBtnNewRouteText: {
    color: '#ef4444',
    fontSize: 13,
    fontWeight: '500',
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
    alignItems: 'center',
    gap: 2,
  },
  optimizeMainBtn: {
    flex: 1,
    borderTopRightRadius: 0,
    borderBottomRightRadius: 0,
  },
  algorithmPickerBtn: {
    backgroundColor: '#3b82f6',
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderTopRightRadius: 10,
    borderBottomRightRadius: 10,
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
    width: 26,
    height: 26,
    borderRadius: 13,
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
  // Suburb grouping styles
  suburbGroup: {
    marginBottom: 12,
  },
  suburbHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 4,
    gap: 6,
  },
  suburbTitle: {
    color: '#8b5cf6',
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },
  suburbCount: {
    color: '#64748b',
    fontSize: 12,
    fontWeight: '500',
    backgroundColor: '#1e293b',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  // Drag and drop styles
  reorderToggle: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: '#1e293b',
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
    backgroundColor: '#334155',
    borderColor: '#3b82f6',
    borderWidth: 1,
    transform: [{ scale: 1.02 }],
  },
  stopSuburb: {
    color: '#64748b',
    fontSize: 11,
    marginTop: 2,
  },
  
  // Optimize Button Container
  optimizeButtonContainer: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderRadius: 12,
    overflow: 'hidden',
  },
  optimizeMainBtn: {
    flex: 1,
    borderTopRightRadius: 0,
    borderBottomRightRadius: 0,
    borderRightWidth: 1,
    borderRightColor: 'rgba(255,255,255,0.2)',
  },
  algorithmPickerBtn: {
    backgroundColor: '#3b82f6',
    paddingHorizontal: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  
  // Algorithm Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  algorithmModal: {
    backgroundColor: '#1e293b',
    borderRadius: 20,
    padding: 20,
    width: '100%',
    maxWidth: 400,
    maxHeight: '80%',
  },
  algorithmModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  algorithmModalTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#f1f5f9',
  },
  algorithmModalSubtitle: {
    fontSize: 14,
    color: '#94a3b8',
    marginBottom: 16,
  },
  algorithmList: {
    maxHeight: 350,
  },
  algorithmOption: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0f172a',
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  algorithmOptionSelected: {
    borderColor: '#3b82f6',
    backgroundColor: 'rgba(59, 130, 246, 0.1)',
  },
  algorithmOptionContent: {
    flex: 1,
  },
  algorithmOptionName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#e2e8f0',
    marginBottom: 4,
  },
  algorithmOptionNameSelected: {
    color: '#3b82f6',
  },
  algorithmOptionDesc: {
    fontSize: 13,
    color: '#94a3b8',
  },
  algorithmApplyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#3b82f6',
    borderRadius: 12,
    paddingVertical: 14,
    marginTop: 16,
    gap: 8,
  },
  algorithmApplyText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#fff',
  },
});
