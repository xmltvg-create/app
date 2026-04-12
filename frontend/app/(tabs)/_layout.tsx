import React, { useRef } from 'react';
import { Tabs, usePathname, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Platform, PanResponder, View } from 'react-native';

const TAB_ROUTES = ['/(tabs)', '/(tabs)/stops', '/(tabs)/profile'];
const TAB_NAMES = ['index', 'stops', 'profile'];

export default function TabLayout() {
  const router = useRouter();
  const pathname = usePathname();
  const swipeStartX = useRef(0);

  // Determine current tab index from pathname
  const currentIndex = pathname === '/stops' ? 1 : pathname === '/profile' ? 2 : 0;

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_evt, gestureState) => {
        return Math.abs(gestureState.dx) > 30 && Math.abs(gestureState.dy) < 40;
      },
      onPanResponderRelease: (_evt, gestureState) => {
        if (gestureState.dx < -80) {
          // Swipe left → next tab
          const next = Math.min(currentIndex + 1, TAB_ROUTES.length - 1);
          if (next !== currentIndex) router.replace(TAB_ROUTES[next] as any);
        } else if (gestureState.dx > 80) {
          // Swipe right → previous tab
          const prev = Math.max(currentIndex - 1, 0);
          if (prev !== currentIndex) router.replace(TAB_ROUTES[prev] as any);
        }
      },
    })
  ).current;

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: '#3b82f6',
        tabBarInactiveTintColor: '#94a3b8',
        tabBarStyle: {
          backgroundColor: '#ffffff',
          borderTopColor: '#e2e8f0',
          borderTopWidth: 1,
          height: Platform.OS === 'android' ? 60 : 85,
          paddingBottom: Platform.OS === 'android' ? 8 : 28,
          paddingTop: 6,
          elevation: 8,
          shadowColor: '#000',
          shadowOffset: { width: 0, height: -2 },
          shadowOpacity: 0.08,
          shadowRadius: 4,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
        },
        headerShown: false,
      }}
      sceneContainerStyle={{ backgroundColor: '#f8fafc' }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Route',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="map" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="stops"
        options={{
          title: 'Stops',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="location" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="person" size={size} color={color} />
          ),
        }}
      />
    </Tabs>
  );
}
