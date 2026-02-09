import React, { useRef, useMemo, useState } from 'react';
import { View, StyleSheet, PanResponder } from 'react-native';
import Svg, { Path, Circle } from 'react-native-svg';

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
  const [currentPath, setCurrentPath] = useState<Point[]>([]);
  
  isActiveRef.current = isActive;

  // Convert points array to SVG path string
  const getPathString = (points: Point[]): string => {
    if (points.length < 2) return '';
    
    let d = `M ${points[0].x} ${points[0].y}`;
    for (let i = 1; i < points.length; i++) {
      d += ` L ${points[i].x} ${points[i].y}`;
    }
    // Close the path
    d += ' Z';
    return d;
  };

  const panResponder = useMemo(() => 
    PanResponder.create({
      onStartShouldSetPanResponder: () => isActiveRef.current,
      onMoveShouldSetPanResponder: () => isActiveRef.current,
      onPanResponderGrant: (evt) => {
        if (!isActiveRef.current) return;
        const { locationX, locationY } = evt.nativeEvent;
        pathRef.current = [{ x: locationX, y: locationY }];
        setCurrentPath([{ x: locationX, y: locationY }]);
      },
      onPanResponderMove: (evt) => {
        if (!isActiveRef.current) return;
        const { locationX, locationY } = evt.nativeEvent;
        pathRef.current.push({ x: locationX, y: locationY });
        // Update visual path every few points for performance
        if (pathRef.current.length % 3 === 0) {
          setCurrentPath([...pathRef.current]);
        }
      },
      onPanResponderRelease: () => {
        if (!isActiveRef.current) return;
        if (pathRef.current.length > 5) {
          onDrawComplete([...pathRef.current]);
        }
        pathRef.current = [];
        setCurrentPath([]);
      },
      onPanResponderTerminate: () => {
        pathRef.current = [];
        setCurrentPath([]);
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
    >
      <Svg style={styles.svg}>
        {/* Filled polygon area */}
        {currentPath.length > 2 && (
          <Path
            d={getPathString(currentPath)}
            fill="rgba(239, 68, 68, 0.25)"
            stroke="#ef4444"
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {/* Draw line as user draws (before closing) */}
        {currentPath.length >= 2 && currentPath.length <= 2 && (
          <Path
            d={`M ${currentPath[0].x} ${currentPath[0].y} L ${currentPath[currentPath.length - 1].x} ${currentPath[currentPath.length - 1].y}`}
            fill="none"
            stroke="#ef4444"
            strokeWidth={3}
            strokeLinecap="round"
          />
        )}
        {/* Starting point indicator */}
        {currentPath.length > 0 && (
          <Circle
            cx={currentPath[0].x}
            cy={currentPath[0].y}
            r={8}
            fill="#ef4444"
            stroke="#fff"
            strokeWidth={2}
          />
        )}
      </Svg>
    </View>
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
  svg: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
});
