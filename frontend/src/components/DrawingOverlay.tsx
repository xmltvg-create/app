import React, { useRef, useMemo } from 'react';
import { View, StyleSheet, PanResponder } from 'react-native';

interface Point {
  x: number;
  y: number;
}

interface DrawingOverlayProps {
  isActive: boolean;
  onDrawComplete: (points: Point[]) => void;
  onDrawUpdate?: (points: Point[]) => void;
  style?: any;
}

export const DrawingOverlay: React.FC<DrawingOverlayProps> = ({
  isActive,
  onDrawComplete,
  onDrawUpdate,
  style,
}) => {
  const pathRef = useRef<Point[]>([]);
  const isActiveRef = useRef(isActive);
  const lastUpdateTime = useRef(0);
  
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
        lastUpdateTime.current = Date.now();
      },
      onPanResponderMove: (evt) => {
        if (!isActiveRef.current) return;
        const { locationX, locationY } = evt.nativeEvent;
        pathRef.current.push({ x: locationX, y: locationY });
        
        // Throttle updates to every 100ms to prevent crashes
        const now = Date.now();
        if (now - lastUpdateTime.current > 100) {
          lastUpdateTime.current = now;
          onDrawUpdate?.([...pathRef.current]);
        }
      },
      onPanResponderRelease: () => {
        if (!isActiveRef.current) return;
        if (pathRef.current.length > 5) {
          onDrawComplete([...pathRef.current]);
        }
        onDrawUpdate?.([]);
        pathRef.current = [];
      },
      onPanResponderTerminate: () => {
        onDrawUpdate?.([]);
        pathRef.current = [];
      },
    }), 
  [onDrawComplete, onDrawUpdate]);

  if (!isActive) {
    return null;
  }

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
