import React, { useEffect, useState, useCallback } from 'react';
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
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../src/context/AuthContext';
import { useStopsStore } from '../../src/store/stopsStore';
import { MapViewComponent } from '../../src/components/MapView';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL || '';

export default function RouteScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const { stops, loading, fetchStops, optimizeRoute, optimizing } = useStopsStore();
  const [mapboxToken, setMapboxToken] = useState('');
  const [routeGeometry, setRouteGeometry] = useState<any>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [routeStats, setRouteStats] = useState<{ distance: number; duration: number } | null>(null);
  
  // Animation values
  const fadeAnim = useState(new Animated.Value(0))[0];
  const slideAnim = useState(new Animated.Value(50))[0];

  useEffect(() => {
    if (user) {
      fetchStops();
      fetchMapboxToken();
    }
  }, [user]);

  useEffect(() => {
    // Animate content in
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 400,
        useNativeDriver: true,
      }),
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 400,
        useNativeDriver: true,
      }),
    ]).start();
  }, []);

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
      {/* Map View */}
      <View style={styles.mapContainer}>
        {mapboxToken ? (
          <MapViewComponent html={getMapHtml()} style={styles.map} />
        ) : (
          <View style={styles.mapPlaceholder}>
            <ActivityIndicator size="large" color="#3b82f6" />
            <Text style={styles.mapPlaceholderText}>Loading map...</Text>
          </View>
        )}
        
        {/* Refresh overlay indicator */}
        {refreshing && (
          <View style={styles.refreshOverlay}>
            <ActivityIndicator size="small" color="#3b82f6" />
          </View>
        )}
      </View>

      {/* Bottom Panel */}
      <Animated.View 
        style={[
          styles.bottomPanel,
          { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }
        ]}
      >
        <ScrollView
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
          {/* Stats Row */}
          <View style={styles.statsRow}>
            <View style={styles.statItem}>
              <View style={[styles.statIcon, { backgroundColor: 'rgba(59, 130, 246, 0.15)' }]}>
                <Ionicons name="location" size={20} color="#3b82f6" />
              </View>
              <Text style={styles.statValue}>{stops.length}</Text>
              <Text style={styles.statLabel}>Stops</Text>
            </View>
            
            <View style={styles.statDivider} />
            
            <View style={styles.statItem}>
              <View style={[styles.statIcon, { backgroundColor: 'rgba(16, 185, 129, 0.15)' }]}>
                <Ionicons name="checkmark-circle" size={20} color="#10b981" />
              </View>
              <Text style={styles.statValue}>{completedCount}</Text>
              <Text style={styles.statLabel}>Done</Text>
            </View>
            
            <View style={styles.statDivider} />
            
            <View style={styles.statItem}>
              <View style={[styles.statIcon, { backgroundColor: 'rgba(245, 158, 11, 0.15)' }]}>
                <Ionicons name="navigate" size={20} color="#f59e0b" />
              </View>
              <Text style={styles.statValue}>
                {routeStats ? formatDistance(routeStats.distance) : '--'}
              </Text>
              <Text style={styles.statLabel}>Distance</Text>
            </View>
            
            <View style={styles.statDivider} />
            
            <View style={styles.statItem}>
              <View style={[styles.statIcon, { backgroundColor: 'rgba(139, 92, 246, 0.15)' }]}>
                <Ionicons name="time" size={20} color="#8b5cf6" />
              </View>
              <Text style={styles.statValue}>
                {routeStats ? formatDuration(routeStats.duration) : '--'}
              </Text>
              <Text style={styles.statLabel}>Time</Text>
            </View>
          </View>

          {/* Action Buttons */}
          <View style={styles.actions}>
            <TouchableOpacity
              style={styles.addButton}
              onPress={() => router.push('/add-stop')}
              activeOpacity={0.8}
            >
              <Ionicons name="add-circle" size={22} color="#fff" />
              <Text style={styles.addButtonText}>Add Stop</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.optimizeButton,
                (stops.length < 2 || optimizing) && styles.buttonDisabled,
              ]}
              onPress={handleOptimize}
              disabled={stops.length < 2 || optimizing}
              activeOpacity={0.8}
            >
              {optimizing ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Ionicons name="sparkles" size={22} color="#fff" />
              )}
              <Text style={styles.optimizeButtonText}>
                {optimizing ? 'Optimizing...' : 'Optimize'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.navButton,
                stops.length < 2 && styles.buttonDisabled,
              ]}
              onPress={() => router.push('/navigation')}
              disabled={stops.length < 2}
              activeOpacity={0.8}
            >
              <Ionicons name="navigate" size={22} color="#fff" />
              <Text style={styles.navButtonText}>Start</Text>
            </TouchableOpacity>
          </View>

          {/* Stops Preview */}
          {stops.length > 0 && (
            <View style={styles.stopsPreviewContainer}>
              <View style={styles.previewHeader}>
                <Text style={styles.previewTitle}>Route Stops</Text>
                <TouchableOpacity onPress={() => router.push('/import')}>
                  <Text style={styles.importLink}>+ Import</Text>
                </TouchableOpacity>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.stopsPreview}
              >
                {stops.map((stop, index) => (
                  <TouchableOpacity 
                    key={stop.id} 
                    style={[
                      styles.stopChip,
                      stop.completed && styles.stopChipCompleted
                    ]}
                    onPress={() => router.push({ pathname: '/stop-detail', params: { id: stop.id } })}
                    activeOpacity={0.7}
                  >
                    <View
                      style={[
                        styles.stopNumber,
                        stop.completed && styles.stopNumberCompleted,
                        stop.priority === 'high' && !stop.completed && styles.highPriority,
                        stop.priority === 'low' && styles.lowPriority,
                      ]}
                    >
                      {stop.completed ? (
                        <Ionicons name="checkmark" size={12} color="#fff" />
                      ) : (
                        <Text style={styles.stopNumberText}>{index + 1}</Text>
                      )}
                    </View>
                    <Text style={[
                      styles.stopChipText,
                      stop.completed && styles.stopChipTextCompleted
                    ]} numberOfLines={1}>
                      {stop.name || stop.address.split(',')[0]}
                    </Text>
                    {stop.priority === 'high' && !stop.completed && (
                      <Ionicons name="flag" size={12} color="#ef4444" style={{ marginLeft: 4 }} />
                    )}
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}

          {/* Empty state hint */}
          {stops.length === 0 && (
            <View style={styles.emptyHint}>
              <Ionicons name="information-circle-outline" size={20} color="#64748b" />
              <Text style={styles.emptyHintText}>
                Add stops to create your delivery route
              </Text>
            </View>
          )}
        </ScrollView>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0f172a',
  },
  mapContainer: {
    flex: 1,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    overflow: 'hidden',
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
  refreshOverlay: {
    position: 'absolute',
    top: 16,
    left: '50%',
    marginLeft: -20,
    backgroundColor: '#1e293b',
    borderRadius: 20,
    padding: 10,
  },
  bottomPanel: {
    backgroundColor: '#1e293b',
    paddingTop: 20,
    paddingHorizontal: 16,
    paddingBottom: 24,
    maxHeight: SCREEN_HEIGHT * 0.45,
  },
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
    backgroundColor: '#0f172a',
    borderRadius: 16,
    padding: 16,
  },
  statItem: {
    alignItems: 'center',
    flex: 1,
  },
  statIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 6,
  },
  statDivider: {
    width: 1,
    height: 50,
    backgroundColor: '#334155',
  },
  statValue: {
    color: '#f8fafc',
    fontSize: 16,
    fontWeight: '700',
  },
  statLabel: {
    color: '#64748b',
    fontSize: 11,
    marginTop: 2,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 16,
  },
  addButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#334155',
    paddingVertical: 14,
    borderRadius: 14,
    gap: 8,
  },
  addButtonText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },
  optimizeButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#3b82f6',
    paddingVertical: 14,
    borderRadius: 14,
    gap: 8,
  },
  optimizeButtonText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },
  navButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#10b981',
    paddingVertical: 14,
    borderRadius: 14,
    gap: 8,
  },
  navButtonText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  stopsPreviewContainer: {
    marginTop: 4,
  },
  previewHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  previewTitle: {
    color: '#94a3b8',
    fontSize: 13,
    fontWeight: '600',
  },
  importLink: {
    color: '#3b82f6',
    fontSize: 13,
    fontWeight: '600',
  },
  stopsPreview: {
    marginBottom: 8,
  },
  stopChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#334155',
    borderRadius: 24,
    paddingRight: 14,
    marginRight: 10,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  stopChipCompleted: {
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    borderColor: 'rgba(16, 185, 129, 0.3)',
  },
  stopNumber: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#3b82f6',
    justifyContent: 'center',
    alignItems: 'center',
  },
  stopNumberCompleted: {
    backgroundColor: '#10b981',
  },
  highPriority: {
    backgroundColor: '#ef4444',
  },
  lowPriority: {
    backgroundColor: '#6b7280',
  },
  stopNumberText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 13,
  },
  stopChipText: {
    color: '#e2e8f0',
    marginLeft: 10,
    maxWidth: 100,
    fontSize: 13,
  },
  stopChipTextCompleted: {
    color: '#64748b',
    textDecorationLine: 'line-through',
  },
  emptyHint: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    gap: 8,
  },
  emptyHintText: {
    color: '#64748b',
    fontSize: 14,
  },
});
