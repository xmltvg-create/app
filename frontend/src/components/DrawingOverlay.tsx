import React, { useRef, useState, useMemo } from 'react';
import { View, StyleSheet, PanResponder, Text, GestureResponderEvent, Platform } from 'react-native';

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
        // Update state to trigger re-render (throttled)
        if (pathRef.current.length % 3 === 0) {
          setCurrentPath([...pathRef.current]);
        }
      },
      onPanResponderRelease: () => {
        console.log('[DrawingOverlay] onPanResponderRelease, points:', pathRef.current.length);
        if (!isActiveRef.current) return;
        setIsDrawing(false);
        setCurrentPath([...pathRef.current]);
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

  console.log('[DrawingOverlay] Render, isActive:', isActive, 'pathLength:', currentPath.length);

  if (!isActive) {
    return null;
  }

  // Render dots along the path for visual feedback
  const renderPathDots = () => {
    if (currentPath.length === 0) return null;
    
    // Show every 5th point to avoid too many dots
    const dotsToRender = currentPath.filter((_, i) => i % 5 === 0 || i === currentPath.length - 1);
    
    return dotsToRender.map((point, index) => (
      <View
        key={index}
        style={[
          styles.pathDot,
          {
            left: point.x - 4,
            top: point.y - 4,
            backgroundColor: index === 0 ? '#8b5cf6' : (index === dotsToRender.length - 1 ? '#ef4444' : '#a78bfa'),
            width: index === 0 ? 16 : 8,
            height: index === 0 ? 16 : 8,
            borderRadius: index === 0 ? 8 : 4,
            marginLeft: index === 0 ? -4 : 0,
            marginTop: index === 0 ? -4 : 0,
          }
        ]}
      />
    ));
  };

  // Render lines connecting the dots
  const renderPathLines = () => {
    if (currentPath.length < 2) return null;
    
    const lines = [];
    for (let i = 1; i < currentPath.length; i += 3) {
      const prev = currentPath[i - 1];
      const curr = currentPath[Math.min(i, currentPath.length - 1)];
      const dx = curr.x - prev.x;
      const dy = curr.y - prev.y;
      const length = Math.sqrt(dx * dx + dy * dy);
      const angle = Math.atan2(dy, dx) * (180 / Math.PI);
      
      lines.push(
        <View
          key={`line-${i}`}
          style={[
            styles.pathLine,
            {
              left: prev.x,
              top: prev.y - 2,
              width: length,
              transform: [{ rotate: `${angle}deg` }],
              transformOrigin: 'left center',
            }
          ]}
        />
      );
    }
    return lines;
  };

  return (
    <View
      style={[styles.overlay, style]}
      {...panResponder.panHandlers}
    >
      {/* Path visualization */}
      {renderPathLines()}
      {renderPathDots()}
      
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
    backgroundColor: 'rgba(139, 92, 246, 0.08)',
  },
  pathDot: {
    position: 'absolute',
    backgroundColor: '#8b5cf6',
    borderWidth: 2,
    borderColor: 'white',
  },
  pathLine: {
    position: 'absolute',
    height: 4,
    backgroundColor: '#8b5cf6',
    borderRadius: 2,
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
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.25,
        shadowRadius: 4,
      },
      android: {
        elevation: 5,
      },
    }),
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
