import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { MapViewComponent, MapViewRef } from '../MapView';
import { DrawingOverlay } from '../DrawingOverlay';

interface MapContainerProps {
  mapboxToken: string;
  mapHtml: string;
  isRefineMode: boolean;
  isActivelyDrawing: boolean;
  mapRef: React.RefObject<MapViewRef>;
  
  // Callbacks
  onLayout?: (e: any) => void;
  onMapReady: () => void;
  onMessage: (message: any) => void;
  onDrawComplete: (points: Array<{ x: number; y: number }>) => void;
}

export const MapContainer: React.FC<MapContainerProps> = ({
  mapboxToken,
  mapHtml,
  isRefineMode,
  isActivelyDrawing,
  mapRef,
  onLayout,
  onMapReady,
  onMessage,
  onDrawComplete,
}) => {
  return (
    <View style={styles.mapContainer} onLayout={onLayout}>
      {mapboxToken ? (
        <>
          <MapViewComponent
            ref={mapRef}
            html={mapHtml} 
            style={styles.map}
            onMapReady={() => {
              console.log('Map ready for updates');
              onMapReady();
            }}
            onMessage={onMessage}
          />
          {/* Native Drawing Overlay - only rendered in refine mode */}
          {isRefineMode && (
            <DrawingOverlay 
              isActive={isActivelyDrawing}
              onDrawComplete={onDrawComplete}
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
  );
};

const styles = StyleSheet.create({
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
});

export default MapContainer;
