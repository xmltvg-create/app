import React, { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { AuthProvider } from '../src/context/AuthContext';
import { Platform, StyleSheet } from 'react-native';
import * as Updates from 'expo-updates';
import { ErrorBoundary } from '../src/components/ErrorBoundary';

export default function RootLayout() {
  useEffect(() => {
    const isWebRuntime = typeof document !== 'undefined';
    if (Platform.OS !== 'web' && !isWebRuntime) {
      import('expo-keep-awake')
        .then(({ activateKeepAwakeAsync }) => activateKeepAwakeAsync('planner-global-navigation'))
        .catch((error) => {
          console.warn('[WakeLock] Activation failed:', error);
        });
    }

    // Suppress update errors by catching them silently
    const handleUpdateError = async () => {
      try {
        // Don't check for updates, just handle any existing errors
        if (process.env.NODE_ENV !== 'production') {
          console.log('Development mode - updates disabled');
        }
      } catch (error) {
        console.warn('Update check suppressed:', error);
        // Silently ignore update errors
      }
    };
    
    handleUpdateError();

    return () => {
      if (Platform.OS !== 'web' && !isWebRuntime) {
        import('expo-keep-awake')
          .then(({ deactivateKeepAwake }) => {
            try {
              deactivateKeepAwake('planner-global-navigation');
            } catch (error) {
              console.warn('[WakeLock] Deactivation failed:', error);
            }
          })
          .catch(() => {
            // No-op
          });
      }
    };

  }, []);

  return (
    <GestureHandlerRootView style={styles.container}>
      <ErrorBoundary>
        <AuthProvider>
          <StatusBar style="light" />
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: '#0f172a' },
            }}
          >
            <Stack.Screen name="index" />
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="add-stop" options={{ presentation: 'modal' }} />
            <Stack.Screen name="edit-stop" options={{ presentation: 'modal' }} />
            <Stack.Screen name="import" options={{ presentation: 'modal' }} />
            <Stack.Screen name="stop-detail" options={{ presentation: 'card' }} />
            <Stack.Screen name="android-auto" options={{ presentation: 'card' }} />
          </Stack>
        </AuthProvider>
      </ErrorBoundary>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
