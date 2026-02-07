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
  style,
}) => {
  const pathRef = useRef<Point[]>([]);
  const isActiveRef = useRef(isActive);
  
  isActiveRef.current = isActive;

  const panResponder = useMemo(() => 
    PanResponder.create({
      onStartShouldSetPanResponder: () => isActiveRef.current,
      onMoveShouldSetPanResponder: () => isActiveRef.current,
      onPanResponderGrant: (evt) => {
        if (!isActiveRef.current) return;
        const { locationX, locationY } = evt.nativeEvent;
        pathRef.current = [{ x: locationX, y: locationY }];
      },
      onPanResponderMove: (evt) => {
        if (!isActiveRef.current) return;
        const { locationX, locationY } = evt.nativeEvent;
        pathRef.current.push({ x: locationX, y: locationY });
      },
      onPanResponderRelease: () => {
        if (!isActiveRef.current) return;
        if (pathRef.current.length > 5) {
          onDrawComplete([...pathRef.current]);
        }
        pathRef.current = [];
      },
      onPanResponderTerminate: () => {
        pathRef.current = [];
      },
    }), 
  [onDrawComplete]);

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
