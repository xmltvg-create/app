import React, { useRef, useState, useMemo } from 'react';
import { View, StyleSheet, PanResponder, Text, GestureResponderEvent } from 'react-native';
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
  const isActiveRef = useRef(isActive);
  
  // Keep ref in sync with prop
  isActiveRef.current = isActive;

  // Create PanResponder that uses refs to get current values
  const panResponder = useMemo(() => 
    PanResponder.create({
      onStartShouldSetPanResponder: () => {
        console.log('[DrawingOverlay] onStartShouldSetPanResponder, isActive:', isActiveRef.current);
        return isActiveRef.current;
      },
      onMoveShouldSetPanResponder: () => {
        return isActiveRef.current;
      },
      onPanResponderGrant: (evt: GestureResponderEvent) => {
        console.log('[DrawingOverlay] onPanResponderGrant');
        if (!isActiveRef.current) return;
        const { locationX, locationY } = evt.nativeEvent;
        console.log('[DrawingOverlay] Start point:', locationX, locationY);
        pathRef.current = [{ x: locationX, y: locationY }];
        setCurrentPath([{ x: locationX, y: locationY }]);
        setIsDrawing(true);
      },
      onPanResponderMove: (evt: GestureResponderEvent) => {
        if (!isActiveRef.current) return;
        const { locationX, locationY } = evt.nativeEvent;
        pathRef.current.push({ x: locationX, y: locationY });
        // Update state to trigger re-render
        setCurrentPath([...pathRef.current]);
      },
      onPanResponderRelease: () => {
        console.log('[DrawingOverlay] onPanResponderRelease, points:', pathRef.current.length);
        if (!isActiveRef.current) return;
        setIsDrawing(false);
        if (pathRef.current.length > 10) {
          onDrawComplete([...pathRef.current]);
        }
        // Clear path after a short delay
        setTimeout(() => {
          pathRef.current = [];
          setCurrentPath([]);
        }, 500);
      },
      onPanResponderTerminate: () => {
        console.log('[DrawingOverlay] onPanResponderTerminate');
        setIsDrawing(false);
        pathRef.current = [];
        setCurrentPath([]);
      },
    }), 
  [onDrawComplete]);

  // Generate SVG path string from points
  const getPathString = (points: Point[]): string => {
    if (points.length < 2) return '';
    let path = `M ${points[0].x} ${points[0].y}`;
    for (let i = 1; i < points.length; i++) {
      path += ` L ${points[i].x} ${points[i].y}`;
    }
    path += ' Z'; // Close the path
    return path;
  };

  console.log('[DrawingOverlay] Render, isActive:', isActive, 'pathLength:', currentPath.length);

  if (!isActive) {
    return null;
  }

  return (
    <View
      style={[styles.overlay, style]}
      {...panResponder.panHandlers}
    >
      <Svg 
        style={styles.svgContainer}
        width="100%"
        height="100%"
      >
        {/* Draw the lasso path */}
        {currentPath.length > 1 && (
          <Path
            d={getPathString(currentPath)}
            fill="rgba(139, 92, 246, 0.25)"
            stroke="#8b5cf6"
            strokeWidth={4}
            strokeDasharray="10,5"
          />
        )}
        {/* Draw start point indicator */}
        {currentPath.length > 0 && (
          <Circle
            cx={currentPath[0].x}
            cy={currentPath[0].y}
            r={12}
            fill="#8b5cf6"
            stroke="white"
            strokeWidth={3}
          />
        )}
        {/* Draw current point indicator while drawing */}
        {currentPath.length > 1 && isDrawing && (
          <Circle
            cx={currentPath[currentPath.length - 1].x}
            cy={currentPath[currentPath.length - 1].y}
            r={8}
            fill="#ef4444"
            stroke="white"
            strokeWidth={2}
          />
        )}
      </Svg>
      
      {/* Drawing instruction banner */}
      <View style={styles.instructionContainer}>
        <View style={[styles.instructionBanner, isDrawing && styles.instructionBannerDrawing]}>
          <Text style={styles.instructionText}>
            {isDrawing ? '✏️ Drawing...' : '👆 Draw around stops to select'}
          </Text>
        </View>
      </View>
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
    backgroundColor: 'rgba(0, 0, 0, 0.05)',
  },
  svgContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  instructionContainer: {
    position: 'absolute',
    top: 100,
    left: 0,
    right: 0,
    alignItems: 'center',
    pointerEvents: 'none',
  },
  instructionBanner: {
    backgroundColor: 'rgba(139, 92, 246, 0.95)',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 25,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 5,
  },
  instructionBannerDrawing: {
    backgroundColor: 'rgba(239, 68, 68, 0.95)',
  },
  instructionText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '700',
  },
});
