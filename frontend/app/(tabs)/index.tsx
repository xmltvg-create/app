import React, { useEffect, useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  ScrollView,
  Dimensions,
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

  useEffect(() => {
    if (user) {
      fetchStops();
      fetchMapboxToken();
    }
  }, [user]);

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
        'Route Optimized!',
        `${result.reasoning}\n\nTotal distance: ${result.total_distance_km} km`
      );
      fetchRouteDirections();
    }
  };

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
      width: 32px;
      height: 32px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      color: white;
      font-weight: bold;
      font-size: 14px;
      border: 3px solid white;
      box-shadow: 0 2px 6px rgba(0,0,0,0.3);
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
      style: 'mapbox://styles/mapbox/dark-v11',
      center: [${center[0]}, ${center[1]}],
      zoom: 11
    });
    
    map.addControl(new mapboxgl.NavigationControl(), 'top-right');
    
    const markers = ${markersJson};
    const routeGeometry = ${routeJson};
    
    // Add markers
    markers.forEach((m, i) => {
      const el = document.createElement('div');
      el.className = 'marker marker-' + m.priority;
      el.textContent = m.label;
      
      new mapboxgl.Marker(el)
        .setLngLat([m.lng, m.lat])
        .setPopup(new mapboxgl.Popup().setHTML('<strong>' + m.name + '</strong><br>Priority: ' + m.priority))
        .addTo(map);
    });
    
    // Add route line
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
          id: 'route',
          type: 'line',
          source: 'route',
          layout: {
            'line-join': 'round',
            'line-cap': 'round'
          },
          paint: {
            'line-color': '#3b82f6',
            'line-width': 4,
            'line-opacity': 0.8
          }
        });
      }
      
      // Fit bounds to markers
      if (markers.length > 0) {
        const bounds = new mapboxgl.LngLatBounds();
        markers.forEach(m => bounds.extend([m.lng, m.lat]));
        map.fitBounds(bounds, { padding: 50 });
      }
    });
  </script>
</body>
</html>
    `;
  };

  const totalDistance = routeGeometry ? 
    (stops.length > 1 ? 'Calculating...' : 'N/A') : 'N/A';

  return (
    <View style={styles.container}>
      {/* Map View */}
      <View style={styles.mapContainer}>
        {mapboxToken ? (
          <MapViewComponent
            html={getMapHtml()}
            style={styles.map}
          />
        ) : (
          <View style={styles.mapPlaceholder}>
            <ActivityIndicator size="large" color="#3b82f6" />
            <Text style={styles.mapPlaceholderText}>Loading map...</Text>
          </View>
        )}
      </View>

      {/* Bottom Panel */}
      <View style={styles.bottomPanel}>
        <View style={styles.statsRow}>
          <View style={styles.statItem}>
            <Ionicons name="location" size={20} color="#3b82f6" />
            <Text style={styles.statValue}>{stops.length}</Text>
            <Text style={styles.statLabel}>Stops</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statItem}>
            <Ionicons name="navigate" size={20} color="#10b981" />
            <Text style={styles.statValue}>
              {routeGeometry ? `${(stops.length - 1)}` : '0'}
            </Text>
            <Text style={styles.statLabel}>Segments</Text>
          </View>
        </View>

        <View style={styles.actions}>
          <TouchableOpacity
            style={styles.addButton}
            onPress={() => router.push('/add-stop')}
          >
            <Ionicons name="add" size={24} color="#fff" />
            <Text style={styles.addButtonText}>Add</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.optimizeButton,
              (stops.length < 2 || optimizing) && styles.buttonDisabled,
            ]}
            onPress={handleOptimize}
            disabled={stops.length < 2 || optimizing}
          >
            {optimizing ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Ionicons name="sparkles" size={24} color="#fff" />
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
          >
            <Ionicons name="navigate" size={24} color="#fff" />
            <Text style={styles.navButtonText}>Navigate</Text>
          </TouchableOpacity>
        </View>

        {stops.length > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.stopsPreview}
          >
            {stops.map((stop, index) => (
              <View key={stop.id} style={styles.stopChip}>
                <View
                  style={[
                    styles.stopNumber,
                    stop.priority === 'high' && styles.highPriority,
                    stop.priority === 'low' && styles.lowPriority,
                  ]}
                >
                  <Text style={styles.stopNumberText}>{index + 1}</Text>
                </View>
                <Text style={styles.stopChipText} numberOfLines={1}>
                  {stop.name || stop.address.split(',')[0]}
                </Text>
              </View>
            ))}
          </ScrollView>
        )}
      </View>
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
  bottomPanel: {
    backgroundColor: '#1e293b',
    padding: 20,
    paddingBottom: 24,
  },
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 20,
  },
  statItem: {
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  statDivider: {
    width: 1,
    height: 40,
    backgroundColor: '#334155',
  },
  statValue: {
    color: '#f8fafc',
    fontSize: 24,
    fontWeight: 'bold',
    marginTop: 4,
  },
  statLabel: {
    color: '#94a3b8',
    fontSize: 12,
  },
  actions: {
    flexDirection: 'row',
    gap: 12,
  },
  addButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#334155',
    paddingVertical: 14,
    borderRadius: 12,
    gap: 8,
  },
  addButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  optimizeButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#3b82f6',
    paddingVertical: 14,
    borderRadius: 12,
    gap: 8,
  },
  optimizeButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  navButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#10b981',
    paddingVertical: 14,
    borderRadius: 12,
    gap: 8,
  },
  navButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  stopsPreview: {
    marginTop: 16,
  },
  stopChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#334155',
    borderRadius: 20,
    paddingRight: 16,
    marginRight: 8,
  },
  stopNumber: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#3b82f6',
    justifyContent: 'center',
    alignItems: 'center',
  },
  highPriority: {
    backgroundColor: '#ef4444',
  },
  lowPriority: {
    backgroundColor: '#6b7280',
  },
  stopNumberText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 14,
  },
  stopChipText: {
    color: '#e2e8f0',
    marginLeft: 8,
    maxWidth: 120,
  },
});
