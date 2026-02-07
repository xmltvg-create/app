import React, { useRef, useState, useMemo } from 'react';
import { View, StyleSheet, PanResponder, Platform } from 'react-native';

interface Point {
  x: number;
  y: number;
}

interface DrawingOverlayProps {
  isActive: boolean;
  onDrawComplete: (points: Point[]) => void;
  onDrawUpdate?: (points: Point[]) => void; // Real-time updates while drawing
  style?: any;
}

export const DrawingOverlay: React.FC<DrawingOverlayProps> = ({
  isActive,
  onDrawComplete,
  onDrawUpdate,
  style,
}) => {
  const [isDrawing, setIsDrawing] = useState(false);
  const pathRef = useRef<Point[]>([]);
  const isActiveRef = useRef(isActive);
  
  // Keep ref in sync with prop
  isActiveRef.current = isActive;

  // Create PanResponder for freehand drawing
  const panResponder = useMemo(() => 
    PanResponder.create({
      onStartShouldSetPanResponder: () => isActiveRef.current,
      onMoveShouldSetPanResponder: () => isActiveRef.current,
      onPanResponderGrant: (evt) => {
        if (!isActiveRef.current) return;
        const { locationX, locationY } = evt.nativeEvent;
        pathRef.current = [{ x: locationX, y: locationY }];
        setIsDrawing(true);
        // Send initial point to map
        onDrawUpdate?.([{ x: locationX, y: locationY }]);
      },
      onPanResponderMove: (evt) => {
        if (!isActiveRef.current) return;
        const { locationX, locationY } = evt.nativeEvent;
        pathRef.current.push({ x: locationX, y: locationY });
        // Send updates to map for real-time rendering
        if (pathRef.current.length % 2 === 0) { // Throttle updates
          onDrawUpdate?.([...pathRef.current]);
        }
      },
      onPanResponderRelease: () => {
        if (!isActiveRef.current) return;
        setIsDrawing(false);
        if (pathRef.current.length > 5) {
          onDrawComplete([...pathRef.current]);
        }
        // Clear the drawing on map
        onDrawUpdate?.([]);
        pathRef.current = [];
      },
      onPanResponderTerminate: () => {
        setIsDrawing(false);
        onDrawUpdate?.([]);
        pathRef.current = [];
      },
    }), 
  [onDrawComplete, onDrawUpdate]);

  if (!isActive) {
    return null;
  }

  // Transparent overlay - drawing is rendered on the map WebView
  return (
    <View
      style={[styles.overlay, style]}
      {...panResponder.panHandlers}
    />
  );
};

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 9999,
    backgroundColor: 'transparent',
  },
});
