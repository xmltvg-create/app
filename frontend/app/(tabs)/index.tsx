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
import { useAuth } from '../../src/context/AuthContext';
import { useStopsStore } from '../../src/store/stopsStore';
import { MapViewComponent } from '../../src/components/MapView';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const SIDEBAR_WIDTH = Math.min(320, SCREEN_WIDTH * 0.85);
const COLLAPSED_WIDTH = 56;
const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL || '';

export default function RouteScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { stops, loading, fetchStops, optimizeRoute, optimizing } = useStopsStore();
  const [mapboxToken, setMapboxToken] = useState('');
  const [routeGeometry, setRouteGeometry] = useState<any>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [routeStats, setRouteStats] = useState<{ distance: number; duration: number } | null>(null);
  const [sidebarExpanded, setSidebarExpanded] = useState(true);
  
  // Animation values
  const sidebarAnim = useRef(new Animated.Value(1)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (user) {
      fetchStops();
      fetchMapboxToken();
    }
  }, [user]);

  useEffect(() => {
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 300,
      useNativeDriver: true,
    }).start();
  }, []);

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

  const completedCount = stops.filter(s => s.completed).length;

  const sidebarWidth = sidebarAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [COLLAPSED_WIDTH, SIDEBAR_WIDTH],
  });

  const contentOpacity = sidebarAnim.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0, 0, 1],
  });

  const getMapHtml = () => {
    const center = stops.length > 0
      ? [stops[0].longitude, stops[0].latitude]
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
      transition: transform 0.2s;
    }
    .marker:hover { transform: scale(1.1); }
    .marker-high { background: #ef4444; }
    .marker-medium { background: #3b82f6; }
    .marker-low { background: #6b7280; }
    .marker-completed { background: #10b981 !important; opacity: 0.7; }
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
    
    markers.forEach((m, i) => {
      const el = document.createElement('div');
      el.className = 'marker marker-' + m.priority + (m.completed ? ' marker-completed' : '');
      el.textContent = m.label;
      
      new mapboxgl.Marker(el)
        .setLngLat([m.lng, m.lat])
        .setPopup(new mapboxgl.Popup({ offset: 25 }).setHTML(
          '<div style="padding:8px"><strong>' + m.name + '</strong><br><span style="color:#666">Priority: ' + m.priority + '</span></div>'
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
        map.fitBounds(bounds, { padding: 60 });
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
          <MapViewComponent html={getMapHtml()} style={styles.map} />
        ) : (
          <View style={styles.mapPlaceholder}>
            <ActivityIndicator size="large" color="#3b82f6" />
            <Text style={styles.mapPlaceholderText}>Loading map...</Text>
          </View>
        )}
      </View>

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
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons name="person-circle" size={24} color="#64748b" />
              </TouchableOpacity>
            )}
            <TouchableOpacity 
              style={styles.toggleButton} 
              onPress={toggleSidebar}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons 
                name={sidebarExpanded ? "chevron-back" : "chevron-forward"} 
                size={20} 
                color="#94a3b8" 
              />
            </TouchableOpacity>
          </View>
        </View>

        {/* Stats Summary - Always visible */}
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
                  activeOpacity={0.7}
                >
                  <Ionicons name="add-circle" size={20} color="#3b82f6" />
                  <Text style={styles.actionBtnText}>Add Stop</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.actionBtn}
                  onPress={() => router.push('/import')}
                  activeOpacity={0.7}
                >
                  <Ionicons name="cloud-upload" size={20} color="#8b5cf6" />
                  <Text style={styles.actionBtnText}>Import</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.actionBtnPrimary, (stops.length < 2 || optimizing) && styles.actionBtnDisabled]}
                  onPress={handleOptimize}
                  disabled={stops.length < 2 || optimizing}
                  activeOpacity={0.7}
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
                  onPress={() => router.push('/navigation')}
                  disabled={stops.length < 2}
                  activeOpacity={0.7}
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
                          {stop.time_window?.start && (
                            <View style={styles.stopTimeWindow}>
                              <Ionicons name="time-outline" size={10} color="#64748b" />
                              <Text style={styles.stopTimeText}>
                                {stop.time_window.start} - {stop.time_window.end || 'Any'}
                              </Text>
                            </View>
                          )}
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
            <TouchableOpacity
              style={[styles.collapsedBtnStart, stops.length < 2 && styles.collapsedBtnDisabled]}
              onPress={() => router.push('/navigation')}
              disabled={stops.length < 2}
            >
              <Ionicons name="navigate" size={22} color="#fff" />
            </TouchableOpacity>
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
  stopTimeWindow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
  },
  stopTimeText: {
    color: '#64748b',
    fontSize: 10,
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
