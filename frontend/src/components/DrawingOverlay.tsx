import React, { useRef, useState, useMemo } from 'react';
import { View, StyleSheet, PanResponder, Text, Platform } from 'react-native';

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

  // Create PanResponder for freehand drawing
  const panResponder = useMemo(() => 
    PanResponder.create({
      onStartShouldSetPanResponder: () => isActiveRef.current,
      onMoveShouldSetPanResponder: () => isActiveRef.current,
      onPanResponderGrant: (evt) => {
        if (!isActiveRef.current) return;
        const { locationX, locationY } = evt.nativeEvent;
        pathRef.current = [{ x: locationX, y: locationY }];
        setCurrentPath([{ x: locationX, y: locationY }]);
        setIsDrawing(true);
      },
      onPanResponderMove: (evt) => {
        if (!isActiveRef.current) return;
        const { locationX, locationY } = evt.nativeEvent;
        pathRef.current.push({ x: locationX, y: locationY });
        // Update every point for smooth drawing
        setCurrentPath([...pathRef.current]);
      },
      onPanResponderRelease: () => {
        if (!isActiveRef.current) return;
        setIsDrawing(false);
        if (pathRef.current.length > 5) {
          onDrawComplete([...pathRef.current]);
        }
        // Clear path after delay
        setTimeout(() => {
          pathRef.current = [];
          setCurrentPath([]);
        }, 400);
      },
      onPanResponderTerminate: () => {
        setIsDrawing(false);
        pathRef.current = [];
        setCurrentPath([]);
      },
    }), 
  [onDrawComplete]);

  if (!isActive) {
    return null;
  }

  // Render all points as small dots for smooth line effect
  const renderPath = () => {
    if (currentPath.length === 0) return null;
    
    return currentPath.map((point, index) => {
      const isFirst = index === 0;
      const isLast = index === currentPath.length - 1;
      
      return (
        <View
          key={index}
          style={[
            styles.dot,
            {
              left: point.x - (isFirst ? 8 : 3),
              top: point.y - (isFirst ? 8 : 3),
              width: isFirst ? 16 : 6,
              height: isFirst ? 16 : 6,
              borderRadius: isFirst ? 8 : 3,
              backgroundColor: isFirst ? '#8b5cf6' : (isLast && isDrawing ? '#ef4444' : '#a78bfa'),
              opacity: isFirst || isLast ? 1 : 0.8,
            }
          ]}
        />
      );
    });
  };

  return (
    <View
      style={[styles.overlay, style]}
      {...panResponder.panHandlers}
    >
      {renderPath()}
      
      {/* Instruction banner */}
      <View style={styles.bannerContainer}>
        <View style={[styles.banner, isDrawing && styles.bannerDrawing]}>
          <Text style={styles.bannerText}>
            {isDrawing ? '✏️ Drawing...' : '👆 Draw around stops'}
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
    backgroundColor: 'rgba(139, 92, 246, 0.06)',
  },
  dot: {
    position: 'absolute',
  },
  bannerContainer: {
    position: 'absolute',
    top: 100,
    left: 0,
    right: 0,
    alignItems: 'center',
    pointerEvents: 'none',
  },
  banner: {
    backgroundColor: 'rgba(139, 92, 246, 0.95)',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 25,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.2,
        shadowRadius: 4,
      },
      android: {
        elevation: 4,
      },
    }),
  },
  bannerDrawing: {
    backgroundColor: 'rgba(239, 68, 68, 0.95)',
  },
  bannerText: {
    color: 'white',
    fontSize: 15,
    fontWeight: '700',
  },
});
