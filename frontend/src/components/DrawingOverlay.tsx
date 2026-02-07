import React, { useRef, useState, useCallback } from 'react';
import { View, StyleSheet, PanResponder, Dimensions, Text } from 'react-native';
import Svg, { Path, Circle } from 'react-native-svg';

interface Point {
  x: number;
  y: number;
}

interface DrawingOverlayProps {
  isActive: boolean;
  onDrawComplete: (points: Point[]) => void;
  style?: any;
}

export const DrawingOverlay: React.FC<DrawingOverlayProps> = ({
  isActive,
  onDrawComplete,
  style,
}) => {
  const [currentPath, setCurrentPath] = useState<Point[]>([]);
  const [isDrawing, setIsDrawing] = useState(false);
  const pathRef = useRef<Point[]>([]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => isActive,
      onMoveShouldSetPanResponder: () => isActive,
      onPanResponderGrant: (evt) => {
        if (!isActive) return;
        const { locationX, locationY } = evt.nativeEvent;
        pathRef.current = [{ x: locationX, y: locationY }];
        setCurrentPath([{ x: locationX, y: locationY }]);
        setIsDrawing(true);
      },
      onPanResponderMove: (evt) => {
        if (!isActive || !isDrawing) return;
        const { locationX, locationY } = evt.nativeEvent;
        pathRef.current.push({ x: locationX, y: locationY });
        setCurrentPath([...pathRef.current]);
      },
      onPanResponderRelease: () => {
        if (!isActive) return;
        setIsDrawing(false);
        if (pathRef.current.length > 10) {
          onDrawComplete(pathRef.current);
        }
        // Clear path after a short delay
        setTimeout(() => {
          pathRef.current = [];
          setCurrentPath([]);
        }, 300);
      },
      onPanResponderTerminate: () => {
        setIsDrawing(false);
        pathRef.current = [];
        setCurrentPath([]);
      },
    })
  ).current;

  // Generate SVG path string from points
  const getPathString = useCallback((points: Point[]) => {
    if (points.length < 2) return '';
    let path = `M ${points[0].x} ${points[0].y}`;
    for (let i = 1; i < points.length; i++) {
      path += ` L ${points[i].x} ${points[i].y}`;
    }
    path += ' Z'; // Close the path
    return path;
  }, []);

  if (!isActive) {
    return null;
  }

  return (
    <View
      style={[styles.overlay, style]}
      {...panResponder.panHandlers}
      pointerEvents="box-only"
    >
      <Svg style={StyleSheet.absoluteFill}>
        {/* Draw the lasso path */}
        {currentPath.length > 1 && (
          <Path
            d={getPathString(currentPath)}
            fill="rgba(139, 92, 246, 0.2)"
            stroke="#8b5cf6"
            strokeWidth={3}
            strokeDasharray="8,4"
          />
        )}
        {/* Draw start point indicator */}
        {currentPath.length > 0 && isDrawing && (
          <Circle
            cx={currentPath[0].x}
            cy={currentPath[0].y}
            r={8}
            fill="#8b5cf6"
          />
        )}
      </Svg>
      
      {/* Drawing instruction */}
      <View style={styles.instructionContainer}>
        <Text style={styles.instructionText}>
          {isDrawing ? 'Drawing...' : 'Draw around stops'}
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 1000,
    backgroundColor: 'transparent',
  },
  instructionContainer: {
    position: 'absolute',
    top: 60,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  instructionText: {
    backgroundColor: 'rgba(139, 92, 246, 0.9)',
    color: 'white',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    fontSize: 14,
    fontWeight: '600',
    overflow: 'hidden',
  },
});
